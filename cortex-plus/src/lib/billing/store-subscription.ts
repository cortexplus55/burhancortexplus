import { isGoPassReceipt } from "@/lib/billing/store-products";
import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Mağaza aboneliği mi (M1, 17 Aralık 2026)? `subscriptions` tablosunda sağlayıcı sütunu yok; mağaza (RevenueCat)
 * satın alması `payments` tablosunda kendi satırını alır ve sipariş numarası `RC` ile başlar. Bir aboneliğin dönemini
 * EN SON ödenmiş abonelik ödemesi belirler: o ödeme mağazadansa abonelik mağazada yönetilir (yenileme, iptal ve iade
 * mağazada; bitiş bildirimini mağaza olayları yazar). Ek Kredi ödemesi abonelik ödemesi sayılmaz.
 *
 * Yenileme turu bu abonelikleri atlar (web'deki "yenile" hatırlatması ve /pay e-postası mağaza abonesine gitmez);
 * Ayarlar "Aboneliği mağazada yönet" bağlantısını gösterir. Okuma düşerse boş: davranış bugünkü gibi.
 */
export const STORE_ORDER_PREFIX = "RC";
/** Mağaza dönem sonunu geçtikten sonra yenileme bildirimi gecikebilir; bu süre dolmadan abonelik kapatılmaz. */
export const STORE_RENEWAL_GRACE_MS = 24 * 60 * 60 * 1000;

export type StoreKind = "app_store" | "play_store" | "unknown";
export type StoreSubscription = { orderId: string; paidAt: string };

export function isStoreOrder(merchantOid: string | null | undefined): boolean {
  return typeof merchantOid === "string" && /^RC[A-Za-z0-9]+$/.test(merchantOid);
}

/** RevenueCat `store` alanı → mağaza. Tanınmayan değer "unknown" (iki mağazanın bağlantısı birlikte gösterilir). */
export function storeKindOf(store: unknown): StoreKind {
  const value = typeof store === "string" ? store.trim().toUpperCase() : "";
  if (value === "APP_STORE" || value === "MAC_APP_STORE") return "app_store";
  if (value === "PLAY_STORE") return "play_store";
  return "unknown";
}

type PaymentRow = {
  user_id: string | null;
  beneficiary_user_id?: string | null;
  merchant_oid: string | null;
  created_at: string | null;
  plans?: { billing_period?: string | null } | { billing_period?: string | null }[] | null;
};

function isSubscriptionPayment(row: PaymentRow): boolean {
  const plan = Array.isArray(row.plans) ? row.plans[0] : row.plans;
  const period = plan?.billing_period ?? null;
  return period !== null && period !== "one_time";
}

/** Hak sahibi başına en son ödenmiş abonelik ödemesi mağazadansa o kullanıcı mağaza abonesidir (saf). */
export function storeManagedUsers(payments: readonly PaymentRow[]): Map<string, StoreSubscription> {
  const latest = new Map<string, PaymentRow>();
  for (const row of payments) {
    if (!isSubscriptionPayment(row) || !row.created_at) continue;
    const owner = row.beneficiary_user_id ?? row.user_id;
    if (!owner) continue;
    const seen = latest.get(owner);
    if (!seen || Date.parse(row.created_at) > Date.parse(seen.created_at ?? "")) latest.set(owner, row);
  }
  const managed = new Map<string, StoreSubscription>();
  for (const [owner, row] of latest) {
    if (isStoreOrder(row.merchant_oid)) managed.set(owner, { orderId: row.merchant_oid as string, paidAt: row.created_at as string });
  }
  return managed;
}

const CHUNK = 150;

export async function loadStoreManagedUsers(service: SupabaseClient, userIds: readonly string[]): Promise<Map<string, StoreSubscription>> {
  const ids = [...new Set(userIds)].filter(Boolean);
  if (!ids.length) return new Map();
  const rows: PaymentRow[] = [];
  try {
    for (let index = 0; index < ids.length; index += CHUNK) {
      const slice = ids.slice(index, index + CHUNK);
      for (const column of ["beneficiary_user_id", "user_id"] as const) {
        const { data, error } = await service
          .from("payments")
          .select("user_id, beneficiary_user_id, merchant_oid, created_at, plans(billing_period)")
          .in("status", ["paid", "refunded"])
          .in(column, slice)
          .order("created_at", { ascending: false })
          .limit(2000);
        if (error) return new Map();
        rows.push(...((data ?? []) as PaymentRow[]));
      }
    }
  } catch {
    return new Map();
  }
  return storeManagedUsers(rows);
}

/** Tek kullanıcı: mağaza aboneliği varsa hangi mağaza (bildirimin saklanan kopyasından). */
export async function loadStoreSubscriptionFor(service: SupabaseClient, userId: string): Promise<{ store: StoreKind } | null> {
  const managed = (await loadStoreManagedUsers(service, [userId])).get(userId);
  if (!managed) return null;
  try {
    const { data } = await service
      .from("payment_webhook_events")
      .select("raw_payload")
      .eq("merchant_oid", managed.orderId)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    const payload = (data as { raw_payload?: { store?: unknown } } | null)?.raw_payload;
    if (isGoPassReceipt(payload)) return null;
    return { store: storeKindOf(payload?.store) };
  } catch {
    return { store: "unknown" };
  }
}
