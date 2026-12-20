import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { v5 as uuidFor } from "uuid";
import {
  commitCredits, creditShortfallExtras, refundCredits, refusalCode, reserveCredits,
} from "@/lib/credits/service";
import { mergeDistinctCards, teacherCardsLoop, type TeacherCard } from "@/lib/learning/teacher-cards";
import { runWithTeacherModel, type AskJson } from "@/lib/learning/teacher-engine-run";
import { teacherTrueFalseLoop, trueFalseFrameFull, type TrueFalseItem } from "@/lib/learning/teacher-practice";
import { sameTrueFalseFact } from "@/lib/learning/true-false-quality";
import { CONVERSATION_SOURCE_MAX_CHARS, CONVERSATION_SOURCE_MIN_TEACHER_CHARS } from "@/lib/tutor/realtime/conversation-source";
import type { TeacherDeckData } from "@/lib/tutor/deck-types";

type Input = {
  userId: string;
  operationId: string;
  kind: "true_false" | "flashcards";
  topic: string;
  count: number;
  /** Filtrelenmiş sohbet bağlamı. Buradan belge veya hesap kimliği okunmaz. */
  context: string;
  signal: AbortSignal;
};
type Cards = TeacherDeckData["cards"];
type Failure = { ok: false; status: number; error: string; extra?: Record<string, unknown> };
type Result = { ok: true; deck: TeacherDeckData } | Failure;
const failed: Failure = { ok: false, status: 503, error: "generation_failed" };
const conflict: Failure = { ok: false, status: 409, error: "operation_completed" };

function action(kind: Input["kind"]) {
  return kind === "true_false" ? "TRUE_FALSE_GENERATE" as const : "FLASHCARD_GENERATE" as const;
}

// Tek işlem anahtarını farklı içerikle kullanmak yeni bir kesinti başlatmamalı.
// Sunucunun ayırma kimliği, sıfır ücretli kurucu dahil, her başarılı denemede tekildir.
function deckId(input: Input, reservationId: string) {
  return uuidFor(JSON.stringify([input.userId, input.operationId, input.kind, input.topic, input.count, input.context]), reservationId);
}

// QuizRunner puanlamaya kayıtlı başlığı yollar. Konu ve işlem kimliği
// üretim boyunca tam kalır, yalnız saklanan quiz başlığı 200 karakterle sınırlı.
function savedTitle(input: Input) {
  return input.kind === "true_false" ? input.topic.slice(0, 200) : input.topic;
}

function valid(cards: Cards, input: Input) {
  return cards.length === input.count && cards.every((item) => item.front?.trim() && item.back?.trim())
    && new Set(cards.map((item) => item.front.trim().toLocaleLowerCase("tr"))).size === input.count
    && (input.kind === "flashcards" || (cards.every((item) => typeof item.correct === "boolean")
      && cards.some((item) => item.correct) && cards.some((item) => !item.correct)));
}

async function replay(service: SupabaseClient, input: Input, key: string): Promise<Result | null> {
  const { data: reservation, error } = await service.from("credit_reservations")
    .select("id, action_code").eq("user_id", input.userId).eq("idempotency_key", key).eq("status", "committed").maybeSingle();
  if (error) return failed;
  if (!reservation) return null;
  if (reservation.action_code !== action(input.kind)) return conflict;
  const setId = deckId(input, reservation.id);
  const tf = input.kind === "true_false";
  const { data: set, error: setError } = await service.from(tf ? "quizzes" : "flashcard_sets")
    .select("id, title").eq("id", setId).eq("user_id", input.userId).maybeSingle();
  if (setError) return failed;
  if (!set || set.title !== savedTitle(input)) return conflict;
  const { data, error: readError } = await service.from(tf ? "quiz_questions" : "flashcards")
    .select(tf ? "question_text, explanation, correct_answer, sort_order" : "front_text, back_text, sort_order")
    .eq(tf ? "quiz_id" : "set_id", setId).order("sort_order");
  if (readError || !data) return failed;
  const rows = data as unknown as Record<string, unknown>[];
  if (rows.some((row, index) => row.sort_order !== index ||
      (tf && row.correct_answer !== "Doğru" && row.correct_answer !== "Yanlış"))) return failed;
  const cards = rows.map((row) => ({
    front: String((tf ? row.question_text : row.front_text) ?? ""),
    back: String((tf ? row.explanation : row.back_text) ?? ""),
    ...(tf ? { correct: row.correct_answer === "Doğru" } : {}),
  }));
  if (!valid(cards, input)) return failed;
  return { ok: true, deck: { setId, topic: input.topic, kind: input.kind, credits: 0, cards } };
}

// Modelin zaman aşımı veya kendi yeniden denemesi yazma işlemini başlatamaz.
async function generate(service: SupabaseClient, input: Input, key: string, reservationId: string) {
  const { count, topic, context, signal } = input;
  const source = {
    topicLabel: topic,
    prepTitle: topic,
    mode: context ? "document" as const : "topic" as const,
    delimitSource: true,
    pages: context ? [{ page: 1, text: context }] : [],
  };
  const cards: TeacherCard[] = [];
  const statements: TrueFalseItem[] = [];
  let rounds = 0;
  let closed = false;
  try {
    return await runWithTeacherModel<Cards>(service, {
      userId: input.userId, actionCode: action(input.kind), idempotencyKey: key, heldReservationId: reservationId,
      label: input.kind === "true_false" ? "tutor_true_false" : "tutor_cards", topic, hardDeadlineMs: 210_000,
      work: async (ask, started) => {
        const request: AskJson = async (system, user) => {
          if (closed || signal.aborted) throw new Error("stopped");
          return ask(system, user);
        };
        // İç motorun kendi doğrulaması ve telafi turu var. Dış bütçe tekrarlar arasında ortaktır.
        while (!closed && !signal.aborted && rounds < 3 && Date.now() - started < 150_000) {
          rounds++;
          if (input.kind === "flashcards") {
            const batch = await teacherCardsLoop(request, {
              ...source, count: Math.max(4, count - cards.length), avoid: cards.map((item) => item.front),
            }, started);
            const merged = mergeDistinctCards(cards, batch.cards, count);
            cards.splice(0, cards.length, ...merged);
            if (cards.length === count) return { ok: true, result: cards.map(({ front, back }) => ({ front, back })) };
          } else {
            const batch = await teacherTrueFalseLoop(request, {
              ...source, count: Math.max(4, count - statements.length), avoid: statements.map((item) => item.text),
            }, started);
            for (const item of batch.items) {
              if (statements.some((other) => sameTrueFalseFact(item, other)) || trueFalseFrameFull(item, statements)) continue;
              // Son boşluğu yalnızca eksik cevap türü için ayır.
              if (statements.length === count - 1 && statements.every((other) => other.correct === item.correct)) continue;
              statements.push(item);
              if (statements.length === count) {
                return { ok: true, result: statements.map(({ text, explanation, correct }) => ({ front: text, back: explanation, correct })) };
              }
            }
          }
        }
        return { ok: false, reasons: ["incomplete_deck"] };
      },
    });
  } finally {
    closed = true;
  }
}

async function save(service: SupabaseClient, input: Input, setId: string, cards: Cards) {
  const tf = input.kind === "true_false";
  const { error } = await service.from(tf ? "quizzes" : "flashcard_sets")
    .insert({ id: setId, user_id: input.userId, title: savedTitle(input) });
  if (error) throw new Error("set_insert");
  // Tek toplu INSERT. Eksik ya da başarısız yazma, teslim edilmiş bir deste sayılmaz.
  const inserted = tf
    ? await service.from("quiz_questions").insert(cards.map((card, sort_order) => ({
        quiz_id: setId, question_text: card.front, explanation: card.back, sort_order,
        options: ["Doğru", "Yanlış"], correct_answer: card.correct ? "Doğru" : "Yanlış",
      }))).select("id")
    : await service.from("flashcards").insert(cards.map((card, sort_order) => ({
        set_id: setId, front_text: card.front, back_text: card.back, sort_order,
      }))).select("id");
  if (inserted.error || inserted.data?.length !== input.count) throw new Error("cards_insert");
}

export async function createTeacherDeck(service: SupabaseClient, request: Input): Promise<Result> {
  const { kind, count, userId, signal } = request;
  const topic = request.topic.trim();
  if (!topic || !userId || !request.operationId || (kind !== "true_false" && kind !== "flashcards") ||
      !Number.isInteger(count) || count < 4 || count > (kind === "true_false" ? 20 : 25)) {
    return { ok: false, status: 400, error: "invalid_input" };
  }
  const context = request.context.trim().slice(0, CONVERSATION_SOURCE_MAX_CHARS);
  const input = { ...request, topic, context: context.length >= CONVERSATION_SOURCE_MIN_TEACHER_CHARS ? context : "" };
  const key = `teacher-deck:${userId}:${input.operationId}`;
  let held: string | undefined;
  try {
    signal.throwIfAborted();
    const existing = await replay(service, input, key);
    if (existing) return existing;
    signal.throwIfAborted();
    const charge = await reserveCredits(service, userId, action(kind), key);
    if (!charge.ok) {
      if (charge.reason === "operation_completed") return await replay(service, input, key) ?? conflict;
      if (charge.reason === "operation_in_progress" || charge.reason === "invalid_action") {
        return { ok: false, status: 409, error: charge.reason };
      }
      if (charge.reason !== "insufficient_credits") return failed;
      return {
        ok: false, status: charge.refusal?.kind === "rate" ? 429 : 402, error: refusalCode(charge),
        extra: charge.refusal?.kind === "rate" ? { retryAfterSeconds: 600 } : { ...creditShortfallExtras(charge) },
      };
    }
    // Muaf kullanıcıda bile kimlik zorunlu. Eksikse motorun yeniden ayırmasına izin verme.
    if (!charge.reservationId) return failed;
    held = charge.reservationId;
    signal.throwIfAborted();
    const generated = await generate(service, input, key, held);
    if (!generated.ok) return { ok: false, status: generated.status, error: generated.error };
    signal.throwIfAborted();
    if (!valid(generated.result, input)) return failed;
    const setId = deckId(input, held);
    await save(service, input, setId, generated.result);
    // Deste tamamen yazıldıktan sonra bağlantı kopsa da tekrar aynı sonucu alabilmeli.
    await commitCredits(service, held);
    held = undefined;
    return { ok: true, deck: { setId, topic, kind, credits: charge.cost, cards: generated.result } };
  } catch {
    return signal.aborted ? { ok: false, status: 409, error: "cancelled" } : failed;
  } finally {
    if (held) await refundCredits(service, held).catch(() => undefined);
  }
}
