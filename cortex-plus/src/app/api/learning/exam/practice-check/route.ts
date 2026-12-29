import { NextResponse } from "next/server";
import { z } from "zod";
import { withUser, errorResponse } from "@/lib/api/guards";
import { examTransitionFailure, leaseSchema, transitionExam } from "@/lib/learning/mock-exam/handoff";
import { singleExamKey } from "@/lib/learning/mock-exam/single-key";
import { isUntimed } from "@/lib/learning/mock-exam/time-limit";

const schema = leaseSchema.extend({
  questionId: z.string().uuid(),
  choice: z.string().trim().min(1).max(4000),
});

/** Öğretici çalışmada tek seçimi değerlendir. Anahtar ve açıklama teslimden önce gönderilmez. */
export async function POST(request: Request) {
  const guard = await withUser(request, { scope: "exam-practice-check", limit: 60, dailyLimit: 1200 });
  if (!guard.ok) return guard.response;
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return errorResponse(400, "invalid_input");
  const { service, userId } = guard.ctx;
  const { questionId, choice, ...session } = parsed.data;
  // Fotoğraf okumasıyla aynı salt okunur oturum kontrolü. Kullanıcı, cihaz ve süre sunucudan.
  const exam = await transitionExam(service, userId, "paper_check", session);
  if (exam.code !== "ok") return examTransitionFailure(exam);
  if (!isUntimed(exam.duration_minutes) || exam.deadlineAt || exam.frozen) return errorResponse(403, "practice_only");
  const { data: row, error } = await service.from("practice_exam_questions")
    .select("question_type, options, correct_answer, correct_answers")
    .eq("exam_id", session.examId).eq("id", questionId).maybeSingle();
  if (error) return errorResponse(503, "exam_load_failed");
  if (!row || !["mcq", "true_false"].includes(row.question_type ?? "mcq")) return errorResponse(404, "not_found");
  const key = singleExamKey(row);
  const options = row.question_type === "true_false" && !row.options?.length ? ["Doğru", "Yanlış"] : row.options;
  if (!key || !Array.isArray(options) || !options.some(option => typeof option === "string" && option.trim() === choice)) {
    return errorResponse(400, "invalid_input");
  }
  return NextResponse.json({ correct: choice === key });
}
