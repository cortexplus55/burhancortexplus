import { NextResponse } from "next/server";
import { z } from "zod";
import { isUntimed } from "@/lib/learning/mock-exam/time-limit";
import { errorResponse, withUser } from "@/lib/api/guards";
import { remainingExamSeconds } from "@/lib/learning/mock-exam";
import { splitExamDraftMeta } from "@/lib/learning/mock-exam/exam-draft";
import { examTransitionFailure, examWrite, examWriteSchema, runnerSchema, transitionExam } from "@/lib/learning/mock-exam/handoff";

const startSchema = runnerSchema.extend({ challenge: z.string().uuid().optional() });

export async function POST(request: Request) {
  const action = new URL(request.url).searchParams.get("action") ?? "start";
  if (action !== "start" && action !== "save") return errorResponse(400, "invalid_input");
  const guard = await withUser(request, { scope: action === "save" ? "exam-save" : "exam-start", limit: action === "save" ? 120 : 30 });
  if (!guard.ok) return guard.response;
  const { userId, service } = guard.ctx;
  const body = await request.json().catch(() => null);
  if (action === "save") {
    const parsed = examWriteSchema.safeParse(body);
    if (!parsed.success) return errorResponse(400, "invalid_input");
    const savedAt = new Date().toISOString();
    const saved = await transitionExam(service, userId, "save", examWrite(parsed.data, savedAt));
    if (saved.code !== "ok") return examTransitionFailure(saved);
    return NextResponse.json({
      ok: true, savedAt, timeLeftSec: saved.deadlineAt ? remainingExamSeconds(saved.deadlineAt) : null,
    });
  }

  const parsed = startSchema.safeParse(body);
  if (!parsed.success) return errorResponse(400, "invalid_input");
  const exam = await transitionExam(service, userId, "start", parsed.data);
  if (exam.code !== "ok") return examTransitionFailure(exam);
  if (!exam.lease) return errorResponse(503, "exam_load_failed");
  const untimed = isUntimed(exam.duration_minutes);
  const deadlineAt = exam.deadlineAt;
  const saved = splitExamDraftMeta(exam.answers);
  return NextResponse.json({
    ok: true, lease: exam.lease, adoptServer: exam.adoptServer, frozen: exam.frozen,
    startedAt: exam.startedAt, deadlineAt, untimed,
    timeLeftSec: untimed ? null : remainingExamSeconds(deadlineAt),
    answers: saved.answers, drawings: saved.drawings, flaggedIds: exam.flaggedIds ?? [],
    choiceHistory: saved.choiceHistory, uncertainIds: saved.uncertainIds ?? [], cursorIndex: saved.cursor, updatedAt: saved.updatedAt,
  });
}
