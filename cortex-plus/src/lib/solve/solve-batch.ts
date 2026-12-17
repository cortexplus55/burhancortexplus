import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  INSUFFICIENT_CREDITS_CODE,
  deductCredits,
  refundCreditsByKey,
  type CreditShortfall,
} from "@/lib/credits/service";
import { SPEND_CAP_CODE, spendBreakerBlocks } from "@/lib/billing/spend-breaker";
import { PHOTO_ABUSE_CODE, PHOTO_ABUSE_MESSAGE, photoAbuseBlocked } from "@/lib/billing/photo-abuse-guard";
import { SPEND_CAP_MESSAGE } from "@/lib/billing/spend-breaker-copy";
import { MULTI_SOLVE_MAX, questionSolveCredits } from "@/lib/solve/multi-question";
import { rateLimitBackend, redisPipeline } from "@/lib/rate-limit";
import { missingRelation } from "@/lib/learning/missing-column";

/*
  Çok sorulu sayfanın onaylı kesintisi (3 Aralık 2026, Merkezi Kredi; Burhan: "onay sonrası tek kesinti, anahtar
  sorulara bağlı; bir soru çözülemezse o sorunun kredisi iade").

  "Hepsini çöz (4 Kredi)" onayı tek istekte bütün soruların kredisini düşer: her soru kendi anahtarıyla
  (`solve:<öğrenci>:<toplu>:q:<numara>`), ya hepsi ya hiçbiri (biri yetmezse bu istekte düşenler iade edilir,
  `INSUFFICIENT_CREDITS`).
  Tek defter satırına toplu kesinti yazılmadı: iade ilkeli (`refund_user_credits`) bütün kesintiyi geri verir, kısmi
  iade yok; soru başına anahtar, çözülemeyen sorunun kredisini göç yazmadan tam olarak geri verir. Kurucu ve yönetici
  SQL'de muaf (0 Kredi).

  Sorular sonra sırayla `/api/ai/solve`'a toplu kimlik ve numarayla gelir: çözücü yeniden kesmez (`claimPrepaidQuestion`),
  çözüm gelmezse yalnız o sorunun kredisi iade edilir. İade edilmiş soru aynı anahtarla yeniden çözülmez (409).
*/

export const SOLVE_BATCH_ID_RE = /^[A-Za-z0-9-]{8,80}$/;
export const SOLVE_QUESTION_RE = /^\d{1,2}$/;

/** Sorunun defter anahtarı (toplu onayın ve çözümün ortak anahtarı). */
export function questionChargeKey(userId: string, batchId: string, n: string): string {
  return `solve:${userId}:${batchId}:q:${n}`;
}

/** Numaraları temizler: yalnız 1-2 haneli sayılar, yinelenen atılır, en çok `MULTI_SOLVE_MAX`. */
export function cleanQuestionNumbers(raw: readonly unknown[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    const n = String(item ?? "").trim();
    if (!SOLVE_QUESTION_RE.test(n) || n === "0" || seen.has(n)) continue;
    seen.add(n);
    out.push(n);
  }
  return out.slice(0, MULTI_SOLVE_MAX);
}

export type BatchChargeResult =
  | { ok: true; batchId: string; questions: string[]; perQuestion: number; charged: number; exempt: boolean }
  | ({ ok: false; status: 402; code: string; message: string } & Partial<CreditShortfall>)
  | { ok: false; status: 500; code: "credit_error"; message: string };

export function insufficientMessage(required: number, available: number): string {
  return `Kredin yetmiyor: bunun için ${required} Kredi gerekiyor, ${available} Kredin var.`;
}

/**
 * Onaylanan soruların kredisini tek istekte düşer (ya hepsi ya hiçbiri). Aynı istek yeniden gelirse (çift tıklama)
 * anahtarlar ikinci kez kesmez.
 */
export async function chargeQuestionBatch(
  service: SupabaseClient,
  userId: string,
  input: { batchId: string; questions: string[]; photo: boolean },
): Promise<BatchChargeResult> {
  const perQuestion = questionSolveCredits(1);
  const total = perQuestion * input.questions.length;
  // Maliyet sigortaları (paket kilidi değil): günlük harcama sigortası ve okunamayan fotoğraf döngüsü.
  if (await spendBreakerBlocks(service, userId, { meter: null })) {
    return { ok: false, status: 402, code: SPEND_CAP_CODE, message: SPEND_CAP_MESSAGE };
  }
  if (input.photo && (await photoAbuseBlocked(service, userId))) {
    return { ok: false, status: 402, code: PHOTO_ABUSE_CODE, message: PHOTO_ABUSE_MESSAGE };
  }

  const chargedNow: string[] = [];
  let charged = 0;
  let exempt = false;
  const undo = async (reason: string) => {
    for (const key of chargedNow) {
      await refundCreditsByKey(service, { userId, originalIdempotencyKey: key, reason }).catch(() => undefined);
    }
  };
  for (const n of input.questions) {
    const key = questionChargeKey(userId, input.batchId, n);
    const result = await deductCredits(service, {
      userId,
      amount: perQuestion,
      featureKey: "question_solve",
      idempotencyKey: key,
      metadata: {
        action_code: "IMAGE_SOLUTION",
        batch: input.batchId,
        question: n,
        questions_total: input.questions.length,
        source: input.photo ? "photo" : "text",
      },
    });
    if (!result.ok) {
      await undo(result.error === "INSUFFICIENT_CREDITS" ? "batch_insufficient" : "batch_error");
      if (result.error === "INSUFFICIENT_CREDITS") {
        // Bu istekte düşenler iade edildi: öğrencinin elindeki = o an görülen bakiye + iade edilen.
        const available = Math.max(0, (result.available ?? 0) + charged);
        return {
          ok: false,
          status: 402,
          code: INSUFFICIENT_CREDITS_CODE,
          message: insufficientMessage(total, available),
          required: total,
          available,
          deficit: Math.max(0, total - available),
        };
      }
      return { ok: false, status: 500, code: "credit_error", message: "Kredi şu an düşülemedi. Kredin düşmedi; yeniden dene." };
    }
    if (!result.alreadyProcessed) {
      chargedNow.push(key);
      charged += result.charged;
    }
    exempt = exempt || result.exempt;
  }
  return { ok: true, batchId: input.batchId, questions: input.questions, perQuestion, charged, exempt };
}

export type PrepaidClaim =
  | { ok: true; key: string; charged: number }
  | { ok: false; reason: "settled" }
  | ({ ok: false; reason: "insufficient" } & CreditShortfall)
  | { ok: false; reason: "spend_cap" | "photo_abuse" | "error" };

/** Defterde bu soru için kesinti ve iade satırı var mı. Okunamazsa null. */
async function ledgerState(
  service: SupabaseClient,
  userId: string,
  key: string,
): Promise<{ paid: boolean; refunded: boolean } | null> {
  try {
    const { data, error } = await service
      .from("credit_ledger")
      .select("idempotency_key")
      .eq("user_id", userId)
      .in("idempotency_key", [key, `refund:${key}`]);
    if (error) return null;
    const keys = new Set(((data ?? []) as { idempotency_key?: unknown }[]).map((row) => String(row.idempotency_key ?? "")));
    return { paid: keys.has(key), refunded: keys.has(`refund:${key}`) };
  } catch {
    return null;
  }
}

/**
 * Toplu onaydaki bir sorunun çözümü: kredisi onayda düştüyse yeniden kesilmez; iade edildiyse çözülmez ("settled").
 * Onay hiç gelmediyse (eski sekme, yarım kalan onay) soru burada kendi anahtarıyla öder: kredi her durumda soru başına
 * bir kez düşer.
 */
export async function claimPrepaidQuestion(
  service: SupabaseClient,
  userId: string,
  input: { batchId: string; question: string; photo: boolean },
): Promise<PrepaidClaim> {
  const key = questionChargeKey(userId, input.batchId, input.question);
  const state = await ledgerState(service, userId, key);
  if (state?.refunded) return { ok: false, reason: "settled" };
  if (state?.paid) {
    await markStarted(service, userId, key);
    return { ok: true, key, charged: 0 };
  }
  if (await spendBreakerBlocks(service, userId, { meter: null })) return { ok: false, reason: "spend_cap" };
  if (input.photo && (await photoAbuseBlocked(service, userId))) return { ok: false, reason: "photo_abuse" };
  const result = await deductCredits(service, {
    userId,
    amount: questionSolveCredits(1),
    featureKey: "question_solve",
    idempotencyKey: key,
    metadata: { action_code: "IMAGE_SOLUTION", batch: input.batchId, question: input.question },
  });
  if (!result.ok) {
    if (result.error === "INSUFFICIENT_CREDITS") {
      return {
        ok: false,
        reason: "insufficient",
        required: result.required ?? questionSolveCredits(1),
        available: result.available ?? 0,
        deficit: result.deficit ?? 0,
      };
    }
    return { ok: false, reason: "error" };
  }
  await markStarted(service, userId, key);
  return { ok: true, key, charged: result.alreadyProcessed ? 0 : result.charged };
}

/** Çözülemeyen sorunun kredisi iade (aynı havuzlara, bir kez). Asla fırlatmaz. */
export async function refundPrepaidQuestion(
  service: SupabaseClient,
  userId: string,
  key: string,
  reason: string,
): Promise<void> {
  await refundCreditsByKey(service, { userId, originalIdempotencyKey: key, reason }).catch(() => undefined);
}

/*
  Yarıda bırakılan toplu çözüm (öğrenci "Durdur"a bastı, sayfadan çıktı): onayda kredisi düşen ama çözümü HİÇ
  başlamamış soruların kredisi iade edilir. Çözümü başlamış soru iade edilmez (çözüm gelmezse çözücü zaten iade eder):
  çözücü sahiplenirken "başladı" işareti bırakır. G9 (17 Aralık 2026): işaret veritabanına yazılır
  (`solve_question_starts`; sunucu örnekleri arasında ortak, Redis'e bağlı değil); göç yoksa eskisi gibi kısa ömürlü
  Redis kaydı, Redis yapılandırılmamışsa süreç belleği. İşaret okunamazsa iade yapılmaz (ücretsiz çözüm kapısı açılmasın).
*/
const STARTED_TTL_SECONDS = 2 * 86_400;
const startedMemory = new Map<string, number>();
const startedKey = (key: string) => `solve:started:${key}`;
const START_TABLE = "solve_question_starts";

type DbError = { message: string; code?: string };
const NO_TABLE: DbError = { message: "relation solve_question_starts does not exist", code: "42P01" };

/** İşareti yazar; hata nesnesi ya da null. Beklenmeyen istisna "tablo yok" sayılır (eski yol karar verir). */
async function startTableWrite(service: SupabaseClient, userId: string, key: string): Promise<DbError | null> {
  try {
    const { error } = await service
      .from(START_TABLE)
      .upsert({ charge_key: key, user_id: userId }, { onConflict: "charge_key", ignoreDuplicates: true });
    return (error as DbError | null) ?? null;
  } catch {
    return NO_TABLE;
  }
}

async function startTableRead(service: SupabaseClient, key: string): Promise<{ data: unknown; error: DbError | null }> {
  try {
    const { data, error } = await service.from(START_TABLE).select("charge_key").eq("charge_key", key).maybeSingle();
    return { data, error: (error as DbError | null) ?? null };
  } catch {
    return { data: null, error: NO_TABLE };
  }
}

async function markStarted(service: SupabaseClient, userId: string, key: string): Promise<void> {
  // Süreç belleği her durumda (Redis yazımı düşse de aynı örnekte iade engellenir); eskiler ara ara atılır.
  if (startedMemory.size > 5000) {
    const cutoff = Date.now() - STARTED_TTL_SECONDS * 1000;
    for (const [entry, at] of startedMemory) if (at < cutoff) startedMemory.delete(entry);
  }
  startedMemory.set(key, Date.now());
  const error = await startTableWrite(service, userId, key);
  if (error && !missingRelation(error)) console.warn("solve_start_mark_failed", { code: error.code ?? null });
  if (rateLimitBackend() !== "redis") return;
  await redisPipeline([["SET", startedKey(key), "1", "EX", String(STARTED_TTL_SECONDS)]]).catch(() => null);
}

/** Çözümü başladı mı; okunamazsa null. */
async function wasStarted(service: SupabaseClient, key: string): Promise<boolean | null> {
  if (startedMemory.has(key)) return true;
  const db = await startTableRead(service, key);
  if (db.data) return true;
  // Tablo var ama okunamadı: bilinmiyor, iade yok. Tablo yoksa (göç uygulanmadı) eski yoldan karar.
  if (db.error && !missingRelation(db.error)) return null;
  if (rateLimitBackend() === "redis") {
    const result = await redisPipeline([["GET", startedKey(key)]]).catch(() => null);
    if (!result) return null;
    return result[0] !== null && result[0] !== undefined;
  }
  return startedMemory.has(key);
}

/** Yalnız testler. */
export function resetSolveStartMarksForTests(): void {
  startedMemory.clear();
}

/**
 * Onayda kredisi düşen, çözümü başlamamış soruların kredisini iade eder. Döner: iade edilen soru numaraları.
 */
export async function releaseUnstartedQuestions(
  service: SupabaseClient,
  userId: string,
  input: { batchId: string; questions: string[] },
): Promise<string[]> {
  const released: string[] = [];
  for (const n of input.questions) {
    const key = questionChargeKey(userId, input.batchId, n);
    if ((await wasStarted(service, key)) !== false) continue;
    const state = await ledgerState(service, userId, key);
    if (!state?.paid || state.refunded) continue;
    const refund = await refundCreditsByKey(service, { userId, originalIdempotencyKey: key, reason: "batch_released" }).catch(
      () => ({ ok: false, refunded: 0 }),
    );
    if (refund.ok) released.push(n);
  }
  return released;
}
