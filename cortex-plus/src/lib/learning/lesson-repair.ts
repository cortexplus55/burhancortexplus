import { screenConcept } from "./lesson-v3";
import type { PublicLessonV3 } from "./lesson-play-v3";
import type { GradeCheckResult } from "./lesson-play";
import type { RevisitItem } from "./lesson-revisit";

export const lessonStem = (line: string) =>
  line.toLocaleLowerCase("tr").normalize("NFC").replace(/[^\p{L}\p{N}+\-−×÷=]+/gu, " ").trim();

const terms = (line: string) => new Set(lessonStem(line).split(" ")
  .filter(token => token.length >= 4 && !/^(?:doğru|yanlış|olan|için|daha|göre|örnek|çünkü|olarak|hangisi)$/u.test(token))
  .map(token => token.slice(0, 5)));

/** Match the student's actual choice to an existing solved example. Do not
 * reuse the primary or retry prompt, cross a source, or open a later screen. */
export function repairExamples(lesson: Pick<PublicLessonV3, "screens">, index: number,
  excluded: string[], grade: GradeCheckResult, picked?: number | null) {
  const screen = lesson.screens[index];
  if (!screen || grade.correct || grade.half || grade.unmeasured) return [];
  const reason = picked != null && grade.optionWhy?.[picked] || grade.whyWrong || grade.misconception || grade.explanation || "";
  const focus = terms(reason);
  const seen = new Set(excluded.map(lessonStem));
  const examples: { example: NonNullable<RevisitItem["example"]>; score: number }[] = [];
  for (let i = index; i >= 0; i--) {
    const part = lesson.screens[i];
    if (screenConcept(part) !== screenConcept(screen) || part.source?.file !== screen.source?.file ||
        part.source?.page !== screen.source?.page) break;
    for (const block of part.blocks) {
      if (block.type === "check" && i !== index) break;
      if (block.type !== "example") continue;
      const { prompt, solution } = block.example;
      const stem = lessonStem(prompt);
      if (!stem || !solution?.trim() || seen.has(stem)) continue;
      seen.add(stem);
      const words = terms(prompt + " " + solution);
      const score = [...focus].filter(term => words.has(term)).length;
      examples.push({ example: block.example, score });
    }
  }
  return examples.sort((a, b) => b.score - a.score).map(row => row.example);
}
