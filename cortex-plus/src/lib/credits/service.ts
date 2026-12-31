import "server-only";
import { usageIdentity, type UsageTrace } from "@/lib/billing/usage-meter";
import { invalidateSessionUserContext } from "@/lib/auth/session-context";
import { priceForModel, usageCostUsd, type ModelPrice } from "@/lib/billing/model-price";
import { randomUUID } from "crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { ActionCode } from "@/lib/env";
import type { FreeMeter } from "@/lib/billing/free-meters";
import { actionCreditCost, featureForAction } from "@/lib/credits/config";
import { creditRefundState } from "@/lib/credits/refund-state";
import { parseDocumentReservationKey } from "@/lib/documents/document-reservation-key";
import { SPEND_CAP_CODE, spendBreakerBlocks } from "@/lib/billing/spend-breaker";
import { failClosedBlocks } from "@/lib/abuse/fail-closed";
import { freePlanLocks } from "@/lib/credits/free-plan";
import { HOURLY_LIMIT_CODE, creditTariff, hourlyCreditLimitHit } from "@/lib/credits/tariff";
import { PHOTO_ABUSE_CODE, photoAbuseBlocked } from "@/lib/billing/photo-abuse-guard";

/**
 * Merkezi Kredi Sistemi (3 Aralık 2026, Burhan'ın kararı). Bir işin kredisi `config.ts`'ten (`CREDIT_COSTS`, tek kaynak)
 * gelir; kesinti SQL'de atomik (`credit_reserve_amount` → `deduct_user_credits`: önce Paket Kredisi, yetmezse Ek Kredi,
 * aynı anahtar ikinci kez kesmez). Rezervasyon yaşam döngüsü değişmedi: ayır → sahiplen → (başarı) kesinleştir /
 * (hata) iade; iade kesintinin havuzlarına birebir döner (`refund_user_credits`).
 *
 * Paket bazlı kilit ve ücretsiz sayaç YOK (eski `free-meters`, `free-lesson-gate`, `plus_only_action` çağrılmaz):
 * kredisi yeten herkes her işi yapar. Kalan iki koruma paket kilidi değil, maliyet sigortasıdır: günlük harcama
 * sigortası (`spend_cap`) ve okunamayan fotoğraf döngüsü (`photo_abuse`).
 */
export type FreeRefusal =
  | { kind: "free_limit"; meter: FreeMeter }
  | { kind: "plus_required" }
  | { kind: "spend_cap" }
  | { kind: "photo_abuse" }
  /** K1: saatte 300 krediden fazlası. */
  | { kind: "rate" };

/** Yetersiz kredinin ayrıntısı (402 gövdesi ve "Yetersiz Kredi" penceresi). */
export type CreditShortfall = { required: number; available: number; deficit: number };

export type ReservationResult =
  | { ok: true; reservationId: string; cost: number }
  | ({
      ok: false;
      reason:
        | "insufficient_credits"
        | "price_changed"
        | "invalid_action"
        | "document_too_large"
        | "operation_in_progress"
        | "operation_completed"
        | "error";
      refusal?: FreeRefusal;
    } & Partial<CreditShortfall>);

/** SQL hata metninden eski ücretsiz reddi okur (geçiş dönemi; merkezi kredide üretilmez). */
export function parseFreeRefusal(message: string): FreeRefusal | null {
  if (message.includes("plus_required")) return { kind: "plus_required" };
  return null;
}

/** HTTP 402 kodu yetersiz kredide `INSUFFICIENT_CREDITS` (istemcinin "Yetersiz Kredi" penceresi bunu okur). */
export const INSUFFICIENT_CREDITS_CODE = "INSUFFICIENT_CREDITS";

/** Reddin HTTP karşılığı: hep 402; kod ekranın doğru pencereyi açması için. */
export function refusalCode(result: { reason: string; refusal?: FreeRefusal }): string {
  if (result.refusal?.kind === "spend_cap") return SPEND_CAP_CODE;
  if (result.refusal?.kind === "photo_abuse") return PHOTO_ABUSE_CODE;
  if (result.refusal?.kind === "rate") return HOURLY_LIMIT_CODE;
  if (result.refusal?.kind === "plus_required") return "plus_required";
  if (result.reason === "insufficient_credits") return INSUFFICIENT_CREDITS_CODE;
  return result.reason;
}

/** 402 gövdesine eklenecek ayrıntı: mevcut bakiye, gereken kredi, eksik tutar. */
export function creditShortfallExtras(result: Partial<CreditShortfall>): Partial<CreditShortfall> {
  if (typeof result.required !== "number") return {};
  return { required: result.required, available: result.available ?? 0, deficit: result.deficit ?? 0 };
}

export function newIdempotencyKey(prefix: string) {
  return `${prefix}_${randomUUID()}`;
}

/** Test uyumluluğu (eski kural yedeği kalktı; kod `credit_rules` okumuyor). */
export function resetCreditRuleSeedForTests() {}

/** Bir işin kredisi tek kaynaktan (`config.ts`). Belge kodunda kademe için sayfa sayısı verilir. */
export async function getActionCost(
  _service: SupabaseClient,
  actionCode: ActionCode,
  quantity = 1,
): Promise<number | null> {
  return actionCreditCost(actionCode, quantity);
}

/** SQL `insufficient_credits:<gereken>:<mevcut>` hatasını okur. */
export function parseInsufficient(message: string): CreditShortfall | null {
  const match = String(message ?? "").match(/insufficient_credits:(\d+):(\d+)/);
  if (!match) return null;
  const required = Number(match[1]);
  const available = Number(match[2]);
  return { required, available, deficit: Math.max(0, required - available) };
}

export async function reserveCredits(
  service: SupabaseClient,
  userId: string,
  actionCode: ActionCode,
  idempotencyKey: string,
  /**
   * Soru çözümünde soru sayısı, belge kodunda sayfa sayısı (kademe). Öteki işlerde yok sayılır: tarife iş başınadır.
   */
  quantity = 1,
  options: {
    /** @deprecated Merkezi kredide ücretsiz sayaç yok; verilse de yok sayılır. */
    freeMeter?: FreeMeter | null;
    /** Tutarı çağıran hesapladıysa (ör. belge kademesi). Verilmezse `actionCreditCost`. */
    amount?: number;
    /** K1: `credit_tariff_v2` açıkken çağıranın hesapladığı tutar (ör. 150 karakterlik ses birimi, taranmış belge). */
    amountV2?: number;
    /** Onay tutarı fiyat belirlemez. Sunucu tarifesi değiştiyse kesinti öncesinde dur. */
    approvedCredits?: number;
    metadata?: Record<string, unknown>;
  } = {},
): Promise<ReservationResult> {
  // K1: tarife bayrakla seçilir; bayrak kapalıyken tutar bugünküyle aynı.
  const tariff = await creditTariff(service, userId);
  const amount =
    tariff === "v2"
      ? (options.amountV2 ?? options.amount ?? actionCreditCost(actionCode, quantity, "v2"))
      : (options.amount ?? actionCreditCost(actionCode, quantity));
  if (amount === null) return { ok: false, reason: "document_too_large" };
  if (options.approvedCredits !== undefined && amount !== options.approvedCredits) return { ok: false, reason: "price_changed" };
  // K4: ücretsiz planda (bayrak free_daily_credits) Pro'ya özel işler kredisi olsa bile kapalı.
  if (amount > 0 && (await freePlanLocks(service, userId, actionCode))) {
    return { ok: false, reason: "insufficient_credits", refusal: { kind: "plus_required" } };
  }
  if (tariff === "v2" && (await hourlyCreditLimitHit(userId, amount))) {
    return { ok: false, reason: "insufficient_credits", refusal: { kind: "rate" } };
  }

  // Maliyet sigortaları (paket kilidi değil): günlük harcama sigortası ve okunamayan fotoğraf döngüsü.
  if (amount > 0 && (await spendBreakerBlocks(service, userId, { meter: null }))) {
    return { ok: false, reason: "insufficient_credits", refusal: { kind: "spend_cap" } };
  }
  // K0: paylaşımlı sayaç (Redis) yokken ücretsiz kullanıcının pahalı işi durur (yalnız credit_tariff_v2 açıkken).
  if (await failClosedBlocks(service, userId, amount)) {
    return { ok: false, reason: "insufficient_credits", refusal: { kind: "spend_cap" } };
  }
  if (actionCode === "IMAGE_SOLUTION" && (await photoAbuseBlocked(service, userId))) {
    return { ok: false, reason: "insufficient_credits", refusal: { kind: "photo_abuse" } };
  }

  const charge = Math.max(0, Math.trunc(amount));
  // Eski şemada veya belirsiz RPC yanıtında ikinci bir ücret yolu deneme.
  const { data, error } = actionCode === "BOARD_LESSON_GENERATE"
    ? await service.rpc("credit_reserve_board_v2", {
        p_user_id: userId,
        p_amount: charge,
        p_idempotency_key: idempotencyKey,
      })
    : await service.rpc("credit_reserve_amount", {
        p_user_id: userId,
        p_action_code: actionCode,
        p_amount: charge,
        p_idempotency_key: idempotencyKey,
        p_metadata: { ...(options.metadata ?? {}), feature: featureForAction(actionCode), quantity },
      });

  if (error) {
    const shortfall = parseInsufficient(error.message ?? "");
    if (shortfall) return { ok: false, reason: "insufficient_credits", ...shortfall };
    if ((error.message ?? "").includes("operation_action_mismatch")) return { ok: false, reason: "invalid_action" };
    console.error("credit_reserve_failed", {
      actionCode,
      code: error.code ?? null,
      message: String(error.message ?? "").slice(0, 160),
    });
    return { ok: false, reason: "error" };
  }

  if (typeof data !== "string" || !data) {
    console.error("credit_reserve_empty", { actionCode });
    return { ok: false, reason: "error" };
  }
  const { data: claim, error: claimError } = await service.rpc("credit_claim_operation", {
    p_reservation_id: data,
    p_token: randomUUID(),
  });
  if (claimError) {
    // Ayırma açıldı ama sahiplenme düştü: ayırma "bekliyor"da kalır. İade burada yapılmaz (aynı anahtarı başka bir
    // istek sahiplenmiş olabilir); kimlik kayda geçer ki takılı ayırma temizliği ya da elle iade bulunabilsin.
    console.error("credit_claim_failed", {
      actionCode,
      reservationId: data,
      code: claimError.code ?? null,
      message: String(claimError.message ?? "").slice(0, 160),
    });
    return { ok: false, reason: "error" };
  }
  // Kredi düştü: gösterim önbelleği (oturum bağlamı) anında temizlenir. Karar SQL'de verildi.
  await invalidateSessionUserContext(userId);
  if (claim?.state !== "claimed")
    return {
      ok: false,
      reason:
        claim?.state === "busy" ? "operation_in_progress" : claim?.state === "committed" ? "operation_completed" : "error",
    };
  return { ok: true, reservationId: data, cost: claim.amount as number };
}

export type CreditChargeOutcome<T> =
  | { ok: true; value: T; charged: number; reused: boolean; reservationId: string | null }
  | ({ ok: false; status: 402; code: string } & Partial<CreditShortfall>)
  | { ok: false; status: 409; code: "operation_in_progress" | "operation_completed" }
  | { ok: false; status: 422; code: "document_too_large" }
  | { ok: false; status: 500; code: "credit_error" | "invalid_action" };

/**
 * Tek kalıp: içerik zaten varsa 0 Kredi (`alreadyExistsCheck`), yoksa atomik kesinti → üretim → kesinleşme; üretim
 * hata fırlatırsa kesinti aynı havuzlara iade edilir ve hata yeniden fırlatılır. Yetersiz krediyle 402
 * `INSUFFICIENT_CREDITS` (bakiye değişmez, eksiye düşmez).
 */
export async function withCreditCharge<T>(params: {
  service: SupabaseClient;
  userId: string;
  actionCode: ActionCode;
  idempotencyKey: string;
  /** Tutar (verilmezse `actionCreditCost(actionCode, quantity)`). */
  amount?: number;
  quantity?: number;
  metadata?: Record<string, unknown>;
  /** Önceden üretilmiş içerik varsa onu döndürür: kesinti yapılmaz (`Açıldı · 0 Kredi`). */
  alreadyExistsCheck?: () => Promise<T | null | undefined>;
  execute: (charge: { reservationId: string; cost: number }) => Promise<T>;
}): Promise<CreditChargeOutcome<T>> {
  if (params.alreadyExistsCheck) {
    const existing = await params.alreadyExistsCheck();
    if (existing !== null && existing !== undefined) {
      return { ok: true, value: existing, charged: 0, reused: true, reservationId: null };
    }
  }
  const reservation = await reserveCredits(
    params.service,
    params.userId,
    params.actionCode,
    params.idempotencyKey,
    params.quantity ?? 1,
    { amount: params.amount, metadata: params.metadata },
  );
  if (!reservation.ok) {
    if (reservation.reason === "insufficient_credits") {
      return { ok: false, status: 402, code: refusalCode(reservation), ...creditShortfallExtras(reservation) };
    }
    if (reservation.reason === "operation_in_progress" || reservation.reason === "operation_completed") {
      return { ok: false, status: 409, code: reservation.reason };
    }
    if (reservation.reason === "document_too_large") return { ok: false, status: 422, code: "document_too_large" };
    return { ok: false, status: 500, code: reservation.reason === "invalid_action" ? "invalid_action" : "credit_error" };
  }
  let value: T;
  try {
    value = await params.execute({ reservationId: reservation.reservationId, cost: reservation.cost });
  } catch (error) {
    try {
      await refundCredits(params.service, reservation.reservationId);
      await invalidateSessionUserContext(params.userId);
    } catch {
      // İade düşerse takılı ayırma temizliği (`refundStalePendingReservations`) sonradan iade eder.
    }
    throw error;
  }
  await commitCredits(params.service, reservation.reservationId);
  return { ok: true, value, charged: reservation.cost, reused: false, reservationId: reservation.reservationId };
}

export type DeductResult =
  | {
      ok: true;
      alreadyProcessed: boolean;
      charged: number;
      exempt: boolean;
      fromPeriod: number;
      fromBonus: number;
      balance: number;
    }
  | ({ ok: false; error: "INSUFFICIENT_CREDITS" | "error" } & Partial<CreditShortfall>);

/** Doğrudan kesinti (rezervasyonsuz; ör. Canlı Sesli Öğretmen dakikası `live_voice:<oturum>:min:<n>`). */
export async function deductCredits(
  service: SupabaseClient,
  input: { userId: string; amount: number; featureKey: string; idempotencyKey: string; metadata?: Record<string, unknown> },
): Promise<DeductResult> {
  const { data, error } = await service.rpc("deduct_user_credits", {
    p_user_id: input.userId,
    p_amount: Math.max(0, Math.trunc(input.amount)),
    p_feature_key: input.featureKey,
    p_idempotency_key: input.idempotencyKey,
    p_metadata: input.metadata ?? {},
  });
  if (error || !data || typeof data !== "object") {
    console.error("credit_deduct_failed", { featureKey: input.featureKey, code: error?.code ?? null });
    return { ok: false, error: "error" };
  }
  const row = data as Record<string, unknown>;
  if (row.ok !== true) {
    return {
      ok: false,
      error: "INSUFFICIENT_CREDITS",
      required: Number(row.required ?? input.amount),
      available: Number(row.available ?? 0),
      deficit: Number(row.deficit ?? 0),
    };
  }
  await invalidateSessionUserContext(input.userId);
  return {
    ok: true,
    alreadyProcessed: row.already_processed === true,
    charged: Number(row.charged ?? 0),
    exempt: row.exempt === true,
    fromPeriod: Number(row.deducted_from_period ?? 0),
    fromBonus: Number(row.deducted_from_bonus ?? 0),
    balance: Number(row.balance ?? 0),
  };
}

/** Doğrudan kesintinin iadesi: aynı havuzlara, `refund:<anahtar>` ile tek kez. */
export async function refundCreditsByKey(
  service: SupabaseClient,
  input: { userId: string; originalIdempotencyKey: string; reason: string },
): Promise<{ ok: boolean; refunded: number; originalMissing?: true }> {
  const { data, error } = await service.rpc("refund_user_credits", {
    p_user_id: input.userId,
    p_original_idempotency_key: input.originalIdempotencyKey,
    p_reason: input.reason,
  });
  if (error || !data || typeof data !== "object") {
    console.error("credit_refund_by_key_failed", { code: error?.code ?? null });
    return { ok: false, refunded: 0 };
  }
  await invalidateSessionUserContext(input.userId);
  const row = data as Record<string, unknown>;
  if (row.error === "ORIGINAL_NOT_FOUND") return { ok: false, refunded: 0, originalMissing: true };
  return { ok: row.ok === true, refunded: Number(row.refunded ?? 0) };
}

/**
 * Hoş geldin hediyesi (25 Ek Kredi): yalnız doğrulanmış hesaba (Google ya da onaylı e-posta), hesap başına bir kez.
 * Doğrulama SQL'de de sınanır; çağrı asla atmaz.
 */
export async function grantWelcomeCredits(
  service: SupabaseClient,
  userId: string,
): Promise<{ granted: number; verified: boolean }> {
  try {
    const { data, error } = await service.rpc("grant_welcome_credits", { p_user_id: userId });
    if (error || !data || typeof data !== "object") return { granted: 0, verified: false };
    const row = data as Record<string, unknown>;
    const granted = Number(row.granted ?? 0);
    if (granted > 0) await invalidateSessionUserContext(userId);
    return { granted, verified: row.error !== "NOT_VERIFIED" };
  } catch {
    return { granted: 0, verified: false };
  }
}

export type CreditWallet = {
  periodCredits: number;
  periodCreditsTotal: number;
  periodExpiresAt: string | null;
  bonusTopupCredits: number;
  totalCredits: number;
  welcomeGranted: boolean;
};

/** Cüzdanın iki havuzu (süresi geçmiş paket kredisi 0 gösterilir; SQL ilk kesintide 0'lar). */
export async function readCreditWallet(service: SupabaseClient, userId: string, options: { requireRow?: boolean } = {}): Promise<CreditWallet | null> {
  const { data, error } = await service
    .from("credit_wallets")
    .select("period_credits, period_credits_total, period_expires_at, bonus_topup_credits, welcome_credits_granted_at")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) return null;
  if (options.requireRow && (!data || !Number.isSafeInteger(data.period_credits) ||
      !Number.isSafeInteger(data.bonus_topup_credits) || data.period_credits < 0 || data.bonus_topup_credits < 0 ||
      (data.period_expires_at != null && !Number.isFinite(Date.parse(data.period_expires_at))))) return null;
  const row = (data ?? {}) as Record<string, unknown>;
  const expiresAt = typeof row.period_expires_at === "string" ? row.period_expires_at : null;
  const expired = expiresAt !== null && Date.parse(expiresAt) <= Date.now();
  const period = expired ? 0 : Math.max(0, Number(row.period_credits ?? 0));
  const bonus = Math.max(0, Number(row.bonus_topup_credits ?? 0));
  return {
    periodCredits: period,
    periodCreditsTotal: Math.max(0, Number(row.period_credits_total ?? 0)),
    periodExpiresAt: expired ? null : expiresAt,
    bonusTopupCredits: bonus,
    totalCredits: period + bonus,
    welcomeGranted: Boolean(row.welcome_credits_granted_at),
  };
}

export async function commitCredits(
  service: SupabaseClient,
  reservationId: string,
) {
  const { error } = await service.rpc("credit_commit", { p_reservation_id: reservationId });
  if (error) {
    console.error("credit_transaction_failed", { operation: "commit", reservationId, code: error.code });
    throw new Error("credit_commit_failed");
  }
}

export async function refundCredits(
  service: SupabaseClient,
  reservationId: string,
) {
  const { error } = await service.rpc("credit_refund", { p_reservation_id: reservationId });
  if (error) {
    console.error("credit_transaction_failed", { operation: "refund", reservationId, code: error.code });
    throw new Error("credit_refund_failed");
  }
}

/**
 * Tek istekte (≤300 sn) biten eylemler. Bunların pending kalması Vercel
 * hard-kill'inden gelir — iade güvenli.
 *
 * `DOCUMENT_PAGE_PROCESS` YOK: PDF işleme tek rezervasyonu birçok chunk
 * isteğine yayar; 10 dk'dan uzun sürebilir. Ortada iade etmek son commit'i
 * sessiz no-op yapar (belge bedava işlenmiş olur).
 */
export const STALE_REFUND_ACTION_CODES: readonly ActionCode[] = [
  "AI_CHAT_STANDARD",
  "AI_CHAT_ADVANCED",
  "AI_CHAT_PARENT",
  "IMAGE_SOLUTION",
  "QUIZ_GENERATE",
  "DUEL_GENERATE",
  "FLASHCARD_GENERATE",
  "TRUE_FALSE_GENERATE",
  "PRACTICE_EXAM_GENERATE",
  "PRACTICE_EXAM_GRADE",
  "STUDY_PLAN_GENERATE",
  "EXPORT_PDF",
  "AUDIO_SYNTHESIZE",
  // A podcast reservation covers one generation request (at most 300 seconds).
  "PODCAST_GENERATE",
  "BOARD_LESSON_GENERATE",
  /**
   * Canlı sesli öğretmenin dakikası (21 Kasım 2026): her dakika en geç bir sonraki dakikada, bitişte ya da bekçide
   * kesinleşir. 10 dakikadan eski "bekliyor" satırı yalnız işlev çökünce kalır; öğrenci lehine iade edilir.
   */
  "REALTIME_VOICE_MINUTE",
] as const;

/** Kullanıcı başına ders öncesi temizliği ucuz tut — birkaç dakikada bir. */
const STALE_CLEANUP_COOLDOWN_MS = 3 * 60_000;
const lastStaleCleanupByUser = new Map<string, number>();

/**
 * Vercel hard-kill (300 sn) sonrası pending kalan rezervasyonları iade et.
 * Yalnızca allowlist'teki tek-istek eylemleri; DOCUMENT_PAGE_PROCESS dokunulmaz.
 * Yeni migration yok. Best-effort.
 */
export async function refundStalePendingReservations(
  service: SupabaseClient,
  options: {
    userId?: string;
    /** Varsayılan 10 dakika. */
    olderThanMs?: number;
    limit?: number;
    /** true ise kullanıcı cooldown'ı yok sayılır (cron). */
    force?: boolean;
  } = {},
): Promise<number> {
  const olderThanMs = options.olderThanMs ?? 10 * 60_000;
  const cutoff = new Date(Date.now() - olderThanMs).toISOString();
  if (options.userId && !options.force) {
    const last = lastStaleCleanupByUser.get(options.userId) ?? 0;
    if (Date.now() - last < STALE_CLEANUP_COOLDOWN_MS) return 0;
    lastStaleCleanupByUser.set(options.userId, Date.now());
  }
  try {
    let query = service
      .from("credit_reservations")
      .select("id, user_id, action_code, status")
      .eq("status", "pending")
      .in("action_code", [...STALE_REFUND_ACTION_CODES])
      .lt("created_at", cutoff)
      .order("created_at", { ascending: true })
      .limit(options.limit ?? 40);
    if (options.userId) query = query.eq("user_id", options.userId);
    const { data, error } = await query;
    if (error || !data?.length) return 0;
    let refunded = 0;
    for (const row of data) {
      const code = String(row.action_code ?? "");
      if (!(STALE_REFUND_ACTION_CODES as readonly string[]).includes(code)) continue;
      if (code === "DOCUMENT_PAGE_PROCESS" || !row.user_id || row.status !== "pending") continue;
      if (options.userId && options.userId !== row.user_id) continue;
      if (code === "BOARD_LESSON_GENERATE") {
        // Kayıt, sahiplik, özgün kesinti ve süre aynı kilit içinde denetlenir.
        // Göç eksikse ya da kanıt yoksa genel iade yoluna düşme.
        try {
          const settled = await service.rpc("refund_stale_board_reservation", {
            p_user_id: row.user_id, p_reservation_id: row.id,
          });
          if (settled.data === true && !settled.error) refunded += 1;
        } catch { /* Kesinleşen iade sonraki taramada zaten listelenmez. */ }
        continue;
      }
      // RPC yanıtı kaybolabilir veya bu sırada iş kesinleşmiş olabilir.
      // Yalnız aynı kullanıcıya aynı tutar döndüyse say.
      await refundCredits(service, row.id).catch(() => undefined);
      if (await creditRefundState(service, row.user_id, row.id) === "refunded") refunded += 1;
    }
    if (refunded) {
      console.error("stale_credit_reservations_refunded", {
        count: refunded,
        userId: options.userId ?? null,
      });
    }
    return refunded;
  } catch {
    return 0;
  }
}

/** Test / cooldown sıfırlama. */
export function resetStaleCleanupCooldownForTests() {
  lastStaleCleanupByUser.clear();
}

/**
 * Abandoned document reservations (`DOCUMENT_UPLOAD`; göçten önce açılmış `DOCUMENT_PAGE_PROCESS` da): document failed or stuck
 * with no progress for >24h → refund. Completed documents with a leftover
 * pending reservation → commit (charge was earned).
 */
export async function refundAbandonedDocumentReservations(
  service: SupabaseClient,
  options: { olderThanMs?: number; limit?: number } = {},
): Promise<number> {
  const olderThanMs = options.olderThanMs ?? 24 * 60 * 60_000;
  const cutoff = new Date(Date.now() - olderThanMs).toISOString();
  try {
    const { data, error } = await service
      .from("credit_reservations")
      .select("id, user_id, idempotency_key, created_at")
      .eq("status", "pending")
      .in("action_code", ["DOCUMENT_UPLOAD", "DOCUMENT_PAGE_PROCESS"])
      .lt("created_at", cutoff)
      .order("created_at", { ascending: true })
      .limit(options.limit ?? 40);
    if (error || !data?.length) return 0;

    let settled = 0;
    for (const row of data) {
      // Anahtar `doc:<belge>` (Merkezi Kredi); eski anahtar `document_process_<belge>[_p<sayfa>]`.
      const documentId = parseDocumentReservationKey(String(row.idempotency_key ?? ""))?.documentId ?? null;
      if (!documentId) continue;

      const { data: doc } = await service
        .from("documents")
        .select("id, status, updated_at")
        .eq("id", documentId)
        .maybeSingle();

      const status = (doc as { status?: string } | null)?.status;
      const updatedAt = (doc as { updated_at?: string } | null)?.updated_at;

      try {
        if (status === "completed") {
          await commitCredits(service, row.id as string);
          settled += 1;
          continue;
        }
        const staleProgress =
          !doc ||
          status === "failed" ||
          (updatedAt != null && updatedAt < cutoff);
        if (!staleProgress) continue;
        await refundCredits(service, row.id as string);
        settled += 1;
      } catch {
        // continue
      }
    }
    if (settled) {
      console.error("abandoned_document_reservations_settled", { count: settled });
    }
    return settled;
  } catch {
    return 0;
  }
}

/**
 * Sesin kendi eylem kodlari.
 *
 * Seslendirme ve cozumleme krediden dusmuyor (bedeli dugume dahil), bu yuzden
 * `ActionCode` birligine girmiyorlar — ama maliyeti olan tek kalem olmalari
 * onlari olculmesi en gerekli yer yapiyor. `ai_usage_events.action_code`
 * serbest metin oldugu icin sema degisikligi gerekmiyor.
 */
export type UsageCode =
  | ActionCode
  | "TTS_SYNTHESIZE"
  /** Ses modeli geçişi (10 Aralık 2026, L-0): ücreti eski modelde ödenmiş satırın yeni modelle yeniden seslendirilmesi (öğrenciden ücret alınmaz). */
  | "TTS_MIGRATION"
  | "STT_TRANSCRIBE"
  /** Adaptive Learning Engine — orchestration (0 student credits). */
  | "ADAPTIVE_JEV"
  | "ADAPTIVE_DECISION"
  | "ADAPTIVE_DECISION_ESCALATION"
  | "ADAPTIVE_DECISION_FALLBACK"
  | "ADAPTIVE_ACTION_CONTENT"
  | "ADAPTIVE_ANSWER_EVAL"
  /** Yeni sohbetin başlığı (0 kredi; küçük model, sohbet başına bir kez). */
  | "CHAT_TITLE"
  /** Fotoğraftaki soruların sayımı (0 kredi; çözücüden önce, çok sorulu sayfada onay için; 3 Aralık 2026). */
  | "SOLVE_DETECT"
  /** Öğretmen notları (Faz 11; 0 kredi; oturum bitince ya da her 8. öğretmen mesajında tek küçük çağrı). */
  | "TUTOR_MEMORY_NOTE"
  /** Uzun belgenin alt başlıklarını ana konulara toplama (0 kredi, belge başına bir kez). */
  | "TOPIC_MAP_GROUP"
  /** Sayfa temizliği: PDF metin katmanının yazım/tanıma hataları (0 kredi, sayfa başına bir kez). */
  | "DOCUMENT_CLEAN"
  /** Büyük ana konuyu kavram birimlerine bölme (0 kredi, belge başına bir kez). */
  | "TOPIC_UNITS"
  /** Hazırlığın içerikten adı (0 kredi, kurulum başına bir kez). */
  | "PREP_TITLE"
  /** Hazırlık Motoru Aşama 3: Ders Omurgası (0 kredi, hazırlık başına bir kez; gölge mod). */
  | "PREP_SPINE"
  /** Sıradaki dersin önceden yazımı (kredi öğrenci dersi açınca ayrıca düşer). */
  | "LESSON_PREFETCH"
  /** Sıradaki test, kart, podcast, sözlü… önceden yazımı (18 Ekim 2026; kredi açılınca düşer). */
  | "CONTENT_PREFETCH"
  /** Konu haritası (tek seferlik özet; 0 kredi, belge başına sabit işleme ücreti var). */
  | "TOPIC_MAP_OUTLINE"
  /** Hazırlık kurulum sohbeti (0 kredi; ücretsizde hazırlık sayısı sınırlı). */
  | "PREP_INTAKE"
  /** Ortak içerik havuzu (Plan PR 2): ünite anlatımı, soru üretimi ve doğrulama (c_d, c_s, c_v; 0 öğrenci kredisi). */
  | "SHARED_CONTENT_LESSON"
  | "SHARED_CONTENT_ITEMS"
  | "SHARED_CONTENT_VERIFY"
  | "SHARED_CONTENT_MEDIA"
  /** Pekiştirme testi (Paket 3): öğrencinin istediği tek kazanımlık yeni sorular (0 kredi, günlük sınır; havuz bütçesinden ayrı kod). */
  | "REINFORCE_ITEMS"
  | "REINFORCE_VERIFY"
  | "OUTCOME_LESSON"
  | "OUTCOME_LESSON_VERIFY"
  /**
   * Canlı sesli öğretmen: her sözün gerçek gideri (4 Aralık 2026'dan beri yazı tabanlı motor: yazıya döküm, metin
   * modeli, seslendirme ve web araması ayrı satır; `voice-turn-deps.ts`). Kredi dakika başına `REALTIME_VOICE_MINUTE`
   * ile düşer; bu satır yalnız gider.
   */
  | "REALTIME_VOICE"
  /** Ücretsiz hesabın tek seferlik 1 dakikalık denemesinin kalıcı kanıtı (0 jeton, 0 $); ilk satır kazanır. */
  | "REALTIME_VOICE_TRIAL";

let legacyMeterWarning = false;

export async function recordUsage(
  service: SupabaseClient,
  params: {
    userId: string;
    actionCode: UsageCode;
    model: string;
    tokensIn: number;
    tokensOut: number;
    reservationId?: string | null;
    /** Biliniyorsa tahmini maliyet (ai_model_prices × birim). Verilmezse NULL kalır (gider okuma anında hesaplanır). */
    costUsdEstimate?: number | null;
    trace?: UsageTrace;
  },
) {
  // tokensIn/Out = FATURALANAN BIRIM. Metin modellerinde jeton; seslendirmede
  // gonderilen karakter, cozumlemede yuklenen kilobayt. Fiyat satirlari
  // (ai_model_prices) her model icin ayni birimle yaziliyor.
  const measured = params.trace?.measurement !== "unknown" &&
    [params.tokensIn, params.tokensOut].every(n => Number.isSafeInteger(n) && n >= 0) &&
    (params.tokensIn > 0 || params.tokensOut > 0);
  const estimate = params.costUsdEstimate ?? (measured
    ? await estimateUsageCost(service, params.model, params.tokensIn, params.tokensOut) : null);
  const cost = measured && estimate !== null && Number.isFinite(estimate) && estimate >= 0 ? estimate : null;
  const { id, metering } = usageIdentity(params, measured, cost !== null);
  const event = {
    id,
    user_id: params.userId,
    action_code: params.actionCode,
    model: params.model,
    tokens_in: measured ? params.tokensIn : 0,
    tokens_out: measured ? params.tokensOut : 0,
    reservation_id: params.reservationId ?? null,
    cost_usd_estimate: cost,
  };
  // Telemetri hatası başarılı üretimi tekrarlatmamalı veya krediyi değiştirmemeli.
  try {
    let result = await service.from("ai_usage_events").insert({ ...event, metering });
    if (result?.error && ["PGRST204", "42703"].includes(result.error.code) && /\bmetering\b/i.test(result.error.message)) {
      if (!legacyMeterWarning) console.warn("usage_metering_column_unavailable");
      legacyMeterWarning = true;
      result = await service.from("ai_usage_events").insert(event);
    }
    if (result?.error && result.error.code !== "23505") console.warn("usage_write_failed", result.error.code);
  } catch {
    console.warn("usage_write_failed");
  }
}

/*
  2 Kasım 2026: önceden yazım (LESSON_PREFETCH, CONTENT_PREFETCH) ve çoğu kayıt maliyeti boş yazıyordu; gider
  okuyan her yer sonradan hesaplamak zorundaydı. Maliyet verilmediyse fiyat satırından (ai_model_prices) burada
  hesaplanır. Fiyat tablosu 5 dakika bellekte tutulur; okunamazsa kayıt yine düşmez, maliyet NULL kalır.
*/
let priceCache: { at: number; prices: Map<string, ModelPrice> } | null = null;
const PRICE_TTL_MS = 5 * 60_000;

export function resetUsagePriceCache() {
  priceCache = null;
}

async function estimateUsageCost(service: SupabaseClient, model: string, tokensIn: number, tokensOut: number) {
  try {
    if (!priceCache || Date.now() - priceCache.at > PRICE_TTL_MS) {
      const { data, error } = await service.from("ai_model_prices").select("model, input_per_1k, output_per_1k");
      if (error || !data) return null;
      priceCache = {
        at: Date.now(),
        prices: new Map(
          (data as { model: string; input_per_1k: number | string; output_per_1k: number | string }[]).map((p) => [
            p.model,
            { input: Number(p.input_per_1k ?? NaN), output: Number(p.output_per_1k ?? NaN) },
          ]),
        ),
      };
    }
    return usageCostUsd(priceForModel(model, priceCache.prices), tokensIn, tokensOut);
  } catch {
    return null;
  }
}
