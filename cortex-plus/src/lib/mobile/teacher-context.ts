import type { CockpitPrep } from "@/lib/learning/home-cockpit-model";
import { prepDayBadge } from "@/lib/mobile/home";

/**
 * Öğretmen ekranının bağlam şeridi (10 Aralık 2026, mobil PR-6): saf veri. "Genel" seçilince mesaj hiçbir hazırlığın
 * bağlamında gitmez; hazırlık seçilince `contextPrepId` o hazırlıktır. Konu kilidi yok (`TOPIC_FREEDOM_RULE` aynen).
 */
export const GENERAL_CONTEXT_LABEL = "Genel";
export const TEACHER_CONTEXT_TITLE = "Neyle ilgili konuşalım?";

export type TeacherContextOption = {
  id: string;
  title: string;
  detail: string | null;
};

/** Seçici satırları: ana ekranın hazırlıkları (kalan gün, yüzde); ana ekran yoksa yalnız en son çalışılan hazırlık. */
export function teacherContextOptions(
  preps: readonly Pick<CockpitPrep, "id" | "title" | "daysLeft" | "progress">[],
  fallback: { id: string; title: string } | null,
): TeacherContextOption[] {
  if (preps.length) {
    return preps.map((prep) => ({
      id: prep.id,
      title: prep.title,
      detail: [prepDayBadge(prep.daysLeft ?? null), prep.progress ? `%${prep.progress.pct}` : null]
        .filter(Boolean)
        .join(" · "),
    }));
  }
  return fallback
    ? [{ id: fallback.id, title: fallback.title, detail: null }]
    : [];
}

/**
 * Mesajın bağlamı: elle verilen bağlam önce (karşılama kartı, materyal), sonra öğrencinin şeritte seçtiği; "Genel"
 * seçildiyse yok. Şerit hiç değişmediyse bugünkü kural (ana ekranın seçimi, yoksa en son çalışılan hazırlık).
 */
export function resolveContextPrepId(input: {
  explicit?: string | null;
  general: boolean;
  cockpit: string | null;
  fallback: string | null;
}): string | undefined {
  if (input.explicit) return input.explicit;
  if (input.general) return undefined;
  return input.cockpit ?? input.fallback ?? undefined;
}
