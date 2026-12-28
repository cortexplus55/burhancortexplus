import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { reportRow } from "@/lib/admin/cockpit-math";
import { readReportDecision } from "@/lib/learning/question-report/decision";
import { POST } from "@/app/api/learning/question-report/route";
import { REPORT_DAILY_REWARD_CAP, REPORT_GIFT_CREDITS, REPORT_STARS, REPORT_REWARD_UNCONFIRMED } from "@/lib/learning/question-report/copy";

const auth = vi.hoisted(() => ({ guard: vi.fn(), check: vi.fn(), invalidate: vi.fn() }));
vi.mock("@/lib/api/guards", () => ({ withUser: auth.guard }));
vi.mock("@/lib/auth/session-context", () => ({ invalidateSessionUserContext: auth.invalidate }));
vi.mock("@/lib/learning/question-report/check", () => ({ checkReportedQuestion: auth.check }));

const migration = (name: string) => readFileSync(`supabase/migrations/${name}.sql`, "utf8");
const first = "11111111-1111-4111-8111-111111111111";
const second = "22222222-2222-4222-8222-222222222222";
const pool = "33333333-3333-4333-8333-333333333333";
const day = "2026-12-28";
const db = new PGlite();

beforeAll(async () => {
  await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
    CREATE SCHEMA auth; CREATE TABLE auth.users(id uuid PRIMARY KEY);
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$ SELECT NULL::uuid $$;
    INSERT INTO auth.users VALUES ('${first}'), ('${second}');
    CREATE TABLE profiles(id uuid PRIMARY KEY, referred_by uuid);
    INSERT INTO profiles(id) SELECT id FROM auth.users;
    CREATE TABLE item_bank(id uuid PRIMARY KEY, status text, qa jsonb DEFAULT '{}');
    CREATE TABLE item_responses(item_id uuid, user_id uuid, correct boolean, outcome_id text, created_at timestamptz);
    CREATE TABLE outcome_mastery(user_id uuid, outcome_id text, n int, alpha numeric, beta numeric);`);
  const init = migration("20250825120000_init");
  await db.exec(init.slice(init.indexOf("CREATE TABLE public.credit_wallets"), init.indexOf("CREATE TABLE public.payments")));
  await db.exec("ALTER TABLE credit_ledger ADD COLUMN balance_before integer");
  const credits = migration("20261203120000_merkezi_kredi_sistemi");
  await db.exec(credits.slice(credits.indexOf("-- 1) Cüzdan:"), credits.indexOf("-- 4) Sabitler:")));
  await db.exec(credits.slice(credits.indexOf("CREATE OR REPLACE FUNCTION public.grant_topup_credits("), credits.indexOf("-- 12) Rezervasyon")));
  const stars = migration("20261017120000_stars");
  await db.exec(stars.slice(0, stars.indexOf("CREATE OR REPLACE FUNCTION public.award_stars(")));
  const admin = migration("20261106163000_yonetim_kullanicilar");
  await db.exec(admin.slice(0, admin.indexOf("CREATE OR REPLACE FUNCTION public.admin_adjust_stars(")));
  await db.exec(migration("20261031191000_question_reports"));
  await db.exec(migration("20261119140608_question_reports_demo_source"));
  await db.exec(migration("20261103120000_item_responses_chosen_quarantine"));
  await db.exec(migration("20261228235000_question_report_reward"));
}, 30_000);
afterAll(() => db.close());
beforeEach(async () => {
  vi.clearAllMocks();
  await db.exec("TRUNCATE question_reports, star_events, credit_ledger, credit_wallets, item_bank");
  await db.query("INSERT INTO item_bank(id, status) VALUES ($1, 'verified')", [pool]);
});

async function report(user: string, verdict = "valid", source = "node", rewardDay: string | null = day) {
  const query = await db.query<{ id: string }>(
    `INSERT INTO question_reports(user_id, source, target_id, question_ref, reason, question_snapshot, verdict, resolved_at, reward_day)
     VALUES ($1, $2, gen_random_uuid(), '0', 'options', $3, $4, now(), $5) RETURNING id`,
    [user, source, JSON.stringify({ poolItemId: pool }), verdict, rewardDay],
  );
  return query.rows[0].id;
}

const settle = async (id: string, user: string) => (await db.query<{ result: string }>(
  "SELECT settle_question_report_reward($1, $2, $3, $4, $5) AS result",
  [id, user, REPORT_GIFT_CREDITS, REPORT_STARS, REPORT_DAILY_REWARD_CAP],
)).rows[0].result;

const balances = async (user: string) => (await db.query(
  `SELECT coalesce((SELECT bonus_topup_credits FROM credit_wallets WHERE user_id = $1), 0) AS credits,
          (SELECT count(*)::int FROM credit_ledger WHERE user_id = $1) AS entries,
          (SELECT coalesce(sum(amount), 0)::int FROM star_events WHERE user_id = $1 AND source = 'prep') AS stars,
          (SELECT count(*)::int FROM question_reports WHERE user_id = $1 AND rewarded) AS rewards`, [user],
)).rows[0];

describe("K044 · bildirimin ödülü, karantina ve tekrar güvenliği", () => {
  it("anon ve authenticated çalıştıramaz, başka öğrenciye ve doğrulanmayan kayda ödeme yapmaz", async () => {
    const { rows } = await db.query(
      `SELECT rolname, has_function_privilege(rolname,
         'public.settle_question_report_reward(uuid,uuid,integer,integer,integer)', 'EXECUTE') AS allowed
       FROM pg_roles WHERE rolname IN ('anon', 'authenticated', 'service_role') ORDER BY rolname`,
    );
    expect(rows).toEqual([
      { rolname: "anon", allowed: false }, { rolname: "authenticated", allowed: false }, { rolname: "service_role", allowed: true },
    ]);
    expect(await settle(await report(first), second)).toBe("ineligible");
    for (const verdict of ["invalid", "pending", "error"]) expect(await settle(await report(first, verdict), first)).toBe("ineligible");
    expect(await settle(await report(first, "valid", "demo"), first)).toBe("ineligible");
    expect(await settle(await report(first, "valid", "node", null), first)).toBe("ineligible");
    for (const user of [first, second]) expect(await balances(user)).toEqual({ credits: 0, entries: 0, stars: 0, rewards: 0 });
  });

  it("iki öğrenci ayrı ödül alır, yinelenen istek bakiyeyi değiştirmez ve çift bildirim soruyu havuzdan çıkarır", async () => {
    const quarantine = async () => (await db.query<{ moved: number }>("SELECT quarantine_pool_items() AS moved")).rows[0].moved;
    const a = await report(first);
    expect(await settle(a, first)).toBe("awarded");
    expect(await settle(a, first)).toBe("already");
    await report(first);
    await report(second, "invalid");
    expect(await quarantine()).toBe(0);
    const b = await report(second, "valid", "mock");
    expect(await settle(b, second)).toBe("awarded");
    expect(await settle(b, second)).toBe("already");
    for (const user of [first, second]) expect(await balances(user)).toEqual({ credits: 2, entries: 1, stars: 20, rewards: 1 });
    expect(await quarantine()).toBe(1);
    expect((await db.query("SELECT status, qa->'quarantine'->>'rule' AS rule FROM item_bank")).rows[0]).toEqual({ status: "stale", rule: "reports" });
    expect(await quarantine()).toBe(0);
  });

  it("kredi işlevi false dönerse ödülü doğrulamaz, yıldız vermez", async () => {
    const id = await report(first);
    await db.query("SELECT credit_gift($1, 2, $2, '{}'::jsonb)", [first, `question-report:${id}`]);
    await expect(settle(id, first)).rejects.toThrow("question_report_credit_unconfirmed");
    expect(await balances(first)).toEqual({ credits: 2, entries: 1, stars: 0, rewards: 0 });
  });

  it("yıldız yazılamazsa kredi ve tavan geri alınır, sorun geçince bir kez ödenir", async () => {
    const id = await report(first);
    await db.query("SELECT award_stars($1, 'prep', $2, 20)", [first, `report:${id}`]);
    await expect(settle(id, first)).rejects.toThrow("question_report_stars_unconfirmed");
    expect(await balances(first)).toEqual({ credits: 0, entries: 0, stars: 20, rewards: 0 });
    await db.exec("TRUNCATE star_events");
    expect(await settle(id, first)).toBe("awarded");
    expect(await settle(id, first)).toBe("already");
    expect(await balances(first)).toEqual({ credits: 2, entries: 1, stars: 20, rewards: 1 });
  });

  it("bildirimin günü sabittir, yeni gün dünkü tavanı aşamaz", async () => {
    for (let n = 0; n < 3; n++) expect(await settle(await report(first), first)).toBe("awarded");
    const fourth = await report(first);
    expect(await settle(fourth, first)).toBe("capped");
    expect(await settle(await report(first, "valid", "node", "2026-12-29"), first)).toBe("awarded");
    expect(await settle(fourth, first)).toBe("capped");
    expect(await balances(first)).toEqual({ credits: 8, entries: 4, stars: 80, rewards: 4 });
  });
});

/** Öğrencinin soru kartı yerelde, bildirim ve ödül ise yukarıdaki PostgreSQL işlevlerinde. */
function routeFixture() {
  const id = "441135ba-96f4-471a-8b08-c4dd1319d403";
  const attempt = {
    id, user_id: first, status: "active", answers: {},
    updated_at: "2026-12-26T00:00:00.000Z", score: null as number | null, total: null as number | null,
    payload: { type: "quiz", questions: [{ text: "Hangi sayı çifttir?", options: ["2", "3", "4"], correct: ["2"], poolItemId: pool }] },
  };
  const rpc = vi.fn(async (name: string, args: Record<string, string | number>) => {
    expect(name).toBe("settle_question_report_reward");
    expect(args).toMatchObject({ p_user_id: first, p_credits: 2, p_stars: 20, p_cap: 3 });
    return { data: await settle(String(args.p_report), String(args.p_user_id)), error: null as null | { code: string } };
  });
  function from(table: string) {
    const filters = new Map<string, unknown>();
    let insert: Record<string, unknown> | undefined;
    let patch: Record<string, unknown> | undefined;
    async function run() {
      if (table === "exam_prep_node_attempts") {
        if (Array.from(filters).some(([k,v]) => attempt[k as keyof typeof attempt] !== v)) return { data: null };
        if (patch) Object.assign(attempt, patch);
        return { data: structuredClone(attempt) };
      }
      if (table === "mistake_entries") return { data: null };
      if (table !== "question_reports") throw new Error(table);
      if (insert) {
        const rows = await db.query(
          `INSERT INTO question_reports(user_id, source, target_id, question_ref, reason, question_snapshot)
           VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT (user_id,source,target_id,question_ref) DO NOTHING RETURNING id`,
          [insert.user_id, insert.source, insert.target_id, insert.question_ref, insert.reason, JSON.stringify(insert.question_snapshot)],
        );
        return rows.rows.length ? { data: rows.rows[0] } : { data: null, error: { code: "23505" } };
      }
      if (patch?.issue_kind === "uncertain") {
        const rows = await db.query(
          "UPDATE question_reports SET issue_kind=$1 WHERE id=$2 AND user_id=$3 AND verdict=$4 RETURNING id",
          [patch.issue_kind, filters.get("id"), filters.get("user_id"), filters.get("verdict")],
        );
        return { data: rows.rows[0] ?? null };
      }
      if (patch) {
        await db.query(
          `UPDATE question_reports SET verdict=$1, resolved_at=$2, reward_day=$3 WHERE id=$4 AND user_id=$5 AND verdict=$6`,
          [patch.verdict, patch.resolved_at, patch.reward_day, filters.get("id"), filters.get("user_id"), filters.get("verdict")],
        );
        return { data: null };
      }
      const rows = await db.query(
        `SELECT id, verdict, rewarded, reward_day FROM question_reports WHERE user_id=$1 AND source=$2 AND target_id=$3 AND question_ref=$4`,
        [filters.get("user_id"), filters.get("source"), filters.get("target_id"), filters.get("question_ref")],
      );
      return { data: rows.rows[0] };
    }
    const chain = {
      select: () => chain,
      eq(key: string, value: unknown) { filters.set(key, value); return chain; },
      insert(row: Record<string, unknown>) { insert = row; return chain; },
      update(row: Record<string, unknown>) { patch = row; return chain; },
      maybeSingle: run, single: run,
      then(resolve: (value: unknown) => unknown, reject: (reason: unknown) => unknown) { return run().then(resolve, reject); },
    };
    return chain;
  }
  auth.check.mockResolvedValue({ valid: true, action: "void", kind: "ambiguous", correctedKey: null, explanation: "İki ve dört çift." });
  const submit = async (userId: string, questionRef = "0") => {
    auth.guard.mockResolvedValue({ ok: true, ctx: { userId, service: { rpc, from } } });
    return POST(new Request("https://example.invalid/api/learning/question-report", {
      method: "POST",
      body: JSON.stringify({ source: "node", targetId: id, questionRef, reason: "options", poolItemId: second }),
    }));
  };
  return { submit, rpc, attempt };
}

describe("K044 · rapor ucu", () => {
  it("emin olunmayan itiraz reddedilmez, cevabı açıklamadan uzman incelemesinde tek kayıt kalır", async () => {
    const { submit, rpc, attempt } = routeFixture();
    const before = structuredClone(attempt);
    const question = { type: "choice" as const, multi: false, ...attempt.payload.questions[0]! };
    const raw = { valid: false, kind: "uncertain", explanation: "Anahtar 2 olabilir ama kaynak yok." };
    const verdict = readReportDecision(raw, question);
    auth.check.mockClear().mockResolvedValueOnce(verdict);
    for (let i = 0; i < 2; i++) {
      const response = await submit(first);
      expect(response.status).toBe(200);
      const result = await response.json();
      expect(result).toMatchObject({ ok: true, verdict: "pending", rewarded: false });
      expect(result.message).not.toMatch(/Anahtar|doğru görünüyor|2/);
    }
    expect(auth.check).toHaveBeenCalledTimes(1);
    const saved = await db.query<Record<string, unknown>>("SELECT * FROM question_reports");
    expect(saved.rows).toHaveLength(1);
    expect(saved.rows[0]).toMatchObject({ verdict: "pending", issue_kind: "uncertain",
      resolved_at: null, rewarded: false, reward_day: null, explanation: null });
    expect(reportRow(saved.rows[0]!)).toMatchObject({ verdictLabel: "Uzman incelemesi" });
    expect(attempt).toEqual(before);
    expect(rpc).not.toHaveBeenCalled();
    expect(await balances(first)).toEqual({ credits: 0, entries: 0, stars: 0, rewards: 0 });
    expect(readReportDecision({ ...raw, valid: true }, question)).toMatchObject({ action: "none", needsReview: true });
    expect(readReportDecision({ ...raw, valid: true, kind: "ambiguous" }, question)).toMatchObject({ action: "void", valid: true });
  });

  it.each(["database", "network"])("ödeme doğrulanamazsa ödül veya tavan sözü vermez, aynı soruyla yeniden dener (%s)", async failure => {
    const { submit, rpc } = routeFixture();
    if (failure === "network") rpc.mockRejectedValueOnce(Error("network"));
    else rpc.mockResolvedValueOnce({ data: "awarded", error: { code: "PGRST202" } });
    const response = await (await submit(first, "00")).json();
    expect(response).toMatchObject({ verdict: "valid", action: "void", rewarded: false, message: REPORT_REWARD_UNCONFIRMED });
    expect(JSON.stringify(response)).not.toMatch(/correct|explanation|İki ve dört|poolItemId|voidNote/);
    expect(auth.check.mock.calls[0][1].question).not.toHaveProperty("poolItemId");
    expect((await db.query("SELECT question_snapshot->>'poolItemId' AS item FROM question_reports")).rows).toEqual([{ item: pool }]);
    expect(await balances(first)).toEqual({ credits: 0, stars: 0, entries: 0, rewards: 0 });
    expect(auth.invalidate).not.toHaveBeenCalled();
    expect((await submit(second)).status).toBe(404);
    expect(await (await submit(first)).json()).toMatchObject({ verdict: "duplicate", rewarded: true });
    expect(await (await submit(first)).json()).toMatchObject({ verdict: "duplicate", rewarded: false });
    expect(auth.invalidate).toHaveBeenCalledExactlyOnceWith(first);
    expect(auth.check).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledTimes(2);
    expect(await balances(first)).toEqual({ credits: 2, stars: 20, entries: 1, rewards: 1 });
    expect(await balances(second)).toEqual({ credits: 0, stars: 0, entries: 0, rewards: 0 });
  });

  it("kayıt sonrası yanıt kaybolursa yeniden gönderim hediye veya yıldızı çoğaltmaz", async () => {
    const { submit, rpc } = routeFixture();
    rpc.mockImplementationOnce(async (_name, args) => {
      await settle(String(args.p_report), first);
      throw Error("connection lost");
    });
    expect(await (await submit(first)).json()).toMatchObject({ rewarded: false, message: REPORT_REWARD_UNCONFIRMED });
    expect(await (await submit(first)).json()).toMatchObject({ rewarded: false, verdict: "duplicate" });
    expect(await balances(first)).toEqual({ credits: 2, stars: 20, entries: 1, rewards: 1 });
    expect(rpc).toHaveBeenCalledTimes(1);
  });
});

it("geri alma ve yeniden kurulum ödenen ödülü korur, aynı bildirim tekrar ödenmez", async () => {
  const id = await report(first);
  expect(await settle(id, first)).toBe("awarded");
  const paid = { credits: 2, entries: 1, stars: 20, rewards: 1 };
  const probe = async () => (await db.query(`
    SELECT to_regprocedure('public.settle_question_report_reward(uuid,uuid,integer,integer,integer)') IS NOT NULL AS current_fn,
           to_regprocedure('public.claim_question_report_reward(uuid,text,integer)') IS NOT NULL AS previous_fn
  `)).rows[0];
  const undo = readFileSync("supabase/rollback/20261228235000_question_report_reward.sql", "utf8");
  try {
    await db.exec(undo);
    expect(await probe()).toEqual({ current_fn: false, previous_fn: true });
    expect(await balances(first)).toEqual(paid);
  } finally {
    await db.exec(migration("20261228235000_question_report_reward"));
  }
  expect(await probe()).toEqual({ current_fn: true, previous_fn: true });
  expect(await settle(id, first)).toBe("already");
  expect(await balances(first)).toEqual(paid);
});


describe("K044 · iki cihazda yol testi itirazı", () => {
  it("eski yanıtlardan biri eksik olsa bile kayıtlı puanı düşürmez", async () => {
    const { submit, attempt } = routeFixture();
    attempt.payload.questions.push({ ...attempt.payload.questions[0], text: "Hangi sayı tektir?", correct: ["3"] });
    Object.assign(attempt, { status: "completed", score: 2, total: 2 });
    const response = await (await submit(first)).json();
    expect(response).toMatchObject({ verdict: "valid", score: 2, total: 2 });
    expect(attempt).toMatchObject({ score: 2, total: 2 });
  });

  it.each(["active", "completed"])("denetim sırasında diğer cihazdaki iptali korur (%s)", async status => {
    const { submit, attempt } = routeFixture();
    attempt.payload.questions.push({ ...attempt.payload.questions[0], text: "Hangi sayı asaldır?" });
    auth.check.mockImplementationOnce(async () => {
      Object.assign(attempt, { status, updated_at: "2026-12-27T00:00:00.000Z", score: 1, total: 2 });
      Object.assign(attempt.payload.questions[1], { voided: true, voidNote: "Başka itiraz" });
      return { valid: true, action: "void", kind: "ambiguous", explanation: "İki ve dört çift." };
    });
    expect(await (await submit(first)).json()).toMatchObject({ verdict: "valid", rewarded: true });
    expect(attempt.payload.questions).toMatchObject([{ voided: true }, { voided: true, voidNote: "Başka itiraz" }]);
    expect(attempt.score).toBe(status === "completed" ? 2 : 1);
    expect(await (await submit(first)).json()).toMatchObject({ verdict: "duplicate", rewarded: false });
    expect(auth.check).toHaveBeenCalledTimes(1);
    expect(await balances(first)).toEqual({ credits: 2, stars: 20, entries: 1, rewards: 1 });
  });
});

it("K044 · başka soruya eski denetim uygulanmaz, ilk bildirim incelemede kalır", async () => {
  const { submit, attempt } = routeFixture();
  auth.check.mockImplementationOnce(async () => {
    attempt.updated_at = "2026-12-27T00:00:00.000Z";
    Object.assign(attempt.payload.questions[0], { text: "Hangisi tektir?", correct: ["3"] });
    return { valid: true, action: "void", kind: "ambiguous", explanation: "İki ve dört çift." };
  });
  for (let i = 0; i < 2; i++) {
    const result = await (await submit(first)).json();
    expect(result).toMatchObject({ verdict: "pending", rewarded: false });
    expect(result).not.toHaveProperty("question");
  }
  expect(attempt.payload.questions[0]).not.toHaveProperty("voided");
  expect(auth.check).toHaveBeenCalledTimes(1);
  expect(await balances(first)).toEqual({ credits: 0, stars: 0, entries: 0, rewards: 0 });
});
