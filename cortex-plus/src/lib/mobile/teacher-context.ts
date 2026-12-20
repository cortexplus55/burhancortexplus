import type { CockpitPrep } from "@/lib/learning/home-cockpit-model";
import type { VoiceSourceMode } from "@/lib/tutor/realtime/config";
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
 * Doğrudan seçili belgeye hazırlık karışmaz. Diğer mesajlarda elle verilen bağlam önce (karşılama kartı, materyal), sonra öğrencinin şeritte seçtiği; "Genel"
 * seçildiyse yok. Şerit hiç değişmediyse bugünkü kural (ana ekranın seçimi, yoksa en son çalışılan hazırlık).
 */
export function resolveContextPrepId(input: {
  explicit?: string | null;
  documentId?: string;
  general: boolean;
  cockpit: string | null;
  fallback: string | null;
}): string | undefined {
  if (input.documentId) return undefined;
  if (input.explicit) return input.explicit;
  if (input.general) return undefined;
  return input.cockpit ?? input.fallback ?? undefined;
}

/** Öğrencinin "Konuş"a dokunduğu anda ekranda seçili olan kaynak.
 * Bir belge doğrudan açılmışsa son çalışılan hazırlık o belgeye ait olmayabilir.
 * Hazırlığın kendi sayfasından açılan belgede ise sunucu iki kimliği birlikte doğrular. */
export function resolveVoiceSource(input: {
  prepId?: string;
  contextPrepId?: string;
  contextTitle?: string | null;
  documentId?: string;
  documentTitle?: string;
  documentsOnly: boolean;
}): { prepId: string | null; documentId: string | null; sourceMode: VoiceSourceMode; sourceLabel: string } {
  const documentId = input.documentId || null;
  const prepId = input.prepId || (documentId ? null : input.contextPrepId ?? null);
  const sourceMode = input.documentsOnly ? "only" : documentId || prepId ? "mixed" : "general";
  const sourceLabel = documentId ? input.documentTitle?.trim() || "Seçili belge"
    : prepId ? input.contextTitle?.trim() || "Seçili hazırlık"
    : input.documentsOnly ? "Yalnızca belgem" : GENERAL_CONTEXT_LABEL;
  return { prepId, documentId, sourceMode, sourceLabel };
}
