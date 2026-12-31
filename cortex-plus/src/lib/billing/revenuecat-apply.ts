import type { SupabaseClient } from "@supabase/supabase-js";
import { matchesStoreReceipt, trialReceipt } from "@/lib/billing/store-receipt";
import { auditLog } from "@/lib/audit";
import { storeKindOf, STORE_RENEWAL_GRACE_MS } from "@/lib/billing/store-subscription";
import { storeOrderId, storeProductFor, storePayloadHash, type RevenueCatEvent, type StoreEventPlan, storeNetKurus } from "@/lib/billing/revenuecat-webhook";
import { planCredits, storeTrialCredits, TOPUP_PACKS } from "@/lib/credits/config";
import { awardReferralPayment, resumeReferralOrder, revertReferralPayment } from "@/lib/credits/referral-v2";

/**
 * RevenueCat olayını veritabanına yazar (4 Aralık 2026). Kural ve gerekçe: `revenuecat-webhook.ts`.
 *
 * - `retry`: geçici hata (veritabanı); uç 500 döner, RevenueCat bildirimi yeniden gönderir. Her adım tekrar güvenli:
 *   ödeme satırı sipariş numarasıyla bir kez açılır, `finalize_paytr_payment` aynı bildirimi ikinci kez işlemez,
 *   `apply_payment_refund` aynı iade kimliğini ikinci kez uygulamaz.
 * - `ignored`: işlenecek bir şey yok (bilinmeyen kullanıcı ya da ürün, eşleşmeyen ödeme); uç 200 döner ki bildirim
 *   sonsuza kadar yeniden gelmesin. Sebep günlüğe yazılır.
 */

export type ApplyOutcome = { status: "processed" | "ignored" | "retry"; detail: string; userId?: string };

type FinalizeResult = { result?: string; payment_id?: string; payer_id?: string; beneficiary_id?: string };
type RefundResult = { ok?: boolean; error?: string; noop?: boolean; period_guard?: boolean; skip_subscription?: boolean };
type TrialResult = { ok?: boolean; reason?: string; already_processed?: boolean; credited?: boolean; subscription?: string };

/** İşlev ya da tablo henüz yok (göç uygulanmadı): RevenueCat bildirimi sonra yeniden gönderir. */
function missingObject(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  return error.code === "PGRST202" || error.code === "42883" || error.code === "42P01" || /does not exist|could not find/i.test(error.message ?? "");
}

/**
 * Kokpit sayımı (deneme başlatan / ücretliye geçen / iptal eden): denemenin satırına işaret. Asıl iş (plan, kredi) bundan
 * bağımsız; bu yazım düşerse olay yine işlenmiş sayılır, yalnız günlüğe iner.
 */
async function markTrial(
  service: SupabaseClient,
  userId: string,
  originalTransactionId: string | null,
  patch: { converted_at?: string; cancelled_at?: string | null },
  orderId?: string,
): Promise<void> {
  if (!originalTransactionId) return;
  try {
    // Yalnız ücretliye geçmemiş deneme: geçişin ilk anı korunur, ücretli dönemdeki iptal deneme iptali sayılmaz.
    const update = service
      .from("store_trials")
      .update(patch)
      .eq("user_id", userId)
      .eq("original_transaction_id", originalTransactionId)
      .is("converted_at", null);
    if (orderId) update.eq("order_id", orderId);
    const { error } = await update;
    if (error && !missingObject(error)) console.error("store_trial_mark_failed", { message: error.message });
  } catch (err) {
    console.error("store_trial_mark_failed", { message: err instanceof Error ? err.message : String(err) });
  }
}

/** Bildirimin saklanan kopyası: kimlik ve ürün; kişisel alan (abone öznitelikleri) saklanmaz. */
export function storedEventPayload(event: RevenueCatEvent): Record<string, unknown> {
  return {
    provider: "revenuecat",
    event_id: event.id,
    type: event.type,
    product_id: event.product_id,
    transaction_id: event.transaction_id,
    original_transaction_id: event.original_transaction_id,
    environment: event.environment,
    store: event.store,
  };
}

async function planIdFor(service: SupabaseClient, slug: string): Promise<{ id: string; price: number } | null | "error"> {
  const { data, error } = await service.from("plans").select("id, price_try").eq("slug", slug).maybeSingle();
  if (error) return "error";
  const row = data as { id?: string; price_try?: number } | null;
  if (!row?.id || typeof row.price_try !== "number") return null;
  return { id: row.id, price: row.price_try };
}

async function note(service: SupabaseClient, action: string, userId: string, event: RevenueCatEvent, extra: Record<string, unknown> = {}) {
  try {
    await auditLog(service, {
      actorId: userId,
      action,
      entityType: "payment",
      entityId: event.transaction_id ?? event.id,
      metadata: { ...storedEventPayload(event), ...extra },
    });
  } catch (err) {
    console.error("revenuecat_audit_failed", { action, message: err instanceof Error ? err.message : String(err) });
  }
}

type StoreOrder = {
  id: string;
  plan_id: string;
  user_id: string;
  beneficiary_user_id: string | null;
  status: string;
  amount_try: number;
  created_at?: string;
};

type Period = { id: string; current_period_end: string; current_period_start: string | null; updated_at: string; trial_until: string | null };

function sameTime(a: unknown, b: string) {
  return typeof a === "string" && Date.parse(a) === Date.parse(b);
}

/** RC sipariş kodunda noktalama yok. Özellikle iade öncesi özgün işlem, mağaza ve ürün de eşleşmeli. */
async function storeSale(service: SupabaseClient, event: RevenueCatEvent, userId: string, orderId: string, purchase = false): Promise<
  ApplyOutcome | { payment: StoreOrder; receipt: Record<string, unknown>; product: NonNullable<ReturnType<typeof storeProductFor>> }
> {
  const { data, error } = await service.from("payments")
    .select("id, user_id, beneficiary_user_id, plan_id, amount_try, status, created_at")
    .eq("merchant_oid", orderId).maybeSingle();
  if (error) return { status: "retry", detail: "payment_read_failed" };
  const payment = data as StoreOrder | null;
  if (!payment?.id) {
    // Henüz ödeme satırı açılmamış yeni bir satışın iadesini kalıcı olarak onaylama.
    // Ücretsiz deneme ve bilinmeyen ürün için böyle bir ödeme beklenmez.
    const age = event.event_timestamp_ms ? Date.now() - event.event_timestamp_ms : Infinity;
    const waiting = event.period_type !== "TRIAL" && storeProductFor(event.product_id) &&
      storeKindOf(event.store) !== "unknown" && age >= 0 && age < STORE_RENEWAL_GRACE_MS;
    return { status: waiting ? "retry" : "ignored", detail: "payment_missing" };
  }
  if (payment.user_id !== userId || (payment.beneficiary_user_id ?? payment.user_id) !== userId) {
    return { status: "ignored", detail: "user_mismatch" };
  }
  const pending = payment.status === "pending";
  if (pending && !purchase) return { status: "retry", detail: "payment_pending" };
  if (!pending && payment.status !== "paid" && payment.status !== "refunded") return { status: "ignored", detail: "payment_unpaid" };

  const { data: receipt, error: receiptError } = await service.from("payment_webhook_events")
    .select("raw_payload, processed_at, payload_hash").eq("merchant_oid", orderId).eq("status", "success").maybeSingle();
  if (receiptError) return { status: "retry", detail: "receipt_read_failed" };
  // #941 ödeme ve fişi ayrı isteklerle yazıyordu. Araya giren bildirim
  // özgün fişin yerini tutamaz (sipariş kodu noktalama işaretlerini kaybeder).
  if (purchase && pending && !receipt) {
    const age = Date.now() - Date.parse(payment.created_at ?? "");
    if (age >= 0 && age < STORE_RENEWAL_GRACE_MS) {
      return { status: "retry", detail: "original_receipt_pending" };
    }
    return { status: "ignored", detail: "original_receipt_missing" };
  }
  const raw = receipt?.raw_payload;
  const product = storeProductFor(typeof raw?.product_id === "string" ? raw.product_id : null, raw?.type);
  if (!receipt || (!pending && !receipt.processed_at) || !product ||
      !matchesStoreReceipt(raw, { productId: event.product_id, transactionId: event.transaction_id,
        store: event.store, environment: event.environment }) ||
      (purchase && (raw.type !== event.type || raw.original_transaction_id !== event.original_transaction_id ||
        typeof raw.event_id !== "string" || receipt.payload_hash !== storePayloadHash(raw.event_id))) ||
      (raw.original_transaction_id && event.original_transaction_id && raw.original_transaction_id !== event.original_transaction_id)) {
    return { status: "ignored", detail: "store_order_mismatch" };
  }
  // Sipariş ve fiş ayrı okunurken eşzamanlı bir bildirim teslimi bitirmiş olabilir.
  if (pending && receipt.processed_at) return { status: "retry", detail: "delivery_changed" };
  if (pending && raw.event_id !== event.id) {
    return { status: "ignored", detail: "pending_receipt_mismatch" };
  }
  return { payment, product, receipt: raw };
}

type Purchase = Extract<StoreEventPlan, { kind: "purchase" }>;

async function purchaseReview(service: SupabaseClient, event: RevenueCatEvent, plan: Purchase, reason: string): Promise<ApplyOutcome> {
  // Belirsiz eski bir siparişi yeniden onaylamadan önce inceleme kaydını kalıcılaştır.
  const { error } = await service.from("audit_logs").insert({
    actor_id: plan.userId, action: "payment.store_purchase_review", entity_type: "payment", entity_id: plan.orderId,
    metadata: { ...storedEventPayload(event), reason },
  });
  return error ? { status: "retry", detail: "purchase_review_failed" } : { status: "ignored", detail: "purchase_review" };
}

/** Tekrar gönderilen siparişin hesabını ve fişini doğrula. SQL'in already_processed yanıtı tek başına teslim kanıtı değildir. */
async function existingPurchase(service: SupabaseClient, event: RevenueCatEvent, plan: Purchase, target: { id: string; price: number }): Promise<
  ApplyOutcome | { pendingId: string; receipt: Record<string, unknown> }
> {
  const sale = await storeSale(service, event, plan.userId, plan.orderId, true);
  if ("status" in sale) {
    // Sağlayıcı tekrar göndermese de belirsiz eski sipariş izlenebilsin.
    // İnceleme kaydı fiş değildir ve teslim için kullanılamaz.
    if (sale.detail === "original_receipt_pending") {
      const review = await purchaseReview(service, event, plan, sale.detail);
      return review.status === "retry" ? review : sale;
    }
    return sale.status === "retry" ? sale : purchaseReview(service, event, plan, sale.detail);
  }
  const { payment } = sale;
  if (payment.plan_id !== target.id || payment.beneficiary_user_id !== plan.userId || sale.product.slug !== plan.slug) {
    return purchaseReview(service, event, plan, "plan_or_beneficiary_mismatch");
  }
  if (payment.status === "pending") {
    // Eski fiyatla bugünkü listeyi uzlaştıramıyorsak tutar uydurma.
    // Tamamlanmış teslimler güncel tarifeye göre yeniden değerlendirilmez.
    if (!Number.isSafeInteger(payment.amount_try) || payment.amount_try <= 0 || payment.amount_try !== target.price) {
      return purchaseReview(service, event, plan, "pending_amount_mismatch");
    }
    return { pendingId: payment.id, receipt: sale.receipt };
  }
  if (payment.status === "refunded") return { status: "processed", detail: "already_refunded", userId: plan.userId };
  const { data, error } = await service.from("credit_ledger").select("amount, metadata")
    .eq("user_id", plan.userId).eq("idempotency_key", `paytr:${plan.orderId}`)
    .eq("entry_type", plan.productKind !== "consumable" ? "period_grant" : "topup_grant").maybeSingle();
  if (error) return { status: "retry", detail: "grant_read_failed" };
  const meta = data?.metadata;
  const expected = plan.productKind !== "consumable" ? planCredits(plan.slug) : TOPUP_PACKS.find(p => p.slug === plan.slug)?.credits;
  if (!expected || data?.amount !== expected || meta?.payment_id !== payment.id || meta.merchant_oid !== plan.orderId ||
      meta.beneficiary !== plan.userId || meta.plan !== plan.slug) {
    return purchaseReview(service, event, plan, "grant_mismatch");
  }
  if (plan.productKind === "subscription" && event.environment === "PRODUCTION") {
    await resumeReferralOrder(service, plan.orderId);
  }
  return { status: "processed", detail: "already_processed", userId: plan.userId };
}

async function activePeriod(service: SupabaseClient, userId: string, planId: string) {
  const { data, error } = await service.from("subscriptions")
    .select("id, current_period_end, current_period_start, updated_at, trial_until")
    .eq("user_id", userId).eq("plan_id", planId).eq("status", "active").maybeSingle();
  if (error) return "error";
  return data?.id && data.current_period_end ? data as Period : null;
}

/**
 * Aynı planı yenileyen hesapta abonelik satırı ve başlangıç tarihi değişmeyebilir. Hak defterindeki
 * son dönem kaydının siparişini ve bitiş anını birlikte kullan. Web ve hediye hakları da bu sorguya girer.
 */
async function ownsPeriod(
  service: SupabaseClient, period: Period, payment: StoreOrder, orderId: string, slug: string,
): Promise<boolean | "error"> {
  const { data, error } = await service.from("credit_ledger").select("idempotency_key, metadata")
    .eq("user_id", payment.user_id).eq("entry_type", "period_grant")
    .order("created_at", { ascending: false }).limit(1).maybeSingle();
  if (error) return "error";
  const meta = data?.metadata;
  return data?.idempotency_key === `paytr:${orderId}` && meta?.merchant_oid === orderId &&
    meta.payment_id === payment.id && meta.plan === slug && sameTime(meta.expires_at, period.current_period_end);
}

/** Denemenin ilk bildirimi, yenileme kapatma ve tekrar gönderim için de tek kanıttır. */
async function verifyTrial(
  service: SupabaseClient, event: RevenueCatEvent, userId: string, order: string, slug: string, currentEnd?: string,
): Promise<ApplyOutcome | null> {
  const query = service.from("store_trials").select("original_transaction_id, started_at, ends_at")
    .eq("order_id", order).eq("user_id", userId).eq("plan_slug", slug).eq("subscription_applied", true);
  if (currentEnd) query.is("converted_at", null).eq("ends_at", currentEnd);
  const { data, error } = await query.maybeSingle();
  if (error) return { status: "retry", detail: "trial_read_failed" };
  if (!data || data.original_transaction_id !== event.original_transaction_id) {
    return { status: "ignored", detail: "trial_mismatch" };
  }
  const proof = await trialReceipt(service, {
    userId, order, slug, endsAt: data.ends_at, originalId: data.original_transaction_id,
    transactionId: event.transaction_id, productId: event.product_id, store: event.store, environment: event.environment,
  });
  if (proof === "match") return null;
  if (proof === "mismatch") return { status: "ignored", detail: "trial_receipt_mismatch" };
  // Belge ilk işlemden sonra kaydedilir. Gecikmede aynı bildirimi bekle, geçmişte hiç
  // yazılmamış belgeyi daha sonra gelen bir olayın mağaza bilgileriyle tamamlama.
  if (proof === "missing" && Date.now() - Date.parse(data.started_at) >= STORE_RENEWAL_GRACE_MS) {
    await note(service, "subscription.store_trial_review", userId, event, { order, reason: "receipt_missing" });
    return { status: "ignored", detail: "trial_receipt_review" };
  }
  return { status: "retry", detail: "trial_receipt_pending" };
}

export async function applyRevenueCatEvent(
  service: SupabaseClient,
  event: RevenueCatEvent,
  plan: StoreEventPlan,
): Promise<ApplyOutcome> {
  if (plan.kind === "ignore") return { status: "ignored", detail: plan.reason };

  if (plan.kind === "trial_start") {
    if (!event.transaction_id || storeOrderId(event.transaction_id) !== plan.orderId) {
      return { status: "ignored", detail: "missing_transaction" };
    }
    // Ücretsiz deneme: ödeme satırı AÇILMAZ; plan deneme olarak açılır, deneme kredisi hesap başına bir kez (SQL).
    const { data, error } = await service.rpc("start_store_trial", {
      p_user_id: plan.userId,
      p_order_id: plan.orderId,
      p_original_transaction_id: event.original_transaction_id,
      p_plan_slug: plan.slug,
      p_ends_at: plan.expiresAt,
      p_credits: storeTrialCredits(plan.days),
      p_days: plan.days,
    });
    if (error) return { status: "retry", detail: missingObject(error) ? "trial_function_missing" : "trial_failed" };
    const result = (data ?? {}) as TrialResult;
    if (result.ok === false) return { status: "ignored", detail: result.reason ?? "trial_rejected" };
    if (result.ok !== true) return { status: "retry", detail: "trial_unconfirmed" };
    if (result.already_processed) {
      const rejection = await verifyTrial(service, event, plan.userId, plan.orderId, plan.slug);
      return rejection ?? { status: "processed", detail: "already_processed", userId: plan.userId };
    }
    // Bu kayıt denemenin mağaza ve ortam bilgisini saklar. Yazım hatasını görünür tut.
    const { error: receiptError } = await service.from("audit_logs").insert({
      actor_id: plan.userId, action: "subscription.store_trial_started", entity_type: "payment", entity_id: event.transaction_id,
      metadata: { ...storedEventPayload(event), slug: plan.slug, order: plan.orderId, ends_at: plan.expiresAt,
        credited: result.credited === true, subscription: result.subscription ?? null },
    });
    if (receiptError) return { status: "retry", detail: "trial_receipt_write_failed" };
    return { status: "processed", detail: "trial_started", userId: plan.userId };
  }

  if (plan.kind === "purchase") {
    if (!event.transaction_id || storeOrderId(event.transaction_id) !== plan.orderId) {
      return purchaseReview(service, event, plan, "missing_transaction");
    }
    const target = await planIdFor(service, plan.slug);
    if (target === "error") return { status: "retry", detail: "plan_read_failed" };
    if (!target) return { status: "ignored", detail: "plan_missing" };
    if (!Number.isSafeInteger(target.price) || target.price <= 0) return purchaseReview(service, event, plan, "invalid_plan_amount");

    const payloadHash = storePayloadHash(event.id);
    let raw = storedEventPayload(event);
    // Tek veritabanı işlemi. Yanıt kesilirse ya ikisi de yoktur ya da özgün
    // mağaza fişiyle birlikte doğrulanabilir bir sipariş vardır.
    const { data: reservation, error: insertError } = await service.rpc("reserve_store_purchase", {
      p_user_id: plan.userId, p_plan_id: target.id, p_merchant_oid: plan.orderId,
      p_payload_hash: payloadHash, p_raw_payload: raw,
    });
    if (insertError) {
      if (insertError.code === "23503") return { status: "ignored", detail: "unknown_user" };
      if (insertError.code === "23505") return purchaseReview(service, event, plan, "event_id_conflict");
      return { status: "retry", detail: "payment_insert_failed" };
    }
    let paymentId: string;
    if (reservation?.result === "reserved" && typeof reservation.id === "string" && reservation.id) {
      paymentId = reservation.id;
    } else if (reservation?.result === "existing") {
      const existing = await existingPurchase(service, event, plan, target);
      if ("status" in existing) return existing;
      paymentId = existing.pendingId;
      raw = existing.receipt;
    } else {
      return { status: "retry", detail: "reservation_unconfirmed" };
    }
    // M1: komisyon ve vergi sonrası net tutar (bildirim taşıyorsa). Sütun yoksa (göç uygulanmadı) ya da yazım düşerse
    // satın alma durmaz; yalnız gelir raporu liste fiyatıyla kalır.
    const net = storeNetKurus(event);
    if (net !== null) {
      const { error: netError } = await service.from("payments").update({ net_amount_try: net })
        .eq("id", paymentId).eq("merchant_oid", plan.orderId).eq("user_id", plan.userId)
        .eq("beneficiary_user_id", plan.userId).eq("plan_id", target.id).eq("status", "pending").is("net_amount_try", null);
      if (netError && !missingObject(netError)) console.error("revenuecat_net_amount_failed", { code: netError.code });
    }

    const { data, error } = await service.rpc("finalize_paytr_payment", {
      p_merchant_oid: plan.orderId,
      p_payload_hash: payloadHash,
      p_status: "success",
      p_raw_payload: raw,
    });
    if (error) return { status: "retry", detail: "finalize_failed" };
    const result = (data ?? {}) as FinalizeResult;
    if (result.result === "already_processed" || result.result === "already_paid") {
      const existing = await existingPurchase(service, event, plan, target);
      if ("status" in existing) return existing;
      return purchaseReview(service, event, plan, "delivery_unconfirmed");
    }
    if (result.result !== "completed") return { status: "retry", detail: "finalize_unconfirmed" };
    if (result.payment_id !== paymentId || result.payer_id !== plan.userId || result.beneficiary_id !== plan.userId) {
      return purchaseReview(service, event, plan, "delivery_mismatch");
    }
    await note(service, "payment.store_completed", plan.userId, event, { slug: plan.slug, order: plan.orderId });
    // K3 (bayrak referral_v2): mağaza test (SANDBOX) satın alması davet ödülü vermez.
    await awardReferralPayment(service, {
      inviteeId: plan.userId,
      orderId: plan.orderId,
      payerId: plan.userId,
      testPayment: String(event.environment ?? "").toUpperCase() === "SANDBOX",
    });
    if (plan.trialConversion) await markTrial(service, plan.userId, event.original_transaction_id, { converted_at: new Date().toISOString() });
    return { status: "processed", detail: result.result, userId: plan.userId };
  }

  if (plan.kind === "refund") {
    const sale = await storeSale(service, event, plan.userId, plan.orderId);
    if ("status" in sale) return sale;
    const { payment, product } = sale;
    if (payment.status === "refunded") return { status: "processed", detail: "already_applied", userId: plan.userId };
    const target = await planIdFor(service, product.slug);
    if (target === "error") return { status: "retry", detail: "plan_read_failed" };
    if (!target || target.id !== payment.plan_id) return { status: "ignored", detail: "plan_mismatch" };
    if (product.kind !== "consumable") {
      // Okuma ile iade arasında yeni bir dönem başlayabilir. Yalnız dönem sahipliğini kilit altında
      // sınayan SQL, eski iadeyi güncel paketten düşmeden kaydedebilir. Boş çağrı ödeme içermez.
      const { data, error } = await service.rpc("apply_payment_refund", {
        p_payment_id: null, p_refund_kurus: null, p_provider_ref: null, p_source: "schema_probe",
      });
      const probe = data as RefundResult | null;
      if (error || probe?.ok !== false || probe.error !== "missing_args" || probe.period_guard !== true) {
        await note(service, "payment.store_refund_review", plan.userId, event, { order: plan.orderId, reason: "refund_guard_missing" });
        return { status: "retry", detail: "refund_guard_missing" };
      }
    }

    const { data: refundData, error: refundError } = await service.rpc("apply_payment_refund", {
      p_payment_id: payment.id,
      p_refund_kurus: payment.amount_try ?? 0,
      p_provider_ref: `rc:${event.id}`,
      p_source: "revenuecat",
      p_actor_id: null,
      p_note: "Mağaza iadesi (App Store / Google Play)",
    });
    if (refundError) return { status: "retry", detail: "refund_failed" };
    const refund = (refundData ?? {}) as RefundResult;
    if (refund.ok === false && refund.error === "nothing_to_refund") {
      return { status: "processed", detail: "already_applied", userId: plan.userId };
    }
    if (refund.ok !== true) return { status: "retry", detail: refund.error ?? "refund_unconfirmed" };
    await note(service, "payment.store_refunded", plan.userId, event, {
      order: plan.orderId, skip_subscription: refund.skip_subscription === true,
    });
    // K3: bu siparişten verilmiş davet ödülü geri alınır.
    await revertReferralPayment(service, plan.orderId);
    return { status: "processed", detail: refund.noop ? "already_applied" : "refunded", userId: plan.userId };
  }

  const target = await planIdFor(service, plan.slug);
  if (target === "error") return { status: "retry", detail: "plan_read_failed" };
  if (!target) return { status: "ignored", detail: "plan_missing" };

  if (plan.kind === "billing_issue") {
    await note(service, "subscription.store_billing_issue", plan.userId, event);
    return { status: "processed", detail: "noted", userId: plan.userId };
  }

  const orderId = storeOrderId(event.transaction_id);
  if (!orderId) return { status: "ignored", detail: "missing_transaction" };
  const period = await activePeriod(service, plan.userId, target.id);
  if (period === "error") return { status: "retry", detail: "subscription_read_failed" };
  if (!period || (period.current_period_start && event.expiration_at_ms &&
      event.expiration_at_ms <= Date.parse(period.current_period_start))) {
    return { status: "ignored", detail: "period_mismatch" };
  }
  const trial = sameTime(period.trial_until, period.current_period_end);
  if (trial) {
    const rejection = await verifyTrial(service, event, plan.userId, orderId, plan.slug, period.current_period_end);
    if (rejection) return rejection;
  } else {
    const sale = await storeSale(service, event, plan.userId, orderId);
    if ("status" in sale) return sale;
    // İade yukarıda özgün siparişle ele alındı. Tek seferlik Go satışına
    // abonelik iptali, yeniden açma veya erken sona erme uygulanamaz.
    if (sale.product.kind === "pass") return { status: "ignored", detail: "not_subscription" };
    if (sale.payment.status !== "paid" || sale.product.slug !== plan.slug || sale.payment.plan_id !== target.id) {
      return { status: "ignored", detail: "payment_mismatch" };
    }
    const owns = await ownsPeriod(service, period, sale.payment, orderId, plan.slug);
    if (owns === "error") return { status: "retry", detail: "period_read_failed" };
    if (!owns) return { status: "ignored", detail: "period_mismatch" };
  }

  // Okuma ile yazma arasında aynı abonelik yenilendiyse koşullu güncelleme boşa düşer.
  const update = service.from("subscriptions").update({
    ...(plan.kind === "expire" ? { current_period_end: plan.expiresAt } : {}),
    cancel_at_period_end: plan.kind !== "uncancel", updated_at: new Date().toISOString(),
  }).eq("id", period.id).eq("user_id", plan.userId).eq("plan_id", target.id).eq("status", "active")
    .eq("current_period_end", period.current_period_end).eq("updated_at", period.updated_at);
  if (plan.kind === "expire") update.gt("current_period_end", plan.expiresAt);
  const { data: changed, error } = await update.select("id").maybeSingle();
  if (error) return { status: "retry", detail: "subscription_update_failed" };
  if (!changed) return { status: "ignored", detail: "period_unchanged" };

  if (plan.kind === "expire") {
    await note(service, "subscription.store_expired", plan.userId, event);
    return { status: "processed", detail: "expired", userId: plan.userId };
  }
  if (trial) await markTrial(service, plan.userId, event.original_transaction_id, {
    cancelled_at: plan.kind === "cancel" ? new Date().toISOString() : null,
  }, orderId);
  await note(service, plan.kind === "cancel" ? "subscription.store_cancelled" : "subscription.store_uncancelled", plan.userId, event);
  return { status: "processed", detail: plan.kind, userId: plan.userId };
}
