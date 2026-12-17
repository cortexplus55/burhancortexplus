/**
 * Hazırlık Motoru Aşama 1 (12 Aralık 2026): kalıcı iş kuyruğunun saf kuralları. Okuma ve yazma `prep-jobs.ts`'te.
 * SQL tarafı (göç `20261212120000_prep_jobs.sql`) aynı sayıları kullanır; bekçi test ikisini karşılaştırır.
 */

/** Bayrak: kapalıyken kuyruk hiç kullanılmaz, arka plan işleri bugünkü `after()` yolunda koşar. Varsayılan kapalı. */
export const PREP_ENGINE_JOBS_FLAG = "prep_engine_jobs";

/** Kuyruktaki iş türleri. Aşama 1'de tek iş: hesabın ilk hazırlığının ilk dersinin önden yazımı. */
export const PREP_JOB_KINDS = ["first_lesson", "spine_build", "next_step"] as const;
export type PrepJobKind = (typeof PREP_JOB_KINDS)[number];

/** 4. başarısızlıkta iş "dead" olur ve Sentry'ye düşer. */
export const PREP_JOB_MAX_ATTEMPTS = 4;
/** Kira süresi (SQL'de `interval '5 minutes'`). */
export const PREP_JOB_LEASE_MS = 5 * 60_000;
/** Bir işçi turunda en çok bu kadar iş alınır (aynı anda koşar). */
export const PREP_JOB_BATCH = 4;

/** Deneme sayısından sonraki bekleme (SQL `prep_job_backoff` ile aynı): 30 sn, 2 dk, 10 dk. */
export function prepJobBackoffMs(attempts: number): number {
  if (attempts <= 1) return 30_000;
  if (attempts === 2) return 2 * 60_000;
  return 10 * 60_000;
}

/** Aynı hazırlık ve adım için tek iş: `<hazırlık>:<tür>[:<adım>]`. */
export function prepJobKey(prepId: string, kind: PrepJobKind, step?: string | null): string {
  return step ? `${prepId}:${kind}:${step}` : `${prepId}:${kind}`;
}

export function isPrepJobKind(value: unknown): value is PrepJobKind {
  return typeof value === "string" && (PREP_JOB_KINDS as readonly string[]).includes(value);
}

/** Tablo ya da işlev canlıda yoksa (göç uygulanmadı): kuyruk "yok" sayılır, hata değil. */
export function prepJobsUnavailable(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const code = String((error as { code?: unknown }).code ?? "");
  const message = String((error as { message?: unknown }).message ?? "");
  return (
    code === "42P01" ||
    code === "42883" ||
    code === "PGRST202" ||
    code === "PGRST205" ||
    /does not exist|could not find the (function|table)/i.test(message)
  );
}

/** Önden yazım isteğinin geçici sonuçları yeniden denenir; uygunluk kararları (ikinci hazırlık, kredi …) denenmez. */
export const FIRST_LESSON_RETRY_REASONS: readonly string[] = ["facts_unavailable", "flag_failed", "request_failed"];

/** İş kaydındaki iç istek kökeni: yalnız http(s) kök adresi. */
export function jobOrigin(payload: unknown): string | null {
  if (!payload || typeof payload !== "object") return null;
  const raw = (payload as { origin?: unknown }).origin;
  if (typeof raw !== "string") return null;
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    return url.origin;
  } catch {
    return null;
  }
}
