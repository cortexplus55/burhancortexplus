import { screenCheck, screenConcept, type LessonV3 } from "./lesson-v3";
import { nearDuplicate } from "./item-dedup";
import type { PublicLessonV3 } from "./lesson-play-v3";
import type { GradeCheckResult } from "./lesson-play";
import type { RevisitItem } from "./lesson-revisit";

export const lessonStem = (line: string) =>
  line.toLocaleLowerCase("tr").normalize("NFC").replace(/[^\p{L}\p{N}+\-−×÷=]+/gu, " ").trim();

const terms = (line: string) => new Set(lessonStem(line).split(" ")
  .filter(token => token.length >= 4 && !/^(?:doğru|yanlış|olan|için|daha|göre|örnek|çünkü|olarak|hangisi)$/u.test(token))
  .map(token => token.slice(0, 5)));

/** Only the graded check's own sealed example may be new. Never mine a future page or
 * present a worked example the student has already read as an alternative. */
export function freshRepairExample(lesson: LessonV3, index: number, grade: GradeCheckResult) {
  const screen = lesson.screens[index];
  const check = screen && screenCheck(screen);
  const extra = check?.repairExample;
  if (!extra || grade.correct || grade.half || grade.unmeasured || !screen.source?.page ||
      extra.file !== screen.source.file || extra.page !== screen.source.page ||
      extra.concept !== screenConcept(screen)) return;
  const pattern = (s: string) => lessonStem(s).replace(/\p{N}+/gu, "#");
  function repeats(a: string, b: string) {
    const x = pattern(a), y = pattern(b);
    return x === y || (Math.min(x.length, y.length) >= 12 && (x.includes(y) || y.includes(x))) ||
      nearDuplicate(x, y);
  }
  const used = [check.prompt, check.explanation, grade.retryCheck?.prompt, grade.explanation, grade.message,
    grade.whyWrong, grade.whyRight, ...(grade.optionWhy ?? [])];
  for (const part of lesson.screens.slice(0, index + 1)) {
    for (const block of part.blocks) {
      if (block.type === "example") used.push(block.example.prompt, block.example.solution);
      if (block.type === "text") used.push(block.text);
      if (block.type === "check") {
        used.push(block.check.prompt);
        if (part !== screen) used.push(block.check.repairExample?.prompt, block.check.repairExample?.solution);
      }
    }
  }
  if (repeats(extra.prompt, extra.solution) ||
      used.some(s => s && (repeats(extra.prompt, s) || repeats(extra.solution, s)))) return;
  return { prompt: extra.prompt, solution: extra.solution };
}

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
