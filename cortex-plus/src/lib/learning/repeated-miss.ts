import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { gradeSectionCheck, recordedGrade, resolveCheckForGrade, type LessonCheckAnswer } from "./lesson-play";
import { lessonStem, repairExamples } from "./lesson-repair";
import { readLessonV3, screenConcept, v3ToV2 } from "./lesson-v3";
import { readStoredReviewItem, REVIEW_CAPS, reviewPromptKey, type ReviewDraft, type StoredReviewItem } from "./review-items";
import { prepLanguage } from "./teacher-brain";
import { differentPoolReview } from "./uncertain-review";

function attempt(raw: unknown, index: number): LessonCheckAnswer | null {
  const value = (raw as Record<string, LessonCheckAnswer> | undefined)?.[index];
  if (!value || typeof value !== "object") return null;
  return typeof value.text === "string" ? { text: value.text } :
    Number.isInteger(value.pick) ? { pick: value.pick } : null;
}

/** The score and mistake notebook keep the first attempt. Only the next
 * scheduled exercise changes after two independently graded misses. */
export async function repeatedMissReviews(service: SupabaseClient, input: {
  userId: string; attemptId: string; payload: unknown; answers: Record<string, unknown>; topicLabel: string | null;
}, preferences: unknown, drafts: ReviewDraft[]) {
  const payload = input.payload as { type?: string; lesson?: unknown; reviewed?: boolean } | null;
  const answers = input.answers;
  if (payload?.type !== "lesson" || payload.reviewed || !answers.retryAnswers) return drafts;
  const lesson = readLessonV3(payload.lesson);
  if (!lesson) return drafts;
  const sections = v3ToV2(lesson).sections;
  const result = [...drafts];
  const used = new Set<string>();
  for (const [index, section] of sections.entries()) {
    const check = section.check;
    const first = attempt(answers.lessonAnswers, index);
    const next = attempt(answers.retryAnswers, index);
    if (!check || !first || !next) continue;
    const grade = recordedGrade(check, first, answers, index);
    if (grade.correct || grade.half || grade.unmeasured) continue;
    const retry = resolveCheckForGrade(check, "retry", prepLanguage(preferences), section.body);
    const second = gradeSectionCheck(retry, next);
    if (second.correct || second.half || second.unmeasured) continue;

    const sourceRef = input.attemptId + ":lesson_check:" + index;
    const existing = result.findIndex(d => d.sourceRef === sourceRef && d.reason === "miss");
    if (existing < 0 && result.length >= REVIEW_CAPS.perAttempt) continue;
    const concept = screenConcept(lesson.screens[index]);
    const excluded = [check.prompt, retry.prompt, ...used];
    const examples = repairExamples(lesson, index, excluded, grade, first.pick);
    // A worked solution used for the immediate correction is not a fresh
    // check. Prefer an unseen, verified item in this concept's own pool.
    const correction = examples.find(e => !lesson.screens[index].blocks.some(b => b.type === "example" && b.example.prompt === e.prompt));
    if (correction) excluded.push(correction.prompt);
    const fresh = await differentPoolReview(service, input.userId, preferences, concept, excluded).catch(() => null);
    let exercise: StoredReviewItem | null = fresh;
    const alternate = examples.find(e => e !== correction);
    if (!exercise && alternate) exercise = readStoredReviewItem({ mode: "recall", front: alternate.prompt, back: alternate.solution });
    if (!exercise) {
      // Never fabricate an extra problem or erase a scheduled miss when
      // the source has no other checked question.
      if (existing >= 0) continue;
      const solution = check.explanation || check.answer || check.expectedPoints?.join("\n");
      exercise = readStoredReviewItem({ mode: "recall", front: check.prompt, back: solution });
    }
    if (!exercise) continue;
    const prompt = exercise.mode === "choice" ? exercise.prompt : exercise.front;
    if (used.has(lessonStem(prompt))) continue;
    used.add(lessonStem(prompt));
    if (existing >= 0) {
      result[existing] = { ...result[existing], item: exercise };
    } else {
      const promptKey = reviewPromptKey(exercise);
      if (!result.some(row => row.promptKey === promptKey)) result.push({
        sourceKind: "lesson_check", reason: "miss", sourceRef, topicLabel: concept || input.topicLabel, item: exercise, promptKey,
      });
    }
  }
  return result;
}
