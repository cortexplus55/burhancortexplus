/*
  P10 (17 Aralık 2026, bayrak `ui.v2.sik`): cevap şıklarının tek durum dili. Konu testi, ders içi test, deneme, düello,
  günü gelen tekrar, Çalışma Stüdyosu testi ve ikiz soru aynı kancayı (`data-cx-option`, `data-cx-letter`) yazar; yeni
  görünüm tek CSS'ten (`ui-v2-sik.css`). Mantık değişmez: şık sayısı veriden gelir (lise, YKS, akademik 5; LGS 4).
*/

export type AnswerOptionState = "idle" | "selected" | "right" | "wrong" | "missed";

/** Ekran okuyucu metni (bayrak açıkken, cevaptan sonra). */
export const ANSWER_OPTION_STATUS: Partial<Record<AnswerOptionState, string>> = {
  right: "Doğru",
  wrong: "Yanlış",
  missed: "Kaçırıldı",
};

/**
 * Şıkkın durumu. Cevaptan önce yalnız seçili/boşta. Cevaptan sonra seçilen doğru "right", seçilen yanlış "wrong";
 * seçilmeyen doğru tek cevaplıda "right" (öğrenci doğruyu açıklamadan aramasın, 19 Ekim 2026), çok cevaplıda "missed".
 */
export function answerOptionState(input: {
  revealed: boolean;
  selected: boolean;
  correct: boolean;
  multi?: boolean;
}): AnswerOptionState {
  const { revealed, selected, correct, multi = false } = input;
  if (!revealed) return selected ? "selected" : "idle";
  if (correct) return selected || !multi ? "right" : "missed";
  return selected ? "wrong" : "idle";
}
