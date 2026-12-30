import { PGlite } from "@electric-sql/pglite";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { GET } from "@/app/auth/callback/route";
import { completeSignupWithRetry } from "@/lib/auth/finish-signup";
import { grantWelcomeWithNotice } from "@/lib/credits/welcome";
import { createServiceClient } from "@/lib/supabase/server";
import { rememberGuest, type GuestDraft } from "@/lib/platform/guest-lesson";
import { approvePlanTransfer, planDestination, planTransfer, PLAN_TRANSFER_PATH, samplePlan } from "@/lib/platform/guest-plan-transfer";
import { fakeSupabase } from "./helpers/query-recorder";

// K007. Gerçek callback ve kayıt eylemi. Kimlik sağlayıcısı, profil yazıları, posta ve bildirimler yerel.
// PGlite tek bağlantı kullanır. Tekrarlı çağrılar gerçek PostgreSQL işlevinden geçer.
const pg = new PGlite();
const migration = (name: string) => readFileSync(`supabase/migrations/${name}.sql`, "utf8");
function part(sql: string, begin: string, end: string) {
  const start = sql.indexOf(begin);
  const stop = sql.indexOf(end, start + 1);
  if (start < 0 || stop < start) throw new Error("Eksik SQL: " + begin);
  return sql.slice(start, stop);
}
beforeAll(async () => {
  const base = migration("20250825120000_init");
  const gate = migration("20260905170000_email_verification_gate");
  const credits = migration("20261203120000_merkezi_kredi_sistemi");
  await pg.exec(`
    CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
    CREATE SCHEMA auth;
    CREATE TABLE auth.users(id uuid PRIMARY KEY, email text, email_confirmed_at timestamptz, raw_app_meta_data jsonb);
    ${part(base, "CREATE TABLE public.profiles", "CREATE TABLE public.user_roles")}
    ${part(base, "CREATE TABLE public.credit_wallets", "CREATE TABLE public.payments")}
    CREATE TABLE public.subjects(id uuid PRIMARY KEY);
    ${part(base, "CREATE TABLE public.learning_goals", "CREATE TABLE public.study_plans")}
    ALTER TABLE public.credit_ledger ADD COLUMN balance_before integer;
    ${part(gate, "CREATE TABLE IF NOT EXISTS public.blocked_email_domains", "ALTER TABLE public.blocked_email_domains")}
    ${part(gate, "CREATE OR REPLACE FUNCTION public.account_grandfathered", "/**")}
    ${migration("20261031180000_instant_signup_verified")}
    ${part(credits, "ALTER TABLE public.credit_wallets", "-- 5)")}
    ${part(credits, "CREATE OR REPLACE FUNCTION public.grant_welcome_credits(", "-- 9)")}
    ${credits.split("\n").filter(line => /^(?:REVOKE ALL ON|GRANT EXECUTE ON) FUNCTION public\.(?:grant_welcome_credits|welcome_credit_amount)\(/.test(line)).join("\n")}
  `);
});
afterAll(() => pg.close());

const email = "student@example.test";
const draft: GuestDraft = { goal: "genel", detail: "", sample: "math" };
const payload = { role: "student", fullName: "Örnek Öğrenci", learningGoal: "Oranları öğrenmek" } as const;
const notice = vi.fn();
let current: string;
let loseReply = false;
let missingSession = false;
const profile = fakeSupabase(() => ({ data: null }));
async function goals(id: string) {
  return (await pg.query("SELECT goal_text FROM learning_goals WHERE user_id=$1", [id])).rows;
}
function storage() {
  const items = new Map<string, string>();
  return { getItem: (key: string) => items.get(key) ?? null, removeItem: (key: string) => items.delete(key),
    setItem: (key: string, value: string) => items.set(key, value) };
}
async function account(verified = true) {
  current = randomUUID();
  await pg.query("INSERT INTO auth.users VALUES ($1, $2, now(), $3)", [current, email, { email_unverified: !verified }]);
  await pg.query("INSERT INTO profiles(id,created_at) VALUES ($1,'2026-12-30')", [current]);
  return current;
}
const session = {
  ...profile.service,
  from(table: string) {
    if (table !== "learning_goals") return profile.service.from(table);
    return {
      select: () => ({ eq: (key: string, id: string) => ({ limit: async () => {
        expect(key).toBe("user_id");
        return { data: await goals(id) };
      } }) }),
      async insert(row: { user_id: string; goal_text: string }) {
        await pg.query("INSERT INTO learning_goals(user_id,goal_text) VALUES ($1,$2)", [row.user_id, row.goal_text]);
        return { error: null };
      },
    };
  },
  auth: {
    async getUser() {
      const user = missingSession ? null : { id: current, email };
      missingSession = false;
      return { data: { user } };
    },
    async exchangeCodeForSession(code: string) {
      const [provider, proof] = code.split("-");
      const { rows } = await pg.query<{ app_metadata: object }>("SELECT raw_app_meta_data AS app_metadata FROM auth.users WHERE id=$1", [current]);
      const user = { id: current, email, ...rows[0],
        identities: [{ provider, identity_data: { email, email_verified: proof === "verified" } }] };
      return { data: { user, session: {} }, error: null };
    },
    signOut: async () => ({}),
  },
};
const service = {
  ...profile.service,
  auth: { admin: { async updateUserById(id: string, update: { app_metadata: object }) {
    await pg.query("UPDATE auth.users SET raw_app_meta_data=$2 WHERE id=$1", [id, update.app_metadata]);
    return { error: null };
  } } },
  async rpc(name: string, args: { p_user_id: string }) {
    if (name !== "grant_welcome_credits") throw new Error(name);
    const { rows } = await pg.transaction(async tx => {
      await tx.exec("SET LOCAL ROLE service_role");
      return tx.query<{ result: { granted: number } }>(
        "SELECT public.grant_welcome_credits($1::uuid) AS result", [args.p_user_id]);
    });
    if (loseReply && rows[0]!.result.granted > 0) {
      loseReply = false;
      throw new Error("Yanıt işlemden sonra kayboldu");
    }
    return { data: rows[0]!.result, error: null };
  },
};
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => session, createServiceClient: () => service }));
vi.mock("@/lib/auth/account-security-server", () => ({ recordLinkedIdentity: async () => "not_fresh" }));
vi.mock("@/lib/auth/apple-server", () => ({}));
vi.mock("@/lib/abuse/reward-gate", () => ({ rewardGatesActive: async () => false }));
vi.mock("@/lib/abuse/device-id", () => ({}));
vi.mock("@/lib/legal/record-consent", () => ({}));
vi.mock("@/lib/auth/session-context", () => ({ invalidateSessionUserContext: vi.fn() }));
vi.mock("@/lib/rate-limit", () => ({ clientKey: () => "test" }));
vi.mock("@/lib/notifications/in-app", () => ({ notifyInApp: (...args: unknown[]) => notice(...args) }));
vi.mock("@/lib/email/lifecycle", () => ({ sendWelcomeOnce: async () => {} }));
vi.mock("@/lib/email/mailer", () => ({}));
vi.mock("@/lib/email/preferences", () => ({}));
vi.mock("@/lib/parent/link-status", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
beforeEach(async () => {
  vi.stubGlobal("localStorage", storage());
  vi.stubGlobal("sessionStorage", storage());
  loseReply = false;
  missingSession = false;
  await account();
});
afterEach(() => { vi.unstubAllGlobals(); notice.mockClear(); });

async function callback(provider: "google" | "apple", verified = true) {
  const url = new URL("https://example.test/auth/callback");
  url.searchParams.set("code", provider + (verified ? "-verified" : "-pending"));
  url.searchParams.set("p", provider);
  url.searchParams.set("next", "/kayit/tamamla");
  const response = await GET(new Request(url));
  expect(response.headers.get("location")).toBe("https://example.test/kayit/tamamla");
}
async function checkLedger(id: string, amount = 25) {
  const { rows } = await pg.query(`SELECT w.period_credits, w.bonus_topup_credits, l.entry_type, l.idempotency_key,
    l.delta, l.balance_before, l.balance_after, w.welcome_credits_granted_at IS NOT NULL AS granted
    FROM credit_wallets w LEFT JOIN credit_ledger l ON l.user_id=w.user_id WHERE w.user_id=$1`, [id]);
  expect(rows).toEqual(amount === 0 ? [] : [{ period_credits: 0, bonus_topup_credits: 25,
    entry_type: "welcome_grant", idempotency_key: "welcome:" + id, delta: 25, balance_before: 0, balance_after: 25, granted: true }]);
}

it.each(["google", "apple"] as const)("K007 · %s dönüşü, kayıt tekrarı, hedef ve tek hediye", async provider => {
  rememberGuest(draft);
  expect(approvePlanTransfer(draft)).toBe(true);
  await callback(provider);
  await checkLedger(current);
  missingSession = true;
  const retry = vi.fn(async () => {});
  const done = await completeSignupWithRetry(payload, { wait: retry });
  expect(retry).toHaveBeenCalledOnce();
  expect(done.ok && planDestination(done.redirectTo)).toBe(PLAN_TRANSFER_PATH);
  expect(await goals(current)).toEqual([{ goal_text: payload.learningGoal }]);
  expect(planTransfer(current)?.draft).toEqual(draft);
  await Promise.all([callback("google"), callback("apple"), callback(provider), grantWelcomeWithNotice(createServiceClient(), current)]);
  expect((await completeSignupWithRetry(payload)).ok).toBe(true);
  expect(samplePlan(planTransfer(current)!.draft)).toEqual(samplePlan(draft));
  expect(await goals(current)).toEqual([{ goal_text: payload.learningGoal }]);
  await checkLedger(current);
  expect(notice).toHaveBeenCalledOnce();
  expect(notice).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ userId: current, dedupeKey: "welcome_credits:" + current }));
});

it("K007 · doğrulanmayan adrese hediye yok, doğrulama sonrası tek yazma", async () => {
  await account(false);
  await callback("google", false);
  expect((await completeSignupWithRetry(payload)).ok).toBe(true);
  await checkLedger(current, 0);
  await callback("apple");
  await callback("google");
  await checkLedger(current);
});

it("K007 · yazma sonrası yanıt kaybolursa kayıt hediyeyi ikiye katlamaz", async () => {
  loseReply = true;
  await callback("google");
  expect(loseReply).toBe(false);
  expect((await completeSignupWithRetry(payload)).ok).toBe(true);
  await callback("apple");
  await checkLedger(current);
});

it("K007 · aynı adresi kullanan farklı kimlikler cüzdanı, hedefi ve taslağı paylaşmaz", async () => {
  const first = current;
  rememberGuest(draft);
  expect(approvePlanTransfer(draft)).toBe(true);
  await callback("google");
  expect((await completeSignupWithRetry(payload)).ok).toBe(true);
  expect(planTransfer(first)?.draft).toEqual(draft);
  const second = await account();
  await callback("apple");
  expect(planTransfer(second)).toBeNull();
  expect(await goals(first)).toEqual([{ goal_text: payload.learningGoal }]);
  expect(await goals(second)).toEqual([]);
  await checkLedger(first);
  await checkLedger(second);
});

it("K007 · hediye işlevini yalnız sunucu rolü çağırabilir", async () => {
  const { rows } = await pg.query(`SELECT
    has_function_privilege('anon','public.grant_welcome_credits(uuid)','EXECUTE') AS guest,
    has_function_privilege('authenticated','public.grant_welcome_credits(uuid)','EXECUTE') AS student,
    has_function_privilege('service_role','public.grant_welcome_credits(uuid)','EXECUTE') AS service`);
  expect(rows).toEqual([{ guest: false, student: false, service: true }]);
});

it("K007 · kayıt onayından hemen sonra iki sağlayıcı ve kayıt eylemi birlikte döner", async () => {
  const result = await Promise.all([callback("google"), callback("apple"), completeSignupWithRetry(payload)]);
  expect(result[2].ok).toBe(true);
  await checkLedger(current);
  expect(notice).toHaveBeenCalledOnce();
});
