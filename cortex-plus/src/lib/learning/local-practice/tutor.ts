import "server-only";
import type { TutorContextSignals } from "@/lib/tutor/student-context";
import type { NodeContext } from "@/lib/learning/node/context";
import { practiceForResume } from "./server";
import { localScope } from "./store";

/**
 * Read-only contract for written and voice coaches. Both ask for the same
 * authorized turn. A future task, an answer key or raw student text is never
 * handed to either coach. No microphone, chat or inference is started here.
 */
export async function tutorPracticeContext(context: NodeContext, attemptId: string, generationId: string) {
  const { practice } = await practiceForResume(context, attemptId, generationId);
  if (!practice) return null;
  const scope = await localScope(context.userId);
  const lesson = scope?.lessons.find((p) => p.prepId === context.prepId && p.nodeId === context.nodeId &&
    p.topicId === context.topic?.id && p.attemptId === attemptId && p.generationId === generationId);
  if (!lesson) return null;
  const signals: Pick<TutorContextSignals, "openMistakes"> = {
    // A request for another explanation also enters repair without an answer.
    openMistakes: practice.phase === "repair" && !practice.assisted ? [{
      topicLabel: lesson.concept, question: lesson.apply.check.prompt, wrongCount: 1,
    }] : [],
  };
  return {
    prepId: context.prepId, nodeId: context.nodeId, attemptId, generationId, topicId: lesson.topicId,
    conceptId: lesson.conceptId, documentId: lesson.documentId, page: lesson.page,
    revision: practice.revision, phase: practice.phase, evidence: practice.evidence,
    unaided: !!practice.prompt, signals,
  };
}
