/**
 * Çözüm kartından tahtaya (11 Aralık 2026): çözücünün çözümü düz metin olarak sekme belleğine yazılır, tahta yazarı
 * anlatımı bu çözümle tutarlı kurar. Saf.
 */
export type BoardSolutionInput = {
  question: string;
  steps: readonly { title?: string; say: string; math?: string }[];
  answerLine?: string | null;
};

export const BOARD_SOLUTION_MAX = 4000;

export function boardSolutionText(input: BoardSolutionInput): string {
  const lines = [`Soru: ${input.question.trim()}`];
  input.steps.forEach((step, index) => {
    const head = step.title?.trim() ? `${index + 1}. ${step.title.trim()}: ` : `${index + 1}. `;
    lines.push(`${head}${step.say.trim()}${step.math?.trim() ? ` (${step.math.trim()})` : ""}`);
  });
  if (input.answerLine?.trim()) lines.push(`Cevap: ${input.answerLine.trim()}`);
  return lines.join("\n").slice(0, BOARD_SOLUTION_MAX);
}

/** Tahtanın sorusu: çözülen sorunun kendisi (çok uzunsa kısaltılır). */
export function boardQuestionFromSolution(question: string): string {
  const text = question.replace(/\s+/g, " ").trim();
  return text.length > 380 ? `${text.slice(0, 377).trimEnd()}…` : text;
}
