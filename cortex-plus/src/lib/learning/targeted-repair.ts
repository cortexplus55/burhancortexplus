import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ADAPTIVE_LEARNING_FLAG, isFeatureEnabled } from "@/lib/admin/feature-flags";
import { examPrepPreviousSetHref } from "./exam-prep-hrefs";
import { recordedGrade } from "./lesson-play";
import { freshRepairExample, lessonStem, repairExamples } from "./lesson-repair";
import { readLessonV3, screenCheck, screenConcept } from "./lesson-v3";
import { reviewDueOn, type ReviewItemRow, type ServedReviewItem } from "./review-items";

type Origin = ReviewItemRow & { node_id?: string; attempt_id?: string };
export type RepairRound = {
  count: number;
  example: { prompt: string; solution: string };
  tomorrow: string;
  lessonHref: string;
  repeated: boolean;
};

/**
 * Mevcut ücretsiz turun başında bir çözüm ve aynı kavramdan en çok iki kontrol.
 * Yalnız bugün notlanacak veya yanlış yapıldığı için zaten yarına ayrılmış
 * sorular kullanılır. Bekleme oyunu, notlar ve tekrar tarihleri değişmez.
 */
export async function prepareRepairRound(service: SupabaseClient, input: {
  userId: string; prepId: string; examDate: string | null; today: string;
  rows: Origin[]; items: ServedReviewItem[];
}): Promise<{ items: ServedReviewItem[]; repair: RepairRound } | null> {
  const { rows, items, userId, prepId } = input;
  const tomorrow = reviewDueOn({ today: input.today, step: 0, examDate: input.examDate });
  if (!tomorrow) return null;
  const byId = new Map(rows.map(row => [row.id, row]));
  const checks = items.flatMap(item => {
    const row = byId.get(item.id);
    if (item.mode !== "choice" || row?.source_kind !== "lesson_check" || row.reason !== "miss" ||
        row.status !== "active" || !row.node_id || !row.attempt_id || !row.due_on || row.due_on > tomorrow) return [];
    const ref = /^([^:]+):lesson_check:(\d+)$/.exec(row.source_ref ?? "");
    if (!ref || ref[1] !== row.attempt_id) return [];
    return [{ item, row, index: Number(ref[2]) }];
  });
  const first = checks[0];
  if (!first || !(await isFeatureEnabled(service, ADAPTIVE_LEARNING_FLAG, userId))) return null;
  const nodeId = first.row.node_id!;
  const attemptId = first.row.attempt_id!;
  const [{ data: attempt }, { data: node }] = await Promise.all([
    service.from("exam_prep_node_attempts").select("payload,answers").eq("id", attemptId)
      .eq("node_id", nodeId).eq("exam_prep_id", prepId).eq("user_id", userId).eq("status", "completed").maybeSingle(),
    service.from("exam_prep_nodes").select("id").eq("id", nodeId).eq("exam_prep_id", prepId)
      .eq("status", "done").eq("kind", "lesson").maybeSingle(),
  ]);
  if (!node || attempt?.payload?.type !== "lesson" || attempt.payload.reviewed) return null;
  const lesson = readLessonV3(attempt.payload.lesson);
  const screen = lesson?.screens[first.index];
  if (!lesson || !screen) return null;
  const check = screenCheck(screen);
  const answer = attempt.answers?.lessonAnswers?.[first.index];
  if (!check || !answer || typeof answer !== "object") return null;
  const grade = recordedGrade(check, answer, attempt.answers, first.index);
  if (grade.correct || grade.half || grade.unmeasured) return null;
  const pair = checks.find(other => {
    const part = lesson.screens[other.index];
    return part && other.index !== first.index && other.row.attempt_id === attemptId && other.row.node_id === nodeId &&
      screenConcept(part) === screenConcept(screen) && part.source?.file === screen.source?.file &&
      part.source?.page === screen.source?.page && lessonStem(other.item.prompt) !== lessonStem(first.item.prompt);
  });
  const front = pair ? [first.item, pair.item] : [first.item];
  const excluded = [check.prompt, ...front.map(item => item.prompt)];
  const fresh = freshRepairExample(lesson, first.index, grade);
  const example = fresh && !excluded.some(prompt => lessonStem(prompt) === lessonStem(fresh.prompt) ||
    lessonStem(prompt) === lessonStem(fresh.solution))
    ? fresh : repairExamples(lesson, first.index, excluded, grade, answer.pick)[0];
  if (!example) return null;
  const chosen = new Set(front.map(item => item.id));
  return {
    items: [...front, ...items.filter(item => !chosen.has(item.id))],
    repair: {
      count: front.length, tomorrow, repeated: first.row.lapse_count > 0,
      lessonHref: examPrepPreviousSetHref(prepId, nodeId, attemptId),
      example: { prompt: example.prompt, solution: example.solution },
    },
  };
}
