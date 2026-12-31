import { examTransitionFailure, invalidExamRequest, leaseSchema, transitionExam } from "@/lib/learning/mock-exam/handoff";
import { isUntimed } from "@/lib/learning/mock-exam/time-limit";
import { NextResponse } from "next/server";
import { openaiClient } from "@/lib/ai/openai-client";
import { z } from "zod";
import { errorResponse, withUser } from "@/lib/api/guards";
import { contentModel } from "@/lib/ai/model-router";
import { recordUsage } from "@/lib/credits/service";
import { env } from "@/lib/env";
import { isUsableExamQuestion } from "@/lib/learning/mock-exam/single-key";
import { stripAnswerKeyForActiveExam } from "@/lib/security/answer-key-columns";
import { parseModelJson } from "@/lib/learning/teaching-standards";
import {
  PAPER_MAX_PHOTOS,
  PAPER_READ_SYSTEM,
  paperAnswers,
  paperReadUserPrompt,
  parsePaperRead,
  type PaperQuestion,
} from "@/lib/learning/paper-exam";

export const maxDuration = 120;

/** Sıkıştırılmış JPEG/PNG/WebP veri adresi; 10 fotoğraf Vercel'in 4,5 MB gövde sınırının altında kalsın. */
const photo = z
  .string()
  .max(900_000)
  .regex(/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/);

const bodySchema = leaseSchema.extend({
  questionIds: z.array(z.string()).optional(),
  singleOpenId: z.string().uuid().optional(),
  photos: z.array(photo).min(1).max(PAPER_MAX_PHOTOS),
});

/**
 * Kâğıtta çözülen denemenin fotoğraflarını okur (17 Ekim 2026, kıyas ürünündeki gibi).
 * Yalnız cevapları okur ve uygulamadaki cevap biçimine çevirir; not yine
 * `/api/learning/exam/grade`'den çıkar. Değerlendirme denemenin ücretine dahil
 * (kurulum: "Değerlendirme dahildir"); kullanım kaydı yazılır, kredi düşmez.
 * Fotoğraflar saklanmaz.
 */
export async function POST(request: Request) {
  const guard = await withUser(request, { scope: "exam-paper-read", limit: 6, dailyLimit: 20 });
  if (!guard.ok) return guard.response;
  const { userId, service } = guard.ctx;

  const body = await request.json().catch(() => null);
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) return invalidExamRequest(body);

  const { data: exam } = await service
    .from("practice_exams")
    .select("id, user_id")
    .eq("id", parsed.data.examId)
    .maybeSingle();
  if (!exam || exam.user_id !== userId) return errorResponse(404, "not_found");

  const { data: rows, error } = await service
    .from("practice_exam_questions")
    .select("id, question_text, options, question_type, correct_answer, correct_answers")
    .eq("exam_id", parsed.data.examId)
    .order("sort_order");
  if (error) return errorResponse(503, "exam_load_failed");
  if (!rows?.length) return errorResponse(404, "not_found");
  const questions: PaperQuestion[] = rows
    .filter((row) => isUsableExamQuestion({ ...row, question_type: row.question_type ?? "mcq" }))
    .map((row) => stripAnswerKeyForActiveExam(row));
  if (!questions.length) return errorResponse(422, "no_valid_questions");
  // An older client can still have the original sheet open. Never shift its marks to a different question.
  const ids = parsed.data.questionIds;
  if (ids ? ids.length !== questions.length || ids.some((id, i) => id !== questions[i]?.id) : rows.length !== questions.length) {
    return errorResponse(409, "exam_sheet_changed");
  }

  const session = leaseSchema.parse(parsed.data);
  const control = await transitionExam(service, userId, "paper_check", session);
  if (control.code !== "ok") return examTransitionFailure(control);
  // Öğretici çalışmadaki tek fotoğraf, tüm kâğıdı teslim eden işlemden ayrıdır.
  const { singleOpenId } = parsed.data;
  const target = singleOpenId ? questions.find(item => item.id === singleOpenId) : null;
  if (singleOpenId) {
    if (!isUntimed(control.duration_minutes) || control.deadlineAt || control.frozen) {
      return errorResponse(403, "practice_only");
    }
    if (!target || !["open", "short_answer"].includes(target.question_type) || target.options.length ||
      !ids || parsed.data.photos.length !== 1) return errorResponse(400, "invalid_input");
  }
  const sheet = target ? [target] : questions;
  const model = contentModel();
  try {
    const openai = openaiClient({ apiKey: env.OPENAI_API_KEY, timeout: 100_000, maxRetries: 0 });
    const response = await openai.chat.completions.create({
      model,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: target ? PAPER_READ_SYSTEM + "\nTek yanıt fotoğrafı. Sorunun kâğıttaki numarasından bağımsız olarak yalnız n=1 için oku." : PAPER_READ_SYSTEM },
        {
          role: "user",
          content: [
            { type: "text", text: paperReadUserPrompt(sheet) },
            ...parsed.data.photos.map((url) => ({ type: "image_url" as const, image_url: { url, detail: "high" as const } })),
          ],
        },
      ],
    });
    await recordUsage(service, {
      userId,
      actionCode: "PRACTICE_EXAM_GRADE",
      model,
      tokensIn: response.usage?.prompt_tokens ?? 0,
      tokensOut: response.usage?.completion_tokens ?? 0,
    }).catch(() => undefined);
    const read = parsePaperRead(parseModelJson(response.choices[0]?.message?.content ?? ""));
    const { answers, unread } = paperAnswers(sheet, read);
    if (target) {
      const text = answers[target.id];
      if (read.length !== 1 || !text) return errorResponse(422, "unreadable");
      // Yalnız öneri. Öğrenci onaylarsa normal taslak kaydı devreye girer.
      return NextResponse.json({ questionId: target.id, text });
    }
    const stored = await transitionExam(service, userId, "paper", { ...session, answers });
    if (stored.code !== "ok") return examTransitionFailure(stored);
    return NextResponse.json({ answers, unread, total: questions.length });
  } catch (error) {
    console.error("paper_read_failed", {
      cause: error instanceof Error ? `${error.name}: ${error.message}`.slice(0, 200) : "unknown",
    });
    return errorResponse(503, "paper_read_failed");
  }
}
