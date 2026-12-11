/**
 * Hazırlık hattının sağlığı (12 Aralık 2026, Hazırlık Motoru Aşama 0). Saf: ham sayılardan tek kart. Okuma
 * `prep-health-load.ts`'te; kalıcı iş kuyruğu (Aşama 1) gelene kadar ölçü var olan tablolardan:
 * - son 1 saatte başarısız iş: ders üretim hatası kaydı (`lesson_generation_failures`) + "failed" düşen yol adımı;
 * - uzun süren kira: 10 dakikadan uzun ilerlemeyen "creating" adımı ve "processing"te kalan belge (son 24 saat);
 * - en eski bekleyen adım: hazırlığa bağlanmayı bekleyen en eski materyal (pencereli işleme). Bu yalnız bilgi:
 *   taranmış kitap öğrenci ilerledikçe okunur (bilerek bekler), alarm vermez.
 */

export type PrepHealthStats = {
  failedLastHour: number;
  staleLeases: number;
  stuckDocuments: number;
  oldestPendingMinutes: number | null;
};

export type PrepHealthLevel = "ok" | "warning" | "critical" | "unknown";

export type PrepHealthCheck = {
  id: "prep";
  label: string;
  level: PrepHealthLevel;
  summary: string;
  detail?: string | null;
};

export const PREP_HEALTH_LABEL = "Hazırlık hattı";
/** Uzun süren kira: ilerlemeyen yazım bu kadar sonra takılı sayılır. */
export const PREP_STALE_LEASE_MS = 10 * 60_000;
/** Takılı sayılan kaydın en eskisi: bundan eskisi günlük bakımın işi, alarmı sürekli açık tutmasın. */
export const PREP_STALE_WINDOW_MS = 24 * 60 * 60_000;
export const PREP_FAILED_WARNING = 10;
export const PREP_FAILED_CRITICAL = 40;
export const PREP_STALE_WARNING = 3;

export function evaluatePrepHealth(stats: PrepHealthStats | null): PrepHealthCheck {
  const base = { id: "prep" as const, label: PREP_HEALTH_LABEL };
  if (!stats) return { ...base, level: "unknown", summary: "Hazırlık kayıtları okunamadı" };
  const stuck = stats.staleLeases + stats.stuckDocuments;
  const summary = `Son 1 saat: ${stats.failedLastHour} başarısız iş · ${stuck} takılı iş`;
  const detail =
    stats.oldestPendingMinutes == null
      ? null
      : `En eski bekleyen materyal: ${formatMinutes(stats.oldestPendingMinutes)} (kitap öğrenci ilerledikçe okunur)`;
  const level: PrepHealthLevel =
    stats.failedLastHour >= PREP_FAILED_CRITICAL
      ? "critical"
      : stats.failedLastHour >= PREP_FAILED_WARNING || stuck >= PREP_STALE_WARNING
        ? "warning"
        : "ok";
  return { ...base, level, summary, detail };
}

function formatMinutes(minutes: number): string {
  if (minutes < 60) return `${Math.round(minutes)} dk`;
  if (minutes < 48 * 60) return `${Math.round(minutes / 60)} saat`;
  return `${Math.round(minutes / (24 * 60))} gün`;
}
