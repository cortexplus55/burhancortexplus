import { describe, expect, it, vi } from "vitest";
import { createClient } from "@supabase/supabase-js";
import { CREDIT_COSTS_V1, CREDIT_COSTS_V2 } from "@/lib/credits/config";
import {
  prepareReviewLesson,
  REVIEW_MIN_LESSON_CREDITS,
  REVIEW_PLAN_CREDITS,
  REVIEW_PLAN_SLUG,
  REVIEW_SETUP_COST,
  REVIEW_UNIT_COUNT,
} from "../../scripts/seed-review-account.mjs";

const user = { id: "student", app_metadata: { review: true } };
const now = new Date("2026-12-26T10:00:00Z");

// Gerçek istemcinin tüm HTTP trafiğini yerel işlev karşılar. Kimlik, sunucu ve dosya gerektirmez.
function fixture() {
  const wallet = { period_credits: 0, period_credits_total: 0, period_expires_at: "" };
  const lesson = { status: "ready", session_meta: { topicId: "topic-0" } };
  const context = {
    active: true,
    is_admin: false,
    profile: { primary_role: "student", onboarding_completed_at: now.toISOString() },
    wallet,
  };
  const actions: string[] = [];
  const state = { fail: "", created: false, end: "", grantOK: true, autoRenew: false, extraDebit: 0 };
  const request = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(String(input));
    const path = url.pathname.slice("/rest/v1/".length);
    if (path === state.fail) {
      return Response.json({ code: "PGRST205", message: "private details" }, { status: 404 });
    }
    const body = init?.body ? JSON.parse(String(init.body)) : {};
    const subscription = {
      id: "sub", plan_id: "plan", plans: { slug: REVIEW_PLAN_SLUG }, status: "active", auto_renew: state.autoRenew, current_period_end: state.end,
    };
    switch (path) {
      case "exam_preps":
        return Response.json(state.created ? {
          id: "prep", exam_date: "2027-02-25", schedule_v2: {},
          learning_preferences: { officialPlan: { units: Array(REVIEW_UNIT_COUNT).fill({}) } },
        } : null);
      case "plans":
        return Response.json({ id: "plan", billing_period: "monthly" });
      case "subscriptions":
        if (init?.method === "POST") {
          actions.push("subscribe");
          state.end = body.current_period_end;
          return Response.json({ id: "sub" });
        }
        return Response.json(state.end ? subscription : null);
      case "credit_wallets":
        return Response.json(wallet);
      case "rpc/grant_period_credits":
        actions.push(body.p_idempotency_key);
        if (state.grantOK) {
          wallet.period_credits_total = wallet.period_credits = body.p_amount;
          wallet.period_expires_at = body.p_expires_at;
        }
        return Response.json({ ok: state.grantOK });
      case "exam_prep_topics":
        return Response.json(Array.from({ length: REVIEW_UNIT_COUNT }, (_, i) => ({ id: `topic-${i}` })));
      case "exam_prep_nodes":
        return Response.json(lesson);
      case "rpc/get_session_user_context":
        return Response.json({ ...context, subscription });
      default:
        throw new Error("Beklenmeyen istek");
    }
  });
  const db = createClient("https://seed.invalid", "unit", {
    global: { fetch: request }, auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const create = vi.fn(async () => {
    actions.push("create");
    expect(wallet.period_credits).toBe(REVIEW_PLAN_CREDITS);
    wallet.period_credits -= REVIEW_SETUP_COST + state.extraDebit;
    state.created = true;
    return "prep";
  });
  const run = (at = now) => prepareReviewLesson(db, user, at, create);
  return { db, request, run, create, actions, state, wallet, lesson, context };
}

describe("Mağaza inceleme hesabı", () => {
  it("iki tarifede de kurulum ücretini ve ilk ders için gereken bakiyeyi karşılar", () => {
    for (const tariff of [CREDIT_COSTS_V1, CREDIT_COSTS_V2]) {
      expect(REVIEW_SETUP_COST).toBe(tariff.roadmap_without_document);
      expect(REVIEW_MIN_LESSON_CREDITS).toBeGreaterThanOrEqual(tariff.lesson);
    }
  });

  it("önce paketi açar, kurulumdan sonra 600'e tamamlar, tekrarda harcananı ve süreyi korur", async () => {
    const { run, actions, state, wallet, create } = fixture();
    const result = await run();
    expect(result).toMatchObject({ created: true, balance: 600 });
    const key = `review-seed:student:${Date.parse(state.end)}`;
    expect(actions).toEqual(["subscribe", key + ":start", "create", key + ":ready"]);
    wallet.period_credits -= 5;
    expect(await run(new Date(now.getTime() + 60_000))).toEqual({ end: result.end, balance: 595, created: false });
    expect(actions).toHaveLength(4);
    expect(create).toHaveBeenCalledOnce();
  });

  it("inceleme işareti olmayan kullanıcı için hiçbir istek yapmaz", async () => {
    const { db, request, create } = fixture();
    await expect(prepareReviewLesson(db, { id: "other" }, now, create)).rejects.toThrow(/İnceleme hesabı/);
    expect(request).not.toHaveBeenCalled();
  });

  it.each(["exam_preps", "subscriptions", "credit_wallets", "rpc/grant_period_credits"])(
    "%s okunamadığında kurulum yapmaz, özel hata metnini döndürmez",
    async (fail) => {
      const { state, run, create } = fixture();
      state.fail = fail;
      await expect(run()).rejects.toThrow(/başarısız \(PGRST205\)$/);
      expect(create).not.toHaveBeenCalled();
    },
  );

  it("aktif ve otomatik yenilenen aboneliği korur", async () => {
    const { state, run, create, actions } = fixture();
    state.autoRenew = true;
    state.end = new Date(now.getTime() + 48 * 3600_000).toISOString();
    await expect(run()).rejects.toThrow(/aboneliğin/);
    expect(actions).toEqual([]);
    expect(create).not.toHaveBeenCalled();
  });

  it("kurulum sırasında farklı bir harcama görürse bakiyeyi geri yazmaz", async () => {
    const { state, run, wallet, actions } = fixture();
    state.extraDebit = 7;
    await expect(run()).rejects.toThrow(/harcaması/);
    expect(wallet.period_credits).toEqual(591);
    expect(actions).toHaveLength(3);
    expect(actions.at(-1)).toBe("create");
  });

  it("başarısız kredi yanıtında ilk dersi kurmaz", async () => {
    const { state, run, create } = fixture();
    state.grantOK = false;
    await expect(run()).rejects.toThrow(/kredisi tanımlanamadı/);
    expect(create).not.toHaveBeenCalled();
  });

  it("aynı başlıklı kilitli veya kopuk dersi hazır göstermez", async () => {
    const { run, state, lesson, actions } = fixture();
    state.created = true;
    lesson.status = "locked";
    await expect(run()).rejects.toThrow(/ilk ders hazır değil/);
    lesson.status = "ready";
    lesson.session_meta.topicId = "wrong";
    await expect(run()).rejects.toThrow(/ilk ders hazır değil/);
    expect(actions).toEqual([]);
  });

  it("etkin olmayan öğrenci oturumunda veya ders kredisi yetersizse başarı bildirmez", async () => {
    const { run, context, wallet } = fixture();
    context.active = false;
    await expect(run()).rejects.toThrow(/doğrulaması başarısız/);
    context.active = true;
    wallet.period_credits = 1;
    await expect(run()).rejects.toThrow(/doğrulaması başarısız/);
    expect(wallet.period_credits).toBe(1);
  });
});
