import { NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse, withUser } from "@/lib/api/guards";
import { getCreditCost } from "@/lib/credits/rules";
import { mergeDistinctCards, teacherCardsLoop } from "@/lib/learning/teacher-cards";
import { runWithTeacherModel } from "@/lib/learning/teacher-engine-run";
import { studioTeacherSource } from "@/lib/learning/studio-teacher-source";
import { FREE_LESSON_CODE, freeLessonRefused } from "@/lib/billing/free-lesson-gate";
import { loadStudioPreviousQuestions } from "@/lib/learning/regeneration-items";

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
  const { topic, count, documentId, outcomeId } = parsedBody.data;

  // Ücretsiz hesap = tek ders (11 Kasım 2026 akşamı): bu üretim ders sayacına düşer, ücretsiz hesapta Plus'a yönlenir.
  // Kaynak okuma, kredi ayırma ve model çağrısından ÖNCE; cüzdan bakiyesi (davet hediyesi) yetiyorsa iş onunla yapılır.
  if (await freeLessonRefused(service, userId, "FLASHCARD_GENERATE")) return errorResponse(402, FREE_LESSON_CODE);

  // Kredi ayrılmadan önce: belge hazır değilse net sebep, kayıp yok.
  const source = await studioTeacherSource(service, { userId, topic, documentId });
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
  if (!outcome.ok) return errorResponse(outcome.status, outcome.error);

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
    source: documentId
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
