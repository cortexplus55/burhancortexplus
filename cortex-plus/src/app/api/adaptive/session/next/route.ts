import { randomUUID } from "node:crypto";
import { manualPractice } from "@/lib/adaptive/practice-level";
import type { GovernorAction } from "@/lib/adaptive/types";
import { NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse } from "@/lib/api/guards";
import {
  assertPrepOwner,
  withAdaptiveUser,
} from "@/lib/adaptive/api-guard";
import { nextAction, toStudentActionPayload } from "@/lib/adaptive/learning-governor";
import { getActiveSession } from "@/lib/adaptive/session-engine";
import { trackAdaptiveEventServer } from "@/lib/adaptive/analytics";

const bodySchema = z.object({
  examPrepId: z.string().uuid(),
  sessionId: z.string().uuid().optional(),
  decisionTraceId: z.string().uuid().optional(),
  practiceDirection: z.enum(["easier","harder"]).optional(),
  sessionMinutesRemaining: z.number().min(0).max(480).optional(),
  lastAnswerCorrect: z.boolean().nullable().optional(),
  hintCount: z.number().int().min(0).max(20).optional(),
});

export async function POST(request: Request) {
  const guard = await withAdaptiveUser(request, "adaptive-session-next");
  if (!guard.ok) return guard.response;
  const { userId, service } = guard.ctx;

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return errorResponse(400, "invalid_input");
  if (!(await assertPrepOwner(guard.ctx, parsed.data.examPrepId))) {
    return errorResponse(404, "not_found");
  }

  let sessionId = parsed.data.sessionId ?? null;
  if (!sessionId) {
    const active = await getActiveSession(
      service,
      userId,
      parsed.data.examPrepId,
    );
    sessionId = active?.id ?? null;
  }

  const { decisionTraceId, practiceDirection, examPrepId } = parsed.data;
  if (practiceDirection && (!sessionId || !decisionTraceId)) return errorResponse(400, "invalid_input");
  let current: GovernorAction | null = null;
  if (sessionId) {
    const { data } = await service.from("adaptive_learning_sessions")
      .select("pending_action, pending_decision_trace_id")
      .eq("id", sessionId).eq("exam_prep_id",examPrepId).eq("user_id",userId).eq("status","active").maybeSingle();
    if (!data) return errorResponse(404,"not_found");
    current = data.pending_action as GovernorAction | null;
    if (decisionTraceId && (data.pending_decision_trace_id !== decisionTraceId || current?.decisionTraceId !== decisionTraceId)) {
      return errorResponse(409, "stale_version");
    }
  }
  const action = practiceDirection && current
    ? manualPractice(current, practiceDirection, randomUUID())
    : await nextAction(
        service,
        userId,
        parsed.data.examPrepId,
        sessionId,
        {
          sessionMinutesRemaining: parsed.data.sessionMinutesRemaining,
          lastAnswerCorrect: parsed.data.lastAnswerCorrect,
          hintCount: parsed.data.hintCount,
        },
      );

  if (action && decisionTraceId && sessionId) {
    const saved = await service.from("adaptive_learning_sessions").update({
      pending_action: action, pending_decision_trace_id: action.decisionTraceId,
      current_topic_key: action.topicKey, current_topic_id: action.topicId || null,
      updated_at: new Date().toISOString(),
    }).eq("id", sessionId).eq("exam_prep_id",examPrepId).eq("user_id",userId).eq("status","active")
      .eq("pending_decision_trace_id",decisionTraceId).select("id").maybeSingle();
    if (saved.error) return errorResponse(500, "save_failed");
    if (!saved.data) return errorResponse(409,"stale_version");
  }

  if (action) {
    trackAdaptiveEventServer("adaptive_intervention", {
      action: action.action,
      reason: action.reasonCode,
      topic: action.topicKey,
    });
  }

  return NextResponse.json({
    ok: true,
    action: action ? toStudentActionPayload(action) : null,
    sessionId,
  });
}
