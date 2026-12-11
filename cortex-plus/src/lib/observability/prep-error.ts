import * as Sentry from "@sentry/nextjs";

/**
 * Hazırlık hattının hata görünürlüğü (12 Aralık 2026, Hazırlık Motoru Aşama 0). Kurulum, konu haritası, ders üretimi
 * ve adım tamamlama yollarındaki hatalar yalnız konsola yazılıyordu; Sentry yalnız yakalanmamış istek hatasını
 * görüyordu (`onRequestError`). Bu yardımcı yakalanan hatayı da Sentry'ye `area: prep` ve adım etiketiyle gönderir.
 *
 * Davranış değiştirmez: asla fırlatmaz, akışı beklemez. Sentry adresi tanımlı değilse (yerel, test) çağrı hiçbir şey
 * yapmaz. Öğrenci verisi gönderilmez: yalnız hazırlık kimliği (UUID), adım adı ve kısa bağlam; metin ve gövde yok.
 */

export type PrepErrorContext = {
  /** Adım adı: `create`, `intake`, `outline`, `lesson`, `node_complete` … */
  step: string;
  prepId?: string | null;
  /** Kodlu olay adı (`node_complete_path_change_failed` gibi). */
  code?: string;
  /** Yalnız kısa, kişisel olmayan alanlar (kimlik, tür, sayı). */
  extra?: Record<string, string | number | boolean | null | undefined>;
};

/** Bütün hazırlık olaylarının ortak etiketi; Aşama 1+ bayrak adı `flag` etiketiyle ayrıca eklenir. */
export const PREP_ERROR_AREA = "prep";

export function reportPrepError(error: unknown, context: PrepErrorContext, flag?: string): void {
  try {
    const err = error instanceof Error ? error : new Error(typeof error === "string" ? error : errorMessage(error));
    Sentry.captureException(err, {
      tags: {
        area: PREP_ERROR_AREA,
        prep_step: context.step,
        ...(context.code ? { prep_code: context.code } : {}),
        ...(flag ? { flag } : {}),
      },
      extra: { prepId: context.prepId ?? null, ...(context.extra ?? {}) },
    });
  } catch {
    // Görünürlük asla akışı bozmaz.
  }
}

function errorMessage(error: unknown): string {
  if (error && typeof error === "object" && "message" in error && typeof (error as { message: unknown }).message === "string")
    return (error as { message: string }).message;
  try {
    return JSON.stringify(error)?.slice(0, 300) ?? "unknown";
  } catch {
    return "unknown";
  }
}
