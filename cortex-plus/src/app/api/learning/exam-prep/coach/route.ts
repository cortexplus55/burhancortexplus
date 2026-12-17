import { NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse, withUser } from "@/lib/api/guards";
import { generateJson, isPremiumUser } from "@/lib/ai/generate";
import { TUTOR_ANSWER_DISCIPLINE } from "@/lib/learning/tutor-style";
import { teacherPersona } from "@/lib/learning/teacher-brain";
import { answerFirstLine } from "@/lib/learning/tutor-answer";
import { loadPrepChatGrounding } from "@/lib/learning/prep-chat-grounding";
import { COACH_SOURCE_RULE, COACH_TEACHING_RULE, coachSourceBlock } from "@/lib/learning/coach-sources";
import { SOURCE_NUMBER_PRIORITY } from "@/lib/learning/teaching-rubric";
import { loadTodayMood } from "@/lib/companion/today-mood";
import { dailyMoodFromStored, dailyMoodPromptLine } from "@/lib/companion/daily-mood";
import { characterShortLine, teacherCharacterFromMetadata } from "@/lib/teacher/characters";
import { screenStudentInput } from "@/lib/ai/student-input-guard";

const bodySchema = z.object({
  prepId: z.string().uuid(),
  nodeId: z.string().uuid(),
  itemText: z.string().min(1).max(600),
  messages: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string().min(1).max(2000),
      }),
    )
    .max(12),
});

// 8 Kasım 2026: 800 karakter / "3-6 cümle" sınırı eğitmeni tek paragrafa sıkıştırıyordu ("gerçekten anlatsın").
const replySchema = z.object({
  reply: z.string().min(8).max(2200),
});


export async function POST(request: Request) {
  const guard = await withUser(request, { scope: "exam-prep-coach", limit: 20 });
  if (!guard.ok) return guard.response;
  const { userId, service } = guard.ctx;

  const parsed = bodySchema.safeParse(await request.json());
  if (!parsed.success) return errorResponse(400, "invalid_input");

  // G3 (bayrak moderation_v2): kriz ya da zararlı istekte model çağrılmaz, kredi düşmez; güvenli cevap konuşmaya düşer.
  const studentLast = [...parsed.data.messages].reverse().find((m) => m.role === "user")?.content ?? "";
  const screen = await screenStudentInput(service, { userId, text: studentLast, scope: "coach", request });
  if (screen.blocked) return NextResponse.json({ ok: true, reply: screen.markdown, safety: screen.action, creditsUsed: 0 });

  const { data: prep } = await service
    .from("exam_preps")
    .select("id, title, exam_type, active_topic_id")
    .eq("id", parsed.data.prepId)
    .eq("user_id", userId)
    .maybeSingle();
  if (!prep) return errorResponse(404, "not_found");

  const { data: node } = await service
    .from("exam_prep_nodes")
    .select("id")
    .eq("id", parsed.data.nodeId)
    .eq("exam_prep_id", parsed.data.prepId)
    .maybeSingle();
  if (!node) return errorResponse(404, "not_found");

  const { data: topic } = prep.active_topic_id
    ? await service
        .from("exam_prep_topics")
        .select("label")
        .eq("id", prep.active_topic_id)
        .maybeSingle()
    : { data: null };

  const transcript = parsed.data.messages
    .map((m) => `${m.role === "user" ? "Öğrenci" : "Eğitmen"}: ${m.content}`)
    .join("\n");

  const lastStudent = [...parsed.data.messages].reverse().find((m) => m.role === "user")?.content ?? "";
  // Günün ruh hali (30 Kasım 2026): ders içi eğitmen de öğretmen sohbetiyle aynı tonu tutar. Okunamazsa standart tempo.
  const todayMood = await loadTodayMood(service, userId).catch(() => null);
  const moodLine = dailyMoodPromptLine(todayMood ? dailyMoodFromStored(todayMood) : null);
  // Öğretmen karakteri (10 Aralık 2026): kısa üslup satırı; varsayılanda (Bilge) boş, istem aynı.
  const characterLine = characterShortLine(teacherCharacterFromMetadata(guard.ctx.userMetadata));
  // Ana hazırlık sohbetiyle aynı kaynak okuyucusu; düşerse eğitmen kaynaksız da cevap verir.
  const grounding = await loadPrepChatGrounding(
    service,
    userId,
    parsed.data.prepId,
    `${parsed.data.itemText}\n${lastStudent}`.trim(),
  ).catch(() => null);
  const curriculum = Boolean(grounding?.pool);
  const sources = coachSourceBlock({
    rules: grounding?.sourceRules ?? [],
    curriculum,
    passages: (grounding?.passages ?? []).map((item) => ({
      label: `${item.documentName}${item.pageNumber != null ? ` ${item.slide ? "slayt" : "s."}${item.pageNumber}` : ""}`,
      text: item.content,
    })),
  });
  const outcome = await generateJson({
    service,
    userId,
    // Eğitmene Sor: mesaj başına 1 Kredi (Merkezi Kredi, 3 Aralık 2026; eski "derse dahil" sayacı kalktı).
    actionCode: "AI_CHAT_STANDARD",
    isPremium: await isPremiumUser(service, userId),
    schemaHint: 'JSON: {"reply":string}. Türkçe, öğretici; 5-12 cümle, gerekirse "- " maddeleri, anahtar terim **kalın**.',
    // Belgesiz (havuz) hazırlıkta öğrencinin notu yok; sayı önceliği yalnız belgeli hazırlıkta.
    systemAddendum: curriculum ? undefined : COACH_SOURCE_RULE,
    // Denetçi notun değerini "yanlış" saymasın: aynı kural denetçide de.
    reviewerAddendum: curriculum ? undefined : SOURCE_NUMBER_PRIORITY,
    userPrompt: `${TUTOR_ANSWER_DISCIPLINE}
${answerFirstLine(lastStudent)}
${teacherPersona()}
${characterLine ? `${characterLine}
` : ""}${moodLine ? `${moodLine}
` : ""}Öğrenci dersin içinde yardım istedi. Kavram sorusuna ilk cümlede doğrudan cevap ver; üzerindeki sorunun doğru şıkkını harfiyle söyleme. Yanlış denemesinde neyin tutmadığını söyle.
${COACH_TEACHING_RULE}
Sınav: ${prep.title} (${prep.exam_type}). Konu: ${topic?.label ?? prep.title}.
Üzerindeki madde: ${parsed.data.itemText}
${sources ? `\n${sources}\n` : ""}
${transcript}`,
    parse: (raw) => replySchema.safeParse(raw).data ?? null,
  });
  if (!outcome.ok) return errorResponse(outcome.status, outcome.error, outcome.credit ?? {});

  return NextResponse.json({ ok: true, reply: outcome.data.reply });
}
