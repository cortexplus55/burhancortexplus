import { randomUUID } from "node:crypto";
import { expect, it, vi } from "vitest";
import { contentModel, selectModel } from "@/lib/ai/model-router";
import { canIssuePrefetch } from "@/lib/credits/cost-cap";
import { CREDIT_COSTS } from "@/lib/credits/config";
import { cardStructureIssues } from "@/lib/learning/teacher-cards";
import { createTeacherDeck } from "@/lib/tutor/create-deck";
import { makeFakeDb } from "./helpers/fake-supabase";

// Sağlayıcı, sayaç ve kredi deposu yereldir. Gerçek yönlendirme, taslak denetimi,
// kullanım ölçümü ve daha önce teslim edilmiş seti yeniden okuma kodu çalışır.
const fixture = vi.hoisted(() => ({
  create: vi.fn(), reserve: vi.fn(), commit: vi.fn(), refund: vi.fn(), usage: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/env", async original => {
  const actual = await original<typeof import("@/lib/env")>();
  return { ...actual, env: { ...actual.env, OPENAI_API_KEY: "fixture" } };
});
vi.mock("@/lib/credits/tariff", () => ({ creditTariff: async () => "v2" }));
vi.mock("@/lib/founder-cockpit/settings", () => ({ loadUsdTryRate: async () => 40 }));
vi.mock("@/lib/ai/openai-client", () => ({
  openaiClient: () => ({ chat: { completions: { create: fixture.create } } }),
}));
vi.mock("@/lib/ai/generation-slots", () => ({
  withGenerationSlot: (_: string, run: () => Promise<unknown>) => run(),
}));
vi.mock("@/lib/learning/student-pedagogy", () => ({
  studentPedagogyBlock: async () => "", withStudentProfile: (system: string) => system,
}));
vi.mock("@/lib/learning/fast-access", () => ({ fastAllowedFor: async () => false }));
vi.mock("@/lib/credits/service", () => ({
  reserveCredits: fixture.reserve, commitCredits: fixture.commit, refundCredits: fixture.refund,
  recordUsage: fixture.usage, refusalCode: vi.fn(), creditShortfallExtras: vi.fn(),
}));

const invalid = { front: "Yoğunluğu hesaplarken dört bölü iki kaç eder?", back: "4 / 2 = 7" };
const cards = [
  { front: "Yoğunluk nasıl hesaplanır?", back: "Kütleyi hacme bölerek." },
  { front: "Sıvının hacmi hangi araçla ölçülür?", back: "Dereceli silindirle." },
  { front: "Aynı hacimde daha ağır olan sıvının hangi özelliği artar?", back: "Yoğunluğu." },
  { front: "Kütlenin temel SI birimi nedir?", back: "Kilogram." },
];

it.each([false, true])("K094 · bütçe tavanı %s, çift istek ve kayıp yanıtta tek çağrı ve aynı denetimli deste", async capped => {
  vi.clearAllMocks();
  const userId = randomUUID(), reservationId = randomUUID(), model = contentModel();
  const credits = CREDIT_COSTS.flashcards;
  const { db, client } = makeFakeDb({
    ai_usage_events: [{ user_id: userId, model, created_at: new Date().toISOString(),
      tokens_in: 0, tokens_out: capped ? 50_000 : 100 }],
    ai_model_prices: [{ model, input_per_1k: 0.01, output_per_1k: 0.03 }],
    credit_reservations: [],
  });
  expect(await canIssuePrefetch(client, userId)).toBe(!capped);
  const route = selectModel({ actionCode: "FLASHCARD_GENERATE", hasImage: false, isPremium: false,
    hardUpgradeAllowed: !capped, difficulty: "hard" });
  expect(route).toEqual({ actionCode: "FLASHCARD_GENERATE", model, upgrade: null });
  fixture.reserve.mockImplementation(async (_, id, action, key) => {
    if (db.tables.credit_reservations.length) return { ok: false, reason: "operation_in_progress" };
    db.tables.credit_reservations.push({
      id: reservationId, user_id: id, action_code: action, idempotency_key: key, status: "pending",
    });
    return { ok: true, cost: credits, reservationId };
  });
  fixture.commit.mockImplementation(async () => { db.tables.credit_reservations[0].status = "committed"; });
  fixture.usage.mockResolvedValue(undefined);
  fixture.create.mockResolvedValue({
    model, id: "test-response", usage: { prompt_tokens: 120, completion_tokens: 90 },
    choices: [{ finish_reason: "stop", message: { content: JSON.stringify({ cards: [invalid, ...cards] }) } }],
  });
  const input = { userId, operationId: randomUUID(), topic: "Yoğunluk", context: "", count: cards.length,
    kind: "flashcards" as const, approvedCredits: credits, signal: new AbortController().signal };
  const run = () => createTeacherDeck(client, input);
  expect(cardStructureIssues(invalid).length).toBeGreaterThan(0);
  const [delivery, duplicate] = await Promise.all([run(), run()]);
  expect(duplicate).toMatchObject({ status: 409, error: "operation_in_progress" });
  expect(delivery).toMatchObject({ ok: true, deck: { cards, credits } });
  if (!delivery.ok) throw new Error("Deste oluşturulamadı");
  expect(await run()).toEqual({ ...delivery, deck: { ...delivery.deck, credits: 0 } });
  expect(fixture.create).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ model: route.model }));
  expect(fixture.create.mock.calls[0][0]).not.toHaveProperty("service_tier");
  expect(fixture.usage).toHaveBeenCalledExactlyOnceWith(client, expect.objectContaining({
    model, actionCode: route.actionCode, tokensIn: 120, tokensOut: 90, reservationId,
    trace: expect.objectContaining({ attempt: 1, response: "test-response", outcome: "completed" }),
  }));
  expect(fixture.commit).toHaveBeenCalledOnce();
  expect(fixture.refund).not.toHaveBeenCalled();
  expect(db.tables.flashcard_sets).toHaveLength(1);
  expect(db.tables.flashcards).toHaveLength(cards.length);
});
