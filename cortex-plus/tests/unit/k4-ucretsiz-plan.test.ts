import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

/* K4 (17 Aralık 2026): yeni ücretsiz plan, bayrak free_daily_credits. */

const state = vi.hoisted(() => ({
  flag: false,
  premium: false,
  firstPrepId: "p1",
  firstTopic: { id: "t1", document_topic_node_id: "dn1" } as { id: string; document_topic_node_id: string | null } | null,
  rpc: vi.fn(async (_name: string, _args?: Record<string, unknown>) => ({ data: null as unknown, error: null as unknown })),
}));

vi.mock("@/lib/admin/feature-flags", () => ({ isFeatureEnabled: async () => state.flag }));
vi.mock("@/lib/billing/entitlements", () => ({ isPremiumUser: async () => state.premium }));
vi.mock("@/lib/billing/free-preview", () => ({ billingExempt: async () => false }));

const { ensureFreeDailyCredits, firstTopicFree, freePlanLocks, nextIstanbulMidnight, FREE_DAILY_CREDITS } = await import(
  "@/lib/credits/free-plan"
);
const { freeDailyLine, periodPoolLine } = await import("@/lib/credits/wallet-view");

function service() {
  const chain = (result: unknown) => {
    const proxy: unknown = new Proxy({}, { get: (_t, key) => (key === "maybeSingle" ? async () => result : () => proxy) });
    return proxy;
  };
  return {
    rpc: state.rpc,
    auth: { admin: { getUserById: async () => ({ data: { user: { app_metadata: {} } } }) } },
    from: (table: string) => {
      if (table === "exam_preps") return chain({ data: state.firstPrepId ? { id: state.firstPrepId } : null });
      if (table === "exam_prep_topics") return chain({ data: state.firstTopic });
      return chain({ data: null });
    },
  } as never;
}

beforeEach(() => {
  state.flag = false;
  state.premium = false;
  state.firstPrepId = "p1";
  state.firstTopic = { id: "t1", document_topic_node_id: "dn1" };
  state.rpc.mockReset();
  state.rpc.mockImplementation(async (name: string) => {
    if (name === "claim_device_reward") return { data: true, error: null };
    if (name === "grant_free_daily_credits") return { data: { granted: 5 }, error: null };
    return { data: null, error: null };
  });
});

describe("gün dönümü", () => {
  it("bitiş İstanbul gece yarısı (UTC 21:00)", () => {
    expect(nextIstanbulMidnight(new Date("2026-12-17T10:00:00Z")).toISOString()).toBe("2026-12-17T21:00:00.000Z");
    // İstanbul'da 18 Aralık 00:30 (UTC 21:30): bitiş 18 Aralık gece yarısı.
    expect(nextIstanbulMidnight(new Date("2026-12-17T21:30:00Z")).toISOString()).toBe("2026-12-18T21:00:00.000Z");
  });

  it("gösterge satırı", () => {
    expect(freeDailyLine({ periodCredits: 3, periodCreditsTotal: 5 }).note).toBe("Bugün 3 / 5 kredi kaldı · yarın yenilenir");
    const summary = { periodCredits: 3, periodCreditsTotal: 5, periodExpiresAt: null, bonusTopupCredits: 25, totalCredits: 28, unlimited: false };
    expect(periodPoolLine(summary).note).toBe("Etkin paket yok");
    expect(periodPoolLine({ ...summary, freeDaily: true }).note).toContain("yarın yenilenir");
  });
});

describe("günlük kredi kapıları", () => {
  const input = { userId: "u1", deviceHash: "a".repeat(64), ipHash: `ip-${Math.random()}` };

  it("bayrak kapalıyken hiçbir şey yazılmaz (bugünkü davranış)", async () => {
    expect(await ensureFreeDailyCredits(service(), input)).toEqual({ granted: 0, reason: "flag_off" });
    expect(state.rpc).not.toHaveBeenCalled();
  });

  it("abonede yazılmaz; ücretsizde 5 kredi", async () => {
    state.flag = true;
    state.premium = true;
    expect(await ensureFreeDailyCredits(service(), input)).toEqual({ granted: 0, reason: "paid" });
    state.premium = false;
    expect((await ensureFreeDailyCredits(service(), input)).granted).toBe(FREE_DAILY_CREDITS);
    expect(state.rpc).toHaveBeenCalledWith("grant_free_daily_credits", expect.objectContaining({ p_amount: 5 }));
  });

  it("aynı cihazdan ikinci hesap ve cihazsız istek almaz", async () => {
    state.flag = true;
    state.rpc.mockImplementation(async (name: string) => (name === "claim_device_reward" ? { data: false, error: null } : { data: { granted: 5 }, error: null }));
    expect(await ensureFreeDailyCredits(service(), input)).toEqual({ granted: 0, reason: "device_taken" });
    expect(await ensureFreeDailyCredits(service(), { ...input, deviceHash: null })).toEqual({ granted: 0, reason: "no_device" });
  });
});

describe("ilk konu ve kilitler", () => {
  it("ilk hazırlığın ilk konusu (iki kimlikle) kredisiz; başka konu, başka hazırlık, abone ve bayrak kapalıyken ücretli", async () => {
    expect(await firstTopicFree(service(), { userId: "u1", prepId: "p1", kind: "lesson", topicId: "t1" })).toBe(false);
    state.flag = true;
    expect(await firstTopicFree(service(), { userId: "u1", prepId: "p1", kind: "lesson", topicId: "t1" })).toBe(true);
    expect(await firstTopicFree(service(), { userId: "u1", prepId: "p1", kind: "quiz", topicId: "dn1" })).toBe(true);
    expect(await firstTopicFree(service(), { userId: "u1", prepId: "p1", kind: "lesson", topicId: "t2" })).toBe(false);
    expect(await firstTopicFree(service(), { userId: "u1", prepId: "p2", kind: "lesson", topicId: "t1" })).toBe(false);
    expect(await firstTopicFree(service(), { userId: "u1", prepId: "p1", kind: "podcast", topicId: "t1" })).toBe(false);
    state.premium = true;
    expect(await firstTopicFree(service(), { userId: "u1", prepId: "p1", kind: "lesson", topicId: "t1" })).toBe(false);
  });

  it("podcast, video, sözlü, deneme ve sınav sabahı kâğıdı ücretsizde kapalı; ders açık", async () => {
    expect(await freePlanLocks(service(), "u1", "PODCAST_GENERATE")).toBe(false);
    state.flag = true;
    for (const code of ["PODCAST_GENERATE", "SKETCH_VIDEO_GENERATE", "VIDEO_GENERATE", "ORAL_EXAM_GENERATE", "PRACTICE_EXAM_GENERATE", "CRAM_SHEET_GENERATE"]) {
      expect(await freePlanLocks(service(), "u1", code as never), code).toBe(true);
    }
    expect(await freePlanLocks(service(), "u1", "STUDY_PLAN_GENERATE")).toBe(false);
    state.premium = true;
    expect(await freePlanLocks(service(), "u1", "PODCAST_GENERATE")).toBe(false);
  });
});

describe("günlük kredi göçü (gerçek Postgres)", () => {
  let pg: PGlite;
  const U = "11111111-1111-4111-8111-111111111111";

  beforeAll(async () => {
    pg = new PGlite();
    await pg.exec(`
      CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
      CREATE TABLE public.credit_wallets (user_id uuid PRIMARY KEY, period_credits int NOT NULL DEFAULT 0,
        period_credits_total int NOT NULL DEFAULT 0, period_expires_at timestamptz, bonus_topup_credits int NOT NULL DEFAULT 0,
        updated_at timestamptz);
      CREATE TABLE public.credit_ledger (id serial, user_id uuid, delta int, balance_before int, balance_after int,
        entry_type text, idempotency_key text, amount int, metadata jsonb, created_at timestamptz DEFAULT clock_timestamp());
      CREATE TABLE public.subscriptions (user_id uuid, status text, current_period_end timestamptz);
    `);
    await pg.exec(readFileSync("supabase/migrations/20261217130000_free_daily_credits.sql", "utf8"));
  });
  afterAll(async () => {
    await pg.close();
  });
  beforeEach(async () => {
    await pg.exec("DELETE FROM public.credit_wallets; DELETE FROM public.credit_ledger; DELETE FROM public.subscriptions;");
  });

  const grant = async (day: string, expires = "2099-01-01T00:00:00Z") =>
    (await pg.query<{ r: { granted: number; reason?: string } }>("SELECT public.grant_free_daily_credits($1::uuid, $2, 5, $3::timestamptz) AS r", [U, day, expires])).rows[0]!.r;
  const wallet = async () => (await pg.query<{ period_credits: number; bonus_topup_credits: number }>("SELECT * FROM public.credit_wallets")).rows[0]!;

  it("5 kredi yazılır; aynı gün ikinci kez yazılmaz; ertesi gün birikmez (5'e döner)", async () => {
    expect((await grant("2026-12-17")).granted).toBe(5);
    expect((await grant("2026-12-17")).reason).toBe("already");
    await pg.exec("UPDATE public.credit_wallets SET period_credits = 2");
    expect((await grant("2026-12-18")).granted).toBe(5);
    expect((await wallet()).period_credits).toBe(5);
  });

  it("aboneye ve süren paket dönemine asla yazılmaz; Ek Kredi'ye dokunulmaz", async () => {
    await pg.query("INSERT INTO public.subscriptions VALUES ($1, 'active', '2099-01-01')", [U]);
    expect((await grant("2026-12-17")).reason).toBe("subscriber");
    await pg.exec("DELETE FROM public.subscriptions");
    await pg.query(
      "UPDATE public.credit_wallets SET period_credits = 60, period_credits_total = 60, period_expires_at = '2099-01-01', bonus_topup_credits = 25 WHERE user_id = $1",
      [U],
    );
    await pg.query("INSERT INTO public.credit_ledger (user_id, entry_type, idempotency_key, metadata) VALUES ($1, 'period_grant', 'store-trial', '{}')", [U]);
    expect((await grant("2026-12-17")).reason).toBe("package_period");
    expect(await wallet()).toMatchObject({ period_credits: 60, bonus_topup_credits: 25 });
  });

  it("geçmiş tarih ve bozuk gün reddedilir; tarayıcı rolleri çağıramaz", async () => {
    await expect(grant("2026-12-17", "2000-01-01T00:00:00Z")).rejects.toThrow();
    await expect(grant("dün")).rejects.toThrow();
    const roles = await pg.query<{ ok: boolean }>(
      "SELECT has_function_privilege('authenticated', 'public.grant_free_daily_credits(uuid, text, integer, timestamptz)', 'EXECUTE') AS ok",
    );
    expect(roles.rows[0]!.ok).toBe(false);
  });
});
