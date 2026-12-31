import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { unresolvedExamReports } from "./pending-reports";
import { examThreadKey, reviewKey } from "./review-thread";
import { isUsableExamQuestion, singleExamKey } from "./single-key";

export type ReviewTarget = { examId: string; questionId: string; reviewId: string };

/** Load only the latest completed attempt. A stale tab, report, or another
 * student's question must never unlock an answer or incur a coach charge. */
export async function reviewCoachContext(service: SupabaseClient, userId: string, prepId: string, target: ReviewTarget) {
  const { examId, questionId, reviewId } = target;
  const { data: exam } = await service.from("practice_exams").select("id")
    .eq("id", examId).eq("user_id", userId).eq("exam_prep_id", prepId).maybeSingle();
  if (!exam) return null;
  const { data: attempt } = await service.from("practice_exam_attempts").select("id, completed_at")
    .eq("exam_id", examId).eq("user_id", userId).order("created_at", { ascending: false }).limit(1).maybeSingle();
  if (!attempt?.completed_at) return null;
  const [{ data: review }, { data: question }, reports] = await Promise.all([
    service.from("practice_exam_item_reviews").select("user_answer, explanation, feedback")
      .eq("id", reviewId).eq("attempt_id", attempt.id).eq("question_id", questionId).maybeSingle(),
    service.from("practice_exam_questions").select("question_text, question_type, options, correct_answer, correct_answers, model_answer, option_why, topic_label")
      .eq("id", questionId).eq("exam_id", examId).maybeSingle(),
    unresolvedExamReports(service, userId, examId),
  ]);
  if (!review || !question?.question_text || !reports || reports.has(questionId) || !isUsableExamQuestion(question)) return null;

  const key = singleExamKey(question);
  const correction = key || question.model_answer || question.correct_answer;
  const reasons = !review.feedback?.keyFixed && Array.isArray(question.option_why) &&
    question.option_why.length === question.options?.length ? question.option_why : null;
  const reason = (value: string | null) => {
    if (!reasons || !value) return undefined;
    const index = question.options.findIndex((o: string) => o.trim() === value.trim());
    return reasons[index]?.slice(0, 700);
  };
  const prefix = examThreadKey(userId,prepId,examId,attempt.id);
  const version = reviewKey(reviewId,questionId,question,review);
  return {
    prefix, version, thread: prefix + version + ":",
    topic: question.topic_label,
    search: question.question_text.slice(0, 1600),
    item: JSON.stringify({
      soru: question.question_text.slice(0, 5000),
      seçenekler: question.options?.slice(0, 10).map((option: string) => option.slice(0, 800)),
      yanıt: review.user_answer?.slice(0, 2000) || null,
      anahtar: correction?.slice(0, 2000) || null,
      seçimGerekçesi: reason(review.user_answer),
      anahtarGerekçesi: reason(key),
      açıklama: review.explanation?.slice(0, 2000),
    }),
  };
}
