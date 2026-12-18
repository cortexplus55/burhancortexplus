import { ANSWER_OPTION_STATUS, type AnswerOptionState } from "@/lib/learning/answer-option";

/** P10: cevaptan sonra şıkkın durumu ekran okuyucuya ("Doğru / Yanlış / Kaçırıldı"). Yalnız `on` (bayrak) açıkken. */
export function AnswerOptionStatus({ state, on }: { state: AnswerOptionState; on: boolean }) {
  const text = on ? ANSWER_OPTION_STATUS[state] : undefined;
  return text ? (
    <span className="cx-sr-only" data-cx-option-status="">
      {text}
    </span>
  ) : null;
}
