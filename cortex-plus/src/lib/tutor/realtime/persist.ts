import "server-only";
import type { LessonMemory } from "./lesson-memory";
import { lessonHints, previousVoiceLesson } from "./lesson-resume";
import type { SupabaseClient } from "@supabase/supabase-js";
import { parityGreetingName } from "@/components/parity/app-utils";
import { resolveVoiceSource, sameVoiceConversation, type VoiceSource, type VoiceSourceSelection } from "./voice-source";
import { uploadRoot } from "@/lib/learning/local-practice/uploads";
import { tutorCheckpoint } from "@/lib/learning/local-practice/server";
import { contentModel } from "@/lib/ai/model-router";
import { istanbulDay } from "@/lib/istanbul-day";
import { bindConversationPrep } from "@/lib/tutor/conversation-groups";
import { loadTodayMood } from "@/lib/companion/today-mood";
import { dailyMoodFromStored } from "@/lib/companion/daily-mood";
import { buildVoiceInstructions, voiceGreeting, type VoiceHistoryTurn } from "@/lib/tutor/realtime-instructions";
import { VOICE_CONVERSATION_LABEL, type SavedTurn } from "@/lib/tutor/realtime/transcript";
import { teacherCharacter, type TeacherCharacterId } from "@/lib/teacher/characters";
import { moderationV2Enabled } from "@/lib/ai/student-input-guard";

/*
  Sesli dersin veritabanı işleri (4 Aralık 2026'dan beri yazı tabanlı ses motoru): yönergenin okumaları ve konuşmanın
  sohbete kaydı. Gider satırları her sözde tur ucunda yazılır (`voice-turn-deps.ts`). Bütün okumalar ve yazımlar sunucu
  anahtarıyla ve öğrencinin kimliğiyle süzülür (sahiplik burada denetlenir: başkasının sohbeti ya da hazırlığı sessizce
  yok sayılır). Bir okuma düşerse o parça yönergeye girmez; ders yine başlar.

  Yönerge konu-tarafsızdır: öğrenci bağlamı, hazırlığın konu listesi ya da yazıya döküm terimleri okunmaz. Seçili
  hazırlık yalnız son satırda pasif bilgi; sohbetin kayıtlı son mesajları modele geçmiş mesaj olarak gider.
*/

const HISTORY_LIMIT = 6;

type Row = Record<string, unknown>;

export type VoiceContext = {
  /** Yazı tabanlı ses motorunun yönergesi (`buildVoiceInstructions`). */
  instructions: string;
  /** Öğrencinin kendi, silinmemiş sohbeti; değilse null. */
  conversationId: string | null;
  /** Öğrencinin kendi hazırlığı; değilse null. */
  prepId: string | null;
  source?: VoiceSource;
  /** Sohbetin kayıtlı son mesajları (modele geçmiş mesaj olarak). */
  seedHistory: VoiceHistoryTurn[];
  /** Açılış selamı (modelsiz). */
  greeting: string;
};

async function settle<T>(work: PromiseLike<T>, fallback: T, source: string): Promise<T> {
  try {
    return await work;
  } catch (error) {
    console.warn("realtime_context_source_failed", { source, cause: error instanceof Error ? error.name : "unknown" });
    return fallback;
  }
}

function daysLeft(examDate: unknown, now: Date): number | null {
  if (typeof examDate !== "string" || !examDate) return null;
  const exam = Date.parse(`${examDate.slice(0, 10)}T00:00:00Z`);
  const today = Date.parse(`${istanbulDay(now)}T00:00:00Z`);
  if (!Number.isFinite(exam) || !Number.isFinite(today)) return null;
  return Math.round((exam - today) / 86_400_000);
}

/** Yönergenin girdileri ve sahipliği doğrulanmış kimlikler. */
export async function loadVoiceContext(
  service: SupabaseClient,
  userId: string,
  input: VoiceSourceSelection & { conversationId: string | null; memory?: LessonMemory; now?: Date; character?: TeacherCharacterId | null },
): Promise<VoiceContext> {
  const now = input.now ?? new Date();
  const [profile, conversation, prep, todayMood, moderationV2] = await Promise.all([
    settle(
      Promise.resolve(service.from("profiles").select("full_name").eq("id", userId).maybeSingle()).then(({ data }) => data as Row | null),
      null,
      "profile",
    ),
    input.conversationId
      ? settle(
          Promise.resolve(
            service
              .from("conversations")
              .select("id")
              .eq("id", input.conversationId)
              .eq("user_id", userId)
              .is("deleted_at", null)
              .maybeSingle(),
          ).then(({ data }) => data as Row | null),
          null,
          "conversation",
        )
      : Promise.resolve(null),
    input.prepId && input.sourceMode !== "general"
      ? settle(
          Promise.resolve(
            service.from("exam_preps")
              .select(uploadRoot() ? "id, title, exam_date, exam_type, document_id, source_document_ids" : "id, title, exam_date, document_id, source_document_ids")
              .eq("id", input.prepId).eq("user_id", userId).maybeSingle(),
          ).then(({ data }) => data as Row | null),
          null,
          "prep",
        )
      : Promise.resolve(null),
    // Günün ruh hali (30 Kasım 2026): sesli öğretmen de tonunu ve temposunu ona göre ayarlar.
    settle(loadTodayMood(service, userId), null, "mood"),
    // G3 (bayrak moderation_v2): kriz satırında 183, ders dışı istekte kısa cevap. Okunamazsa kapalı.
    settle(moderationV2Enabled(service, userId), false, "moderation"),
  ]);
  const ownedConversation = typeof conversation?.id === "string" ? conversation.id : null;
  const prepId = typeof prep?.id === "string" ? prep.id : null;
  const [source, samePrep, checkpoint] = await Promise.all([
    resolveVoiceSource(service, userId, input, prep),
    ownedConversation ? settle(sameVoiceConversation(service, userId, ownedConversation, prepId), false, "conversation_prep") : false,
    prepId ? settle(tutorCheckpoint(service, userId, prepId), "", "checkpoint") : "",
  ]);
  const conversationId = samePrep ? ownedConversation : null;
  const prepTitle = typeof prep?.title === "string" ? prep.title.trim() : "";

  const history = conversationId && source.mode !== "only" && !input.documentId
    ? await settle(
        Promise.resolve(
          service
            .from("messages")
            .select("role, content, citations")
            .eq("conversation_id", conversationId)
            .eq("user_id", userId)
            .order("created_at", { ascending: false })
            .limit(HISTORY_LIMIT),
        ).then(({ data }) => ((data as Row[] | null) ?? []).reverse()),
        [] as Row[],
        "history",
      )
    : [];

  const greeting = parityGreetingName(typeof profile?.full_name === "string" ? profile.full_name : null);
  // Sohbetin son bağı aynı kalsa bile daha önceki satırlar başka bir PDF’den gelebilir.
  const lastOtherNote = history.findLastIndex(row => Array.isArray(row.citations) &&
    row.citations.some(cite => cite?.kind !== "voice_history_v1" && !source.documentIds.includes(cite?.documentId)));
  const turns: VoiceHistoryTurn[] = history.slice(lastOtherNote + 1)
    .filter((row) => row.role === "user" || row.role === "assistant")
    .map((row) => ({ role: row.role as "user" | "assistant", text: String(row.content ?? "") }));
  const canUsePrior = input.memory && (input.memory.resume || input.memory.style === "auto")
    && !input.conversationId && !input.documentId && !source.documentIds.length && source.mode !== "only" && !source.unavailable;
  const past = canUsePrior
    ? await settle(previousVoiceLesson(service, userId, prepId, now), [], "lesson_resume")
    : history.slice(lastOtherNote + 1);
  const hints = lessonHints(input.memory, past);
  const intro = voiceGreeting(greeting === "Merhaba" || !/^\p{L}\p{Ll}{1,23}$/u.test(greeting) || !/[aeıioöuü]/iu.test(greeting) ? null : greeting);
  const prepMeta = prepId && prep?.exam_type !== "local_general" ? { title: prepTitle || "Sınav hazırlığı", daysLeft: daysLeft(prep?.exam_date, now) } : null;
  return {
    instructions: buildVoiceInstructions({
      authorizedContext: ["Öğretmen adın " + teacherCharacter(input.character).name + ".", checkpoint, hints.style].filter(Boolean).join("\n"),
      prep: prepMeta,
      mood: todayMood ? dailyMoodFromStored(todayMood) : null,
      character: input.character ?? null,
      ...(moderationV2 ? { moderationV2: true } : {}),
    }),
    conversationId,
    prepId,
    source,
    // No cross-conversation transcript in the model. A "yes" should still resolve the offered topic.
    seedHistory: canUsePrior && hints.title
      ? [{ role: "assistant", text: "Son dersin konusu " + hints.title + ". Buradan devam edelim mi?" }]
      : turns.filter((turn) => turn.text.trim()),
    greeting: hints.title ? intro.split("!")[0] + "! Son konumuz " + hints.title +
      (hints.revisit ? ". Takıldığın adımı birlikte açalım mı?" : ". Buradan devam edelim mi, başka bir şey mi çalışalım?") : intro,
  };
}

/**
 * Konuşmayı sohbete yazar: sohbet öğrencinin değilse ya da yoksa yeni sohbet açılır (başlık öğrencinin ilk cümlesi).
 * Mesajlar sırayla, artan zamanla tek seferde. Hazırlık bağlamındaysa konuşma hazırlığa bağlanır (geçmişte gruplanır).
 * Asla fırlatmaz; yazılamazsa null.
 */
export async function saveVoiceConversation(
  service: SupabaseClient,
  input: { userId: string; conversationId: string | null; prepId: string | null; source?: VoiceSource; retention?: import("./retention").Retention; messages: SavedTurn[]; now?: number },
): Promise<string | null> {
  if (!input.messages.length || (!input.retention?.transcript && !input.retention?.board)) return null;
  try {
    let conversationId: string | null = null;
    if (input.conversationId) {
      const { data } = await service
        .from("conversations")
        .select("id")
        .eq("id", input.conversationId)
        .eq("user_id", input.userId)
        .is("deleted_at", null)
        .maybeSingle();
      conversationId = typeof (data as Row | null)?.id === "string" ? String((data as Row).id) : null;
    }
    if (!conversationId) {
      const { data, error } = await service
        .from("conversations")
        .insert({ user_id: input.userId, title: VOICE_CONVERSATION_LABEL + " · " + istanbulDay(new Date(input.now ?? Date.now())) })
        .select("id")
        .single();
      if (error || !data) {
        console.warn("realtime_conversation_create_failed", { code: error?.code ?? null });
        return null;
      }
      conversationId = String((data as Row).id);
    }
    const base = (input.now ?? Date.now()) - input.messages.length * 10;
    // Hazırlıksız PDF görüşmesinin de sınırını sakla. Bu bir seçim kaydıdır, bir
    // sayfanın gerçekten alıntılandığı iddiası değildir. Kaynak kimlikleri oturumdan gelir.
    const citations = input.source?.documentIds.map(documentId => ({
      kind: "voice_source", documentId, prepId: input.prepId, sourceMode: input.source?.mode,
    }));
    const rows = input.messages.map((message, index) => ({
      citations: [...(citations ?? []), { kind: "voice_history_v1" }],
      conversation_id: conversationId,
      user_id: input.userId,
      role: message.role,
      content: message.content,
      model: message.role === "assistant" ? contentModel() : null,
      created_at: new Date(base + index * 10).toISOString(),
    }));
    const { error } = await service.from("messages").insert(rows);
    if (error) {
      console.warn("realtime_messages_save_failed", { code: error.code ?? null });
      return null;
    }
    await service
      .from("conversations")
      .update({ updated_at: new Date(input.now ?? Date.now()).toISOString() })
      .eq("id", conversationId)
      .eq("user_id", input.userId);
    if (input.prepId) await bindConversationPrep(service, { userId: input.userId, conversationId, prepId: input.prepId });
    return conversationId;
  } catch (error) {
    console.warn("realtime_conversation_save_failed", { cause: error instanceof Error ? error.name : "unknown" });
    return null;
  }
}
