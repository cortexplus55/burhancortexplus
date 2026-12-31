import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST as cards } from "@/app/api/learning/flashcards/generate/route";
import { POST as statements } from "@/app/api/learning/true-false/generate/route";

// Gerçek POST ve öğretmen motoru. Model yanıtı, kimlik, kredi ve PostgREST bağlantısı yerel.
const fake = vi.hoisted(() => ({
  reserve: vi.fn(), commit: vi.fn(), refund: vi.fn(), cards: vi.fn(), statements: vi.fn(),
}));
vi.mock("@/lib/api/guards", () => ({
  withUser: async () => ({ ok: true, ctx: { userId, service } }),
  errorResponse: (status: number, code: string, extra: Record<string, unknown> = {}) => Response.json({ code, ...extra }, { status }),
}));
vi.mock("@/lib/credits/service", () => ({
  reserveCredits: fake.reserve, commitCredits: fake.commit, refundCredits: fake.refund,
  refusalCode: ({ reason }: { reason: string }) => reason, creditShortfallExtras: () => ({}),
}));
vi.mock("@/lib/credits/rules", () => ({ getCreditCost: async () => 3 }));
vi.mock("@/lib/env", () => ({ env: { OPENAI_API_KEY: "test" } }));
vi.mock("@/lib/ai/openai-client", () => ({ openaiClient: () => ({}) }));
vi.mock("@/lib/ai/model-router", () => ({ contentModel: () => "test" }));
vi.mock("@/lib/ai/generation-slots", () => ({ withGenerationSlot: (_kind: string, run: () => unknown) => run() }));
vi.mock("@/lib/learning/fast-access", () => ({ fastAllowedFor: async () => false }));
vi.mock("@/lib/learning/student-pedagogy", () => ({ studentPedagogyBlock: async () => "" }));
vi.mock("@/lib/learning/studio-teacher-source", () => ({ studioTeacherSource: async () => ({ mode: "topic" }) }));
vi.mock("@/lib/learning/teacher-cards", () => ({ teacherCardsLoop: fake.cards }));
vi.mock("@/lib/learning/teacher-practice", () => ({ teacherTrueFalseLoop: fake.statements }));

type Row = Record<string, unknown>;
const userId = randomUUID();
const requestId = randomUUID();
const log: string[] = [];
let tables: Record<string, Row[]>;
let fault: string;
const service = createClient("https://local.invalid", "test", {
  auth: { persistSession: false },
  global: {
    fetch: async (input, init) => {
      const url = new URL(String(input));
      const name = url.pathname.split("/").pop()!;
      const table = tables[name]!;
      const failure = (code: string) => Response.json({ code, message: code }, { status: 400 });
      if (init?.method === "POST") {
        log.push(name);
        const body = JSON.parse(String(init.body));
        const batch: Row[] = (Array.isArray(body) ? body : [body]).map((row: Row) => ({ id: randomUUID(), ...row }));
        if (fault === name) return failure("write_failed");
        if (fault === "tag" && batch[0].outcome_id) {
          return Response.json({ code: "PGRST204", message: "Could not find the 'outcome_id' column" }, { status: 400 });
        }
        if (fault === "partial" && batch.length > 1) batch.pop();
        table.push(...batch);
        return Response.json(Array.isArray(body) ? batch : batch[0], { status: 201 });
      }
      let selected = table.filter(row => [...url.searchParams].every(([key, value]) =>
        !value.startsWith("eq.") || String(row[key]) === value.slice(3)));
      if (init?.method === "DELETE") {
        tables[name] = table.filter(row => !selected.includes(row));
        return new Response(null, { status: 204 });
      }
      if (name === "quiz_questions" || name === "flashcards") {
        log.push("read");
        if (fault === "read") return failure("read_failed");
        if (fault === "empty") selected = [];
      }
      return Response.json(selected);
    },
  },
});

const mixed = (count: number) => ({
  items: Array.from({ length: count }, (_, i) => ({ text: `Önerme ${i}`, correct: i % 2 === 0, explanation: `Bilgi ${i}` })),
  rejected: [], rounds: 1,
});
beforeEach(() => {
  vi.resetAllMocks();
  tables = { credit_reservations: [], flashcard_sets: [], flashcards: [], quizzes: [], quiz_questions: [] };
  log.length = 0;
  fault = "";
  fake.cards.mockImplementation(async (_, { count }) => ({
    cards: Array.from({ length: count }, (_, i) => ({ front: `Soru ${i}`, back: `Bilgi ${i}` })),
    rejected: [], rounds: 1,
  }));
  fake.statements.mockImplementation(async (_, { count }) => mixed(count));
  fake.reserve.mockImplementation(async (_, user_id, action_code, idempotency_key) => {
    const old = tables.credit_reservations.find(r => r.user_id === user_id && r.idempotency_key === idempotency_key);
    if (old && old.status !== "refunded") {
      return { ok: false, reason: old.status === "committed" ? "operation_completed" : "operation_in_progress" };
    }
    log.push("reserve");
    const id = randomUUID();
    tables.credit_reservations.push({ id, user_id, action_code, idempotency_key, status: "pending" });
    return { ok: true, reservationId: id, cost: 3 };
  });
  const settle = (status: string) => async (_: unknown, id: string) => {
    const row = tables.credit_reservations.find(r => r.id === id)!;
    if (row.status === "pending") {
      log.push(status);
      row.status = status;
      if (fault === "lost-commit" && status === "committed") throw new Error("connection_lost");
    }
  };
  fake.commit.mockImplementation(settle("committed"));
  fake.refund.mockImplementation(settle("refunded"));
});

async function send(post: typeof cards, count: number, extra: Row = {}) {
  const res = await post(new Request("https://local.invalid", {
    method: "POST", body: JSON.stringify({ topic: "Fotosentez", requestId, count, ...extra }),
  }));
  return { status: res.status, body: await res.json() };
}

describe("Stüdyo · kalıcı teslim başına tek ücret", () => {
  it.each([5, 10])("%i kart kaydedilip geri okunduktan sonra ücret kesinleşir", async count => {
    const first = await send(cards, count);
    expect(first).toMatchObject({ status: 200, body: { count, creditsUsed: 3 } });
    expect(first.body.cards).toHaveLength(count);
    expect(log).toEqual(["reserve", "flashcard_sets", "flashcards", "read", "committed"]);
    expect(await send(cards, count)).toEqual({ ...first, body: { ...first.body, creditsUsed: 0 } });
    expect(fake.cards).toHaveBeenCalledOnce();
    expect(fake.commit).toHaveBeenCalledOnce();
    expect(fake.refund).not.toHaveBeenCalled();
  });

  it.each([8, 12, 16])("%i önerme istenip yarısı çıkarsa kısmi teslim ve ücret yok", async count => {
    fake.statements.mockResolvedValue(mixed(count / 2));
    expect(await send(statements, count)).toMatchObject({ status: 503, body: { code: "generation_failed", refunded: true } });
    expect(log).toEqual(["reserve", "refunded"]);
    expect(fake.commit).not.toHaveBeenCalled();
  });

  it("8 karışık önerme saklanır ve aynı istekte ücret alınmadan açılır", async () => {
    const first = await send(statements, 8);
    expect(first).toMatchObject({ status: 200, body: { requested: 8 } });
    expect(first.body.items).toHaveLength(8);
    expect(log).toEqual(["reserve", "quizzes", "quiz_questions", "read", "committed"]);
    const retry = await send(statements, 8);
    expect(retry).toMatchObject({ status: 200, body: { items: first.body.items, quizId: first.body.quizId } });
    expect(fake.statements).toHaveBeenCalledOnce();
    expect(fake.commit).toHaveBeenCalledOnce();
  });

  it.each(["flashcard_sets", "flashcards", "quizzes", "quiz_questions", "read", "empty", "partial"])(
    "%s hatasında ücret iade edilir, önceki deste korunur", async name => {
      const prior = { id: randomUUID(), user_id: userId };
      const tf = name.startsWith("quiz");
      const parent = tf ? "quizzes" : "flashcard_sets";
      tables[parent].push(prior);
      fault = name;
      expect(await send(tf ? statements : cards, 8)).toMatchObject({ status: 503, body: { code: "delivery_failed", refunded: true } });
      expect(tables[parent]).toEqual([prior]);
      expect(fake.refund).toHaveBeenCalledOnce();
      expect(fake.commit).not.toHaveBeenCalled();
      expect(tf ? fake.statements : fake.cards).toHaveBeenCalledOnce();
    },
  );

  it("eşzamanlı istek aynı desteyi iki kez üretmez", async () => {
    const results = await Promise.all([send(cards, 10), send(cards, 10)]);
    expect(results.map(r => r.status).sort()).toEqual([200, 409]);
    expect(results.find(r => r.status === 409)?.body.code).toBe("operation_in_progress");
    expect(fake.cards).toHaveBeenCalledOnce();
    expect(fake.commit).toHaveBeenCalledOnce();
    expect(fake.refund).not.toHaveBeenCalled();
  });

  it("aynı anahtarla başka sayıya veya kaynağa geçilmez", async () => {
    expect((await send(cards, 5)).status).toBe(200);
    expect((await send(cards, 6)).status).toBe(409);
    expect((await send(cards, 5, { documentId: randomUUID() })).status).toBe(409);
    expect(fake.commit).toHaveBeenCalledOnce();
    expect(fake.cards).toHaveBeenCalledOnce();
  });

  it("iade doğrulanamadığında aynı anahtarı korur, bekleyen işi yeniden ücretlendirmez", async () => {
    fault = "flashcards";
    fake.refund.mockRejectedValueOnce(new Error("lost_refund"));
    for (let i = 0; i < 2; i++) {
      expect(await send(cards, 5)).toMatchObject({ status: 409, body: { code: "operation_in_progress" } });
    }
    expect(log.filter(item => item === "reserve")).toHaveLength(1);
    expect(fake.cards).toHaveBeenCalledOnce();
    expect(fake.commit).not.toHaveBeenCalled();
  });

  it("K079 · iki üretimden kesinleştirme yanıtı kaybolan tekrarlanır, diğer iş olduğu gibi kalır", async () => {
    const deckId = randomUUID(), quizId = randomUUID();
    let deliver = () => {};
    const gate = new Promise<void>(resolve => { deliver = resolve; });
    const make = fake.cards.getMockImplementation()!;
    fake.cards.mockImplementationOnce(async (...args) => { await gate; return make(...args); });
    const pending = send(cards, 5, { requestId: deckId });
    await vi.waitFor(() => expect(fake.cards).toHaveBeenCalledOnce());
    const other = await send(statements, 8, { requestId: quizId });
    expect(other.status).toBe(200);
    const prior = structuredClone([tables.quizzes, tables.quiz_questions]);
    fault = "lost-commit";
    deliver();
    expect(await pending).toMatchObject({ status: 409, body: { code: "operation_in_progress" } });
    fault = "";
    const resumed = await send(cards, 5, { requestId: deckId });
    expect(resumed).toMatchObject({ status: 200, body: { creditsUsed: 0, setId: tables.flashcard_sets[0].id } });
    expect(resumed.body.cards).toHaveLength(5);
    expect([tables.quizzes, tables.quiz_questions]).toEqual(prior);
    expect(tables.flashcard_sets).toHaveLength(1);
    expect(tables.credit_reservations.map(r => r.status)).toEqual(["committed", "committed"]);
    expect(new Set(tables.credit_reservations.map(r => r.idempotency_key)).size).toBe(2);
    expect(fake.cards).toHaveBeenCalledOnce();
    expect(fake.statements).toHaveBeenCalledOnce();
    expect(fake.commit).toHaveBeenCalledTimes(2);
    // Kesinleştirme yanıtı kaybolunca yalnız kart işinin iadesi sorulur.
    // Tamamlanan kesintilerin hiçbiri geri alınmamalı.
    const op = tables.credit_reservations.find(r => r.action_code === "FLASHCARD_GENERATE");
    expect(fake.refund).toHaveBeenCalledExactlyOnceWith(service, op!.id);
    expect(log).not.toContain("refunded");
  });

  it("onay yanıtı kaybolursa aynı istek daha önce kaydedilen kartları açar", async () => {
    fault = "lost-commit";
    expect(await send(cards, 5)).toMatchObject({ status: 409, body: { code: "operation_in_progress" } });
    const retry = await send(cards, 5);
    expect(retry).toMatchObject({ status: 200, body: { creditsUsed: 0, setId: tables.flashcard_sets[0].id } });
    expect(retry.body.cards).toHaveLength(5);
    expect(fake.cards).toHaveBeenCalledOnce();
    expect(log).not.toContain("refunded");
  });

  it("kayıt sahibi uyuşmazsa eski kartlar gösterilmez ve yeni ücret alınmaz", async () => {
    expect((await send(cards, 5)).status).toBe(200);
    tables.flashcard_sets[0].user_id = randomUUID();
    expect((await send(cards, 5)).status).toBe(409);
    expect(fake.commit).toHaveBeenCalledOnce();
    expect(fake.cards).toHaveBeenCalledOnce();
  });

  it("işlem kimliği göndermeyen eski istemcinin iki yeni isteği ayrı kalır", async () => {
    const old = { requestId: undefined };
    const first = await send(cards, 5, old);
    const second = await send(cards, 5, old);
    expect([first.status, second.status]).toEqual([200, 200]);
    expect(first.body.setId).not.toBe(second.body.setId);
    expect(fake.commit).toHaveBeenCalledTimes(2);
  });

  it("kazanım kolonu yoksa etiketsiz yazılır, aynı kartlar iki kez yazılmaz", async () => {
    fault = "tag";
    expect((await send(cards, 5, { outcomeId: "konu#12" })).status).toBe(200);
    expect(tables.flashcards).toHaveLength(5);
    expect(tables.flashcards[0]).not.toHaveProperty("outcome_id");
    expect(fake.commit).toHaveBeenCalledOnce();
  });
});

describe("Stüdyo · kesinleştirme mutabakatı", () => {
  it.each(["cards", "statements"])("%s iade edilmiş işlemde başarı göstermez ve yalnız yeni taslağı siler", async kind => {
    const parent = kind === "cards" ? "flashcard_sets" : "quizzes";
    const prior = { id: randomUUID(), user_id: userId };
    tables[parent].push(prior);
    fake.commit.mockImplementationOnce(async (_, id: string) => {
      // credit_commit, beklemeyen rezervasyonda hata vermeden döner.
      tables.credit_reservations.find(r => r.id === id)!.status = "refunded";
    });
    expect(await send(kind === "cards" ? cards : statements, 8)).toMatchObject({
      status: 503, body: { code: "delivery_failed", refunded: true },
    });
    expect(tables[parent]).toEqual([prior]);
    expect(fake.refund).not.toHaveBeenCalled();
  });

  it("kesinleştirme öncesi kopmuş bağlantıda doğrulanmış iadenin taslağı kalmaz", async () => {
    fake.commit.mockRejectedValueOnce(new Error("request_did_not_arrive"));
    const result = await send(cards, 5);
    expect(tables.flashcard_sets).toHaveLength(0);
    expect(result).toMatchObject({ status: 503, body: { code: "delivery_failed", refunded: true } });
    expect(fake.refund).toHaveBeenCalledOnce();
    expect((await send(cards, 5)).status).toBe(200);
    expect(tables.flashcard_sets).toHaveLength(1);
  });

  it("kesinleşme ispatlanamıyorsa yeniden üretim, yanlış başarı veya taslak silme yapılmaz", async () => {
    fake.commit.mockResolvedValueOnce(undefined);
    expect(await send(cards, 5)).toMatchObject({ status: 409, body: { code: "operation_in_progress" } });
    expect(tables.flashcard_sets).toHaveLength(1);
    expect(fake.refund).not.toHaveBeenCalled();
    expect((await send(cards, 5)).status).toBe(409);
    expect(fake.cards).toHaveBeenCalledOnce();
  });
});
