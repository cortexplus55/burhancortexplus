import { createHmac, timingSafeEqual } from "node:crypto";
import { env } from "@/lib/env";
import { NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse, withUser } from "@/lib/api/guards";
import { isUsableExamQuestion } from "@/lib/learning/mock-exam/single-key";
import { addMockRemediation } from "@/lib/learning/mock-exam/prep-writeback";
import { unresolvedExamReports } from "@/lib/learning/mock-exam/pending-reports";
import { examFocusGroups, reviewNotes } from "@/lib/learning/mock-exam/review-followup";
import { isFeatureEnabled, SPACED_REVIEW_FLAG } from "@/lib/admin/feature-flags";
import { differentPoolReview, poolReviewSelection } from "@/lib/learning/uncertain-review";
import { reviewDueOn, sm2FromStep, withSm2 } from "@/lib/learning/review-items";
import { istanbulDay } from "@/lib/istanbul-day";
import { rowVerdict } from "@/lib/learning/mock-exam/verdict-counts";

const schema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("practice"), examId: z.string().uuid(), firstQuestionId: z.string().uuid(),
    answer: z.object({
      itemId: z.string().uuid(), proof: z.string().length(43), choice: z.string().min(1).max(4000),
    }).strict().optional(),
  }).strict(),
  z.object({ action: z.literal("verify"), examId: z.string().uuid(), questionId: z.string().uuid() }).strict(),
  z.object({
    action: z.literal("time"), examId: z.string().uuid(), questionIds: z.array(z.string().uuid()).max(500),
    previousQuestionIds: z.array(z.string().uuid()).max(500).default([]),
  }),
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
    service.from("practice_exam_questions").select("id, question_text, question_type, options, correct_answer, correct_answers, topic_id, topic_label")
      .eq("exam_id", body.examId).order("sort_order"),
    service.from("practice_exam_item_reviews").select("question_id, verdict, is_correct, user_answer, feedback, explanation")
      .eq("attempt_id", attempt.id),
  ]);
  if (!questions || !reviews) return errorResponse(503, "review_unavailable");
  const usable = questions.filter(q => isUsableExamQuestion(q));
  if (body.action === "time") {
    const validIds = new Set(usable.map(q => q.id));
    const blank = new Set(reviews.filter(row => validIds.has(row.question_id) && rowVerdict(row) === "bos").map(r => r.question_id));
    if (body.questionIds.some(id => !blank.has(id))) return errorResponse(409, "review_changed");
    const notes = reviewNotes(attempt.analysis);
    // İkinci cihaz daha önce kaydettiyse eski sayfa yeni işaretleri silemez.
    // Aynı kayıt ağ kesintisinden sonra tekrar geldiyse başarılı say.
    const current = new Set(notes.outOfTime.filter(id => blank.has(id)));
    const same = (ids: string[]) => current.size === new Set(ids).size && ids.every(id => current.has(id));
    if (same(body.questionIds)) return NextResponse.json({ ok: true });
    if (!same(body.previousQuestionIds.filter(id => blank.has(id)))) {
      return NextResponse.json({ code: "review_changed", savedQuestionIds: [...current] }, { status: 409 });
    }
    const analysis = JSON.stringify({ ...notes.fields, outOfTime: [...new Set(body.questionIds)] });
    const update = service.from("practice_exam_attempts").update({ analysis }).eq("id", attempt.id).eq("user_id", userId);
    const checked = attempt.analysis == null ? update.is("analysis", null) : update.eq("analysis", attempt.analysis);
    const { data, error } = await checked.select("id").maybeSingle();
    if (error) return errorResponse(503, "save_failed");
    if (!data) return errorResponse(409, "review_changed");
    return NextResponse.json({ ok: true });
  }
  if (!exam.exam_prep_id) return errorResponse(404, "not_found");
  const { data: prep } = await service.from("exam_preps").select("id, exam_date, learning_preferences").eq("id", exam.exam_prep_id).eq("user_id", userId).maybeSingle();
  if (!prep) return errorResponse(404, "not_found");
  const pending = await unresolvedExamReports(service, userId, body.examId);
  if (!pending) return errorResponse(503, "review_unavailable");
  if (body.action === "verify") {
    const question = usable.find(q => q.id === body.questionId);
    const review = reviews.find(r => r.question_id === body.questionId);
    const topic = question?.topic_label?.trim();
    if (!question?.question_text || !topic || !review || rowVerdict(review) !== "dogru" ||
        review.feedback?.keyFixed === true || pending.has(body.questionId) ||
        !reviewNotes(attempt.analysis).uncertain.includes(body.questionId)) return errorResponse(409, "review_changed");
    if (!(await isFeatureEnabled(service, SPACED_REVIEW_FLAG))) return errorResponse(409, "review_disabled");
    const due = reviewDueOn({ today: istanbulDay(), step: 0, examDate: prep.exam_date });
    if (!due) return errorResponse(409, "exam_over");
    const alternate = await differentPoolReview(service, userId, prep.learning_preferences, topic, question.question_text);
    if (!alternate) return errorResponse(409, "different_example_unavailable");
    // Tekrar anahtarı öğrenciye ve denemeye bağlıdır. Çift tıklamada aralık veya puan sıfırlanmaz.
    const ref = `uncertain:mock:${attempt.id}:${question.id}`;
    const { error } = await service.from("exam_prep_review_items").upsert({
      user_id: userId, exam_prep_id: prep.id, attempt_id: attempt.id, topic_label: topic,
      reason: "exam_point", source_kind: "quiz", source_ref: ref, prompt_key: ref,
      item: withSm2(alternate, sm2FromStep(0)), interval_step: 0, due_on: due,
    }, { onConflict: "exam_prep_id,prompt_key", ignoreDuplicates: true });
    if (error) return errorResponse(503, "save_failed");
    return NextResponse.json({ ok: true });
  }
  const groups = examFocusGroups(usable, reviews.map(row => ({
    ...row, pending: pending.has(row.question_id), keyFixed: row.feedback?.keyFixed === true,
  })));
  const target = groups.find(group => group.ids[0] === body.firstQuestionId);
  if (!target) return errorResponse(409, "review_changed");
  if (body.action === "practice") {
    // Aynı sınavdaki hiçbir kökü yeniden sorma. Yeni soru ve anahtarı istemciden alınmaz.
    const prompts = questions.map(q => String(q.question_text ?? ""));
    const key = env.APP_SECRET || env.SUPABASE_SECRET_KEY;
    if (!key) return errorResponse(503, "review_unavailable");
    const selection = await poolReviewSelection(service, userId, prep.learning_preferences, target.topicTitle, prompts, body.answer?.itemId);
    if (selection === "unavailable") return errorResponse(503, "review_unavailable");
    if (!selection) return errorResponse(409, body.answer ? "review_changed" : "different_example_unavailable");
    const { exercise, itemId } = selection;
    // Anahtar ve çözüm tarayıcıya gitmez. Aynı metinli başka bir soru, değişen
    // şıklar veya farklı öğrenci/deneme için bu imza geçerli olmaz.
    const proof = createHmac("sha256", key).update(JSON.stringify([
      "exam-practice-v1", userId, body.examId, attempt.id, body.firstQuestionId, itemId,
      exercise.prompt, exercise.options, exercise.correct, exercise.explanation,
    ])).digest("base64url");
    if (!body.answer) {
      const lesson = reviews.find(row => row.question_id === target.ids[0])?.explanation;
      return NextResponse.json({ itemId, proof, prompt: exercise.prompt, options: exercise.options,
        ...(typeof lesson === "string" && lesson.trim() ? { lesson } : {}) });
    }
    const supplied = Buffer.from(body.answer.proof);
    if (supplied.length !== proof.length || !timingSafeEqual(supplied, Buffer.from(proof)) ||
        itemId !== body.answer.itemId || !exercise.options.includes(body.answer.choice)) {
      return errorResponse(409, "review_changed");
    }
    return NextResponse.json({ correct: exercise.correct[0] === body.answer.choice, explanation: exercise.explanation });
  }
  const saved = await addMockRemediation(service, {
    mockReview: { examId: body.examId, firstQuestionId: target.ids[0] },
    prepId: exam.exam_prep_id, topic: { topicId: target.topicId, topicLabel: target.topicTitle },
  });
  if (saved === "failed") return errorResponse(503, "plan_failed");
  return NextResponse.json({ ok: true, saved });
}
