import { NextResponse } from "next/server";
import { z } from "zod";
import { firstExamSize, INCOMPLETE_EXAM, isUsableExamQuestion } from "@/lib/learning/mock-exam/single-key";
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
  // Eski sekme ve kâğıt başlangıcı da yeni denetimden geçer. Kayıt ve cihaz devri
  // için önceki süreyi koru. İstemcinin bildirdiği soru sayısına güvenme.
  const { data: plan, error } = await service.from("practice_exams").select("started_at, blueprint")
    .eq("id", parsed.data.examId).eq("user_id", userId).maybeSingle();
  if (error) return errorResponse(503, "exam_load_failed");
  if (!plan) return errorResponse(404, "not_found");
  const promised = firstExamSize(plan);
  if (promised !== null) {
    const { data: rows, error: failed } = await service.from("practice_exam_questions")
      .select("question_type, options, correct_answer, correct_answers").eq("exam_id", parsed.data.examId);
    if (failed || !rows) return errorResponse(503, "exam_load_failed");
    if (rows.length !== promised || !rows.every(q => isUsableExamQuestion({ ...q, question_type: q.question_type ?? "mcq" }))) {
      return NextResponse.json({ code: "incomplete", error: INCOMPLETE_EXAM }, { status: 409 });
    }
  }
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
