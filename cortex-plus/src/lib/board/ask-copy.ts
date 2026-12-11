/**
 * "Sıra sende" tepkilerinin seslendirilen cümleleri (11 Aralık 2026). Yerleşim bunları ses belirtecine koyar
 * (`layout.ts`); çalışma anında aynı metin altyazıda görünür (`ask.ts`). Kod bilgi yazmaz: ipucu ve açıklama
 * senaryodan gelir, burada yalnız çerçeve var.
 */

export const ASK_COPY = {
  kicker: "Sıra sende",
  inputHint: "Yukarıdan bir cevap seç",
  hintLead: "İpucu:",
  retry: "Bir daha dene.",
  correctLead: "Doğru!",
  revealLead: "Doğrusu:",
  noHintRetry: "Olmadı. Seçenekleri bir daha düşün ve tekrar dene.",
} as const;

export function askSpeech(input: { options: readonly string[]; correct: number; hint: string; explanation: string }): {
  hint: string;
  correct: string;
  reveal: string;
} {
  const answer = input.options[input.correct] ?? "";
  return {
    hint: input.hint ? `${ASK_COPY.hintLead} ${input.hint} ${ASK_COPY.retry}` : ASK_COPY.noHintRetry,
    correct: `${ASK_COPY.correctLead} ${input.explanation}`.trim(),
    reveal: `${ASK_COPY.revealLead} ${answer}. ${input.explanation}`.trim(),
  };
}
