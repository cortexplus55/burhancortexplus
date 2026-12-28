import type { PoolExamItem } from "./pool-pick";
import { singleExamKey } from "./single-key";
import { examChoiceConsistent } from "./publication-key";
import { isValidChoiceIndex } from "../answer-key";
import { poolChoiceDigest } from "@/lib/content-pool/verified-choice";

/** Durumu "verified" olan havuz sorusunda dahi son anahtarı, açıklamayı ve bağımsız inceleme kaydını doğrula. */
export function reviewedPoolChoice(item: PoolExamItem & {
  qa?: { verified_by?: unknown; verified_content_sha256?: unknown } | null;
}): boolean {
  const reviewer = item.qa?.verified_by;
  if (typeof reviewer !== "string" || !reviewer.trim()) return false;
  if (typeof item.stem !== "string" || !item.stem.trim() || typeof item.explanation !== "string" || !item.explanation.trim()) return false;
  if (!isValidChoiceIndex(item.choices, item.answer) || !item.choices.every(choice => typeof choice === "string")) return false;
  // Önceki doğrulanmış kayıtları koru. Yeni bir kaydın içeriği değişmişse yeniden denetlenmesi gerekir.
  const digest = item.qa?.verified_content_sha256;
  if (digest !== undefined && digest !== poolChoiceDigest({ ...item, explanation: item.explanation })) return false;
  const options = item.choices.map(choice => String(choice).trim());
  const answer = options[item.answer];
  if (singleExamKey({ question_type: "mcq", options, correct_answer: answer }) === null) return false;
  return examChoiceConsistent({
    text: item.stem, options, correctAnswers: [answer], explanation: item.explanation, optionWhy: [],
  });
}
