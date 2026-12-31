import { mcqAnswerMismatch, reasonAffirms } from "@/lib/learning/answer-consistency";
import { mockDraftHasAnswerKey as hasStoredAnswerKey } from "@/lib/learning/answer-key";
import { singleAnswerIntegrityIssues } from "@/lib/learning/question-integrity";
import { singleChoiceVerdict } from "@/lib/learning/single-choice-guard";
import { directNumberConflict, examReviewDigest } from "./independent-review";
import type { MockExamQuestionDraft } from "./types";

// “I ve III” gibi birleşik bir seçenek tek cevap olabilir. Doğrudan birden
// fazla şık işaretleten yönerge ise tek bir anahtarla yayımlanamaz.
function asksForSeveralChoices(text: string, options: string[]): boolean {
  const stem = text.normalize("NFKC").toLocaleLowerCase("tr").replace(/\s+/gu, " ");
  if (/(?:birden (?:çok|fazla) (?:doğru|yanlış|şık|seçenek|cevap)|(?:tümünü|hepsini) (?:işaretle|seç))/u.test(stem)) return true;
  if (/(?:select|choose|mark) (?:all|multiple|two|three)\b|which of (?:the )?following are\b/u.test(stem)) return true;
  const plural = /(?:^|[^\p{L}])(?:hangileri\p{L}*|hangi (?:ifadeler|önermeler|yargılar|seçenekler|şıklar) (?:doğru|yanlış))/u;
  const combined = options.some(option =>
    /^(?:yalnız(?:ca)? |sadece )?(?:[ivx]+|\d+)(?:\s*(?:,|ve|ile|veya|-)\s*(?:[ivx]+|\d+))+[.]?$/iu.test(option.trim()),
  );
  return plural.test(stem) && !combined;
}

/** Yalnız yeni bir kâğıda girecek adaylar. Eski sınavı okuma ya da yeniden puanlama işlemi değildir. */
export function mockDraftHasAnswerKey(draft: MockExamQuestionDraft): boolean {
  if (!draft || draft.type === "multi_mcq" || !Array.isArray(draft.correctAnswers)) return false;
  if (!hasStoredAnswerKey(draft)) return false;
  if (draft.type !== "mcq") {
    return draft.type === "true_false" ? draft.correctAnswers.length === 1 : !draft.options?.length;
  }
  if (!examChoiceConsistent(draft)) return false;
  return draft.examReview === examReviewDigest(draft, draft.correctAnswers[0]);
}

/** Hem bağımsız çözücünün hem de doğrulanmış bankanın sorularını son içerikle denetle. */
export function examChoiceConsistent({
  options, correctAnswers, text, explanation, optionWhy,
}: Pick<MockExamQuestionDraft, "options" | "correctAnswers" | "text" | "explanation" | "optionWhy">): boolean {
  if (!text?.trim() || !Array.isArray(options) || !options.every(option => typeof option === "string")) return false;
  if (correctAnswers.length !== 1 || !options.includes(correctAnswers[0])) return false;
  if (directNumberConflict(text, options, correctAnswers[0])) return false;
  if (optionWhy?.length && (optionWhy.length !== options.length || optionWhy.some(why => typeof why !== "string"))) return false;
  const key = singleChoiceVerdict({ options, text, correct: correctAnswers });
  if (!key.ok || asksForSeveralChoices(text, options)) return false;
  const check = { type: "mcq", prompt: text, options, answerIndex: key.correctOptionIndex, explanation };
  if (singleAnswerIntegrityIssues(check).length || mcqAnswerMismatch({ ...check, optionWhy })) return false;
  // Olumsuz köklerde diğer önermelerin doğru olması beklenir.
  const stem = text.normalize("NFC").toLocaleLowerCase("tr").replace(/\s+/gu, " ").trim();
  // Öyküdeki “yanlış yaptı” veya “değil” soru yönünü belirlemez.
  // Son cümledeki istemi oku. “Yanlış olan hangisidir?” de olumsuzdur.
  const prompt = stem.split(/[.!?]\s+/u).at(-1) ?? "";
  const negative = /(?:^|[^\p{L}])(?:yanlış(?:tır)?|hatalı(?:dır)?|değil(?:dir)?|söylenemez|yer almaz|bulunmaz)[?.!\s]*$/u.test(prompt) ||
    /(?:^|[^\p{L}])(?:yanlış|hatalı|doğru olmayan) (?:olan )?(?:(?:ifade|yargı|seçenek|önerme) )?hangisidir[?.!\s]*$/u.test(prompt) ||
    /(?:^|[^\p{L}])hariç(?:[?.!\s]*$|[, ]+(?:diğerleri|hepsi|tümü)\s)/u.test(prompt) ||
    /\b(?:incorrect|false|except)\b/iu.test(prompt);
  if (optionWhy?.length === options.length && !negative) {
    if (optionWhy.filter(reasonAffirms).length > 1) return false;
  }
  return true;
}
