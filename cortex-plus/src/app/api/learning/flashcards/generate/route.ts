import { NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse, withUser } from "@/lib/api/guards";
import { getCreditCost } from "@/lib/credits/rules";
import { mergeDistinctCards, teacherCardsLoop } from "@/lib/learning/teacher-cards";
import { runWithTeacherModel } from "@/lib/learning/teacher-engine-run";
import { conversationTeacherSource, studioTeacherSource, type StudioTeacherSource } from "@/lib/learning/studio-teacher-source";
import { loadConversationSource } from "@/lib/tutor/realtime/conversation-source";
import { loadStudioPreviousQuestions } from "@/lib/learning/regeneration-items";
import { studioTopicLabel, uniqueTopics } from "@/lib/learning/studio-topics";
import { studioTopicsSchema } from "@/lib/learning/studio-topics-schema";

const bodySchema = z.object({
  topic: z.string().min(3).max(300),
  /** 19 Ekim 2026: öğrenci 10 / 15 / 20 / 25 seçer (önce ekranda hep 10'du). */
  count: z.number().int().min(4).max(25).default(10),
  /** "Belgem" kaynağı: kartlar yalnızca bu belgeden. */
  documentId: z.string().uuid().optional(),
  /** Paket 4: resmî kazanım kimliği (ör. "yks-2026-tarih#12"); kartlara yazılır. Sütun yoksa yok sayılır. */
  outcomeId: z.string().regex(/^[a-z0-9-]{3,60}#\d{1,4}$/).optional(),
  /** "Yeni Kartlarla Üret" (3 Aralık 2026, kural D): bu oturumun önceki deste kimlikleri; kartlar sunucuda okunur. */
  previousSetIds: z.array(z.string().uuid()).max(10).optional(),
  /**
   * Birden çok konu (10 Aralık 2026): 2–6 konu; motora giden ad listeden kurulur, belgeyle her konunun sayfaları
   * birleşir (toplam ≤ 14 sayfa, bedel aynı). Yoksa tek konu (`topic`).
   */
  topics: studioTopicsSchema.optional(),
  /**
   * Sesli görüşme sonu kısayolu (4 Aralık 2026): kartlar bu sohbetin metninden. Sahiplik sunucuda; verilince belge
   * yok sayılır.
   */
  conversationId: z.string().uuid().optional(),
});

/**
 * Araçlar > Kartlar (3 Ekim 2026): sınav hazırlığındaki öğretmen kart
 * motoru — konunun temiz çekirdek sayfaları (belge seçildiyse), her kartı
 * kendisi cevaplayan denetim, sorunlu kartın düzeltilmesi ya da elenmesi.
 * Eski taslak + doğrulayıcı zinciri kalktı.
 */
export async function POST(request: Request) {
  const guard = await withUser(request, { scope: "flashcards", limit: 10 });
  if (!guard.ok) return guard.response;
  const { userId, service } = guard.ctx;

  const parsedBody = bodySchema.safeParse(await request.json());
  if (!parsedBody.success) return errorResponse(400, "invalid_input");
  const { count, outcomeId, conversationId } = parsedBody.data;
  const documentId = conversationId ? undefined : parsedBody.data.documentId;
  const topics = conversationId || !parsedBody.data.topics ? undefined : uniqueTopics(parsedBody.data.topics);
  const topic = studioTopicLabel(parsedBody.data.topic, topics);

  // Merkezi Kredi (3 Aralık 2026): paket kilidi yok; kredi yetmezse motor 402 `INSUFFICIENT_CREDITS` döner.

  // Kredi ayrılmadan önce: belge (ya da sohbet) hazır değilse net sebep, kayıp yok.
  let source: StudioTeacherSource | null;
  if (conversationId) {
    const conversation = await loadConversationSource(service, { userId, conversationId });
    if (!conversation) return errorResponse(409, "conversation_not_ready");
    source = conversationTeacherSource(conversation.text);
  } else {
    source = await studioTeacherSource(service, { userId, topic, documentId, ...(topics ? { topics } : {}) });
  }
  if (!source) return errorResponse(409, "document_not_ready");
  // Yeni deste (kural D): önceki destelerin kartları yazara kuralla gider; kalıp kopyası kart elenir. Eski deste silinmez.
  const previousQuestions = parsedBody.data.previousSetIds?.length
    ? await loadStudioPreviousQuestions(service, { userId, kind: "cards", setIds: parsedBody.data.previousSetIds })
    : [];

  const outcome = await runWithTeacherModel(service, {
    userId,
    actionCode: "FLASHCARD_GENERATE",
    idempotencyKey: `studio-cards:${userId}:${crypto.randomUUID()}`,
    label: "studio_cards",
    topic,
    work: async (ask, started) => {
      const run = (want: number) => teacherCardsLoop(
        ask,
        {
          topicLabel: topic,
          prepTitle: source.fileName ?? topic,
          pages: source.pages,
          mode: source.mode,
          count: want,
          runningHeaders: source.edges,
          ...(previousQuestions.length ? { previousQuestions } : {}),
        },
        started,
      );
      const loop = await run(count);
      // Söz verilen sayı dolana kadar eklenir. Kısa deste yayımlanmaz.
      let cards = loop.cards;
      let tries = 1;
      while (cards.length < count && tries < 4) {
        tries += 1;
        const extra = await run(count - cards.length + 1).catch(() => null);
        // Ek turun kartı destedekiyle aynı bilgiyi taşıyorsa alınmaz (30 Ekim 2026; eskiden yalnız ön yüz birebir).
        cards = mergeDistinctCards(cards, extra?.cards ?? [], count);
      }
      const log = { kept: cards.length, rejected: loop.rejected.length, rounds: loop.rounds };
      return cards.length >= count
        ? { ok: true as const, result: cards.slice(0, count), log }
        : { ok: false as const, reasons: loop.rejected.slice(0, 4).map((row) => row.problems[0] ?? "sorun"), log };
    },
  });
  if (!outcome.ok) return errorResponse(outcome.status, outcome.error, outcome.credit ?? {});

  const title = topic.trim();
  const { data: set, error } = await service
    .from("flashcard_sets")
    .insert({
      user_id: userId,
      title,
      ...(documentId ? { document_id: documentId } : {}),
    })
    .select("id")
    .single();

  if (error || !set) return errorResponse(500, "generation_failed");

  const cardRows = outcome.result.map((card, index) => ({
    set_id: set.id,
    front_text: card.front,
    back_text: card.back,
    sort_order: index,
  }));
  // outcome_id migration'ı yoksa ya da kimlik kayıtta yoksa kartlar kimliksiz yazılır (deste kaybolmaz).
  const tagged = outcomeId ? await service.from("flashcards").insert(cardRows.map((r) => ({ ...r, outcome_id: outcomeId }))) : null;
  if (!tagged || tagged.error) await service.from("flashcards").insert(cardRows);

  const { data: rows } = await service
    .from("flashcards")
    .select("id, front_text, back_text, sort_order")
    .eq("set_id", set.id)
    .order("sort_order");

  return NextResponse.json({
    setId: set.id,
    title,
    source: conversationId
      ? { kind: "conversation", conversationId }
      : documentId
        ? { kind: "document", documentId, fileName: source.fileName, wholeDocument: source.wholeDocument, matched: source.matched }
        : { kind: "topic" },
    count: outcome.result.length,
    creditsUsed: await getCreditCost("FLASHCARD_GENERATE"),
    cards: (rows ?? []).map((card) => ({
      id: card.id,
      front: card.front_text,
      back: card.back_text,
    })),
  });
}

/** Platform işlevi 300 sn çalışabilir; motorun sert tavanı (270 sn) iadeyi ondan önce yapar (10 Kasım 2026). */
export const maxDuration = 300;
