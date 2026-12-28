import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

/* K3 (17 Aralık 2026): davet ödülü v2, bayrak referral_v2. */

const state = vi.hoisted(() => ({
  flag: false,
  rpc: vi.fn<(name: string, args?: Record<string, unknown>) => Promise<{data: unknown; error: unknown}>>(async () => ({data:null, error:null})),
  inviter: "inv" as string | null,
  inviterDevice: false,
}));

vi.mock("@/lib/admin/feature-flags", () => ({ isFeatureEnabled: async () => state.flag }));

const { awardReferralLesson, awardReferralPayment, revertReferralPayment } = await import("@/lib/credits/referral-v2");
const { REFERRAL_V2_PITCH } = await import("@/lib/billing/free-tier-copy");

function service(fault?: "lookup" | "exception" | "profile") {
  const chain = (result: unknown) => {
    const proxy: unknown = new Proxy({}, {
      get: (_t, key) => {
        if (key === "maybeSingle") return async () => result;
        if (key === "limit") return async () => result;
        return () => proxy;
      },
    });
    return proxy;
  };
  return {
    rpc: state.rpc,
    auth: { admin: { getUserById: async () => ({ data: { user: { app_metadata: {} } } }) } },
    from: (table: string) => {
      if (table === "device_rewards" && fault === "exception") throw new Error("connection failed");
      if (table === "device_rewards" && fault === "lookup" || table === "profiles" && fault === "profile") {
        return chain({ data: [], error: { code: "timeout" } });
      }
      if (table === "profiles") return chain({ data: { referred_by: state.inviter } });
      if (table === "device_rewards") return chain({ data: state.inviterDevice ? [{ user_id: "inv" }] : [] });
      return chain({ data: null });
    },
  } as never;
}

it.each(["lookup", "exception", "profile"] as const)("cihaz doğrulaması %s ile kesilirse davet ödülü vermez, yeni denemeyi engellemez", async fault => {
  state.flag = true;
  const input = { inviteeId: "u1", deviceHash: "a".repeat(64) };
  expect(await awardReferralLesson(service(fault), input)).toEqual({status: "unavailable"});
  expect(state.rpc).not.toHaveBeenCalledWith("grant_referral_v2_lesson", expect.anything());
  expect(await awardReferralLesson(service(), input)).toEqual({status: "granted"});
});
it("cihaz sahipliği kaydedilemediğinde ödülü bekletir", async () => {
  state.flag = true;
  state.rpc.mockResolvedValueOnce({data: null, error: {code: "timeout"}});
  expect(await awardReferralLesson(service(), {inviteeId: "u1", deviceHash: "a".repeat(64)})).toEqual({status: "unavailable"});
  expect(state.rpc).not.toHaveBeenCalledWith("grant_referral_v2_lesson", expect.anything());
});

beforeEach(() => {
  state.flag = false;
  state.inviter = "inv";
  state.inviterDevice = false;
  state.rpc.mockReset();
  state.rpc.mockImplementation(async (name: string) => {
    if (name === "claim_device_reward") return { data: true, error: null };
    return { data: { status: "granted" }, error: null };
  });
});

describe("tetikler ve kapılar", () => {
  it("bayrak kapalıyken hiçbir şey yazılmaz (bugünkü davranış)", async () => {
    expect(await awardReferralLesson(service(), { inviteeId: "u1", deviceHash: "a".repeat(64) })).toEqual({ status: "flag_off" });
    expect(await awardReferralPayment(service(), { inviteeId: "u1", orderId: "CP1", payerId: "u1", testPayment: false })).toEqual({ status: "flag_off" });
    expect(state.rpc).not.toHaveBeenCalled();
  });

  it("ilk ders: iki tarafa 15 (SQL'e tutar config'ten)", async () => {
    state.flag = true;
    expect(await awardReferralLesson(service(), { inviteeId: "u1", deviceHash: "a".repeat(64) })).toEqual({ status: "granted" });
    expect(state.rpc).toHaveBeenCalledWith("grant_referral_v2_lesson", { p_invitee: "u1", p_amount: 15 });
    expect(state.rpc).toHaveBeenCalledWith("resume_referral_v2_payment", { p_invitee: "u1", p_amount: 300, p_monthly_cap: 10 });
  });

  it("aynı cihaz (davet edenin cihazı) ve cihazsız istek ödül almaz", async () => {
    state.flag = true;
    state.inviterDevice = true;
    expect(await awardReferralLesson(service(), { inviteeId: "u1", deviceHash: "a".repeat(64) })).toEqual({ status: "same_device" });
    expect(await awardReferralLesson(service(), { inviteeId: "u1", deviceHash: null })).toEqual({ status: "no_device" });
    expect(state.rpc).not.toHaveBeenCalledWith("grant_referral_v2_lesson", expect.anything());
  });

  it("ilk ödeme: 300 ve ayda 10; test ödemesi (PayTR test_mode=1, SANDBOX) ve davet edenin ödediği paket ödül vermez", async () => {
    state.flag = true;
    expect(await awardReferralPayment(service(), { inviteeId: "u1", orderId: "CP1", payerId: "u1", testPayment: true })).toEqual({ status: "test_payment" });
    expect(await awardReferralPayment(service(), { inviteeId: "u1", orderId: "CP1", payerId: "inv", testPayment: false })).toEqual({ status: "inviter_paid" });
    expect(await awardReferralPayment(service(), { inviteeId: "u1", orderId: "CP1", payerId: "veli", testPayment: false })).toEqual({ status: "granted" });
    expect(state.rpc).toHaveBeenCalledWith("grant_referral_v2_payment", { p_invitee: "u1", p_order: "CP1", p_amount: 300, p_monthly_cap: 10 });
  });

  it("iade: sipariş üzerinden geri alma çağrılır", async () => {
    state.rpc.mockResolvedValueOnce({ data: { status: "reverted" }, error: null });
    expect(await revertReferralPayment(service(), "CP1")).toEqual({ status: "reverted" });
    expect(state.rpc).toHaveBeenCalledWith("revert_referral_v2_payment", { p_order: "CP1" });
  });

  it("metin rakamları config'ten", () => {
    expect(REFERRAL_V2_PITCH).toContain("15 Kredi");
    expect(REFERRAL_V2_PITCH).toContain("300 Kredi");
  });
});

describe("bağlantılar", () => {
  it("PayTR onayı, mağaza satın alması, iade ve ders bitişi tetikler; G2'nin incelemeye aldığı ödeme buraya gelmez", () => {
    const callback = readFileSync("src/app/api/payments/paytr/callback/route.ts", "utf8");
    expect(callback.indexOf("holdForReview(")).toBeLessThan(callback.indexOf("awardReferralPayment("));
    expect(callback).toContain('String(form.get("test_mode") ?? "") === "1"');
    const store = readFileSync("src/lib/billing/revenuecat-apply.ts", "utf8");
    expect(store).toContain('toUpperCase() === "SANDBOX"');
    expect(store).toContain("revertReferralPayment(service, plan.orderId)");
    expect(readFileSync("src/lib/payments/refund.ts", "utf8")).toContain("revertReferralPayment(service, input.context.merchantOid)");
    expect(readFileSync("src/lib/learning/node/complete.ts", "utf8")).toContain('rewardGatesActive(service, userId, "referral")');
  });
});

describe("davet göçü (gerçek Postgres)", () => {
  let pg: PGlite;
  const INV = "11111111-1111-4111-8111-111111111111";
  const A = "22222222-2222-4222-8222-222222222222";
  const B = "33333333-3333-4333-8333-333333333333";

  beforeAll(async () => {
    pg = new PGlite();
    await pg.exec(`
      CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
      CREATE SCHEMA auth; CREATE TABLE auth.users (id uuid PRIMARY KEY, email text);
      CREATE TABLE public.profiles (id uuid PRIMARY KEY, referred_by uuid);
      CREATE TABLE public.credit_wallets (user_id uuid PRIMARY KEY, period_credits int NOT NULL DEFAULT 0,
        bonus_topup_credits int NOT NULL DEFAULT 0, updated_at timestamptz);
      CREATE TABLE public.credit_ledger (id serial, user_id uuid, delta int, balance_before int, balance_after int,
        entry_type text, idempotency_key text, amount int, metadata jsonb, created_at timestamptz DEFAULT now());
      CREATE FUNCTION public.account_verified(p uuid) RETURNS boolean LANGUAGE sql AS $$ SELECT true $$;
      CREATE FUNCTION public.normalize_email(e text) RETURNS text LANGUAGE sql AS $$ SELECT lower(e) $$;
      CREATE FUNCTION public.credit_gift(p_user uuid, p_amount int, p_key text, p_meta jsonb) RETURNS boolean LANGUAGE plpgsql AS $$
      BEGIN
        INSERT INTO public.credit_wallets (user_id) VALUES (p_user) ON CONFLICT DO NOTHING;
        UPDATE public.credit_wallets SET bonus_topup_credits = bonus_topup_credits + p_amount WHERE user_id = p_user;
        INSERT INTO public.credit_ledger (user_id, delta, entry_type, idempotency_key, amount) VALUES (p_user, p_amount, 'topup_grant', p_key, p_amount);
        RETURN true;
      END $$;
    `);
    await pg.query("INSERT INTO auth.users VALUES ($1, 'davet@x.com'), ($2, 'a@x.com'), ($3, 'b@x.com')", [INV, A, B]);
    await pg.query("INSERT INTO public.profiles VALUES ($1, null), ($2, $1), ($3, $1)", [INV, A, B]);
    await pg.query("INSERT INTO public.credit_wallets (user_id) VALUES ($1), ($2), ($3)", [INV, A, B]);
    await pg.exec(readFileSync("supabase/migrations/20261217120000_device_rewards.sql", "utf8"));
    await pg.exec(readFileSync("supabase/migrations/20261217140000_referral_v2.sql", "utf8"));
    await pg.exec(`
      ALTER TABLE auth.users ADD COLUMN raw_app_meta_data jsonb;
      CREATE TABLE public.plans(id int PRIMARY KEY,is_premium boolean,tier text);
      INSERT INTO public.plans VALUES (1,true,'plus'), (2,false,null);
      CREATE TABLE public.payments(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),merchant_oid text UNIQUE,
        user_id uuid, beneficiary_user_id uuid, plan_id int, status text, amount_try int);
      CREATE TABLE public.refunds(payment_id uuid);
      CREATE TABLE public.feature_flags(key text PRIMARY KEY, enabled boolean, metadata jsonb);
      INSERT INTO public.feature_flags VALUES ('referral_v2',true,'{}');
      CREATE TABLE public.payment_webhook_events(merchant_oid text,raw_payload jsonb,status text,processed_at timestamptz);
      INSERT INTO public.payments(merchant_oid,user_id,plan_id,status,amount_try)
        VALUES ('CP1','${A}',1,'paid',59900),('CP2','${B}',1,'paid',59900),
               ('EXTRA','${A}',2,'paid',19900),('WAIT','${A}',1,'pending',59900);
    `);
    await pg.exec(readFileSync("supabase/migrations/20261228220000_referral_payment_guard.sql", "utf8"));
  });
  afterAll(async () => {
    await pg.close();
  });

  const call = async (sql: string, params: unknown[]) => (await pg.query<{ r: { status: string } }>(sql, params)).rows[0]!.r;
  const bonus = async (id: string) => (await pg.query<{ b: number }>("SELECT bonus_topup_credits b FROM public.credit_wallets WHERE user_id = $1", [id])).rows[0]!.b;

  it("cihaz ve ilk ders öncesinde yalnız geçerli aboneliği bekletir, aynı cihazda ödeme ödülü vermez", async () => {
    const claim = (order: string) => call("SELECT public.grant_referral_v2_payment($1,$2,300,10) r", [A,order]);
    for (const order of ["EXTRA","WAIT","CP2"]) expect((await claim(order)).status).toBe("not_eligible");
    await pg.query(`UPDATE auth.users SET raw_app_meta_data='{"reward_hold":"ip_signup_limit"}' WHERE id=$1`, [A]);
    expect((await claim("CP1")).status).toBe("held");
    await pg.query("UPDATE auth.users SET raw_app_meta_data=null WHERE id=$1", [A]);
    for (let n=0;n<2;n++) expect((await claim("CP1")).status).toBe("unverified_device");
    expect((await pg.query("SELECT order_id FROM pending_referral_payments")).rows).toEqual([{order_id:"CP1"}]);
    expect(await bonus(INV)).toBe(0);
    await pg.query("SELECT claim_device_reward(repeat('a',64),'referral',$1)", [A]);
    expect((await claim("CP1")).status).toBe("unverified_device");
    await pg.exec("BEGIN");
    try {
      await pg.query("SELECT claim_device_reward(repeat('a',64),'welcome',$1)", [INV]);
      expect((await claim("CP1")).status).toBe("same_device");
      expect(await bonus(INV)).toBe(0);
    } finally { await pg.exec("ROLLBACK"); }
  });

  it("ilk ders iki tarafa 15, bir kez", async () => {
    expect((await call("SELECT public.grant_referral_v2_lesson($1, 15) r", [A])).status).toBe("granted");
    expect((await call("SELECT public.grant_referral_v2_lesson($1, 15) r", [A])).status).toBe("already");
    expect(await bonus(A)).toBe(15);
    expect(await bonus(INV)).toBe(15);
  });

  it("teslim sırasında kapalı, pilot dışı, test ve ek kredi fişleri sonradan ödül kazanmaz", async () => {
    await pg.exec("BEGIN");
    try {
      const finish = async (id: string, store: boolean, test = false, extra = false) => {
        const oid = store ? "RC" + id : "cp" + id.repeat(28);
        const raw = store ? { provider: "revenuecat", environment: test ? "SANDBOX" : "PRODUCTION" }
          : { merchant_oid: oid, status: "success", test_mode: test ? "1" : "0" };
        await pg.query("INSERT INTO payments(merchant_oid,user_id,plan_id,status,amount_try) VALUES ($1,$2,$3,'paid',59900)",
          [oid, A, extra ? 2 : 1]);
        await pg.query("INSERT INTO payment_webhook_events VALUES ($1,$2,'success',null)", [oid,JSON.stringify(raw)]);
        await pg.query("UPDATE payment_webhook_events SET processed_at=now() WHERE merchant_oid=$1",[oid]);
        return oid;
      };
      const pilot = async (user: string) => pg.query("UPDATE feature_flags SET enabled=false, metadata=$1",
        [JSON.stringify({ pilot_user_ids: [user] })]);
      const retry = (id: string) => call("SELECT public.resume_referral_v2_order($1,300,10) r",[id]);
      await pg.exec("UPDATE feature_flags SET enabled=false");
      const excluded = [await finish("a",false)];
      await pilot(B);
      excluded.push(await finish("outside",true));
      await pilot(A);
      excluded.push(await finish("b",false,true), await finish("sandbox",true,true), await finish("c",false,false,true));
      for (const oid of excluded) expect((await retry(oid)).status).toBe("none");
      const order = await finish("d",false);
      await pilot(B);
      expect((await retry(order)).status).toBe("flag_off");
      expect(await bonus(INV)).toBe(15);
      await pilot(A);
      expect((await retry(order)).status).toBe("granted");
      expect((await retry(order)).status).toBe("none");
      expect(await bonus(INV)).toBe(315);
    } finally { await pg.exec("ROLLBACK"); }
  });

  it("ilk ödeme 300; aylık tavan; iade harcanmışsa kalanını geri alır", async () => {
    const resume = () => call("SELECT public.resume_referral_v2_payment($1, 300, 1) r", [A]);
    await pg.exec("BEGIN");
    try {
      await pg.exec("INSERT INTO refunds SELECT id FROM payments WHERE merchant_oid='CP1'");
      expect((await resume()).status).toBe("none");
      expect(await bonus(INV)).toBe(15);
    } finally { await pg.exec("ROLLBACK"); }
    expect((await resume()).status).toBe("granted");
    expect((await resume()).status).toBe("none");
    expect((await call("SELECT public.grant_referral_v2_payment($1, 'CP1', 300, 1) r", [A])).status).toBe("already");
    await pg.query("SELECT claim_device_reward(repeat('b',64),'referral',$1)", [B]);
    await pg.query("INSERT INTO referral_rewards_v2(invitee_id,inviter_id,kind,amount) VALUES($1,$2,'lesson',15)", [B,INV]);
    expect((await call("SELECT public.grant_referral_v2_payment($1, 'CP2', 300, 1) r", [B])).status).toBe("monthly_cap");
    expect(await bonus(INV)).toBe(315);
    await pg.query("UPDATE public.credit_wallets SET bonus_topup_credits = 100 WHERE user_id = $1", [INV]);
    const reverted = await call("SELECT public.revert_referral_v2_payment('CP1') r", []);
    expect(reverted).toMatchObject({ status: "reverted", taken: 100, unrecovered: 200 });
    expect(await bonus(INV)).toBe(0);
    expect((await call("SELECT public.revert_referral_v2_payment('CP1') r", [])).status).toBe("none");
  });

  it("kendini davet ve aynı posta kutusu ödül almaz; tarayıcı rolleri çağıramaz", async () => {
    await pg.query("UPDATE auth.users SET email = 'DAVET@x.com' WHERE id = $1", [B]);
    expect((await call("SELECT public.grant_referral_v2_lesson($1, 15) r", [B])).status).toBe("not_eligible");
    expect((await call("SELECT public.grant_referral_v2_lesson($1, 15) r", [INV])).status).toBe("not_eligible");
    const roles = await pg.query<{ ok: boolean }>(
      "SELECT has_function_privilege('authenticated', 'public.grant_referral_v2_payment(uuid, text, integer, integer)', 'EXECUTE') AS ok",
    );
    expect(roles.rows[0]!.ok).toBe(false);
    expect((await pg.query("SELECT has_function_privilege('anon','public.resume_referral_v2_payment(uuid,integer,integer)','EXECUTE') ok")).rows).toEqual([{ok:false}]);
    expect((await pg.query("SELECT has_function_privilege('authenticated','public.resume_referral_v2_order(text,integer,integer)','EXECUTE') ok")).rows).toEqual([{ok:false}]);
    await pg.exec(readFileSync("supabase/rollback/20261228220000_referral_payment_guard.sql", "utf8"));
    expect((await pg.query("SELECT to_regprocedure('public.resume_referral_v2_order(text,integer,integer)') fn")).rows).toEqual([{fn:null}]);
    expect((await pg.query("SELECT tgname FROM pg_trigger WHERE tgname='queue_referral_payment'")).rows).toEqual([]);
    expect((await pg.query("SELECT to_regprocedure('public.resume_referral_v2_payment(uuid,integer,integer)') fn")).rows).toEqual([{fn:null}]);
    expect(await bonus(A)).toBe(15);
  });
});
