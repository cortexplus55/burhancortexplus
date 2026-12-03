/**
 * Merkezi Kredi, kilitli kural D (3 Aralık 2026, Burhan): üretilmiş içeriği tekrar açmak ya da aynı soruları tekrar
 * çözmek 0 Kredi ("Açıldı · 0 Kredi"); sıfırdan yeni set istemek düğmede kredisiyle yazılır ("Yeni Sorularla Üret ·
 * 4 Kredi"). Tutarlar tek kaynaktan (`config.ts` `CREDIT_COSTS`); bu dosya yalnız türü özelliğe eşler ve düğme
 * metnini kurar. İstemci ve sunucu aynı işlevi okur. Öğrenciye dönük metinde "yapay zeka" / "AI" yazılmaz.
 */
import { CREDIT_COSTS, creditLabel, type FeatureKey } from "@/lib/credits/config";

/** Kayıtlı içerik yeniden açıldığında ekrandaki rozet. */
export const REOPENED_BADGE = "Açıldı · 0 Kredi";

/** Kayıtlı içerik listeleri (/quizler, /flashcardlar): tekrar açmak ve çözmek ücretsiz. */
export const SAVED_LIST_NOTE = `Kayıtlı setlerin silinmez · ${REOPENED_BADGE}`;

/** Önceki setlerin listesi (0 Kredi erişim). */
export const PREVIOUS_SETS_TITLE = "Önceki setler";
export const PREVIOUS_SETS_NOTE = "Önceki setlerin silinmez; her biri 0 Kredi ile açılır.";

/**
 * Yol adımı türü → özellik (tarife). Sunucunun keseceği eylem koduyla aynı tutar (bekçi test `actionForKind`'le
 * karşılaştırır). Yeni set üretilemeyen türler (yerel oturumlar, Hazırsın) null.
 */
const KIND_FEATURE: Readonly<Record<string, FeatureKey>> = {
  lesson: "lesson",
  quiz: "quiz",
  gaps: "quiz",
  qa: "practice_set",
  true_false: "true_false",
  flashcards: "flashcards",
  spaced: "spaced_review",
  podcast: "podcast",
  oral: "oral_exam",
  written_exam: "written_exam",
};

export function regenerateFeature(kind: string): FeatureKey | null {
  return KIND_FEATURE[kind] ?? null;
}

/** Yeni set üretimi açık olan yol adımı türleri (sonuç ekranındaki düğme). */
export const REGENERATE_KINDS: ReadonlySet<string> = new Set(Object.keys(KIND_FEATURE));

export function regenerateCredits(kind: string): number | null {
  const feature = regenerateFeature(kind);
  return feature ? CREDIT_COSTS[feature] : null;
}

/** Türe uygun ad: soru setleri "Yeni Sorularla Üret", kart "Yeni Kartlarla Üret", ders "Farklı anlat" (yeni anlatım). */
function verb(kind: string): string {
  if (kind === "lesson") return "Farklı anlat";
  if (kind === "flashcards" || kind === "spaced") return "Yeni Kartlarla Üret";
  if (kind === "true_false") return "Yeni Önermelerle Üret";
  if (kind === "podcast") return "Yeniden Üret";
  return "Yeni Sorularla Üret";
}

/** "Yeni Sorularla Üret · 4 Kredi" (ders: "Farklı anlat · 5 Kredi"); türde yeni set yoksa null. */
export function regenerateLabel(kind: string): string | null {
  const credits = regenerateCredits(kind);
  return credits === null ? null : `${verb(kind)} · ${creditLabel(credits)}`;
}

/** Çalışma Stüdyosu sonuçları: stüdyonun özelliğiyle aynı tarife. */
export function studioRegenerateLabel(feature: FeatureKey, verbText = "Yeni Sorularla Üret"): string {
  return `${verbText} · ${creditLabel(CREDIT_COSTS[feature])}`;
}

/** "Tekrar çöz · 0 Kredi": aynı seti yeniden açmak. */
export function reopenLabel(text = "Tekrar çöz"): string {
  return `${text} · ${creditLabel(CREDIT_COSTS.reopen)}`;
}

export type PreviousSet = {
  /** Adımın deneme kaydı (yol) ya da stüdyonun set kimliği. */
  id: string;
  /** ISO tarih. */
  createdAt: string;
  score?: number | null;
  total?: number | null;
};

/** "1. set · 3 Ara · 4/5": ekranda sade satır. */
export function previousSetLine(set: PreviousSet, index: number): string {
  const date = new Date(set.createdAt);
  const day = Number.isFinite(date.getTime())
    ? date.toLocaleDateString("tr-TR", { day: "numeric", month: "short", timeZone: "Europe/Istanbul" })
    : "";
  const result =
    typeof set.score === "number" && typeof set.total === "number" && set.total > 0 ? `${set.score}/${set.total}` : "";
  return [`${index + 1}. set`, day, result].filter(Boolean).join(" · ");
}
