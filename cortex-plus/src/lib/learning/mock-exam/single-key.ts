import { validOptions } from "@/lib/learning/answer-key";

/** Only on the server while an exam is active. Never serialize a key to the runner. */
export type ExamKeyRow = {
  question_type?: string | null;
  options?: unknown;
  correct_answer?: unknown;
  correct_answers?: unknown;
};

/**
 * A deneme has one answer at one index. The old singular column used to
 * mirror only the first of several answers. Neither column wins a conflict.
 * Match literal option text, including formulas such as |x|, before assuming
 * a vertical bar separates answers. Never split or truncate a stored key.
 */
export function singleExamKey(row: ExamKeyRow): string | null {
  if (row.question_type === "multi_mcq") return null;
  const choices = row.question_type === "true_false" && (row.options == null || (Array.isArray(row.options) && !row.options.length))
    ? ["Doğru", "Yanlış"] : row.options;
  if (!validOptions(choices)) return null;
  const many = row.correct_answers;
  const one = row.correct_answer;
  if (many != null && !Array.isArray(many)) return null;
  if (one != null && typeof one !== "string") return null;
  if (many?.length && (many.length !== 1 || typeof many[0] !== "string" || !many[0].trim())) return null;
  const key = (one ?? "").trim() || (many?.[0] ?? "").trim();
  if (!key || (many?.length && many[0].trim() !== key)) return null;
  const options = choices.map((option) => option.trim());
  if (!options.includes(key)) return null;
  // Do not normalize away mathematical punctuation or change variable case.
  const normalized = options.map((option) => option.normalize("NFC").replace(/\s+/gu, " "));
  return new Set(normalized).size === options.length ? key : null;
}

/** Open response and numeric items have no options and use their own rubric. */
export function isUsableExamQuestion(row: ExamKeyRow): boolean {
  if (row.question_type === "multi_mcq") return false;
  if (row.options != null && !Array.isArray(row.options)) return false;
  if (row.question_type === "true_false" || row.question_type === "mcq" || row.options?.length) return singleExamKey(row) !== null;
  return true;
}

/** İlk açılıştaki sayı kayıtlı plandan gelir. İptal sonrası devam eden oturumu yeniden başlatma. */
export function firstExamSize(exam: { started_at?: unknown; blueprint?: unknown }): number | null {
  if (exam.started_at) return null;
  const count = (exam.blueprint as { questionCount?: unknown } | null)?.questionCount;
  if (count == null) return null; // Sayı taahhüdü olmayan eski kayıt.
  return typeof count === "number" && Number.isSafeInteger(count) && count > 0 ? count : -1;
}

export const INCOMPLETE_EXAM = "Soruların tamamı doğrulanamadı. Süre başlamadı. Biraz sonra aynı denemeyi yeniden aç.";
