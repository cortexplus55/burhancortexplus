import "server-only";
import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { SectionCheck } from "../teaching-standards";
import type { CheckGradeVariant, GradeCheckResult } from "../lesson-play";
import { correctionMessage, partialFollowUp } from "../response-evidence";
import { assessMeaning, meaningInput, type MeaningInput } from "../answer-meaning";

type Scope = { userId: string; attemptId: string; generationId: string | null };
type Answers = Record<string, unknown>;
const dictionary = (x: unknown): Answers =>
  x !== null && typeof x === "object" && !Array.isArray(x) ? x as Answers : {};

export function meaningEnabled(userId: string): boolean {
  return !!userId && userId !== "*" &&
    (process.env.CP_SEMANTIC_TEACHER_USERS ?? "").split(",").some(id => id.trim() === userId);
}

export function meaningKey(scope: Scope, index: number, variant: CheckGradeVariant, input: MeaningInput) {
  return createHash("sha256").update(JSON.stringify([
    "meaning-v1", scope.userId, scope.attemptId, scope.generationId, index, variant, input,
  ])).digest("hex");
}

/** Discard browser claims, including previously saved answers. Rebuild from server-owned evidence only. */
export function withVerifiedMeanings(
  answers: Answers, lesson: { sections: { check?: SectionCheck }[] } | null | undefined,
  scope: Scope, meta: unknown,
): Answers {
  const clean = { ...answers };
  delete clean.__lessonMeaningV1;
  const entries = dictionary(answers.lessonAnswers);
  const saved = dictionary(dictionary(meta).lessonMeaningV1);
  const results: Record<string, boolean> = {};
  lesson?.sections?.forEach(({ check }, i) => {
    const record = dictionary(saved[i + ":primary"]);
    if (!check || typeof record.correct !== "boolean") return;
    const input = meaningInput(check, dictionary(entries[i]).text);
    if (input && record.digest === meaningKey(scope, i, "primary", input)) results[i] = record.correct;
  });
  if (Object.keys(results).length) clean.__lessonMeaningV1 = results;
  return clean;
}

// DB operations use the server client. Never accept a model decision or metadata from the caller.
type Attempt = {
  answer_meta?: unknown; generation_id?: string | null; status: string;
  complete_request_id?: string | null; updated_at?: string | null;
};
type Request = {
  service: SupabaseClient; userId: string; attemptId: string; prepId: string; nodeId: string;
  attempt: Attempt; generationId?: string | null;
  check: SectionCheck; index: number; variant: CheckGradeVariant; text?: string;
};

export async function tryMeaning(req: Request): Promise<GradeCheckResult | null> {
  const { attempt, attemptId, userId, index, variant, check } = req;
  if (!meaningEnabled(userId) || attempt.status !== "active" || !attempt.updated_at || attempt.complete_request_id ||
      (req.generationId && req.generationId !== attempt.generation_id)) return null;
  const input = meaningInput(check, req.text);
  if (!input) return null;
  const scope = { userId, attemptId, generationId: attempt.generation_id ?? null };
  const digest = meaningKey(scope, index, variant, input);
  const slot = index + ":" + variant;
  const meta = dictionary(attempt.answer_meta);
  const saved = dictionary(meta.lessonMeaningV1);
  const record = dictionary(saved[slot]);
  let correct: boolean;
  if (typeof record.correct === "boolean") {
    if (record.digest !== digest) return null;
    correct = record.correct;
  } else {
    try {
      const { reserveMeaning, readMeaning } = await import("../meaning-reader");
      if (!await reserveMeaning(userId, digest)) return null;
      let partial = false;
      const verdict = await assessMeaning(input, readMeaning, () => { partial = true; });
      if (partial) return {
        correct: false, unmeasured: true,
        message: partialFollowUp(check.prompt, input.student, input.criteria.length),
      };
      if (!verdict) return null;
      correct = verdict.correct;
      // Same version as the stored prompt. A concurrent save, regeneration or completion wins.
      let write = req.service.from("exam_prep_node_attempts")
        .update({
          answer_meta: { ...meta, lessonMeaningV1: { ...saved, [slot]: { digest, correct } } },
          updated_at: new Date().toISOString(),
        })
        .eq("id", attemptId).eq("user_id", userId).eq("exam_prep_id", req.prepId).eq("node_id", req.nodeId)
        .eq("status", "active").eq("updated_at", attempt.updated_at).is("complete_request_id", null);
      write = scope.generationId ? write.eq("generation_id", scope.generationId) : write.is("generation_id", null);
      const { data, error } = await write.select("id").maybeSingle();
      if (error || data?.id !== attemptId) return null;
    } catch {
      return null;
    }
  }
  return {
    correct, explanation: check.explanation, expectedPoints: input.criteria,
    pointMatches: input.criteria.map(() => correct), hint: check.hint,
    message: correct ? "Ana fikri kendi sözlerinle doğru anlattın." : correctionMessage(check.explanation, check.whyWrong),
    ...(correct ? {} : { repairPoint: 0 }),
  };
}
