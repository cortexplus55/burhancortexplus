/** Yol etkinliği ucunun ortak parçaları: türün kredi kodu, hata sınıfı, `after` sarmalayıcıları, cüzdan ve kayıt sayısı. */
import "server-only";
import { after } from "next/server";
import { commitCredits, refundCredits } from "@/lib/credits/service";
import { podcastCheckOf } from "@/lib/learning/podcast-check";
import { reportPrepError } from "@/lib/observability/prep-error";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { PlanNodeKind } from "@/lib/learning/exam-prep-plan";

/**
 * Rotanın `maxDuration` değeri (saniye). Next.js rota yapılandırmasını dosyadan düz sayı olarak okur; değer
 * `route.ts`'te de 300 yazılı durur, bekçi test ikisinin aynı kaldığını tutar.
 */
export const NODE_MAX_DURATION_SECONDS = 300;

/** Öğretmen test motorunun yazdığı düğümler (2 Ekim 2026). */
export const TEACHER_QUIZ_KINDS = new Set<PlanNodeKind>(["quiz", "gaps"]);
/** Öğretmen motorlarının konunun çekirdek sayfalarını okuduğu düğümler. */
/** Öğretmen kart motorunun yazdığı düğümler (2 Ekim 2026). */
export const TEACHER_CARD_KINDS = new Set<PlanNodeKind>(["flashcards", "spaced"]);
export const TEACHER_PAGE_KINDS = new Set<PlanNodeKind>([...TEACHER_QUIZ_KINDS, ...TEACHER_CARD_KINDS, "podcast", "true_false"]);

/**
 * Yol adımının kredi kodu (Merkezi Kredi, 3 Aralık 2026; tutar `config.ts` `CREDIT_COSTS`): ders 5, test 4, kartlar 3,
 * kartlarla tekrar 3, doğru/yanlış 3, podcast 15 (sesi dahil), sözlü 4, yazılı deneme 12 (notlandırma dahil); Soru-Cevap,
 * odaklı pratik, son kontrol, zayıf nokta ve hazır olma (pratik seti) 4.
 */
export type NodeActionCode =
  | "STUDY_PLAN_GENERATE"
  | "QUIZ_GENERATE"
  | "FLASHCARD_GENERATE"
  | "SPACED_REVIEW_GENERATE"
  | "TRUE_FALSE_GENERATE"
  | "PODCAST_GENERATE"
  | "ORAL_EXAM_GENERATE"
  | "PRACTICE_EXAM_GENERATE"
  | "PRACTICE_SET_GENERATE";

export function actionForKind(kind: PlanNodeKind): NodeActionCode {
  switch (kind) {
    case "lesson":
      return "STUDY_PLAN_GENERATE";
    case "quiz":
      return "QUIZ_GENERATE";
    case "flashcards":
      return "FLASHCARD_GENERATE";
    case "spaced":
      return "SPACED_REVIEW_GENERATE";
    case "true_false":
      return "TRUE_FALSE_GENERATE";
    case "podcast":
      return "PODCAST_GENERATE";
    case "oral":
      return "ORAL_EXAM_GENERATE";
    case "written_exam":
      return "PRACTICE_EXAM_GENERATE";
    default:
      // qa, gaps (zayıf nokta), focused (odaklı pratik), final_check, readiness.
      return "PRACTICE_SET_GENERATE";
  }
}

/** Hazır müfredat (havuz) adımının kredi kodu: ders 5, kartlar 3, test 4; öbürleri yol adımının kodu. */
export function poolActionForKind(kind: PlanNodeKind) {
  if (kind === "lesson") return "POOL_LESSON_VIEW" as const;
  if (kind === "flashcards" || kind === "spaced") return "POOL_CARDS" as const;
  if (kind === "quiz") return "POOL_QUIZ" as const;
  return actionForKind(kind);
}

/**
 * Takılı kalan parça parça dersin bekleyen kredisi. Anahtar açılışın kredi anahtarı; ders
 * motoru krediyi bu anahtarla ayırıyor. Kesinleşmiş ya da iade edilmiş kayda dokunulmaz.
 */
export async function settlePendingStart(
  service: SupabaseClient,
  input: { userId: string; key: string; outcome: "commit" | "refund" },
) {
  const { data } = await service
    .from("credit_reservations")
    .select("id")
    .eq("user_id", input.userId)
    .eq("idempotency_key", input.key)
    .eq("status", "pending")
    .maybeSingle();
  if (!data?.id) return;
  const settle = input.outcome === "commit" ? commitCredits : refundCredits;
  await settle(service, data.id as string).catch(
    onNodeFailure("node_credit_settle_failed", { reservationId: data.id, outcome: input.outcome, site: "pending_start" }),
  );
}

/** Hata nedeni günlüğe kısa ve kararlı biçimde (Error, Supabase hata nesnesi ya da bilinmeyen). */
export function failureCause(error: unknown): string {
  if (error instanceof Error) return error.message.slice(0, 160);
  if (error && typeof error === "object" && "message" in error) {
    return String((error as { message: unknown }).message).slice(0, 160);
  }
  return "unknown";
}

/**
 * Ölümcül olmayan yan iş düştü (6 Kasım 2026): akış sürer, ama hata sessizce yutulmaz; kararlı bir kodla
 * günlüğe düşer. Yalnız hata anında çağrılır — başarılı yolda günlük satırı yazılmaz.
 */
export function logNodeFailure(code: string, context: Record<string, unknown>, error: unknown) {
  console.error(code, { ...context, cause: failureCause(error) });
  // Aşama 0 (12 Aralık 2026): aynı olay Sentry'ye de, hazırlık ve adım etiketiyle (yalnız kimlikler, metin yok).
  reportPrepError(error, {
    step: nodeStep(code),
    code,
    prepId: typeof context.prepId === "string" ? context.prepId : null,
    extra: shortIds(context),
  });
}

/** `node_complete_*` → `node_complete`, `node_lesson_*` → `node_lesson`: Sentry'de adım etiketi. */
function nodeStep(code: string): string {
  const parts = code.split("_");
  return parts.length >= 2 ? parts.slice(0, 2).join("_") : code;
}

/** Bağlamdan yalnız kısa kimlik, sayı ve evet/hayır alanları (serbest metin gönderilmez). */
function shortIds(context: Record<string, unknown>): Record<string, string | number | boolean | null> {
  const out: Record<string, string | number | boolean | null> = {};
  for (const [key, value] of Object.entries(context)) {
    if (typeof value === "number" || typeof value === "boolean" || value === null) out[key] = value;
    else if (typeof value === "string" && value.length <= 64 && /^[\w:.-]+$/.test(value)) out[key] = value;
  }
  return out;
}

/**
 * Supabase yazımı: `{ error }` sonucu ve ağ reddi günlüğe yazılır, asla fırlatılmaz. Yazım beklenir
 * (RPC'den önce inmesi gereken kayıtlar için sıra korunur).
 */
export async function awaitLoggedWrite(
  code: string,
  context: Record<string, unknown>,
  write: PromiseLike<unknown>,
): Promise<void> {
  try {
    const result = (await write) as { error?: unknown } | null | undefined;
    if (result && typeof result === "object" && result.error) logNodeFailure(code, context, result.error);
  } catch (error) {
    logNodeFailure(code, context, error);
  }
}

/** `.catch(...)` için: reddi yutmadan günlüğe yazar, `fallback` döndürür (varsayılan `undefined`). */
export function onNodeFailure<T = undefined>(code: string, context: Record<string, unknown>, fallback?: T) {
  return (error: unknown): T => {
    logNodeFailure(code, context, error);
    return fallback as T;
  };
}

/** `after` yalnız bir istek içinde çalışır; rotayı doğrudan çağıran birim testlerinde arka plan işi atlanır. */
export function afterResponse(task: () => unknown) {
  try {
    after(task);
  } catch {
    // İstek dışı: yapılacak arka plan işi yok.
  }
}

/** `after` kurulabildi mi: kurulamazsa (istek dışı) çağıran işi yanıt içinde koşar. */
export function scheduleAfter(task: () => Promise<unknown>): boolean {
  try {
    after(task);
    return true;
  } catch {
    return false;
  }
}

/** Arka plan notlandırmasının içinde zaten yanıt sonrasındayız: iş beklenerek koşar. */
export function deferTask(task: () => Promise<unknown> | unknown, background: boolean) {
  if (!background) {
    afterResponse(task);
    return;
  }
  void Promise.resolve()
    .then(task)
    .catch((error: unknown) => logNodeFailure("node_deferred_task_failed", {}, error));
}

export class NodeGenerationError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    public readonly reasons: string[] = [],
    /** Yetersiz kredide 402 gövdesinin ayrıntısı (`required`, `available`, `deficit`). */
    public readonly extras: Record<string, unknown> = {},
  ) {
    super(code);
  }
}

/**
 * Başarılı üretimden sonra cüzdan (Merkezi Kredi, 3 Aralık 2026): `balance` toplam kullanılabilir kredi = süresi
 * geçmemiş Paket Kredisi + Ek Kredi (alan adı istemci uyumluluğu için aynı).
 */
export async function readWalletBalance(
  service: SupabaseClient,
  userId: string,
): Promise<{ balance?: number }> {
  const { data } = await service
    .from("credit_wallets")
    .select("period_credits, period_expires_at, bonus_topup_credits")
    .eq("user_id", userId)
    .maybeSingle();
  if (!data) return {};
  const row = data as { period_credits?: unknown; period_expires_at?: unknown; bonus_topup_credits?: unknown };
  const expiresAt = typeof row.period_expires_at === "string" ? Date.parse(row.period_expires_at) : null;
  const period = expiresAt !== null && expiresAt <= Date.now() ? 0 : Math.max(0, Number(row.period_credits ?? 0) || 0);
  const bonus = Math.max(0, Number(row.bonus_topup_credits ?? 0) || 0);
  return { balance: period + bonus };
}

export function countTotal(kind: PlanNodeKind, payload: Record<string, unknown>) {
  if (payload.type === "quiz") return ((payload.questions as unknown[]) ?? []).length;
  if (payload.type === "true_false") return ((payload.items as unknown[]) ?? []).length;
  if (payload.type === "cards") return Math.max(1, ((payload.cards as unknown[]) ?? []).length);
  if (payload.type === "oral") return ((payload.questions as unknown[]) ?? []).length;
  // Dinleme kontrolü varsa soru sayısı; atlanırsa tamamlama yine 1/1 yazar (`scorePodcastCheck`).
  if (payload.type === "podcast") return podcastCheckOf(payload).length || 1;
  return 1;
}
