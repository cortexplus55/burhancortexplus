import { NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse, withUser } from "@/lib/api/guards";
import { isUsableExamQuestion } from "@/lib/learning/mock-exam/single-key";
import { addMockRemediation } from "@/lib/learning/mock-exam/prep-writeback";
import { unresolvedExamReports } from "@/lib/learning/mock-exam/pending-reports";
import { examFocus, reviewNotes } from "@/lib/learning/mock-exam/review-followup";
import { rowVerdict } from "@/lib/learning/mock-exam/verdict-counts";

const schema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("time"), examId: z.string().uuid(), questionIds: z.array(z.string().uuid()).max(500) }),
  z.object({ action: z.literal("plan"), examId: z.string().uuid(), firstQuestionId: z.string().uuid() }),
]);

/** Yalnız tamamlanmış, öğrenciye ait son deneme. İstemci puan, konu veya gerekçe yazamaz. */
export async function POST(request: Request) {
  const guard = await withUser(request, { scope: "exam-review-actions", limit: 20 });
  if (!guard.ok) return guard.response;
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return errorResponse(400, "invalid_input");
  const body = parsed.data;
  const { service, userId } = guard.ctx;
  const { data: exam } = await service.from("practice_exams").select("exam_prep_id")
    .eq("id", body.examId).eq("user_id", userId).maybeSingle();
  if (!exam) return errorResponse(404, "not_found");
  const { data: attempt } = await service.from("practice_exam_attempts").select("id, analysis")
    .eq("exam_id", body.examId).eq("user_id", userId).not("completed_at", "is", null)
    .order("created_at", { ascending: false }).limit(1).maybeSingle();
  if (!attempt) return errorResponse(409, "not_graded");
  const [{ data: questions }, { data: reviews }] = await Promise.all([
    service.from("practice_exam_questions").select("id, question_type, options, correct_answer, correct_answers, topic_id, topic_label")
      .eq("exam_id", body.examId).order("sort_order"),
    service.from("practice_exam_item_reviews").select("question_id, verdict, is_correct, user_answer, feedback")
      .eq("attempt_id", attempt.id),
  ]);
  if (!questions || !reviews) return errorResponse(503, "review_unavailable");
  const usable = questions.filter(q => isUsableExamQuestion(q));
  if (body.action === "time") {
    const validIds = new Set(usable.map(q => q.id));
    const blank = new Set(reviews.filter(row => validIds.has(row.question_id) && rowVerdict(row) === "bos").map(r => r.question_id));
    if (body.questionIds.some(id => !blank.has(id))) return errorResponse(409, "review_changed");
    const analysis = JSON.stringify({ ...reviewNotes(attempt.analysis).fields, outOfTime: [...new Set(body.questionIds)] });
    const update = service.from("practice_exam_attempts").update({ analysis }).eq("id", attempt.id).eq("user_id", userId);
    const checked = attempt.analysis == null ? update.is("analysis", null) : update.eq("analysis", attempt.analysis);
    const { data, error } = await checked.select("id").maybeSingle();
    if (error || !data) return errorResponse(409, "review_changed");
    return NextResponse.json({ ok: true });
  }
  if (!exam.exam_prep_id) return errorResponse(404, "not_found");
  const { data: prep } = await service.from("exam_preps").select("id").eq("id", exam.exam_prep_id).eq("user_id", userId).maybeSingle();
  if (!prep) return errorResponse(404, "not_found");
  const pending = await unresolvedExamReports(service, userId, body.examId);
  if (!pending) return errorResponse(503, "review_unavailable");
  const target = examFocus(usable, reviews.map(row => ({
    ...row, pending: pending.has(row.question_id), keyFixed: row.feedback?.keyFixed === true,
  })));
  if (!target || target.ids[0] !== body.firstQuestionId) return errorResponse(409, "review_changed");
  const saved = await addMockRemediation(service, {
    prepId: exam.exam_prep_id, topic: { topicId: target.topicId, topicLabel: target.topicTitle },
  });
  if (saved === "failed") return errorResponse(503, "plan_failed");
  return NextResponse.json({ ok: true, saved });
}
