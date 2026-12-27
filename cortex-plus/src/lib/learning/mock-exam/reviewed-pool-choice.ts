import type { PoolExamItem } from "./pool-pick";
import { singleExamKey } from "./single-key";
import { examChoiceConsistent } from "./publication-key";
import { isValidChoiceIndex } from "../answer-key";

/** Durumu "verified" olan havuz sorusunda dahi son anahtarı, açıklamayı ve bağımsız inceleme kaydını doğrula. */
export function reviewedPoolChoice(item: PoolExamItem & { qa?: { verified_by?: unknown } | null }): boolean {
  const reviewer = item.qa?.verified_by;
  if (typeof reviewer !== "string" || !reviewer.trim() || !item.explanation?.trim()) return false;
  if (!isValidChoiceIndex(item.choices, item.answer) || !item.choices.every(choice => typeof choice === "string")) return false;
  const options = item.choices.map(choice => String(choice).trim());
  const answer = options[item.answer];
  if (singleExamKey({ question_type: "mcq", options, correct_answer: answer }) === null) return false;
  return examChoiceConsistent({
    text: item.stem, options, correctAnswers: [answer], explanation: item.explanation, optionWhy: [],
  });
}
