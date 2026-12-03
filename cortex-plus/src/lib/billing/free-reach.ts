import type { ActionCode } from "@/lib/env";
import { FREE_TIER_SENTENCE, type FreeMeter } from "@/lib/billing/free-meters";

/**
 * Kredi kapısının cümleleri (Merkezi Kredi, 3 Aralık 2026, Burhan): paket bazlı özellik kilidi yok. Hiçbir iş
 * "Plus'ta" değildir; her işi kredisi yeten herkes açar. Kapı "doldu" demez, geri sayım göstermez; işin kredi
 * istediğini ve yolu (paket ya da süresiz Ek Kredi) söyler.
 *
 * Eşleme düğüm rotasındaki `actionForKind` ile aynı (bekçi test karşılaştırır).
 */
export const NODE_KIND_ACTION: Record<string, ActionCode> = {
  lesson: "STUDY_PLAN_GENERATE",
  podcast: "PODCAST_GENERATE",
  oral: "ORAL_EXAM_GENERATE",
  flashcards: "FLASHCARD_GENERATE",
  // Merkezi Kredi (3 Aralık 2026): sunucunun eşlemesiyle aynı (`node/shared.ts` actionForKind).
  spaced: "SPACED_REVIEW_GENERATE",
  true_false: "TRUE_FALSE_GENERATE",
  written_exam: "PRACTICE_EXAM_GENERATE",
  qa: "PRACTICE_SET_GENERATE",
  gaps: "PRACTICE_SET_GENERATE",
  focused: "PRACTICE_SET_GENERATE",
  final_check: "PRACTICE_SET_GENERATE",
  readiness: "PRACTICE_SET_GENERATE",
};

export function actionForNodeKind(kind: string): ActionCode {
  return NODE_KIND_ACTION[kind] ?? "QUIZ_GENERATE";
}

const KIND_NAME: Record<string, string> = {
  lesson: "Ders",
  podcast: "Podcast",
  oral: "Sözlü deneme",
  written_exam: "Yazılı deneme",
  flashcards: "Kartlar",
  spaced: "Kartlarla tekrar",
  quiz: "Konu testi",
  true_false: "Doğru / yanlış",
};

/** Ders sayacına düşen işin kapıdaki adı (yol adımı, "Farklı anlat", yeniden yazım). */
export const FREE_LESSON_WORK_NAME = "Bu çalışma";
/** Çalışma Stüdyosu'nda ders sayacına düşen üretimin kapıdaki adı. */
export const STUDIO_GENERATION_NAME = "Stüdyoda test, kart ve doğru/yanlış üretimi";

/**
 * Kapı cümlesi: "doldu" denmez. Merkezi Kredi (3 Aralık 2026, metin temizliği): paket bazlı kilit yok; cümle işin
 * kredi istediğini ve yolu (paket ya da süresiz Ek Kredi) söyler, "Plus'ta" demez.
 */
export function beyondFreeMessage(name: string): string {
  return `${name} için kredin yetmiyor. ${FREE_TIER_SENTENCE.charAt(0).toLocaleUpperCase("tr")}${FREE_TIER_SENTENCE.slice(1)} açık; paket ya da süresiz Ek Kredi alarak devam edebilirsin.`;
}

/**
 * Kredi kapısının cümlesi. Ücretsiz hesapta "doldu" denmez ve geri sayım gösterilmez (`beyondFreeDaily`): kredi
 * yetmiyor; paket ya da süresiz Ek Kredi ile devam edilir. Ücretli hesapta dönemin Paket Kredisi bitmiştir.
 */
export function creditGateCopy(
  kind: string,
  isPremium: boolean,
): { message: string; beyondFreeDaily: boolean; meter?: FreeMeter } {
  const name = KIND_NAME[kind] ?? "Bu etkinlik";
  if (isPremium) return { message: "Bu dönemki Paket Kredin bitti; süresiz Ek Kredi alarak devam edebilirsin.", beyondFreeDaily: false };
  return { message: beyondFreeMessage(KIND_NAME[kind] ? name : FREE_LESSON_WORK_NAME), beyondFreeDaily: true };
}
