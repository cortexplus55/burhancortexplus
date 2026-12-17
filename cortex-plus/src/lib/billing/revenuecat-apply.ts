import type { SupabaseClient } from "@supabase/supabase-js";
import { auditLog } from "@/lib/audit";
import { storePayloadHash, type RevenueCatEvent, type StoreEventPlan, storeNetKurus } from "@/lib/billing/revenuecat-webhook";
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
type RefundResult = { ok?: boolean; error?: string; noop?: boolean };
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
  originalTransactionId: string | null,
  patch: { converted_at?: string; cancelled_at?: string | null },
): Promise<void> {
  if (!originalTransactionId) return;
  try {
    // Yalnız ücretliye geçmemiş deneme: geçişin ilk anı korunur, ücretli dönemdeki iptal deneme iptali sayılmaz.
    const { error } = await service
      .from("store_trials")
      .update(patch)
      .eq("original_transaction_id", originalTransactionId)
      .is("converted_at", null);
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
    if (plan.trialConversion) await markTrial(service, event.original_transaction_id, { converted_at: new Date().toISOString() });
    return { status: "processed", detail: result.result ?? "unknown", userId: plan.userId };
  }

  if (plan.kind === "refund") {
    const { data, error } = await service
      .from("payments")
      .select("id, user_id, amount_try")
      .eq("merchant_oid", plan.orderId)
      .maybeSingle();
    if (error) return { status: "retry", detail: "payment_read_failed" };
    const payment = data as { id?: string; user_id?: string; amount_try?: number } | null;
    if (!payment?.id) return { status: "ignored", detail: "payment_missing" };
    if (payment.user_id !== plan.userId) return { status: "ignored", detail: "user_mismatch" };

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
    if (refund.ok === false && refund.error !== "nothing_to_refund") return { status: "ignored", detail: refund.error ?? "refund_rejected" };
    await note(service, "payment.store_refunded", plan.userId, event, { order: plan.orderId });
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

  if (plan.kind === "cancel" || plan.kind === "uncancel") {
    const { error } = await service
      .from("subscriptions")
      .update({ cancel_at_period_end: plan.kind === "cancel", updated_at: new Date().toISOString() })
      .eq("user_id", plan.userId)
      .eq("plan_id", target.id)
      .eq("status", "active");
    if (error) return { status: "retry", detail: "subscription_update_failed" };
    // Denemede iptal (ücretliye geçmemiş deneme): kokpit sayımı. Geri alınırsa işaret de kalkar.
    await markTrial(service, event.original_transaction_id, { cancelled_at: plan.kind === "cancel" ? new Date().toISOString() : null });
    await note(service, plan.kind === "cancel" ? "subscription.store_cancelled" : "subscription.store_uncancelled", plan.userId, event);
    return { status: "processed", detail: plan.kind, userId: plan.userId };
  }

  if (plan.kind !== "expire") return { status: "ignored", detail: "unhandled_plan" };
  // Bitiş: dönem sonu mağazanın bitiş anından sonraysa öne çekilir; günlük iş aboneliği kapatır.
  const { error } = await service
    .from("subscriptions")
    .update({ current_period_end: plan.expiresAt, cancel_at_period_end: true, updated_at: new Date().toISOString() })
    .eq("user_id", plan.userId)
    .eq("plan_id", target.id)
    .eq("status", "active")
    .gt("current_period_end", plan.expiresAt);
  if (error) return { status: "retry", detail: "subscription_expire_failed" };
  await note(service, "subscription.store_expired", plan.userId, event);
  return { status: "processed", detail: "expired", userId: plan.userId };
}
