import { NextResponse } from "next/server";
import { z } from "zod";
import { withUser, errorResponse } from "@/lib/api/guards";
import { examTransitionFailure, leaseSchema, transitionExam } from "@/lib/learning/mock-exam/handoff";
import { explainEvidence } from "@/lib/learning/response-evidence";
import { gradeNumericAnswer } from "@/lib/learning/mock-exam/grade";
import { singleExamKey } from "@/lib/learning/mock-exam/single-key";
import { isUntimed } from "@/lib/learning/mock-exam/time-limit";

const schema = leaseSchema.extend({
  questionId: z.string().uuid(),
  written: z.boolean().optional(),
  choice: z.string().trim().min(1).max(4000),
});

// Yalnız tek sonuç ve aynı birim varsa notlandırmadaki toleransı kullan.
// İşlem, kesir, birim dönüşümü veya birden fazla sayı için ilk sayıyı doğru sayma.
function numericFeedback(answer: string, model: string) {
  const single = /^(-?\d+(?:[.,]\d+)?)\s*([\p{L}%°]*)$/u;
  const expected = single.exec(model);
  const actual = single.exec(answer);
  if (!expected || !actual || expected[2] !== actual[2]) return "review";
  const value = Number(expected[1].replace(",", "."));
  if (!Number.isFinite(value)) return "review";
  return gradeNumericAnswer(actual[1], value, null, null, 1).verdict === "dogru" ? "matches" : "retry";
}

/** Kontrol not yazmaz. Anahtar, ölçüt ve çözüm teslimden önce gönderilmez. */
export async function POST(request: Request) {
  const guard = await withUser(request, { scope: "exam-practice-check", limit: 60, dailyLimit: 1200 });
  if (!guard.ok) return guard.response;
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return errorResponse(400, "invalid_input");
  const { service, userId } = guard.ctx;
  const { questionId, choice, written, ...session } = parsed.data;
  // Fotoğraf okumasıyla aynı salt okunur oturum kontrolü. Kullanıcı, cihaz ve süre sunucudan.
  const exam = await transitionExam(service, userId, "paper_check", session);
  if (exam.code !== "ok") return examTransitionFailure(exam);
  if (!isUntimed(exam.duration_minutes) || exam.deadlineAt || exam.frozen) return errorResponse(403, "practice_only");
  const { data: row, error } = await service.from("practice_exam_questions")
    .select("question_type, options, correct_answer, correct_answers, question_text, model_answer")
    .eq("exam_id", session.examId).eq("id", questionId).maybeSingle();
  if (error) return errorResponse(503, "exam_load_failed");
  if (written) {
    if (!row || !["numeric", "short_answer", "open"].includes(row.question_type) || row.options?.length) {
      return errorResponse(404, "not_found");
    }
    const model = String(row.model_answer ?? row.correct_answer ?? "").trim();
    if (!model || (row.correct_answers?.length ?? 0) > 1 ||
        (row.correct_answers?.length === 1 && row.correct_answers[0]?.trim() !== model) ||
        (row.correct_answer?.trim() && row.correct_answer.trim() !== model)) {
      return NextResponse.json({ feedback: "review" });
    }
    if (row.question_type === "numeric") return NextResponse.json({ feedback: numericFeedback(choice, model) });
    // Alan bilgisi gerektiren serbest metne kesin not verme. İşaretleri silmek
    // matematiksel ifadeleri veya ters gerekçeleri aynı cevaba dönüştürebilir.
    const prose = /^[\p{L}\p{M}\s,.!?]+$/u;
    const matches = prose.test(choice) && prose.test(model) && model.length <= 400 && choice.length <= 500 &&
      explainEvidence(choice, [model], row.question_text ?? "").kind === "correct";
    return NextResponse.json({ feedback: matches ? "matches" : "review" });
  }
  if (!row || !["mcq", "true_false"].includes(row.question_type ?? "mcq")) return errorResponse(404, "not_found");
  const key = singleExamKey(row);
  const options = row.question_type === "true_false" && !row.options?.length ? ["Doğru", "Yanlış"] : row.options;
  if (!key || !Array.isArray(options) || !options.some(option => typeof option === "string" && option.trim() === choice)) {
    return errorResponse(400, "invalid_input");
  }
  return NextResponse.json({ correct: choice === key });
}
