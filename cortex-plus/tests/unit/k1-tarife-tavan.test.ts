import { beforeEach, describe, expect, it, vi } from "vitest";

/* K1 (17 Aralık 2026): yeni tarife, saatlik sınır, aylık maliyet tavanı. Bayrak `credit_tariff_v2`. */

const state = vi.hoisted(() => ({
  flag: false,
  rpc: vi.fn<(name: string, args?: Record<string, unknown>) => Promise<{ data: unknown; error: unknown }>>(),
  usage: [] as { model: string; tokens_in: number; tokens_out: number }[],
  subscription: null as Record<string, unknown> | null,
  premium: false,
}));

vi.mock("@/lib/admin/feature-flags", () => ({ isFeatureEnabled: async () => state.flag }));
vi.mock("@/lib/billing/spend-breaker", () => ({ SPEND_CAP_CODE: "spend_cap_free", spendBreakerBlocks: async () => false }));
vi.mock("@/lib/abuse/fail-closed", async (orig) => ({
  ...(await orig<typeof import("@/lib/abuse/fail-closed")>()),
  failClosedBlocks: async () => false,
  isPayingUser: async () => state.premium,
}));
vi.mock("@/lib/auth/session-context", () => ({ invalidateSessionUserContext: async () => undefined }));
vi.mock("@/lib/env", async (orig) => {
  const real = await orig<typeof import("@/lib/env")>();
  return { ...real, env: { ...real.env, APP_SECRET: "test-secret-test-secret-test-secret" } };
});
vi.mock("@/lib/founder-cockpit/settings", () => ({ loadUsdTryRate: async () => 40 }));

const config = await import("@/lib/credits/config");
const { reserveCredits } = await import("@/lib/credits/service");
const { canIssuePrefetch, monthlyCapFor, operationOverCap } = await import("@/lib/credits/cost-cap");
const { chargeHintIfNeeded } = await import("@/lib/credits/hint-quota");
const { decideFirstLessonPrefetch } = await import("@/lib/learning/first-lesson-prefetch");
const { createBoardToken } = await import("@/lib/board/token");

function service() {
  const chain = (result: unknown) => {
    const target: Record<string, unknown> = {};
    const proxy: unknown = new Proxy(target, {
      get: (_t, key) => {
        if (key === "then") return (resolve: (v: unknown) => void) => resolve(result);
        if (key === "maybeSingle") return async () => result;
        return () => proxy;
      },
    });
    return proxy;
  };
  return {
    rpc: state.rpc,
    from: (table: string) => {
      if (table === "ai_usage_events") return chain({ data: state.usage, error: null });
      if (table === "ai_model_prices") return chain({ data: [{ model: "m", input_per_1k: 0.01, output_per_1k: 0.03 }], error: null });
      if (table === "subscriptions") return chain({ data: state.subscription, error: null });
      return chain({ data: null, error: null });
    },
  } as never;
}

beforeEach(() => {
  state.flag = false;
  state.usage = [];
  state.subscription = null;
  state.premium = false;
  state.rpc.mockReset();
  state.rpc.mockImplementation(async (name: string) => {
    if (name === "credit_reserve_amount" || name === "credit_reserve_board_v2") return { data: "res-1", error: null };
    if (name === "credit_claim_operation") return { data: { state: "claimed", amount: 0 }, error: null };
    return { data: null, error: null };
  });
});

describe("tarife", () => {
  it("V1 ve V2 kalemleri; değişmeyenler aynı", () => {
    const pairs: [string, number, number][] = [
      ["STUDY_PLAN_GENERATE", 5, 6],
      ["BOARD_LESSON_GENERATE", 5, 25],
      ["PODCAST_GENERATE", 15, 30],
      ["VIDEO_GENERATE", 20, 40],
      ["QUIZ_GENERATE", 4, 4],
      ["FLASHCARD_GENERATE", 3, 3],
    ];
    for (const [code, v1, v2] of pairs) {
      expect(config.actionCreditCost(code as never, 1, "v1"), code).toBe(v1);
      expect(config.actionCreditCost(code as never, 1, "v2"), code).toBe(v2);
    }
    expect(config.CREDIT_COSTS).toBe(config.CREDIT_COSTS_V1);
  });

  it("sesli okuma: her başlayan 150 karakter 1 kredi (1, 150, 151)", () => {
    expect(config.tutorSpeechCreditsV2(0)).toBe(0);
    expect(config.tutorSpeechCreditsV2(1)).toBe(1);
    expect(config.tutorSpeechCreditsV2(150)).toBe(1);
    expect(config.tutorSpeechCreditsV2(151)).toBe(2);
  });

  it("taranmış belge: her başlayan 3 sayfa 1, en az 2 (1, 3, 4, 150); 151 reddedilir", () => {
    const credits = (pages: number) => {
      const cost = config.scannedDocumentCreditsV2(pages);
      return cost.ok ? cost.credits : null;
    };
    expect(credits(1)).toBe(2);
    expect(credits(3)).toBe(2);
    expect(credits(4)).toBe(2);
    expect(credits(7)).toBe(3);
    expect(credits(150)).toBe(50);
    expect(credits(151)).toBeNull();
  });

  it("yönetim tablosunun yeni sütunu", () => {
    expect(config.creditCostV2Label("lesson")).toBe(config.creditLabel(6));
    expect(config.creditCostV2Label("tutor_speech")).toContain("150");
  });
});

describe("kredi ayırma", () => {
  const amountOf = () => (state.rpc.mock.calls.find(([name]) => name === "credit_reserve_amount")?.[1] as { p_amount: number }).p_amount;

  it("bayrak kapalıyken ders 5 (bugünkü)", async () => {
    await reserveCredits(service(), "u1", "STUDY_PLAN_GENERATE", "k1");
    expect(amountOf()).toBe(5);
  });

  it("bayrak açıkken ders 6; çağıranın yeni tarife tutarı (ses) kullanılır", async () => {
    state.flag = true;
    await reserveCredits(service(), "u-v2a", "STUDY_PLAN_GENERATE", "k2");
    expect(amountOf()).toBe(6);
    state.rpc.mockClear();
    await reserveCredits(service(), "u-v2b", "AUDIO_SYNTHESIZE", "k3", 1, { amountV2: 3 });
    expect(amountOf()).toBe(3);
  });

  it("saatte 300 krediyi aşan harcama beklemeye düşer, kredi ayrılmaz", async () => {
    state.flag = true;
    const user = crypto.randomUUID();
    for (let i = 0; i < 12; i += 1) {
      const key = `board:${user}:${crypto.randomUUID()}`;
      const result = await reserveCredits(service(), user, "BOARD_LESSON_GENERATE", key);
      expect(result.ok, `deneme ${i}`).toBe(true);
      expect(state.rpc).toHaveBeenCalledWith("credit_reserve_board_v2", {
        p_user_id: user, p_amount: 25, p_idempotency_key: key,
      });
    }
    expect(state.rpc).not.toHaveBeenCalledWith("credit_reserve_amount", expect.anything());
    state.rpc.mockClear();
    const over = await reserveCredits(service(), user, "BOARD_LESSON_GENERATE", `board:${user}:${crypto.randomUUID()}`);
    expect(over).toMatchObject({ ok: false, refusal: { kind: "rate" } });
    expect(state.rpc).not.toHaveBeenCalled();
  });
});

describe("aylık maliyet tavanı", () => {
  it("tavanlar paketlere göre", () => {
    expect(monthlyCapFor("sinav-haftasi", false)).toBe(110);
    expect(monthlyCapFor("plus-haftalik", false)).toBe(110);
    expect(monthlyCapFor("plus-haftalik", true)).toBe(25);
    expect(monthlyCapFor("toString", false)).toBe(10);
    expect(monthlyCapFor("plus-aylik", false)).toBe(200);
    expect(monthlyCapFor("sigma-aylik", false)).toBe(700);
    expect(monthlyCapFor("plus-aylik", true)).toBe(25);
    expect(monthlyCapFor(null, false)).toBe(10);
    expect(operationOverCap(3.1, 6)).toBe(true);
    expect(operationOverCap(2.9, 6)).toBe(false);
  });

  it("haftalık paketin kendi döneminde 110 TL sınırı uygulanır", async () => {
    state.flag = true;
    state.subscription = { current_period_start: "2026-12-01T00:00:00Z", current_period_end: "2099-01-01T00:00:00Z", plans: { slug: "plus-haftalik" } };
    state.usage = [{ model: "m", tokens_in: 0, tokens_out: 50_000 }]; // 60 TL
    expect(await canIssuePrefetch(service(), "u1")).toBe(true);
    state.usage = [{ model: "m", tokens_in: 0, tokens_out: 100_000 }]; // 120 TL
    expect(await canIssuePrefetch(service(), "u1")).toBe(false);
  });

  it("bayrak kapalıyken her zaman izin; açıkken tavan dolunca önden hazırlama durur", async () => {
    // 1 milyon çıktı jetonu = 30 $ × 40 TL = 1.200 TL (Plus tavanı 200 TL'nin üstü).
    state.usage = [{ model: "m", tokens_in: 0, tokens_out: 1_000_000 }];
    state.subscription = { current_period_start: "2026-12-01T00:00:00Z", current_period_end: "2099-01-01T00:00:00Z", plans: { slug: "plus-aylik" } };
    expect(await canIssuePrefetch(service(), "u1")).toBe(true);
    state.flag = true;
    expect(await canIssuePrefetch(service(), "u1")).toBe(false);
    state.usage = [{ model: "m", tokens_in: 0, tokens_out: 1_000 }];
    expect(await canIssuePrefetch(service(), "u1")).toBe(true);
  });

  it("ilk dersin önden yazımı tavan dolunca yapılmaz, normal ders sürer", () => {
    const base = {
      otherPreps: 0,
      prefetchedBefore: false,
      lessonNode: { id: "n1", status: "ready" },
      nodeOpened: false,
      poolServed: false,
      spendable: 25,
      breakerTripped: false,
      protectionActive: false,
      canSign: true,
    };
    expect(decideFirstLessonPrefetch(base)).toEqual({ ok: true, nodeId: "n1" });
    expect(decideFirstLessonPrefetch({ ...base, costCapReached: true })).toEqual({ ok: false, reason: "cost_cap" });
  });
});

describe("iki şık ipucu ve ikiz soru", () => {
  it("bayrak kapalıyken hep ücretsiz", async () => {
    for (let i = 0; i < 5; i += 1) expect(await chargeHintIfNeeded(service(), "u1", "two_option_hint", `a:${i}`)).toEqual({ ok: true, charged: 0 });
    expect(state.rpc).not.toHaveBeenCalled();
  });

  it("ücretsiz kullanıcıda günde 3 ücretsiz, sonrası 1 kredi; kredi yetmezse 402 bilgisi", async () => {
    state.flag = true;
    const user = `ucretsiz-${Math.random()}`;
    for (let i = 0; i < 3; i += 1) expect((await chargeHintIfNeeded(service(), user, "twin_question", `t:${i}`)).ok).toBe(true);
    expect(state.rpc).not.toHaveBeenCalledWith("deduct_user_credits", expect.anything());
    expect(await chargeHintIfNeeded(service(), user, "twin_question", "t:3")).toEqual({ ok: true, charged: 1 });
    state.rpc.mockResolvedValueOnce({ data: null, error: { message: "insufficient_credits:1:0" } });
    expect(await chargeHintIfNeeded(service(), user, "twin_question", "t:4")).toMatchObject({ ok: false, required: 1, available: 0 });
  });

  it("ücretli kullanıcıda günde 10 ücretsiz", async () => {
    state.flag = true;
    state.premium = true;
    const user = `ucretli-${Math.random()}`;
    for (let i = 0; i < 10; i += 1) expect(await chargeHintIfNeeded(service(), user, "two_option_hint", `p:${i}`)).toEqual({ ok: true, charged: 0 });
    expect(await chargeHintIfNeeded(service(), user, "two_option_hint", "p:10")).toEqual({ ok: true, charged: 1 });
  });
});

describe("tahta sesli satır sınırı", () => {
  it("yeni tarifede belirteç en çok 40 satır taşır", () => {
    const speech = Array.from({ length: 60 }, (_, i) => ({ id: `s${i}`, text: `satır ${i}` }));
    const count = (token: string | null) => Object.keys(JSON.parse(Buffer.from(token!.split(".")[0]!, "base64url").toString()).h).length;
    expect(count(createBoardToken("u", "b", speech as never))).toBe(60);
    expect(count(createBoardToken("u", "b", speech as never, Date.now(), config.BOARD_AUDIO_MAX_LINES_V2))).toBe(40);
  });
});

it("K066 · podcast onayından sonra fiyat değişirse ayırma bile yapılmaz", async () => {
  state.flag = true;
  const result = await reserveCredits(service(), "student", "PODCAST_GENERATE", "quote", 1,
    { approvedCredits: config.CREDIT_COSTS_V1.podcast });
  expect(result).toEqual({ ok: false, reason: "price_changed" });
  expect(state.rpc).not.toHaveBeenCalled();
});
