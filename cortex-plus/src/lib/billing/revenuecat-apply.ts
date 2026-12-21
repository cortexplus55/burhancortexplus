import type { SupabaseClient } from "@supabase/supabase-js";
import { auditLog } from "@/lib/audit";
import { storeKindOf, STORE_RENEWAL_GRACE_MS } from "@/lib/billing/store-subscription";
import { storeOrderId, storeProductFor, storePayloadHash, type RevenueCatEvent, type StoreEventPlan, storeNetKurus } from "@/lib/billing/revenuecat-webhook";
import { storeTrialCredits } from "@/lib/credits/config";
import { awardReferralPayment, revertReferralPayment } from "@/lib/credits/referral-v2";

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

type FinalizeResult = { result?: string; payment_id?: string | null };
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

type PaidOrder = {
  id: string;
  plan_id: string;
  user_id: string;
  beneficiary_user_id: string | null;
  status: string;
  amount_try: number;
};

type Period = { id: string; current_period_end: string; current_period_start: string | null; updated_at: string; trial_until: string | null };

function sameTime(a: unknown, b: string) {
  return typeof a === "string" && Date.parse(a) === Date.parse(b);
}

/** RC sipariş kodunda noktalama yok. Özellikle iade öncesi özgün işlem, mağaza ve ürün de eşleşmeli. */
async function storeSale(service: SupabaseClient, event: RevenueCatEvent, userId: string, orderId: string): Promise<
  ApplyOutcome | { payment: PaidOrder; product: NonNullable<ReturnType<typeof storeProductFor>> }
> {
  const { data, error } = await service.from("payments")
    .select("id, user_id, beneficiary_user_id, plan_id, amount_try, status")
    .eq("merchant_oid", orderId).maybeSingle();
  if (error) return { status: "retry", detail: "payment_read_failed" };
  const payment = data as PaidOrder | null;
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
  if (payment.status === "pending") return { status: "retry", detail: "payment_pending" };
  if (payment.status !== "paid" && payment.status !== "refunded") return { status: "ignored", detail: "payment_unpaid" };

  const { data: receipt, error: receiptError } = await service.from("payment_webhook_events")
    .select("raw_payload, processed_at").eq("merchant_oid", orderId).eq("status", "success").maybeSingle();
  if (receiptError) return { status: "retry", detail: "receipt_read_failed" };
  const raw = receipt?.raw_payload;
  const product = storeProductFor(typeof raw?.product_id === "string" ? raw.product_id : null);
  if (!receipt?.processed_at || raw?.provider !== "revenuecat" || !product ||
      raw.transaction_id !== event.transaction_id || raw.store !== event.store || !event.store ||
      raw.environment !== event.environment ||
      (raw.original_transaction_id && event.original_transaction_id && raw.original_transaction_id !== event.original_transaction_id) ||
      (event.product_id && event.product_id !== raw.product_id)) {
    return { status: "ignored", detail: "store_order_mismatch" };
  }
  return { payment, product };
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
  service: SupabaseClient, period: Period, payment: PaidOrder, orderId: string, slug: string,
): Promise<boolean | "error"> {
  const { data, error } = await service.from("credit_ledger").select("idempotency_key, metadata")
    .eq("user_id", payment.user_id).eq("entry_type", "period_grant")
    .order("created_at", { ascending: false }).limit(1).maybeSingle();
  if (error) return "error";
  const meta = data?.metadata;
  return data?.idempotency_key === `paytr:${orderId}` && meta?.merchant_oid === orderId &&
    meta.payment_id === payment.id && meta.plan === slug && sameTime(meta.expires_at, period.current_period_end);
}

export async function applyRevenueCatEvent(
  service: SupabaseClient,
  event: RevenueCatEvent,
  plan: StoreEventPlan,
): Promise<ApplyOutcome> {
  if (plan.kind === "ignore") return { status: "ignored", detail: plan.reason };

  if (plan.kind === "trial_start") {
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
    if (!result.already_processed) {
      await note(service, "subscription.store_trial_started", plan.userId, event, {
        slug: plan.slug,
        order: plan.orderId,
        ends_at: plan.expiresAt,
        credited: result.credited === true,
        subscription: result.subscription ?? null,
      });
    }
    return { status: "processed", detail: result.already_processed ? "already_processed" : "trial_started", userId: plan.userId };
  }

  if (plan.kind === "purchase") {
    const target = await planIdFor(service, plan.slug);
    if (target === "error") return { status: "retry", detail: "plan_read_failed" };
    if (!target) return { status: "ignored", detail: "plan_missing" };

    const { error: insertError } = await service.from("payments").upsert(
      {
        user_id: plan.userId,
        beneficiary_user_id: plan.userId,
        plan_id: target.id,
        merchant_oid: plan.orderId,
        amount_try: target.price,
        status: "pending",
      },
      { onConflict: "merchant_oid", ignoreDuplicates: true },
    );
    if (insertError) {
      // Kullanıcı yok (silinmiş hesap ya da başka ortamın kimliği): yeniden denemek bir şey değiştirmez.
      if (insertError.code === "23503") return { status: "ignored", detail: "unknown_user" };
      return { status: "retry", detail: "payment_insert_failed" };
    }
    // M1: komisyon ve vergi sonrası net tutar (bildirim taşıyorsa). Sütun yoksa (göç uygulanmadı) ya da yazım düşerse
    // satın alma durmaz; yalnız gelir raporu liste fiyatıyla kalır.
    const net = storeNetKurus(event);
    if (net !== null) {
      const { error: netError } = await service.from("payments").update({ net_amount_try: net }).eq("merchant_oid", plan.orderId);
      if (netError && !missingObject(netError)) console.error("revenuecat_net_amount_failed", { code: netError.code });
    }

    const { data, error } = await service.rpc("finalize_paytr_payment", {
      p_merchant_oid: plan.orderId,
      p_payload_hash: storePayloadHash(event.id),
      p_status: "success",
      p_raw_payload: storedEventPayload(event),
    });
    if (error) return { status: "retry", detail: "finalize_failed" };
    const result = (data ?? {}) as FinalizeResult;
    if (result.result === "completed") {
      await note(service, "payment.store_completed", plan.userId, event, { slug: plan.slug, order: plan.orderId });
      // K3 (bayrak referral_v2): mağaza test (SANDBOX) satın alması davet ödülü vermez.
      await awardReferralPayment(service, {
        inviteeId: plan.userId,
        orderId: plan.orderId,
        payerId: plan.userId,
        testPayment: String(event.environment ?? "").toUpperCase() === "SANDBOX",
      });
    }
    if (plan.trialConversion) await markTrial(service, plan.userId, event.original_transaction_id, { converted_at: new Date().toISOString() });
    return { status: "processed", detail: result.result ?? "unknown", userId: plan.userId };
  }

  if (plan.kind === "refund") {
    const sale = await storeSale(service, event, plan.userId, plan.orderId);
    if ("status" in sale) return sale;
    const { payment, product } = sale;
    if (payment.status === "refunded") return { status: "processed", detail: "already_applied", userId: plan.userId };
    const target = await planIdFor(service, product.slug);
    if (target === "error") return { status: "retry", detail: "plan_read_failed" };
    if (!target || target.id !== payment.plan_id) return { status: "ignored", detail: "plan_mismatch" };
    if (product.kind === "subscription") {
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
    // Denemede satış yok. Kodla verilen veya çoktan ücrete geçen denemeye mağaza işareti yazılmaz.
    const { data, error } = await service.from("store_trials")
      .select("order_id, original_transaction_id").eq("order_id", orderId)
      .eq("user_id", plan.userId).eq("plan_slug", plan.slug).eq("subscription_applied", true)
      .is("converted_at", null).eq("ends_at", period.current_period_end).maybeSingle();
    if (error) return { status: "retry", detail: "trial_read_failed" };
    if (!data || (data.original_transaction_id && data.original_transaction_id !== event.original_transaction_id)) {
      return { status: "ignored", detail: "trial_mismatch" };
    }
  } else {
    const sale = await storeSale(service, event, plan.userId, orderId);
    if ("status" in sale) return sale;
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
