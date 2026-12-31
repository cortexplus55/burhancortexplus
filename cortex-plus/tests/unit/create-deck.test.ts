import type { SupabaseClient } from "@supabase/supabase-js";
import { randomUUID } from "node:crypto";
import { beforeEach, expect, it, vi } from "vitest";
import { createTeacherDeck } from "@/lib/tutor/create-deck";

type Row = Record<string, unknown>;
type Input = Parameters<typeof createTeacherDeck>[1];
const fake = vi.hoisted(() => ({
  reserve: vi.fn(), refund: vi.fn(), commit: vi.fn(), run: vi.fn(), flash: vi.fn(), tf: vi.fn(),
}));

vi.mock("@/lib/credits/service", () => ({
  reserveCredits: fake.reserve, refundCredits: fake.refund, commitCredits: fake.commit,
  refusalCode: () => "INSUFFICIENT_CREDITS",
  creditShortfallExtras: () => ({ required: 3, available: 1, deficit: 2 }),
}));
vi.mock("@/lib/learning/teacher-engine-run", () => ({ runWithTeacherModel: fake.run }));
vi.mock("@/lib/learning/teacher-cards", () => ({
  teacherCardsLoop: fake.flash,
  mergeDistinctCards: (before: Row[], more: Row[], n: number) =>
    [...before, ...more].filter((row, i, all) => all.findIndex(x => x.front === row.front) === i).slice(0, n),
}));
vi.mock("@/lib/learning/teacher-practice", () => ({
  teacherTrueFalseLoop: fake.tf, trueFalseFrameFull: () => false,
}));
vi.mock("@/lib/learning/true-false-quality", () => ({
  sameTrueFalseFact: (a: Row, b: Row) => a.text === b.text,
}));

const rows = new Map<string, Row[]>();
const table = (name: string) => {
  if (!rows.has(name)) rows.set(name, []);
  return rows.get(name)!;
};
let failTable = "";
const db = {
  from(name: string) {
    let selected = table(name);
    return {
      select() { return this; },
      eq(key: string, value: unknown) {
        selected = selected.filter(row => row[key] === value);
        return this;
      },
      maybeSingle() { return { data: selected[0] ?? null, error: null }; },
      order() { return { data: selected, error: null }; },
      insert(data: Row | Row[]) {
        const batch = Array.isArray(data) ? data : [data];
        const error = name === failTable ? { code: "insert_failed" } : null;
        if (!error) table(name).push(...batch);
        return { error, select: () => ({ data: error ? null : batch, error }) };
      },
    };
  },
} as unknown as SupabaseClient;

function command(extra: Partial<Input> = {}): Input {
  return {
    userId: randomUUID(), operationId: randomUUID(), topic: "Basınç", count: 4,
    kind: "flashcards", context: "", signal: new AbortController().signal, ...extra,
  };
}
const generate = (input: Input) => createTeacherDeck(db, input);
const flash = (count: number) => Array.from({ length: count }, (_, i) => ({ front: `Soru ${i}`, back: `Bilgi ${i}` }));
const tf = (count: number) => Array.from({ length: count }, (_, i) => ({
  text: `Önerme ${i}`, explanation: `Gerekçe ${i}`, correct: i % 2 === 0,
}));

beforeEach(() => {
  vi.resetAllMocks();
  rows.clear();
  failTable = "";
  fake.reserve.mockImplementation(async (_db, user_id, action_code, idempotency_key) => {
    const reservations = table("credit_reservations");
    const old = reservations.find(row => row.user_id === user_id && row.idempotency_key === idempotency_key);
    if (old && old.status !== "refunded") return { ok: false, reason: "operation_in_progress" };
    const id = randomUUID();
    reservations.push({ id, user_id, action_code, idempotency_key, status: "pending" });
    return { ok: true, reservationId: id, cost: user_id === "founder" ? 0 : 3 };
  });
  const settle = (id: string, status: string) => { table("credit_reservations").find(row => row.id === id)!.status = status; };
  fake.commit.mockImplementation(async (_db, id) => settle(id, "committed"));
  fake.refund.mockImplementation(async (_db, id) => settle(id, "refunded"));
  fake.flash.mockResolvedValue({ cards: flash(25) });
  fake.tf.mockResolvedValue({ items: tf(20) });
  fake.run.mockImplementation(async (_db, options) => {
    const outcome = await options.work(vi.fn(), Date.now());
    return outcome.ok ? outcome : { ok: false, status: 503, error: "generation_failed" };
  });
});

it("çift tıklama tek üretimdir, kayıp cevabın tekrarı aynı kartları ücretsiz getirir", async () => {
  const input = command({ count: 25, context: "Sıvı basıncı derinlikle artar. ".repeat(6) });
  const [first, busy] = await Promise.all([generate(input), generate(input)]);
  expect(first).toMatchObject({ ok: true, deck: { cards: flash(25), credits: 3 } });
  expect(busy).toMatchObject({ status: 409, error: "operation_in_progress" });
  const retry = await generate(input);
  expect(retry).toEqual(first.ok ? { ok: true, deck: { ...first.deck, credits: 0 } } : null);
  expect(fake.run).toHaveBeenCalledOnce();
  expect(fake.run.mock.calls[0]![1]).toMatchObject({
    heldReservationId: table("credit_reservations")[0]!.id,
    actionCode: "FLASHCARD_GENERATE", idempotencyKey: fake.reserve.mock.calls[0]![3],
  });
  expect(fake.flash.mock.calls[0]![1]).toMatchObject({ mode: "document", delimitSource: true, pages: [{ text: input.context.trim() }] });
  expect(fake.commit).toHaveBeenCalledOnce();
  expect(fake.refund).not.toHaveBeenCalled();
});

it("aynı işlem kimliğiyle konu değiştirilemez ve başka öğrenci aynı desteyi alamaz", async () => {
  const input = command();
  const first = await generate(input);
  expect(await generate({ ...input, topic: "Kuvvet" })).toMatchObject({ status: 409 });
  const other = await generate({ ...input, userId: randomUUID() });
  expect(first.ok && other.ok && first.deck.setId !== other.deck.setId).toBe(true);
  table("flashcard_sets")[0]!.user_id = "other";
  expect(await generate(input)).toMatchObject({ status: 409 });
  expect(fake.run).toHaveBeenCalledTimes(2);
});

it("muaf hesapta sıfır bedelle tam 20 doğru yanlış önermesi ve gerekçesi saklanır", async () => {
  const input = command({ userId: "founder", kind: "true_false", count: 20, context: "Selam" });
  const first = await generate(input);
  expect(first).toMatchObject({ ok: true, deck: { credits: 0, cards: tf(20).map(item => ({
    front: item.text, back: item.explanation, correct: item.correct,
  })) } });
  expect(fake.tf.mock.calls[0]![1]).toMatchObject({ mode: "topic", pages: [] });
  expect(fake.reserve.mock.calls[0]![2]).toBe("TRUE_FALSE_GENERATE");
  expect(await generate(input)).toEqual(first);
  expect(fake.commit).toHaveBeenCalledOnce();
});

it("aynı önerme ve tek cevap türü tamamlanmazsa iade edilir, eksik set kaydedilmez", async () => {
  fake.tf.mockResolvedValue({ items: [...tf(4), ...tf(4)].map(item => ({ ...item, correct: true })) });
  const input = command({ kind: "true_false" });
  expect(await generate(input)).toMatchObject({ ok: false });
  expect(table("quizzes")).toHaveLength(0);
  expect(fake.refund).toHaveBeenCalledOnce();
  expect(fake.commit).not.toHaveBeenCalled();
  fake.tf.mockResolvedValue({ items: tf(4) });
  expect(await generate(input)).toMatchObject({ ok: true });
  expect(fake.commit).toHaveBeenCalledOnce();
});

it.each(["flashcard_sets", "flashcards", "quizzes", "quiz_questions"])("%s yazılamazsa kesinleşmez", async (tableName) => {
  failTable = tableName;
  expect(await generate(command({ kind: tableName.startsWith("quiz") ? "true_false" : "flashcards" }))).toMatchObject({ ok: false });
  expect(fake.commit).not.toHaveBeenCalled();
  expect(fake.refund).toHaveBeenCalledOnce();
});

it("istek üretim sırasında kesilirse ayırma iade edilir", async () => {
  const controller = new AbortController();
  fake.flash.mockImplementation(async () => { controller.abort(); return { cards: flash(4) }; });
  expect(await generate(command({ signal: controller.signal }))).toMatchObject({ ok: false });
  expect(fake.refund).toHaveBeenCalledOnce();
  expect(table("flashcard_sets")).toHaveLength(0);
});

it("geçersiz adetler ve kredi reddi model çağırmaz", async () => {
  for (const count of [0, 3, 4.25, 26]) expect(await generate(command({ count }))).toMatchObject({ status: 400 });
  expect(await generate(command({ count: 21, kind: "true_false" }))).toMatchObject({ status: 400 });
  expect(fake.reserve).not.toHaveBeenCalled();
  fake.reserve.mockResolvedValue({ ok: false, reason: "insufficient_credits" });
  expect(await generate(command())).toMatchObject({ status: 402, error: "INSUFFICIENT_CREDITS", extra: { deficit: 2 } });
  expect(fake.run).not.toHaveBeenCalled();
  expect(fake.refund).not.toHaveBeenCalled();
});

it("bozuk ya da eksik kayıt yeniden üretim başlatmaz", async () => {
  const input = command({ kind: "true_false" });
  expect(await generate(input)).toMatchObject({ ok: true });
  table("quiz_questions")[0]!.correct_answer = "eksik";
  expect(await generate(input)).toMatchObject({ ok: false });
  table("quiz_questions").shift();
  expect(await generate(input)).toMatchObject({ ok: false });
  expect(fake.reserve).toHaveBeenCalledOnce();
  expect(fake.run).toHaveBeenCalledOnce();
  expect(fake.refund).not.toHaveBeenCalled();
});

it("yazım sonrası kesinti sonucu tekrar üretmez, sunucunun kesinleştirdiği deste açılır", async () => {
  const input = command();
  fake.commit.mockImplementation(async (_db, id) => {
    table("credit_reservations").find(row => row.id === id)!.status = "committed";
    throw new Error("connection_lost");
  });
  // SQL credit_refund yalnız beklemede olan bir kaydı iade eder.
  fake.refund.mockImplementation(async () => undefined);
  expect(await generate(input)).toMatchObject({ ok: false });
  expect(await generate(input)).toMatchObject({ ok: true, deck: { credits: 0, cards: flash(4) } });
  expect(fake.run).toHaveBeenCalledOnce();
});

it("ayırma kimliği olmadan ikinci bir kesintiye veya üretime geçmez", async () => {
  fake.reserve.mockResolvedValue({ ok: true, cost: 0, reservationId: null });
  expect(await generate(command())).toMatchObject({ ok: false });
  expect(fake.run).not.toHaveBeenCalled();
  expect(fake.commit).not.toHaveBeenCalled();
});

it("uzun konuşma başlığını quiz puanlama sınırında tutar, yeniden açarken tam komutu karşılaştırır", async () => {
  const input = command({ kind: "true_false", topic: "Denizlerde su döngüsü ".repeat(12).trim() });
  const first = await generate(input);
  expect(first.ok).toBe(true);
  expect(table("quizzes")[0]!.title).toBe(input.topic.slice(0, 200));
  expect(await generate(input)).toMatchObject({ ok: true, deck: { topic: input.topic, credits: 0 } });
  expect(await generate({ ...input, topic: input.topic + " değişti" })).toMatchObject({ status: 409 });
  expect(fake.commit).toHaveBeenCalledOnce();
});

it.each(["flashcards", "true_false"] as const)("K066 · %s için onay tutarı tarifeyi değiştirmez, farklıysa üretim durur", async kind => {
  const input = command({ kind, approvedCredits: 2 });
  fake.reserve.mockResolvedValueOnce({ ok: false, reason: "price_changed" });
  expect(await generate(input)).toMatchObject({ ok: false, status: 409, error: "price_changed" });
  expect(fake.reserve.mock.calls[0]?.slice(4)).toEqual([1, { approvedCredits: 2 }]);
  expect(fake.run).not.toHaveBeenCalled();
  expect(fake.commit).not.toHaveBeenCalled();
  expect(fake.refund).not.toHaveBeenCalled();
});

it("ücreti değişse bile kesinleşmiş isteğin tekrarı ikinci onay veya kesinti istemez", async () => {
  const input = command({ approvedCredits: 3 });
  const first = await generate(input);
  expect(first.ok).toBe(true);
  expect(await generate({ ...input, approvedCredits: 2 })).toMatchObject({ ok: true, deck: { credits: 0, cards: flash(4) } });
  expect(fake.reserve).toHaveBeenCalledOnce();
  expect(fake.run).toHaveBeenCalledOnce();
});
