import { NextResponse } from "next/server";
import { openaiClient } from "@/lib/ai/openai-client";
import { z } from "zod";
import { creditRefusalResponse, errorResponse, withUser } from "@/lib/api/guards";
import { blockedInputResponse, screenStudentInput } from "@/lib/ai/student-input-guard";
import { readTeacherDialogue } from "@/lib/teacher/dialogue-turn";
import { characterShortLine, teacherCharacterFromMetadata } from "@/lib/teacher/characters";
import { contentModel } from "@/lib/ai/model-router";
import { runTeacherTutor } from "@/lib/ai/teacher-tutor-run";
import { releaseVerifiedCredits } from "@/lib/credits/settlement";
import { commitCredits, recordUsage, reserveCredits } from "@/lib/credits/service";
import { documentRunningHeaders, ensureCleanPages } from "@/lib/documents/clean-pages";
import { loadPrepDocumentIds } from "@/lib/documents/teacher-analysis-run";
import { env } from "@/lib/env";
import { corePageRun } from "@/lib/learning/core-pages";
import { oralTeacherStyleLine } from "@/lib/learning/oral-exam-chrome";
import { studioTeacherSource } from "@/lib/learning/studio-teacher-source";
import { formDirections, questionForm, nextRecallQuestion, oralAssessment, pendingQuestion, qaAction, qaContinue, qaDirections, qaReply, spokenReply } from "@/lib/learning/exam-voice-qa";
import { prepLanguage } from "@/lib/learning/teacher-brain";
import { loadStudentMemory, studentMemoryLines } from "@/lib/learning/student-memory";
import { parseSessionMeta } from "@/lib/learning/teaching-standards";
import { bestSourcePage } from "@/lib/learning/tutor-answer";
import { citationMarker } from "@/lib/learning/tutor-reply";
import { citationHref } from "@/lib/ai/chat-citations";

const bodySchema = z.object({
  operationId: z.string().uuid().optional(),
  afterPause: z.boolean().optional(),
  prepId: z.string().uuid(),
  nodeId: z.string().uuid(),
  kind: z.enum(["qa", "oral"]),
  topicLabel: z.string().trim().min(1).max(120),
  difficulty: z.enum(["kolay", "orta", "ileri"]).default("orta"),
  /** Sözlü kabuktaki öğretmen havası. Yoksa eski sohbet davranışı durur. */
  teacherStyle: z.enum(["strict", "helpful", "harsh", "supportive", "strict_jury", "challenger"]).optional(),
  examinerVibe: z.string().optional(),
  messages: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string().trim().min(1).max(2000),
      }),
    )
    .max(20),
});

/** Konuşma dilinde kısa tur; ekran okuyucu ve ses için düz metin. */
const VOICE_REPLY_MAX = 700;
/** Açılıştan sonraki dört gerçek yanıt sınavı tamamlar. */
const ORAL_ANSWERS = 4;

/**
 * Sesli çalışma (3 Ekim 2026): hazırlık sohbetinin öğretmen motoru —
 * konunun temiz çekirdek sayfaları, cevabı belgeye karşı denetleyen ikinci
 * çağrı, sorunluysa bir kez daha yazma. Eski JSON şablon zinciri kalktı.
 */
export async function POST(request: Request) {
  const guard = await withUser(request, { scope: "exam-prep-voice", limit: 24 });
  if (!guard.ok) return guard.response;
  const { userId, service } = guard.ctx;

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return errorResponse(400, "invalid_input");
  const last = parsed.data.messages.at(-1);
  // Yalnız boş geçmiş bir açılıştır. Eksik son turu yeniden açılış gibi ücretlendirme.
  if (last && last.role !== "user") return errorResponse(400, "invalid_input");

  const { data: prep } = await service
    .from("exam_preps")
    .select("id, title, exam_type, document_id, learning_preferences")
    .eq("id", parsed.data.prepId)
    .eq("user_id", userId)
    .maybeSingle();
  if (!prep) return errorResponse(404, "not_found");

  const { data: node } = await service
    .from("exam_prep_nodes")
    .select("session_meta")
    .eq("id", parsed.data.nodeId)
    .eq("exam_prep_id", prep.id)
    .maybeSingle();

  if (!node) return errorResponse(404, "not_found");
  if (last) {
    const screen = await screenStudentInput(service, { userId, text: last.content, scope: "exam-prep-voice", request });
    if (screen.blocked) return blockedInputResponse(screen);
  }
  const language = prepLanguage(prep.learning_preferences);
  const oral = parsed.data.kind === "oral";
  const history = parsed.data.messages.slice(0, -1).map((m) => ({ role: m.role, content: m.content }));
  const dialogue = last ? readTeacherDialogue(last.content, history, "voice", !oral) : null;
  const action = qaAction(last?.content, dialogue);
  const previous = history.at(-1)?.role === "assistant" ? history.at(-1)?.content : undefined;
  // Do not grade a pause, spend an oral turn on it, or buy an acknowledgement.
  if (action === "pause") {
    return NextResponse.json({
      ok: true, done: false, pause: true, creditsUsed: 0,
      reply: language === "en" ? "Take your time." : "Hazır olduğunda devam edebilirsin.",
    });
  }
  if (parsed.data.afterPause && last && (dialogue?.cue === "resume" || qaContinue(last.content))) {
    return NextResponse.json({
      ok: true, done: false, resumed: true, creditsUsed: 0,
      reply: language === "en" ? "Your turn." : "Sıra sende.",
    });
  }
  // Skip only a pending question. A navigation command after an explanation
  // resumes the exercise without marking the explanation as skipped.
  if (action === "next") {
    const meta = parseSessionMeta(node.session_meta);
    const skipped = previous?.trim().endsWith("?") === true;
    return NextResponse.json({
      ok: true, done: false, skipped, creditsUsed: 0,
      reply: nextRecallQuestion(history, meta?.topicTitle || parsed.data.topicLabel,
        meta?.lessonSubtopics ?? [], language === "en"),
    });
  }
  if (action === "repeat") {
    const prompt = history.slice().reverse().find(m => m.role === "assistant" && m.content.endsWith("?"));
    return NextResponse.json({
      ok: true, done: false, repeated: true, creditsUsed: 0,
      reply: oral && previous && !previous.endsWith("?") ? previous :
        pendingQuestion(prompt?.content, parsed.data.topicLabel, language === "en"),
    });
  }
  if (!env.OPENAI_API_KEY) return errorResponse(503, "generation_failed");
  const memoryEarly = loadStudentMemory(service, userId).catch(() => null);

  // Kaynak: düğümün kendi sayfaları; yoksa konunun belgedeki sayfaları; belge
  // yoksa genel öğretmen (belgesiz hazırlık).
  const prepDocs = await loadPrepDocumentIds(service, prep.id as string);
  const documentId = (prep.document_id as string | null) ?? prepDocs[0] ?? null;
  const sourcePages = parseSessionMeta(node?.session_meta)?.sourcePages ?? [];
  let pages: { page: number; text: string }[] = [];
  if (documentId && sourcePages.length) {
    const edges = await documentRunningHeaders(service, documentId);
    pages = (await ensureCleanPages(service, { userId, documentId, pages: corePageRun(sourcePages), edges })).map(
      (item) => ({ page: item.page, text: item.text }),
    );
  } else if (documentId) {
    pages = (await studioTeacherSource(service, { userId, topic: parsed.data.topicLabel, documentId }))?.pages ?? [];
  }
  if (documentId && !pages.length) return errorResponse(503, "source_unavailable");

  const voiceLine =
    language === "en"
      ? oral
        ? "VOICE ORAL EXAM: ask one short question, listen, give a hint if needed, then move on. Spoken English, 2-4 sentences, no markdown, no lists."
        : "VOICE LESSON / Q&A: Ask one concrete question at a time, then wait. Never mark a command or request for help correct. Use plain spoken English."
      : oral
        ? "SESLİ SÖZLÜ SINAV: kısa bir soru sor, cevabı dinle, gerekirse ipucu ver, sonra sonraki soruya geç. Konuşma dili, 2-4 cümle; başlık, madde, tablo, emoji yok."
        : "SESLİ SORU-CEVAP: Her seferinde tek bir kısa, konuya özgü soru yönelt ve öğrencinin yanıtını bekle. Geçiş komutunu, yardım talebini ve sessizliği asla doğru kabul etme. Başlık, tablo ve işaretleme kullanma.";
  const style =
    parsed.data.examinerVibe || parsed.data.teacherStyle
      ? oralTeacherStyleLine((parsed.data.examinerVibe ?? parsed.data.teacherStyle) as "helpful")
      : "";

  const opening = language === "en"
    ? oral ? "The student has not spoken yet. Say hello and begin." : "Ask one short question on this topic and wait for my answer."
    : oral ? "Öğrenci henüz konuşmadı; merhaba de ve başla." : "Bu konudan tek kısa soru sor ve yanıtımı bekle.";
  const message = last?.content ?? opening;

  const turnLines = [
    action !== "hint" ? dialogue?.instruction : undefined,
    !oral || action === "hint" || action === "explain" ? qaDirections(action) : undefined,
    !oral && (action === "ask" || action === "answer") ? formDirections(questionForm(
      parseSessionMeta(node.session_meta)?.topicTitle || parsed.data.topicLabel, history, pages.slice(0, 3).map(p => p.text.slice(0, 1500)).join(" "),
    )) : undefined,
    language === "en"
      ? "Reply only in spoken English. There is no visual board in this mode. Describe the relation aloud, without markup."
      : "Yalnız konuşma diliyle Türkçe yanıt ver. Bu modda görsel tahta yok. İlişkiyi sesle tarif et, kart veya işaretleme ekleme.",
  ].filter((line): line is string => Boolean(line));
  const character = characterShortLine(teacherCharacterFromMetadata(guard.ctx.userMetadata));
  const model = contentModel();
  const memoryLines = studentMemoryLines(await memoryEarly, { topicLabel: parsed.data.topicLabel });
  if (request.signal.aborted) return errorResponse(400, "invalid_input");
  const reservation = await reserveCredits(
    service,
    userId,
    "VOICE_TURN",
    `voice:${userId}:${parsed.data.nodeId}:${parsed.data.kind}:${parsed.data.operationId ?? crypto.randomUUID()}`,
  );
  if (!reservation.ok) {
    // Merkezi Kredi (3 Aralık 2026): sesli tur sohbet mesajı gibi 1 Kredi (`VOICE_TURN` → `chat_message`); paket
    // kilidi yok, kredi yetmezse 402 `INSUFFICIENT_CREDITS`.
    return creditRefusalResponse(reservation);
  }

  try {
    const outcome = await runTeacherTutor({
      client: openaiClient({ apiKey: env.OPENAI_API_KEY }),
      model,
      signal: request.signal,
      turnLines,
      context: {
        examTitle: (prep.title as string | null) ?? (prep.exam_type as string | null),
        topic: parsed.data.topicLabel,
        learnerLines: [voiceLine, style, character, `Zorluk: ${parsed.data.difficulty}.`, ...memoryLines].filter(Boolean),
        passages: pages.map((item) => ({ label: `s.${item.page}`, text: item.text })),
        mode: pages.length ? "document" : "general",
      },
      history,
      message,
      onUsage: (tokensIn, tokensOut) =>
        recordUsage(service, {
          userId,
          actionCode: "VOICE_TURN",
          model,
          tokensIn,
          tokensOut,
          reservationId: reservation.reservationId,
        }).then(() => undefined, () => undefined),
    });
    if (!outcome.ok) {
      const settlement = await releaseVerifiedCredits(service, userId, reservation.reservationId);
      console.error("voice_tutor_rejected", { reasons: outcome.reasons.slice(0, 4) });
      return errorResponse(503, "generation_failed", { settlement, refunded: settlement === "refunded" });
    }
    const oralDone = oral && oralAssessment(parsed.data.messages).answers >= ORAL_ANSWERS;
    const reply = (oral
      ? spokenReply(outcome.content)
      : qaReply(outcome.content, action, parsed.data.topicLabel, language === "en", previous)
    ).slice(0, VOICE_REPLY_MAX);
    // Belgeden gelen yanıtın kaynağı sunucuda basılır; seslendirilmez, transkriptte görünür.
    const sourcePage = documentId ? bestSourcePage(reply, pages) : null;
    let source: string | null = null;
    if (documentId && sourcePage) {
      const { data: doc } = await service.from("documents").select("file_name").eq("id", documentId).maybeSingle();
      const documentName = String((doc as { file_name?: string | null } | null)?.file_name ?? "Belgen");
      source = citationMarker({
        documentName,
        pageNumber: sourcePage.page,
        slide: false,
        href: citationHref({ reference: 1, documentId, documentName, pageNumber: sourcePage.page, chunkId: null }),
      });
    }
    if (!reply || request.signal.aborted) throw new Error("voice_turn_interrupted");
    await commitCredits(service, reservation.reservationId);
    return NextResponse.json({
      ok: true,
      reply,
      ...(source ? { source } : {}),
      done: oralDone,
    });
  } catch (error) {
    const settlement = await releaseVerifiedCredits(service, userId, reservation.reservationId);
    console.error("voice_tutor_failed", { cause: error instanceof Error ? error.message.slice(0, 160) : "unknown" });
    return errorResponse(502, "generation_failed", { settlement, refunded: settlement === "refunded" });
  }
}
