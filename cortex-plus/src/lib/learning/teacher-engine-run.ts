import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { openaiClient } from "@/lib/ai/openai-client";
import { env, type ActionCode } from "@/lib/env";
import { contentModel } from "@/lib/ai/model-router";
import { withGenerationSlot } from "@/lib/ai/generation-slots";
import { fastAllowedFor } from "@/lib/learning/fast-access";
import { studentPedagogyBlock, withStudentProfile, type PedagogySurface } from "@/lib/learning/student-pedagogy";
import {
  commitCredits,
  creditShortfallExtras,
  recordUsage,
  type CreditShortfall,
  type UsageCode,
  refundCredits,
  refusalCode,
  reserveCredits,
} from "@/lib/credits/service";
import { parseModelJson } from "@/lib/learning/teaching-standards";
import { billedModel, fastTier } from "@/lib/learning/teacher-tier";
import { isReasoningModel } from "@/lib/ai/model-params";

export type AskJson = (system: string, user: string) => Promise<unknown | null>;

/** Kabuğu paylaşan motorun profil yüzeyi, günlük adından ("teacher_cards", "studio_oral", "teacher_exam_open"). */
function pedagogySurface(label: string): PedagogySurface {
  if (label.endsWith("cards")) return "cards";
  if (label.endsWith("true_false")) return "true_false";
  if (label.endsWith("oral") || label.endsWith("exam_open")) return "oral";
  return "lesson";
}

/** İlk geçiş düşerse ikinci geçiş ancak bu süreden önce başlar (rota tavanı 300 sn). */
const RETRY_DEADLINE_MS = 90_000;

/**
 * İşin sert tavanı (10 Kasım 2026). Rota 300 sn'de platformca kesilir; kesilen işlevde iade çalışmaz ve ücretsiz
 * öğrencinin haftalık hakkı içerik gelmeden düşmüş kalırdı (canlıda doğru/yanlış "hazırlanıyor"da kalırken sayaç
 * doldu). İş bu süreyi aşarsa beklenmez: ayırma iade edilir, öğrenci "bu sefer tamamlanamadı" görür ve hakkı yerindedir.
 */
export const HARD_DEADLINE_MS = 270_000;
const DEADLINE = Symbol("deadline");

export type TeacherRunOutcome<R> =
  | { ok: true; result: R; calls: number; ms: number }
  | { ok: false; status: number; error: string; reasons: string[]; credit?: Partial<CreditShortfall>; refunded?: boolean };

/**
 * Öğretmen motorlarının ortak kabuğu: kredi bir kez ayrılır, her model
 * çağrısı kullanım olarak kaydedilir; iş sonucu kabul edilirse kredi
 * kesinleşir, edilmezse ya da hata olursa iade edilir.
 */
async function runWithTeacherModelInner<R>(
  service: SupabaseClient,
  options: {
    userId: string;
    actionCode: ActionCode;
    idempotencyKey: string;
    /** Öğrencinin gördüğü tutar yalnız eşitlik kontrolü içindir. */
    approvedCredits?: number;
    /**
     * Krediyi çağıran ayırdı (yazılı deneme: bir ücret, birçok konu). Verilirse burada
     * ayırma, kesinleştirme ve iade yok; kullanım bu ayrılışa yazılır.
     */
    heldReservationId?: string;
    /**
     * false: önceden yazım (18 Ekim 2026). Kredi ayrılmaz; öğrenci açınca düşer. Kullanım
     * CONTENT_PREFETCH koduyla yazılır (açılmazsa model maliyeti bizde).
     */
    charge?: boolean;
    /**
     * Paylaşımlı havuz içeriği (2 Kasım 2026): kredi ayrılmaz, kullanım bu kodla (SHARED_CONTENT_*) yazılır,
     * öğrenci profili eklenmez (içerik herkese gider), öğrenci beklediği için öğrenci yuvası kullanılır.
     */
    sharedUsageCode?: UsageCode;
    startedAt?: number;
    /**
     * Düşünme düzeyi (t260u): öğrenci ilk soruyu beklerken "low" (sözlü 1. soru). Yalnız akıl yürüten modelde
     * gönderilir; verilmezse modelin varsayılanı (bugünkü davranış).
     */
    reasoningEffort?: "low" | "medium";
    /** İşin sert tavanı (ms); verilmezse `HARD_DEADLINE_MS`. Aşılırsa ayırma iade edilir, 503 döner. */
    hardDeadlineMs?: number;
    /** Günlük satırının adı ("teacher_cards"). */
    label: string;
    topic: string;
    /** Hazırlığın adı (20 Kasım 2026): seviye kalibrasyonu sınavı ve branşı buradan da okur. */
    prepTitle?: string | null;
    /** Yalnız kendi rezervasyonu için, modelin tekrar ve zaman aşımı yarışından sonra bir kez. */
    beforeCommit?: (result: R, reservationId: string, cost: number) => Promise<void>;
    work: (ask: AskJson, started: number) => Promise<{ ok: true; result: R; log?: Record<string, unknown> } | { ok: false; reasons: string[]; log?: Record<string, unknown> }>;
  },
): Promise<TeacherRunOutcome<R>> {
  if (!env.OPENAI_API_KEY) return { ok: false, status: 503, error: "generation_failed", reasons: ["no_api_key"] };
  const held = options.heldReservationId;
  const shared = options.sharedUsageCode ?? null;
  const free = options.charge === false || shared !== null;
  const reservation = held
    ? ({ ok: true, reservationId: held } as const)
    : free
      ? ({ ok: true, reservationId: null } as const)
      : options.approvedCredits === undefined
        ? await reserveCredits(service, options.userId, options.actionCode, options.idempotencyKey)
        : await reserveCredits(service, options.userId, options.actionCode, options.idempotencyKey, 1, {
          approvedCredits: options.approvedCredits,
        });
  if (!reservation.ok) {
    return {
      ok: false,
      status: reservation.reason === "insufficient_credits" ? 402 : 409,
      error: refusalCode(reservation),
      reasons: [],
      credit: creditShortfallExtras(reservation),
    };
  }
  let phase: "model" | "delivery" | "commit" = "model";
  type Failure = Extract<TeacherRunOutcome<R>, { ok: false }>;
  async function refund(failure: Failure): Promise<Failure> {
    if (held || !reservation.ok || !reservation.reservationId) return failure;
    const uncertain: Failure = { ok: false, status: 409, error: "operation_in_progress", reasons: ["refund"] };
    try {
      await refundCredits(service, reservation.reservationId);
      // RPC zaten kapanmış bir işlemde sessizce dönebilir. Yalnız ücretli ve doğrulanmış iadeyi göster.
      if (options.beforeCommit && phase !== "commit" && "cost" in reservation && reservation.cost > 0) {
        const check = await service.from("credit_reservations").select("status")
          .eq("id", reservation.reservationId).eq("user_id", options.userId).maybeSingle();
        if (check.error || check.data?.status !== "refunded") return uncertain;
        return { ...failure, refunded: true };
      }
    } catch {
      // Yanıt belirsizse aynı anahtar korunur, yeni bir kesinti başlatılmaz.
      if (options.beforeCommit) return uncertain;
    }
    return failure;
  }
  const started = options.startedAt ?? Date.now();
  let deadlineTimer: ReturnType<typeof setTimeout> | undefined;
  let calls = 0;
  try {
    const model = contentModel();
    const openai = openaiClient({ apiKey: env.OPENAI_API_KEY, timeout: 120_000, maxRetries: 1 });
    // Öğrenci bekliyor: hızlı işlem. Önceden yazım ve tek ücretli çok parçalı iş (yazılı deneme) normal.
    // Hızlı işlem yalnız Plus/Sigma ve kurucuya (19 Ekim 2026, `fast-access.ts`).
    // Seviye kalibrasyonu (20 Kasım 2026): hazırlığın adı + konu; çizimli videoda görsel yoğunluk satırıyla.
    const profileLoad = studentPedagogyBlock(service, options.userId, pedagogySurface(options.label), {
      prepTitle: options.prepTitle ?? null,
      subject: [options.prepTitle, options.topic].filter(Boolean).join(" ") || null,
      ...(options.label === "teacher_video" ? { calibration: "video" as const } : {}),
    });
    const tier = fastTier(!free && !held && (await fastAllowedFor(service, options.userId)));
    const profile = shared ? "" : await profileLoad;
    const ask: AskJson = async (system, user) => {
      calls += 1;
      const response = await openai.chat.completions.create({
        model,
        response_format: { type: "json_object" },
        ...tier,
        ...(options.reasoningEffort && isReasoningModel(model) ? { reasoning_effort: options.reasoningEffort } : {}),
        messages: [
          { role: "system", content: withStudentProfile(system, profile) },
          { role: "user", content: user },
        ],
      });
      await recordUsage(service, {
        userId: options.userId,
        actionCode: shared ?? (free ? "CONTENT_PREFETCH" : options.actionCode),
        model: billedModel(model, response.service_tier),
        tokensIn: response.usage?.prompt_tokens ?? 0,
        tokensOut: response.usage?.completion_tokens ?? 0,
        reservationId: reservation.reservationId,
      }).catch(() => undefined);
      return parseModelJson(response.choices[0]?.message?.content ?? "");
    };

    const entered = Date.now();
    const deadline = new Promise<typeof DEADLINE>((resolve) => {
      deadlineTimer = setTimeout(() => resolve(DEADLINE), Math.max(1_000, options.hardDeadlineMs ?? HARD_DEADLINE_MS));
    });
    const run = async () => {
      let outcome = await options.work(ask, started).catch((error: unknown) => ({
        ok: false as const,
        reasons: ["model_error"],
        log: { cause: error instanceof Error ? error.message.slice(0, 160) : "unknown" },
      }));
      // 19 Ekim 2026 (ürün sahibi: "oluşturulamadı olmasın"): ilk geçiş düşerse — model hatası ya da
      // denetimden geçen öğe kalmaması — öğrenciye söylemeden önce iş bir kez baştan koşar.
      if (!outcome.ok && Date.now() - started < RETRY_DEADLINE_MS) {
        console.warn(`${options.label}_retry`, {
          topic: options.topic.slice(0, 80),
          calls,
          reasons: outcome.reasons.slice(0, 3).map((reason) => reason.slice(0, 120)),
        });
        outcome = await options.work(ask, started);
      }
      return outcome;
    };

    const raced = await Promise.race([run(), deadline]);
    if (raced === DEADLINE) {
      console.error(`${options.label}_deadline`, { topic: options.topic.slice(0, 80), calls, ms: Date.now() - entered });
      return refund({ ok: false, status: 503, error: "generation_failed", reasons: ["deadline"] });
    }
    const outcome = raced;
    console.info(options.label, { topic: options.topic.slice(0, 80), ok: outcome.ok, calls, ms: Date.now() - started, ...outcome.log });
    if (!outcome.ok) {
      return refund({ ok: false, status: 503, error: "generation_failed", reasons: outcome.reasons.slice(0, 6) });
    }
    if (options.beforeCommit) {
      phase = "delivery";
      if (held || !reservation.reservationId || !("cost" in reservation)) throw new Error("missing_reservation");
      await options.beforeCommit(outcome.result, reservation.reservationId, reservation.cost);
      // Kesinleştirme yanıtı kaybolursa içerik korunur. Tamamlanmış iş aynı anahtarla açılır.
      phase = "commit";
    }
    if (!held && reservation.reservationId) await commitCredits(service, reservation.reservationId);
    return { ok: true, result: outcome.result, calls, ms: Date.now() - started };
  } catch (error) {
    console.error(`${options.label}_failed`, {
      topic: options.topic.slice(0, 80),
      calls,
      cause: error instanceof Error ? error.message.slice(0, 200) : "unknown",
    });
    if (phase === "delivery") return refund({ ok: false, status: 503, error: "delivery_failed", reasons: ["delivery"] });
    if (phase === "commit") return refund({ ok: false, status: 409, error: "operation_in_progress", reasons: ["commit"] });
    return refund({ ok: false, status: 503, error: "generation_failed", reasons: ["model_error"] });
  } finally {
    if (deadlineTimer) clearTimeout(deadlineTimer);
  }
}

/** Üretim yuvasıyla (19 Ekim 2026, Faz 3.2); bkz. `withGenerationSlot`. */
export async function runWithTeacherModel<R>(
  service: SupabaseClient,
  options: Parameters<typeof runWithTeacherModelInner<R>>[1],
): Promise<TeacherRunOutcome<R>> {
  return withGenerationSlot(
    options.charge === false && !options.sharedUsageCode ? "prefetch" : "student",
    () => runWithTeacherModelInner<R>(service, options),
    () => ({ ok: false, status: 503, error: "generation_busy", reasons: [] }),
  );
}
