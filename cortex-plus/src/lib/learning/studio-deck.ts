import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { v5 as uuidFor } from "uuid";
import { runWithTeacherModel } from "@/lib/learning/teacher-engine-run";

type Card = { front: string; back: string; correct?: boolean; correctedStatement?: string };
type Input = {
  actionCode: "FLASHCARD_GENERATE" | "TRUE_FALSE_GENERATE";
  userId: string;
  requestId?: string;
  count: number;
  topic: string;
  topics?: string[];
  documentId?: string;
  conversationId?: string;
  outcomeId?: string;
  previousSetIds?: string[];
  work: Parameters<typeof runWithTeacherModel<Card[]>>[1]["work"];
};
type Delivery = { ok: true; setId: string; cards: (Card & { id: string })[]; creditsUsed: number };
const conflict = { ok: false, status: 409, error: "operation_completed" } as const;
const pending = { ok: false, status: 409, error: "operation_in_progress" } as const;

function complete(cards: Card[], count: number, tf: boolean) {
  return cards.length === count && cards.every((c) => c.front?.trim() && c.back?.trim())
    && new Set(cards.map((c) => c.front.trim().toLocaleLowerCase("tr"))).size === count
    && (!tf || (cards.every((c) => typeof c.correct === "boolean")
      && cards.some((c) => c.correct) && cards.some((c) => !c.correct)));
}

/** Bir istek, bir kayıt ve tek kredi. Modelin tekrar ve zaman aşımı yolları veri yazamaz. */
export async function runStudioDeck(service: SupabaseClient, input: Input) {
  const { userId, topic, count, actionCode, outcomeId, documentId } = input;
  const tf = actionCode === "TRUE_FALSE_GENERATE";
  const parent = tf ? "quizzes" : "flashcard_sets";
  const key = `studio-${tf ? "tf" : "cards"}:${userId}:${input.requestId ?? crypto.randomUUID()}`;
  // Aynı anahtar, farklı belge veya adetle gelirse yeni ücret veya başka bir deste yok.
  const idFor = (reservationId: string) => uuidFor(JSON.stringify([
    userId, actionCode, topic, count, documentId, input.conversationId, outcomeId, input.topics, input.previousSetIds,
  ]), reservationId);

  async function read(setId: string, creditsUsed: number): Promise<Delivery> {
    const { data, error } = await service.from(tf ? "quiz_questions" : "flashcards")
      .select(tf ? "id, question_text, explanation, correct_answer, sort_order" : "id, front_text, back_text, sort_order")
      .eq(tf ? "quiz_id" : "set_id", setId).order("sort_order");
    if (error || !data) throw new Error("deck_read");
    const rows = data as unknown as Record<string, unknown>[];
    const cards = rows.map((row, index) => {
      if (row.sort_order !== index || !row.id) throw new Error("deck_order");
      const id = String(row.id);
      if (!tf) return { id, front: String(row.front_text ?? ""), back: String(row.back_text ?? "") };
      if (row.correct_answer !== "Doğru" && row.correct_answer !== "Yanlış") throw new Error("deck_answer");
      return { id, front: String(row.question_text ?? ""), back: String(row.explanation ?? ""), correct: row.correct_answer === "Doğru" };
    });
    if (!complete(cards, count, tf)) throw new Error("deck_incomplete");
    return { ok: true, setId, cards, creditsUsed };
  }

  async function replay() {
    try {
      const held = await service.from("credit_reservations").select("id, action_code")
        .eq("user_id", userId).eq("idempotency_key", key).eq("status", "committed").maybeSingle();
      if (held.error) return pending;
      if (!held.data) return null;
      if (held.data.action_code !== actionCode) return conflict;
      const setId = idFor(held.data.id);
      const header = await service.from(parent).select("id, title").eq("user_id", userId).eq("id", setId).maybeSingle();
      if (header.error) return pending;
      if (!header.data || header.data.title !== topic.trim()) return conflict;
      return await read(setId, 0);
    } catch {
      // Kayıt durumu belirsizse ikinci bir üretim başlatma. Aynı istek kimliğiyle tekrar okunabilir.
      return pending;
    }
  }

  if (input.requestId) {
    const existing = await replay();
    if (existing) return existing;
  }

  let saved: { delivery: Delivery; reservationId: string } | undefined;
  const outcome = await runWithTeacherModel<Card[]>(service, {
    userId, actionCode, topic, idempotencyKey: key, work: input.work,
    label: tf ? "studio_true_false" : "studio_cards",
    // 300 sn sınırından yuva bekleme, kayıt, doğrulama ve gerekirse iade için pay bırak.
    hardDeadlineMs: 225_000,
    beforeCommit: async (cards, reservationId, cost) => {
      if (!complete(cards, count, tf)) throw new Error("invalid_deck");
      const setId = idFor(reservationId);
      const { error } = await service.from(parent).insert({
        id: setId, user_id: userId, title: topic.trim(), ...(documentId ? { document_id: documentId } : {}),
      });
      if (error) throw new Error("deck_header");
      try {
        if (tf) {
          const inserted = await service.from("quiz_questions").insert(cards.map((c, sort_order) => ({
            quiz_id: setId, question_text: c.front, explanation: c.back, sort_order,
            options: ["Doğru", "Yanlış"], correct_answer: c.correct ? "Doğru" : "Yanlış",
          })));
          if (inserted.error) throw new Error("deck_statements");
        } else {
          const rows = cards.map((c, sort_order) => ({ set_id: setId, front_text: c.front, back_text: c.back, sort_order }));
          let inserted = await service.from("flashcards").insert(outcomeId ? rows.map((r) => ({ ...r, outcome_id: outcomeId })) : rows);
          // Yalnız kesin sütun/yabancı anahtar reddinde etiketsiz dene. Ağ hatasında aynı kartları tekrar yazma.
          if (outcomeId && inserted.error && ["42703", "PGRST204", "23503"].includes(inserted.error.code)) {
            inserted = await service.from("flashcards").insert(rows);
          }
          if (inserted.error) throw new Error("deck_cards");
        }
        const verified = await read(setId, cost);
        for (const [i, row] of verified.cards.entries()) {
          const expected = cards[i]!;
          if (row.front !== expected.front || row.back !== expected.back || row.correct !== expected.correct) {
            throw new Error("deck_mismatch");
          }
          if (expected.correctedStatement) row.correctedStatement = expected.correctedStatement;
        }
        saved = { delivery: verified, reservationId };
      } catch (failure) {
        // Sadece bu denemede eklendiği doğrulanan yeni başlık.
        const cleanup = await service.from(parent).delete().eq("id", setId).eq("user_id", userId);
        if (cleanup.error) console.error("studio_deck_cleanup_failed", { setId, code: cleanup.error.code });
        throw failure;
      }
    },
  });
  if (saved) {
    // credit_commit, daha önce iade edilen işlemde de hatasız döner. Belirsizlikte
    // içeriği koru. Yalnız bu denemenin iadesi doğrulanırsa yeni taslağı kaldır.
    try {
      const check = await service.from("credit_reservations").select("status")
        .eq("id", saved.reservationId).eq("user_id", userId).eq("action_code", actionCode).maybeSingle();
      if (check.error) return pending;
      if (check.data?.status === "refunded") {
        const cleanup = await service.from(parent).delete().eq("id", saved.delivery.setId).eq("user_id", userId);
        if (cleanup.error) console.error("studio_deck_cleanup_failed", { setId: saved.delivery.setId, code: cleanup.error.code });
        return { ok: false, status: 503, error: "delivery_failed",
          extra: saved.delivery.creditsUsed > 0 ? { refunded: true } : {} } as const;
      }
      if (check.data?.status !== "committed") return pending;
    } catch {
      return pending;
    }
  }
  if (!outcome.ok) {
    if (outcome.error === "operation_completed") return await replay() ?? conflict;
    return { ...outcome, extra: { ...outcome.credit, ...(outcome.refunded ? { refunded: true } : {}) } };
  }
  return saved?.delivery ?? pending;
}
