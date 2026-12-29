/** `action: "grade-check"`: ders içi tek sorunun sunucuda notlanması ve tekrar varyantı. */
import "server-only";
import { localPracticeAction } from "@/lib/learning/local-practice/server";
import { NextResponse } from "next/server";
import { errorResponse } from "@/lib/api/guards";
import { asksForSupport } from "@/lib/learning/response-evidence";
import { meaningEnabled, tryMeaning } from "../meaning";
import { buildLessonRetryCheck, sealSectionCheck, resolveCheckForGrade, gradeLessonSectionCheck, type CheckGradeVariant, type LessonCheckAnswer } from "@/lib/learning/lesson-play";
import { readLessonV2, readLessonV3 } from "@/lib/learning/lesson-v3";
import { freshRepairExample } from "@/lib/learning/lesson-repair";
import { prepLanguage } from "@/lib/learning/teacher-brain";
import type { NodeContext } from "@/lib/learning/node/context";

// Ders kontrolü: cevap verilmeden önce istemcide cevap yok; not sunucuda.
// Design B: variant=retry iken aynı deterministik tekrar varyantı yeniden kurulur.
export async function gradeCheckAction(context: NodeContext): Promise<NextResponse> {
  const { userId, service, parsed, prepId, nodeId, prep, kind } = context;
  if (kind !== "lesson") return errorResponse(400, "invalid_input");
  if (parsed.data.lessonTurn) return localPracticeAction(context);
  const attemptId = parsed.data.attemptId;
  const sectionIndex = parsed.data.sectionIndex;
  const checkAnswer = parsed.data.checkAnswer as LessonCheckAnswer | undefined;
  const variant = (parsed.data.variant ?? "primary") as CheckGradeVariant;
  if (!attemptId || sectionIndex == null || !checkAnswer) {
    return errorResponse(400, "invalid_input");
  }
  const attempts = service.from("exam_prep_node_attempts");
  const query = meaningEnabled(userId)
    ? attempts.select("id, payload, status, generation_id, answer_meta, updated_at, complete_request_id")
    : attempts.select("id, payload, status");
  // Önceki üretime ait bir cevap yeni dersin sorusunu açamaz.
  if (parsed.data.generationId) query.eq("generation_id", parsed.data.generationId);
  const { data: attempt } = await query
    .eq("id", attemptId)
    .eq("user_id", userId)
    .eq("exam_prep_id", prepId)
    .eq("node_id", nodeId)
    .maybeSingle();
  if (!attempt?.payload) return errorResponse(404, "not_found");
  // V2 ya da V3 kayıt: ekran i = bölüm i, ekranın sorusu bölümün sorusu.
  const lesson = readLessonV2((attempt.payload as { lesson?: unknown }).lesson);
  // Notlandırma ve tekrar sorusu tek işlevde (`gradeLessonSectionCheck`, 11 Kasım 2026): ana sorunun cevabından
  // sonra mühürlü tekrar gönderilir (cevap zaten açık).
  // Tekrarın "doğrusu" (22 Ekim 2026 inceleme): yazarın tam öğesi kendi doğrusunu taşır; kodun kurduğu tekrar aynı
  // olgunun başka ifadesidir. Not olduğu gibi verilir.
  let result = gradeLessonSectionCheck(lesson, sectionIndex, checkAnswer, variant, prepLanguage(prep.learning_preferences));
  if (!result) return errorResponse(400, "invalid_input");
  const section = lesson?.sections?.[sectionIndex];
  // Doğrulanmış bir parçayı veya geçiş isteğini model tam bir yanıta çeviremez.
  if (result.unmeasured && !result.clarification && section?.check?.type === "explain" &&
      !asksForSupport(checkAnswer.text ?? "") && meaningEnabled(userId)) {
    const language = prepLanguage(prep.learning_preferences);
    const body = section.body ?? "";
    const check = resolveCheckForGrade(section.check, variant, language, body);
    const verified = await tryMeaning({
      service, userId, attemptId, nodeId, prepId, attempt, generationId: parsed.data.generationId,
      check, text: checkAnswer.text, index: sectionIndex, variant,
    });
    if (verified) {
      // The same source and novelty checks apply to either grading path.
      result = { ...verified };
      if (!result.unmeasured && variant === "primary") {
        result.retryCheck = sealSectionCheck(buildLessonRetryCheck(section.check, language, body));
      }
    }
  }
  if (variant === "primary" && !result.correct && !result.half && !result.unmeasured && !result.ratioIssue && section?.check?.repairExample) {
    const original = readLessonV3(attempt.payload.lesson);
    if (original) result.repairExample = freshRepairExample(original, sectionIndex, result);
  }
  return NextResponse.json({ ok: true, ...result });
}
