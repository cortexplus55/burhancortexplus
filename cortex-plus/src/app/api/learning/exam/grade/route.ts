import { NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse, withUser } from "@/lib/api/guards";
import { gradeMockExam } from "@/lib/learning/mock-exam/grade-exam";
import { splitExamDraftMeta, unsyncedExamAnswerIds } from "@/lib/learning/mock-exam/exam-draft";
import { examTransitionFailure, examWrite, examWriteSchema, invalidExamRequest, transitionExam } from "@/lib/learning/mock-exam/handoff";

const bodySchema = examWriteSchema.extend({
  elapsedSeconds: z.number().finite().nonnegative().optional().catch(undefined),
});

export async function POST(request: Request) {
  const guard = await withUser(request, { scope: "exam-grade", limit: 10 });
  if (!guard.ok) return guard.response;
  const { userId, service } = guard.ctx;
  const body = await request.json().catch(() => null);
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) return invalidExamRequest(body);
  const { examId, elapsedSeconds } = parsed.data;
  const frozen = await transitionExam(service, userId, "claim", examWrite(parsed.data, new Date().toISOString()));
  if (frozen.code !== "completed" && frozen.code !== "ok") return examTransitionFailure(frozen);
  // Yalnız kilitlenen yanıtlar geçerli. Süre dolduysa son başarılı sunucu kaydı,
  // daha önce bitmişse yalnız kayıtlı sonuç okunur. Tekrar ücret alınmaz.
  const draft = splitExamDraftMeta(frozen.answers);
  let committed = false;
  try {
    const result = await gradeMockExam({
      service, userId, examId, elapsedSeconds,
      answers: draft.answers, flaggedIds: frozen.flaggedIds ?? [], uncertainIds: draft.uncertainIds, choiceHistory: draft.choiceHistory,
      submission: frozen.code === "completed" ? undefined : { token: frozen.token, submittedAt: Date.parse(frozen.submittedAt) },
    });
    if (!result.ok && result.error === "exam_voided") {
      return NextResponse.json({ code: result.error, error: "Bu denemede geçerli soru kalmadı." }, { status: 409 });
    }
    if (!result.ok) return errorResponse(result.status, result.error);
    committed = true;
    // Önceden tamamlanmış denemede kilitli taslak dönmez. Boş sanıp kayıp bildirme.
    const unsyncedAnswerIds = frozen.code === "ok" ? unsyncedExamAnswerIds(parsed.data.answers, draft.answers) : [];
    return NextResponse.json({
      ...(unsyncedAnswerIds.length ? { unsyncedAnswerIds } : {}),
      attemptId: result.attemptId, score: result.score, correct: result.correct,
      wrong: result.wrong, blank: result.blank, topicReport: result.topicReport, analysis: result.analysis,
    });
  } finally {
    if (!committed && frozen.token) {
      await transitionExam(service, userId, "release", { examId, token: frozen.token }).catch(() => undefined);
    }
  }
}
