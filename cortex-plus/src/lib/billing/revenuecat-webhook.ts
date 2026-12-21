import { createHash, timingSafeEqual } from "node:crypto";
import { isGoPassReceipt, STORE_CONSUMABLES, STORE_PRODUCTS, type StorePurchaseKind } from "@/lib/billing/store-products";
import { STORE_TRIAL_DAYS, STORE_TRIAL_PLAN_SLUG } from "@/lib/credits/config";

/**
 * RevenueCat mağaza bildirimi (4 Aralık 2026, mobil mağaza hazırlığı). Saf: gövdeyi okur, kimliği doğrular ve olayı
 * tek bir işe çevirir; veritabanına `revenuecat-apply.ts` yazar.
 *
 * Tek cüzdan: mağaza satın alması web'deki PayTR ödemesiyle **aynı** SQL yolundan geçer. Her mağaza işlemi
 * `payments` tablosunda kendi satırını alır (sipariş numarası `RC` + işlem kimliği; PayTR'ninkiyle karışmaz), sonra
 * `finalize_paytr_payment` planı açar ve krediyi yazar (abonelik → `grant_period_credits`, Ek Kredi →
 * `grant_topup_credits`). İade `apply_payment_refund` ile aynı satırdan geri alınır. Yeni göç yok.
 *
 * Olaylar (https://www.revenuecat.com/docs/integrations/webhooks/event-types-and-fields):
 * - `INITIAL_PURCHASE`, `RENEWAL`, `NON_RENEWING_PURCHASE` → satın alma (her işlem bir kez; aynı bildirim yeniden
 *   gelirse SQL "zaten işlendi" der).
 * - Ücretsiz deneme (L-2, 11 Aralık 2026): `period_type = TRIAL` olan `INITIAL_PURCHASE` satın alma DEĞİLDİR; ödeme satırı
 *   açılmaz, `trial_start` olur (yalnız Plus aylık; başka üründe yok sayılır). `period_type` belgeye göre TRIAL, INTRO,
 *   NORMAL, PROMOTIONAL ya da PREPAID; deneme döneminin başka bir satın alma türünde gelmesi beklenmez, gelirse yine ödeme
 *   açılmaz. Denemeden ücretliye geçiş `RENEWAL` (`is_trial_conversion: true`) olarak gelir: bugünkü satın alma yolu.
 * - `CANCELLATION` ve `cancel_reason = CUSTOMER_SUPPORT` (mağazanın iadesi) ya da `REFUND` → iade.
 * - Öbür `CANCELLATION` (öğrenci yenilemeyi kapattı) → dönem sonunda biter işareti; `UNCANCELLATION` geri alır.
 * - `EXPIRATION` → dönem sonu mağazanın bitiş anına çekilir (erken bittiyse).
 * - `BILLING_ISSUE` → yalnız kayda geçer (mağaza ek süre tanır, yenileme gelirse `RENEWAL`).
 * - `TEST`, `PRODUCT_CHANGE`, `TRANSFER`, `SUBSCRIPTION_EXTENDED` ve tanınmayanlar → yok sayılır (200).
 */

export type RevenueCatEvent = {
  id: string;
  type: string;
  app_user_id: string | null;
  original_app_user_id: string | null;
  aliases: string[];
  product_id: string | null;
  transaction_id: string | null;
  original_transaction_id: string | null;
  expiration_at_ms: number | null;
  event_timestamp_ms?: number | null;
  environment: string | null;
  store: string | null;
  cancel_reason: string | null;
  /** TRIAL, INTRO, NORMAL, PROMOTIONAL, PREPAID (büyük harf); yoksa null. */
  period_type: string | null;
  /** Yalnız `RENEWAL`: önceki dönem ücretsiz denemeydi. */
  is_trial_conversion: boolean;
  /** Ödenen tutar, satın alınan para biriminde (M1: komisyon sonrası net tutar bundan hesaplanır). */
  price_in_purchased_currency?: number | null;
  currency?: string | null;
  /** Mağaza komisyonu ve vergi payı, 0 ile 1 arası oran. */
  commission_percentage?: number | null;
  tax_percentage?: number | null;
};

export type StoreProductKind = StorePurchaseKind;

export type StoreEventPlan =
  | { kind: "ignore"; reason: string }
  | {
      kind: "purchase";
      userId: string;
      slug: string;
      productKind: StoreProductKind;
      orderId: string;
      /** Ücretsiz denemeden ücretli döneme geçiş (kokpit sayımı için). */
      trialConversion?: boolean;
    }
  | { kind: "trial_start"; userId: string; slug: string; orderId: string; expiresAt: string; days: number }
  | { kind: "refund"; userId: string; orderId: string }
  | { kind: "cancel" | "uncancel"; userId: string; slug: string }
  | { kind: "expire"; userId: string; slug: string; expiresAt: string }
  | { kind: "billing_issue"; userId: string; slug: string };

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PURCHASE_TYPES = new Set(["INITIAL_PURCHASE", "RENEWAL", "NON_RENEWING_PURCHASE"]);

/** RevenueCat panelinde "Authorization header" olarak girilen değer; `Bearer` önekiyle de kabul edilir. */
export function revenueCatAuthorized(header: string | null | undefined, secret: string | null | undefined): boolean {
  const expected = secret?.trim();
  const given = header?.trim().replace(/^Bearer\s+/i, "");
  if (!expected || !given) return false;
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

function text(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function finite(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

/**
 * Komisyon ve vergi sonrası elimize geçen tutar, kuruş (M1, 17 Aralık 2026). Yalnız bildirim TL tutarını ve iki oranı
 * birlikte taşıyorsa hesaplanır; biri eksikse ya da para birimi TL değilse null (tahmin yazılmaz; liste fiyatı
 * `amount_try` sütununda durur).
 */
export function storeNetKurus(event: Pick<RevenueCatEvent, "price_in_purchased_currency" | "currency" | "commission_percentage" | "tax_percentage">): number | null {
  const { price_in_purchased_currency: price, commission_percentage: commission, tax_percentage: tax } = event;
  if (event.currency?.toUpperCase() !== "TRY" || price == null || commission == null || tax == null) return null;
  if (price < 0 || commission < 0 || tax < 0 || commission + tax >= 1) return null;
  return Math.round(price * (1 - commission - tax) * 100);
}

export function parseRevenueCatBody(body: unknown): RevenueCatEvent | null {
  if (!body || typeof body !== "object") return null;
  const raw = (body as { event?: unknown }).event;
  if (!raw || typeof raw !== "object") return null;
  const event = raw as Record<string, unknown>;
  const id = text(event.id);
  const type = text(event.type)?.toUpperCase() ?? null;
  if (!id || !type) return null;
  const expiration = typeof event.expiration_at_ms === "number" && Number.isFinite(event.expiration_at_ms) ? event.expiration_at_ms : null;
  return {
    id,
    type,
    app_user_id: text(event.app_user_id),
    original_app_user_id: text(event.original_app_user_id),
    aliases: Array.isArray(event.aliases) ? event.aliases.filter((alias): alias is string => typeof alias === "string") : [],
    product_id: text(event.product_id),
    transaction_id: text(event.transaction_id),
    original_transaction_id: text(event.original_transaction_id),
    expiration_at_ms: expiration,
    event_timestamp_ms: finite(event.event_timestamp_ms),
    environment: text(event.environment),
    store: text(event.store),
    cancel_reason: text(event.cancel_reason)?.toUpperCase() ?? null,
    period_type: text(event.period_type)?.toUpperCase() ?? null,
    is_trial_conversion: event.is_trial_conversion === true,
    price_in_purchased_currency: finite(event.price_in_purchased_currency),
    currency: text(event.currency),
    commission_percentage: finite(event.commission_percentage),
    tax_percentage: finite(event.tax_percentage),
  };
}

/**
 * Uygulama RevenueCat'i Supabase kullanıcı kimliğiyle kurar (`native-purchases.ts`). Giriş yapılmadan alınmış
 * (anonim) satın alma hesaba bağlanamaz; yok sayılır ve "Satın Alımları Geri Yükle" girişten sonra bağlar.
 */
export function storeUserId(event: RevenueCatEvent): string | null {
  const candidates = [event.app_user_id, event.original_app_user_id, ...event.aliases];
  return candidates.find((value): value is string => typeof value === "string" && UUID_RE.test(value)) ?? null;
}

/** Google Play abonelik kimliği `plus_monthly:aylik` gibi temel plan ekiyle gelir; ek atılır. */
export function storeProductFor(productId: string | null | undefined, eventType?: unknown): { slug: string; kind: StoreProductKind } | null {
  const id = productId?.split(":")[0]?.trim();
  if (!id) return null;
  const subscription = STORE_PRODUCTS.find((product) => product.productId === id);
  // Aynı kimlikle gelen eski abonelik bildirimlerini ve iadelerini koru.
  if (subscription) return {
    slug: subscription.slug,
    kind: isGoPassReceipt({ product_id: productId, type: eventType }) ? "pass" : "subscription",
  };
  const consumable = STORE_CONSUMABLES.find((product) => product.productId === id);
  if (consumable) return { slug: consumable.slug, kind: "consumable" };
  return null;
}

/** Sipariş numarası: `RC` + işlemin harf ve rakamları (Google'ın `GPA.1234-...` kimliği de tek biçime iner). */
export function storeOrderId(transactionId: string | null | undefined): string | null {
  const compact = transactionId?.replace(/[^0-9A-Za-z]/g, "").slice(0, 60);
  return compact ? `RC${compact}` : null;
}

/** `payment_webhook_events.payload_hash`: aynı bildirim ikinci kez işlenmez. */
export function storePayloadHash(eventId: string): string {
  return createHash("sha256").update(`revenuecat:${eventId}`).digest("hex");
}

export function planRevenueCatEvent(event: RevenueCatEvent, now: number = Date.now()): StoreEventPlan {
  if (event.type === "TEST") return { kind: "ignore", reason: "test" };
  const product = storeProductFor(event.product_id, event.type);
  const userId = storeUserId(event);

  if (PURCHASE_TYPES.has(event.type)) {
    if (!product) return { kind: "ignore", reason: "unknown_product" };
    if (!userId) return { kind: "ignore", reason: "anonymous_user" };
    const orderId = storeOrderId(event.transaction_id ?? event.id);
    if (!orderId) return { kind: "ignore", reason: "missing_transaction" };
    if (event.period_type === "TRIAL") {
      // Ücretsiz deneme hiçbir zaman ödeme satırı açmaz (tam fiyatlı satır + 600 Paket Kredisi yazılıyordu).
      if (event.type !== "INITIAL_PURCHASE") return { kind: "ignore", reason: "trial_unexpected_type" };
      if (product.kind !== "subscription" || product.slug !== STORE_TRIAL_PLAN_SLUG) return { kind: "ignore", reason: "trial_unsupported_product" };
      const fallback = now + STORE_TRIAL_DAYS * 86_400_000;
      const end = event.expiration_at_ms && event.expiration_at_ms > now ? event.expiration_at_ms : fallback;
      return { kind: "trial_start", userId, slug: product.slug, orderId, expiresAt: new Date(end).toISOString(), days: STORE_TRIAL_DAYS };
    }
    return {
      kind: "purchase",
      userId,
      slug: product.slug,
      productKind: product.kind,
      orderId,
      ...(event.is_trial_conversion ? { trialConversion: true } : {}),
    };
  }

  const refund = event.type === "REFUND" || (event.type === "CANCELLATION" && event.cancel_reason === "CUSTOMER_SUPPORT");
  if (refund) {
    if (!userId) return { kind: "ignore", reason: "anonymous_user" };
    const orderId = storeOrderId(event.transaction_id);
    if (!orderId) return { kind: "ignore", reason: "missing_transaction" };
    return { kind: "refund", userId, orderId };
  }

  if (!product || product.kind !== "subscription") return { kind: "ignore", reason: product ? "not_subscription" : "unknown_product" };
  if (!userId) return { kind: "ignore", reason: "anonymous_user" };

  if (event.type === "CANCELLATION") return { kind: "cancel", userId, slug: product.slug };
  if (event.type === "UNCANCELLATION") return { kind: "uncancel", userId, slug: product.slug };
  if (event.type === "BILLING_ISSUE") return { kind: "billing_issue", userId, slug: product.slug };
  if (event.type === "EXPIRATION") {
    const at = event.expiration_at_ms && event.expiration_at_ms <= now ? event.expiration_at_ms : now;
    return { kind: "expire", userId, slug: product.slug, expiresAt: new Date(at).toISOString() };
  }
  return { kind: "ignore", reason: "unhandled_type" };
}
