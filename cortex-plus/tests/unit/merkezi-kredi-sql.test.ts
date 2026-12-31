import { PGlite } from "@electric-sql/pglite";
import type { SupabaseClient } from "@supabase/supabase-js";
import { readFileSync } from "fs";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  CREDIT_COSTS,
  PLAN_CREDIT_GRANTS,
  REFERRAL_V2,
  REWARD_CREDITS,
  TOPUP_PACKS,
  WELCOME_CREDITS,
  actionCreditCost,
} from "@/lib/credits/config";
import { awardReferralLesson, awardReferralPayment, resumeReferralOrder, revertReferralPayment } from "@/lib/credits/referral-v2";
import type { ActionCode } from "@/lib/env";
import { ACTION_CODE, actionCost } from "@/lib/entitlements/config";
import { getGate } from "@/lib/entitlements/gate";
import type { Action } from "@/lib/entitlements/types";

/**
 * Merkezi Kredi Sistemi göçü (20261203120000) PGlite'ta, gerçek SQL ile: harcama sırası, sıfır çift kesinti,
 * havuzuna birebir iade, yetersiz bakiye (eksiye düşmez), süre dolumu, hoş geldin hediyesi (doğrulanmadan 0, sonra 25,
 * tekrar 25), kurucu muafiyeti, rezervasyon yaşam döngüsü, PayTR geri çağrısı (abonelik → Paket Kredisi, Ek Kredi →
 * süresiz havuz, aynı sipariş ikinci kez yazmaz) ve mevcut kullanıcıların idempotent göçü. Örnekler ders bağımsız.
 */
const read = (path: string) => readFileSync(path, "utf8");
const migration = (name: string) => read(`supabase/migrations/${name}.sql`);
const MERKEZI = "20261203120000_merkezi_kredi_sistemi";
const PARTIAL_REFUND = "20261220120000_kismi_iade_kredi";
const DELIVERY = "20261228162000_payment_delivery";
const PARENT_MATCH = "20261220121000_veli_odeme_istegi";

const plusUser = "11111111-1111-4111-8111-111111111111";
const weekUser = "22222222-2222-4222-8222-222222222222";
const sigmaUser = "33333333-3333-4333-8333-333333333333";
const freeVerified = "44444444-4444-4444-8444-444444444444";
const freeUnverified = "55555555-5555-4555-8555-555555555555";
const admin = "66666666-6666-4666-8666-666666666666";
const previewer = "77777777-7777-4777-8777-777777777777";
const spender = "88888888-8888-4888-8888-888888888881";
const poor = "88888888-8888-4888-8888-888888888882";
const reserver = "88888888-8888-4888-8888-888888888883";
const buyer = "88888888-8888-4888-8888-888888888884";
const expiring = "88888888-8888-4888-8888-888888888885";

const PLUS = "aaaaaaaa-0000-4000-8000-000000000001";
const WEEK = "aaaaaaaa-0000-4000-8000-000000000002";
const SIGMA = "aaaaaaaa-0000-4000-8000-000000000003";

describe("merkezi kredi göçü (PGlite)", () => {
  const db = new PGlite();
  const callback = async () => (await db.query<{ definition: string; acl: string }>(
    `SELECT pg_get_functiondef(oid) AS definition, proacl::text AS acl FROM pg_proc
     WHERE oid = 'public.finalize_paytr_payment(text,text,text,jsonb)'::regprocedure`,
  )).rows[0]!;
  let parentCallback: Awaited<ReturnType<typeof callback>>;
  let previousCallback: Awaited<ReturnType<typeof callback>>;
  const refundFunction = async () => (await db.query<{ definition: string; acl: string }>(
    `SELECT pg_get_functiondef(oid) AS definition, proacl::text AS acl FROM pg_proc
     WHERE oid = 'public.apply_payment_refund(uuid,integer,text,text,uuid,text,uuid)'::regprocedure`,
  )).rows[0]!;
  let previousRefund: Awaited<ReturnType<typeof refundFunction>>;

  beforeAll(async () => {
    const initial = read("supabase/migrations/20250825120000_init.sql");
    const requests = migration("20250826120000_schools_streaks_payment_requests");
    const tables = initial
      .slice(initial.indexOf("CREATE TABLE public.credit_wallets"), initial.indexOf("CREATE TABLE public.payments"))
      .replace(/ REFERENCES public.profiles\(id\) ON DELETE CASCADE/g, "");
    await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role; ${tables}
      CREATE TABLE profiles(id uuid PRIMARY KEY, referred_by uuid, created_at timestamptz DEFAULT now());
      ALTER TABLE credit_wallets ADD COLUMN period_ends_at timestamptz NOT NULL DEFAULT now() + interval '1 day',
        ADD COLUMN period_allowance integer NOT NULL DEFAULT 0, ADD COLUMN period_kind text NOT NULL DEFAULT 'daily';
      CREATE TABLE plans(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), slug text UNIQUE, name text, description text,
        price_try integer, credit_amount integer DEFAULT 0, is_premium boolean, active boolean DEFAULT true,
        sort_order integer, billing_period text, tier text, period_days integer, monthly_allowance integer,
        updated_at timestamptz);
      CREATE TABLE subscriptions(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid, plan_id uuid,
        status text, current_period_start timestamptz, current_period_end timestamptz, billing_period text,
        cancel_at_period_end boolean, renewal_reminder_sent_at timestamptz, expired_notified_at timestamptz,
        trial_until timestamptz, updated_at timestamptz DEFAULT now());
      CREATE TABLE payments(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL, beneficiary_user_id uuid NOT NULL,
        plan_id uuid, merchant_oid text UNIQUE, amount_try integer, status text DEFAULT 'pending',
        created_at timestamptz DEFAULT now(), updated_at timestamptz DEFAULT now());
      CREATE TABLE payment_webhook_events(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), merchant_oid text,
        payload_hash text UNIQUE, status text, raw_payload jsonb DEFAULT '{}', processed_at timestamptz,
        created_at timestamptz DEFAULT now());
      CREATE TABLE notifications(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid, title text, body text);
      CREATE TABLE refunds(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), payment_id uuid, amount_try integer, reason text,
        created_at timestamptz DEFAULT now());
      ${requests.slice(requests.indexOf("CREATE TABLE public.parent_payment_requests"), requests.indexOf("ALTER TABLE public.parent_payment_requests"))}
      CREATE TABLE user_roles(user_id uuid NOT NULL, role text NOT NULL, revoked_at timestamptz);
      CREATE TABLE promo_codes(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), code text, plus_days integer,
        credit_amount integer, redemption_count integer DEFAULT 0);
      CREATE SCHEMA auth; CREATE TABLE auth.users(id uuid PRIMARY KEY, email text, created_at timestamptz DEFAULT now());
      CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$ SELECT NULL::uuid $$;
      CREATE TABLE verified_accounts(user_id uuid PRIMARY KEY);
      CREATE FUNCTION account_verified(uuid) RETURNS boolean LANGUAGE sql AS $$
        SELECT EXISTS (SELECT 1 FROM verified_accounts WHERE user_id = $1) $$;`);
    for (const file of ["20260923120001_uat_credit_atomicity", "20260925180000_admin_credit_bypass", "20261008100000_admin_free_preview"]) {
      await db.exec(migration(file));
    }
    await db.exec(`INSERT INTO plans(id, slug, name, price_try, credit_amount, is_premium, billing_period, tier, period_days, monthly_allowance) VALUES
        ('${PLUS}', 'plus-aylik', 'Plus', 59900, 0, true, 'monthly', 'plus', 30, 4350),
        ('${WEEK}', 'plus-haftalik', 'Sınav Haftası', 34900, 0, true, 'weekly', 'plus', 7, 2500),
        ('${SIGMA}', 'sigma-aylik', 'Sigma', 199900, 0, true, 'monthly', 'sigma', 30, 14500),
        (gen_random_uuid(), 'ek-kredi-50', 'Ek Kredi 50', 12900, 900, false, 'one_time', NULL, NULL, NULL);
      INSERT INTO user_roles(user_id, role) VALUES ('${admin}', 'admin'), ('${previewer}', 'admin');`);
    const users = [plusUser, weekUser, sigmaUser, freeVerified, freeUnverified, admin, previewer, spender, poor, reserver, buyer, expiring];
    for (const user of users) {
      await db.exec(`INSERT INTO profiles(id) VALUES ('${user}');
        INSERT INTO credit_wallets(user_id, balance, free_allowance_remaining) VALUES ('${user}', 900, 4350);`);
    }
    await db.exec(`INSERT INTO verified_accounts(user_id) VALUES
        ('${plusUser}'), ('${weekUser}'), ('${sigmaUser}'), ('${freeVerified}'), ('${admin}'), ('${previewer}'),
        ('${spender}');
      -- poor, reserver, buyer, expiring doğrulanmamış: göç onlara hoş geldin hediyesi yazmaz, bakiyeyi test kurar.
      INSERT INTO subscriptions(user_id, plan_id, status, current_period_end) VALUES
        ('${plusUser}', '${PLUS}', 'active', now() + interval '20 days'),
        ('${weekUser}', '${WEEK}', 'active', now() + interval '3 days'),
        ('${sigmaUser}', '${SIGMA}', 'active', now() + interval '10 days');
      INSERT INTO auth.users(id) VALUES ('${previewer}');
      INSERT INTO admin_free_preview(user_id) VALUES ('${previewer}');`);
    const sql = migration(MERKEZI);
    await db.exec(sql);
    previousRefund = await refundFunction();
    await db.exec(migration(PARTIAL_REFUND));
    previousCallback = await callback();
    await db.exec(migration(PARENT_MATCH));
    parentCallback = await callback();
    await db.exec(migration(DELIVERY));
    await db.exec(migration("20261229094100_store_pending_amount"));
    await db.exec(migration("20261228200000_credit_reservation_scope"));
    await db.exec(`ALTER TABLE auth.users ADD COLUMN raw_app_meta_data jsonb;
      CREATE OR REPLACE FUNCTION normalize_email(text) RETURNS text LANGUAGE sql AS $$ SELECT lower($1) $$;
      CREATE TABLE feature_flags(key text PRIMARY KEY, enabled boolean, metadata jsonb);
      INSERT INTO feature_flags VALUES ('referral_v2',true,'{}');`);
    await db.exec(migration("20261217120000_device_rewards"));
    await db.exec(migration("20261217140000_referral_v2"));
    await db.exec(migration("20261228220000_referral_payment_guard"));
  }, 120_000);
  afterAll(() => db.close());

  type Wallet = { period_credits: number; bonus_topup_credits: number; period_credits_total: number; period_expires_at: string | null };
  const wallet = async (user: string) =>
    (await db.query<Wallet>("SELECT period_credits, bonus_topup_credits, period_credits_total, period_expires_at FROM credit_wallets WHERE user_id = $1", [user])).rows[0]!;
  const json = async (sql: string, params: unknown[]) =>
    (await db.query<{ r: Record<string, unknown> }>(`SELECT ${sql} AS r`, params)).rows[0]!.r;
  const deduct = (user: string, amount: number, key: string) =>
    json("deduct_user_credits($1, $2, 'lesson', $3, '{}'::jsonb)", [user, amount, key]);
  const ledgerCount = async (user: string) =>
    Number((await db.query<{ n: number }>("SELECT count(*)::int AS n FROM credit_ledger WHERE user_id = $1", [user])).rows[0]!.n);

  it("göç: etkin aboneliğe planın Paket Kredisi (bitiş tarihiyle), doğrulanmış ücretsize 25, doğrulanmamışa 0", async () => {
    expect((await wallet(plusUser)).period_credits).toBe(600);
    expect((await wallet(weekUser)).period_credits).toBe(350);
    expect((await wallet(sigmaUser)).period_credits).toBe(2200);
    const plusSub = await db.query<{ end: string }>("SELECT current_period_end::text AS end FROM subscriptions WHERE user_id = $1", [plusUser]);
    const plusWallet = await db.query<{ end: string }>("SELECT period_expires_at::text AS end FROM credit_wallets WHERE user_id = $1", [plusUser]);
    expect(plusWallet.rows[0]!.end).toBe(plusSub.rows[0]!.end);
    // Abone hoş geldin hediyesi almaz (göçte); eski süresiz bakiye taşınmaz (Burhan'ın kararı).
    expect((await wallet(plusUser)).bonus_topup_credits).toBe(0);
    expect((await wallet(freeVerified)).bonus_topup_credits).toBe(WELCOME_CREDITS);
    expect((await wallet(freeUnverified)).bonus_topup_credits).toBe(0);
  });

  it("göç idempotent: ikinci çalıştırma hiçbir kullanıcıya ikinci kez kredi yazmaz", async () => {
    const before = await Promise.all([plusUser, weekUser, sigmaUser, freeVerified].map(async (u) => [await wallet(u), await ledgerCount(u)]));
    await db.exec(migration(MERKEZI));
    await db.exec(migration(PARTIAL_REFUND));
    await db.exec(migration(PARENT_MATCH));
    await db.exec(migration(DELIVERY));
    const after = await Promise.all([plusUser, weekUser, sigmaUser, freeVerified].map(async (u) => [await wallet(u), await ledgerCount(u)]));
    expect(after).toEqual(before);
  });

  it("harcama sırası: period = 4, bonus = 25 iken 5 Kredi → period 0, bonus 24; defter havuzları ayrı yazar", async () => {
    await json("grant_period_credits($1, 4, now() + interval '5 days', 'test:period:spender', '{}'::jsonb)", [spender]);
    await json("grant_welcome_credits($1)", [spender]);
    expect(await wallet(spender)).toMatchObject({ period_credits: 4, bonus_topup_credits: 25 });
    const result = await deduct(spender, 5, "test:spend:1");
    expect(result).toMatchObject({ ok: true, charged: 5, deducted_from_period: 4, deducted_from_bonus: 1 });
    expect(await wallet(spender)).toMatchObject({ period_credits: 0, bonus_topup_credits: 24 });
    const row = await db.query<{ deducted_from_period: number; deducted_from_bonus: number; balance_after: number; entry_type: string }>(
      "SELECT deducted_from_period, deducted_from_bonus, balance_after, entry_type FROM credit_ledger WHERE user_id = $1 AND idempotency_key = 'test:spend:1'",
      [spender],
    );
    expect(row.rows[0]).toMatchObject({ deducted_from_period: 4, deducted_from_bonus: 1, balance_after: 24, entry_type: "debit" });
  });

  it("sıfır çift kesinti: aynı anahtar ikinci kez 0 Kredi", async () => {
    const again = await deduct(spender, 5, "test:spend:1");
    expect(again).toMatchObject({ ok: true, already_processed: true, charged: 0 });
    expect(await wallet(spender)).toMatchObject({ period_credits: 0, bonus_topup_credits: 24 });
  });

  it("iade havuzuna birebir döner (dönem sürüyorsa paket kısmı pakete); ikinci iade 0", async () => {
    const refund = await json("refund_user_credits($1, 'test:spend:1', 'test')", [spender]);
    expect(refund).toMatchObject({ ok: true, refunded: 5, restored_to_period: 4, restored_to_bonus: 1 });
    expect(await wallet(spender)).toMatchObject({ period_credits: 4, bonus_topup_credits: 25 });
    const twice = await json("refund_user_credits($1, 'test:spend:1', 'test')", [spender]);
    expect(twice).toMatchObject({ ok: true, already_processed: true, refunded: 0 });
    expect(await wallet(spender)).toMatchObject({ period_credits: 4, bonus_topup_credits: 25 });
  });

  it("iade: kesildiği dönem dolduysa paket kısmı Ek Kredi'ye döner (süresi geçmiş hak yeni döneme taşınmaz)", async () => {
    await deduct(spender, 6, "test:spend:2"); // 4 paketten, 2 ekten
    expect(await wallet(spender)).toMatchObject({ period_credits: 0, bonus_topup_credits: 23 });
    await db.query("UPDATE credit_wallets SET period_expires_at = now() - interval '1 minute' WHERE user_id = $1", [spender]);
    const refund = await json("refund_user_credits($1, 'test:spend:2', 'test')", [spender]);
    expect(refund).toMatchObject({ refunded: 6, restored_to_period: 0, restored_to_bonus: 6 });
    expect(await wallet(spender)).toMatchObject({ period_credits: 0, bonus_topup_credits: 29 });
  });

  it("yetersiz bakiye: INSUFFICIENT_CREDITS, bakiye değişmez, eksiye düşmez, deftere satır yazılmaz", async () => {
    await json("grant_topup_credits($1, 3, 'test:topup:poor', '{}'::jsonb)", [poor]);
    const rows = await ledgerCount(poor);
    const result = await deduct(poor, 5, "test:poor:1");
    expect(result).toMatchObject({ ok: false, error: "INSUFFICIENT_CREDITS", required: 5, available: 3, deficit: 2 });
    expect(await wallet(poor)).toMatchObject({ period_credits: 0, bonus_topup_credits: 3 });
    expect(await ledgerCount(poor)).toBe(rows);
  });

  it("süresi dolan Paket Kredisi ilk kesintide 0'lanır ve deftere 'period_expire' yazılır", async () => {
    await json("grant_period_credits($1, 50, now() + interval '1 day', 'test:period:expiring', '{}'::jsonb)", [expiring]);
    await json("grant_topup_credits($1, 10, 'test:topup:expiring', '{}'::jsonb)", [expiring]);
    await db.query("UPDATE credit_wallets SET period_expires_at = now() - interval '1 second' WHERE user_id = $1", [expiring]);
    const result = await deduct(expiring, 4, "test:expiring:1");
    expect(result).toMatchObject({ ok: true, deducted_from_period: 0, deducted_from_bonus: 4 });
    expect(await wallet(expiring)).toMatchObject({ period_credits: 0, bonus_topup_credits: 6 });
    const expire = await db.query("SELECT 1 FROM credit_ledger WHERE user_id = $1 AND entry_type = 'period_expire'", [expiring]);
    expect(expire.rows.length).toBe(1);
  });

  it("hoş geldin hediyesi: doğrulanmadan 0 → doğrulama sonrası 25 → tekrar çağrıda yine 25", async () => {
    const before = await json("grant_welcome_credits($1)", [freeUnverified]);
    expect(before).toMatchObject({ ok: false, error: "NOT_VERIFIED", granted: 0 });
    expect((await wallet(freeUnverified)).bonus_topup_credits).toBe(0);
    await db.query("INSERT INTO verified_accounts(user_id) VALUES ($1)", [freeUnverified]);
    const granted = await json("grant_welcome_credits($1)", [freeUnverified]);
    expect(granted).toMatchObject({ ok: true, granted: WELCOME_CREDITS });
    const again = await json("grant_welcome_credits($1)", [freeUnverified]);
    expect(again).toMatchObject({ ok: true, already_processed: true, granted: 0 });
    expect((await wallet(freeUnverified)).bonus_topup_credits).toBe(WELCOME_CREDITS);
  });

  it("kurucu/yönetici sınırsız (0 tutarla deftere yazılır); 'Ücretsiz gibi gör' açıkken kendi cüzdanından öder", async () => {
    const exempt = await deduct(admin, 500, "test:admin:1");
    expect(exempt).toMatchObject({ ok: true, exempt: true, charged: 0 });
    const preview = await deduct(previewer, 500, "test:preview:1");
    expect(preview).toMatchObject({ ok: false, error: "INSUFFICIENT_CREDITS" });
  });

  it("tahta geri dönüşü iki şemada tekrar çalışır, eski istemci krediye ulaşmaz", async () => {
    const rollback = read("supabase/rollback/20261217_bekleyen_gocler_geri_al.sql")
      .split("-- ── 20261230021500_board_retry_guard")[1].split("-- ── ")[0];
    const endpoint = "public.credit_reserve_board_v2(uuid,integer,text)";
    const allowed = async () => (await db.query<{active:boolean}>(
      "SELECT has_function_privilege('service_role', $1::text, 'EXECUTE') AS active", [endpoint])).rows[0].active;
    await db.exec("BEGIN");
    try {
      await db.exec(migration("20261228200000_credit_reservation_scope").replace(/^(BEGIN|COMMIT);/gm, ""));
      expect(await allowed()).toBe(true);
      await db.exec(rollback);
      await db.exec(rollback);
      expect(await allowed()).toBe(false);
      await db.exec("DROP FUNCTION " + endpoint);
      await db.exec(rollback);
      await expect(db.query("SELECT credit_reserve_amount($1,'BOARD_LESSON_GENERATE',5,'old')",
        [reserver])).rejects.toThrow("board_update_required");
    } finally {
      await db.exec("ROLLBACK");
    }
  });

  it("K079 · birlikte açılan kart ve önerme için kopma ve tekrar sonrasında iki benzersiz kesinti", async () => {
    const student = "11110000-0000-4000-8000-000000000099";
    await db.query("INSERT INTO credit_wallets(user_id,bonus_topup_credits) VALUES ($1,20)", [student]);
    const reserve = async (action: string, key: string) => (await db.query<{id:string}>(
      "SELECT credit_reserve_amount($1,$2,3,$3) AS id", [student,action,key])).rows[0].id;
    const deck = () => reserve("FLASHCARD_GENERATE","simultaneous-cards");
    const [first,second] = await Promise.all([deck(), reserve("TRUE_FALSE_GENERATE","simultaneous-quiz")]);
    await db.query("SELECT credit_commit($1)",[second]);
    expect(await deck()).toBe(first);
    await db.query("SELECT credit_commit($1)",[first]);
    await db.query("SELECT credit_refund($1)",[first]);
    expect(await deck()).toBe(first);
    expect((await wallet(student)).bonus_topup_credits).toBe(14);
    expect(await ledgerCount(student)).toBe(2);
    expect((await db.query(
      "SELECT action_code, amount, status FROM credit_reservations WHERE user_id=$1 ORDER BY action_code", [student]
    )).rows).toEqual(["FLASHCARD_GENERATE","TRUE_FALSE_GENERATE"].map(action_code => ({ action_code, amount:3, status:"committed" })));
  });

  it("ortak işlem adı iki hesabı birbirine bağlamaz, eski rezervasyon iade edilebilir", async () => {
    const one = "11110000-0000-4000-8000-000000000011";
    const two = "11110000-0000-4000-8000-000000000012";
    const reserve = async (id: string, key: string) => (await db.query<{r: string}>(
      "SELECT credit_reserve_amount($1, 'QUIZ_GENERATE', 4, $2) AS r", [id,key])).rows[0].r;
    await db.exec(`INSERT INTO credit_wallets(user_id,bonus_topup_credits) VALUES ('${one}',20), ('${two}',20);
      CREATE UNIQUE INDEX credit_ledger_purchase_key ON credit_ledger(idempotency_key) WHERE idempotency_key IS NOT NULL;`);
    await db.exec(read("supabase/rollback/20261228200000_credit_reservation_scope.sql"));
    const prior = await reserve(one,"old");
    await db.exec(migration("20261228200000_credit_reservation_scope"));
    expect(await reserve(one,"old")).toBe(prior);
    await db.query("SELECT credit_refund($1)",[prior]);
    expect((await wallet(one)).bonus_topup_credits).toBe(20);
    const a = await reserve(one,"same");
    const b = await reserve(two,"same");
    expect(a).not.toBe(b);
    expect(await reserve(one,"same")).toBe(a);
    await db.query("SELECT credit_commit($1), credit_refund($2)",[a,b]);
    expect((await wallet(one)).bonus_topup_credits).toBe(16);
    expect((await wallet(two)).bonus_topup_credits).toBe(20);
    expect(await reserve(two,"same")).not.toBe(b);
    await reserve(two,"same:attempt:2");
    expect((await wallet(two)).bonus_topup_credits).toBe(12);
  });

  it("eski tahta sunucusu, kayıp yanıt ve geri dönüş aynı soruyu ikinci kez ücretlendiremez", async () => {
    const id = "11110000-0000-4000-8000-000000000013";
    const key = "board:" + id + ":653e0fd1-24c2-4a48-a1c9-fe3c2052cd14";
    const other = key.slice(0, -1) + "5";
    const legacy = (k: string, meta: string | null = "{}") =>
      db.query("SELECT credit_reserve_amount($1,'BOARD_LESSON_GENERATE',5,$2,$3::jsonb)", [id,k,meta]);
    const current = async (k: string) => (await db.query<{rid: string}>(
      "SELECT credit_reserve_board_v2($1,5,$2) AS rid", [id,k])).rows[0]!.rid;
    await db.query("INSERT INTO credit_wallets(user_id,bonus_topup_credits) VALUES ($1,20)", [id]);
    await db.exec(migration("20261228200000_credit_reservation_scope"));
    for (const meta of [null, "{}", '{"board_protocol":"2"}', '{"board_protocol":true}']) {
      await expect(legacy(key, meta)).rejects.toThrow("board_update_required");
    }
    await expect(current(key.replace(id, admin))).rejects.toThrow("board_update_required");
    expect(await ledgerCount(id)).toBe(0);
    const first = await current(key);
    expect(await current(key)).toBe(first);
    await db.query("SELECT credit_commit($1)", [first]);
    await expect(legacy(other)).rejects.toThrow("board_update_required");
    expect(await current(key)).toBe(first);
    expect(await ledgerCount(id)).toBe(1);
    const second = await current(other);
    expect(second).not.toBe(first);
    await db.query("SELECT credit_refund($1)", [second]);
    await expect(current(other)).rejects.toThrow("board_request_closed");
    expect((await wallet(id)).bonus_topup_credits).toBe(15);
    await db.exec(read("supabase/rollback/20261228200000_credit_reservation_scope.sql"));
    try {
      await expect(legacy(other)).rejects.toThrow("board_update_required");
      await expect(current(other)).rejects.toThrow(/credit_reserve_board_v2/);
    } finally {
      await db.exec(migration("20261228200000_credit_reservation_scope"));
    }
    expect(await current(key)).toBe(first);
    expect((await wallet(id)).bonus_topup_credits).toBe(15);
    expect(await ledgerCount(id)).toBe(3);
  });

  // Same SQL as the wallet regression suite. PGlite has a single connection.
  // Concurrency here is queued client demand, never an estimate of server capacity.
  if (process.env.CP_ISOLATED_CREDIT_RAMP === "1") {
    it("yalıtılmış kredi yük provası", async () => {
      for (const count of [10, 50, 100, 500, 1000]) {
        const users = Array.from({ length: count }, (_, i) =>
          `99999111-0000-4000-8000-${String(count * 10000 + i).padStart(12, "0")}`);
        await db.query("INSERT INTO credit_wallets(user_id, bonus_topup_credits) SELECT unnest($1::uuid[]), 20", [users]);
        const started = performance.now();
        const times = await Promise.all(users.map(async (id, i) => {
          const start = performance.now();
          const reserve = async () => (await db.query<{id: string}>(
            "SELECT credit_reserve_amount($1, 'QUIZ_GENERATE', 4, $2, '{}'::jsonb) AS id",
            [id, "same-client-key-" + count])).rows[0].id;
          const [a, b] = await Promise.all([reserve(), reserve()]);
          expect(a).toBe(b);
          // Simulated provider failure on every fifth request, duplicate callbacks on all requests.
          const settle = i % 5 === 0 ? "SELECT credit_refund($1)" : "SELECT credit_commit($1)";
          await Promise.all([db.query(settle, [a]), db.query(settle, [b])]);
          expect((await wallet(id)).bonus_topup_credits).toBe(i % 5 === 0 ? 20 : 16);
          return { ms: performance.now() - start, reservation: a };
        }));
        expect(new Set(times.map(t => t.reservation)).size).toBe(count);
        const sorted = times.map(t => t.ms).sort((a,b) => a-b);
        console.log("credit_ramp", JSON.stringify({ queued: count, elapsedMs: Math.ceil(performance.now() - started),
          p95Ms: Math.ceil(sorted[Math.ceil(count * .95) - 1]), refunded: count / 5, charged: count * .8, duplicateCharges: 0 }));
      }
    }, 180_000);
  }

  it("rezervasyon yaşam döngüsü: ayırma keser, iade havuzuna döner, aynı anahtar yeniden ödenir, kesinleşme değiştirmez", async () => {
    await json("grant_topup_credits($1, 20, 'test:topup:reserver', '{}'::jsonb)", [reserver]);
    const reserve = async (key: string, amount: number) =>
      (await db.query<{ id: string }>("SELECT credit_reserve_amount($1, 'QUIZ_GENERATE', $2, $3, '{}'::jsonb) AS id", [reserver, amount, key])).rows[0]!.id;
    const first = await reserve("op-1", 4);
    expect((await wallet(reserver)).bonus_topup_credits).toBe(16);
    // Süren işlem: aynı anahtar aynı rezervasyonu döndürür, ikinci kez kesmez.
    expect(await reserve("op-1", 4)).toBe(first);
    expect((await wallet(reserver)).bonus_topup_credits).toBe(16);
    await db.query("SELECT credit_refund($1)", [first]);
    expect((await wallet(reserver)).bonus_topup_credits).toBe(20);
    // İade edilen işlem yeniden denenir: yeni deneme yeni defter anahtarıyla öder.
    const second = await reserve("op-1", 4);
    expect(second).not.toBe(first);
    expect((await wallet(reserver)).bonus_topup_credits).toBe(16);
    await db.query("SELECT credit_commit($1)", [second]);
    expect((await wallet(reserver)).bonus_topup_credits).toBe(16);
    const status = await db.query<{ status: string }>("SELECT status FROM credit_reservations WHERE id = $1", [second]);
    expect(status.rows[0]!.status).toBe("committed");
    // Bitmiş işlem: aynı anahtar aynı rezervasyon, kesinti yok.
    expect(await reserve("op-1", 4)).toBe(second);
    expect((await wallet(reserver)).bonus_topup_credits).toBe(16);
    // Yetersiz bakiye: istisna gereken ve mevcut tutarı taşır.
    await expect(reserve("op-2", 99)).rejects.toThrow(/insufficient_credits:99:16/);
    expect((await wallet(reserver)).bonus_topup_credits).toBe(16);
  });

  it("PayTR: Ek Kredi süresiz havuza; abonelik Paket Kredisi'ni yeniler (Ek Kredi'ye dokunmaz); aynı sipariş ikinci kez yazmaz", async () => {
    const topup = await db.query<{ id: string }>("SELECT id FROM plans WHERE slug = 'ek-kredi-200'");
    await db.query("INSERT INTO payments(user_id, beneficiary_user_id, plan_id, merchant_oid, amount_try) VALUES ($1, $1, $2, 'oid-topup', 19900)", [buyer, topup.rows[0]!.id]);
    const finalize = (oid: string, hash: string) =>
      json("finalize_paytr_payment($1, $2, 'success', '{}'::jsonb)", [oid, hash]);
    expect(await finalize("oid-topup", "hash-1")).toMatchObject({ result: "completed", credits: 200 });
    expect((await wallet(buyer)).bonus_topup_credits).toBe(200);
    expect(await finalize("oid-topup", "hash-2")).toMatchObject({ result: "already_processed" });
    expect((await wallet(buyer)).bonus_topup_credits).toBe(200);

    await db.query("INSERT INTO payments(user_id, beneficiary_user_id, plan_id, merchant_oid, amount_try) VALUES ($1, $1, $2, 'oid-plus', 59900)", [buyer, PLUS]);
    expect(await finalize("oid-plus", "hash-3")).toMatchObject({ result: "completed", period_credits: 600 });
    const w = await wallet(buyer);
    expect(w).toMatchObject({ period_credits: 600, period_credits_total: 600, bonus_topup_credits: 200 });
    const sub = await db.query<{ end: string }>("SELECT current_period_end::text AS end FROM subscriptions WHERE user_id = $1", [buyer]);
    const wal = await db.query<{ end: string }>("SELECT period_expires_at::text AS end FROM credit_wallets WHERE user_id = $1", [buyer]);
    expect(wal.rows[0]!.end).toBe(sub.rows[0]!.end);
    expect(await finalize("oid-plus", "hash-4")).toMatchObject({ result: "already_processed" });
    expect((await wallet(buyer)).period_credits).toBe(600);
  });

  it("K069 · ödemeyi alacak hesap eksikse temiz veritabanı gibi reddeder", async () => {
    const uid = (await db.query<{ id: string }>("INSERT INTO profiles(id) VALUES (gen_random_uuid()) RETURNING id")).rows[0]!.id;
    await expect(db.query("INSERT INTO payments(user_id,plan_id,merchant_oid,amount_try) VALUES ($1,$2,'missing-beneficiary',59900)", [uid,PLUS]))
      .rejects.toMatchObject({ code: "23502", column: "beneficiary_user_id" });
  });

  it("PayTR ret sonrası doğrulanmış başarıyı tek kez teslim eder, geç ret ve tekrar başarı durumu bozmaz", async () => {
    const uid = (await db.query<{ id: string }>("INSERT INTO profiles(id) VALUES (gen_random_uuid()) RETURNING id")).rows[0]!.id;
    await db.query("INSERT INTO payments(user_id, beneficiary_user_id, plan_id, merchant_oid, amount_try) SELECT $1, $1, id, 'oid-late', price_try FROM plans WHERE slug='ek-kredi-200'", [uid]);
    const send = (status: string, key: string) => json("finalize_paytr_payment('oid-late',$1,$2)", [key, status]);
    expect(await send("failed", "first-decline")).toMatchObject({ result: "failed" });
    expect(await send("failed", "first-decline")).toMatchObject({ result: "already_processed" });
    expect(await ledgerCount(uid)).toBe(0);
    // Başka siparişin bildirim anahtarı bu siparişi sonuçlandıramaz.
    await db.exec("INSERT INTO payment_webhook_events(merchant_oid,payload_hash,status) VALUES('other','other-payload','success')");
    await expect(send("success", "other-payload")).rejects.toThrow(/webhook_event_mismatch/);
    expect(await send("success", "verified")).toMatchObject({ result: "completed", credits: 200 });
    expect(await send("failed", "second-decline")).toMatchObject({ result: "already_processed" });
    expect(await send("success", "verified-again")).toMatchObject({ result: "already_processed" });
    expect((await db.query("SELECT status FROM payments WHERE merchant_oid='oid-late'")).rows).toEqual([{ status: "paid" }]);
    expect((await wallet(uid)).bonus_topup_credits).toBe(200);
    expect(await ledgerCount(uid)).toBe(1);
    expect((await db.query("SELECT id FROM notifications WHERE user_id=$1", [uid])).rows).toHaveLength(1);
  });

  it("eski sunucunun tutarı eşleşmeyen mağaza kesinleştirmesi de hak, dönem ve fişle birlikte geri alınır", async () => {
    const user = (await db.query<{ id: string }>("INSERT INTO profiles(id) VALUES (gen_random_uuid()) RETURNING id")).rows[0]!.id;
    const hash = "c7".repeat(32);
    const order = "RCamountcheck";
    const raw = { event_id: "amount", provider: "revenuecat", type: "INITIAL_PURCHASE", product_id: "plus_monthly",
      transaction_id: "amountcheck", store: "APP_STORE", environment: "SANDBOX" };
    await json("reserve_store_purchase($1,$2,$3,$4,$5::jsonb)", [user, PLUS, order, hash, raw]);
    await db.query("UPDATE payments SET amount_try=1 WHERE merchant_oid=$1", [order]);
    await expect(json("finalize_paytr_payment($1,$2,'success',$3::jsonb)", [order, hash, raw]))
      .rejects.toThrow("pending_store_amount_unverified");
    expect(await ledgerCount(user)).toBe(0);
    expect((await db.query("SELECT id FROM subscriptions WHERE user_id=$1", [user])).rows).toHaveLength(0);
    expect((await db.query("SELECT p.status,e.processed_at FROM payments p JOIN payment_webhook_events e USING(merchant_oid) WHERE merchant_oid=$1", [order])).rows)
      .toEqual([{ status: "pending", processed_at: null }]);
  });

  it.each(["PLAY_STORE", "APP_STORE"])("%s sipariş ve ilk fişi birlikte açar, kesintide tek dönem yazar", async store => {
    const user = (await db.query<{ id: string }>("INSERT INTO profiles(id) VALUES (gen_random_uuid()) RETURNING id")).rows[0]!.id;
    const hash = (store === "PLAY_STORE" ? "a" : "b").repeat(64);
    const order = "RC" + store.replace("_", "");
    const payload = { event_id: "event-" + store, provider: "revenuecat", type: "INITIAL_PURCHASE", product_id: "plus_monthly",
      transaction_id: store, store, environment: "SANDBOX" };
    const reserve = (other = "") => json("reserve_store_purchase($1,$2,$3,$4,$5::jsonb)",
      [user, PLUS, order + other, hash, JSON.stringify({ ...payload, transaction_id: store + other })]);
    const finalize = (raw = payload) => json("finalize_paytr_payment($1,$2,'success',$3::jsonb)", [order, hash, JSON.stringify(raw)]);
    const start = await reserve();
    expect(start).toMatchObject({ result: "reserved" });
    // Fiş yazılamadıysa sahipsiz sipariş kalmaz.
    await expect(reserve("2")).rejects.toThrow(/duplicate key/);
    expect((await db.query("SELECT id FROM payments WHERE user_id=$1", [user])).rows).toEqual([{ id: start.id }]);
    expect(await reserve()).toEqual({ result: "existing" });
    await expect(finalize({ ...payload, store: "OTHER" })).rejects.toThrow(/webhook_event_mismatch/);
    expect(await ledgerCount(user)).toBe(0);
    expect(await finalize()).toMatchObject({ result: "completed", payment_id: start.id, period_credits: 600 });
    const first = await wallet(user);
    expect(first.period_credits).toBe(600);
    expect(await reserve()).toEqual({ result: "existing" });
    expect(await finalize()).toEqual({ result: "already_processed" });
    expect(await wallet(user)).toEqual(first);
    expect(await ledgerCount(user)).toBe(1);
    expect((await db.query("SELECT id FROM payment_webhook_events WHERE merchant_oid=$1 AND processed_at IS NOT NULL", [order])).rows).toHaveLength(1);
    expect((await db.query("SELECT id FROM subscriptions WHERE user_id=$1 AND current_period_end=(SELECT period_expires_at FROM credit_wallets WHERE user_id=$1)", [user])).rows).toHaveLength(1);
  });

  it.each(["PayTR", "APP_STORE", "PLAY_STORE", "kuyruk hatası"])(
    "%s kesinleştirme yanıtı kaybolduğunda ana kredi korunur, tekrar yalnız bekleyen daveti işler", async store => {
      const start = (await db.query<{id: string}>("INSERT INTO profiles(id) VALUES(gen_random_uuid()) RETURNING id")).rows[0]!.id;
      const invitee = (await db.query<{id: string}>("INSERT INTO profiles(id,referred_by) VALUES(gen_random_uuid(),$1) RETURNING id",[start])).rows[0]!.id;
      await db.query("INSERT INTO verified_accounts(user_id) VALUES ($1)",[invitee]);
      await db.query("INSERT INTO auth.users(id) VALUES ($1),($2)",[start,invitee]);
      await db.query("SELECT claim_device_reward(replace($1::text,'-','')||repeat('a',32),'referral',$1::uuid)",[invitee]);
      expect(await json("grant_referral_v2_lesson($1,15)",[invitee])).toMatchObject({ status:"granted" });
      const failure = store === "kuyruk hatası";
      const web = store === "PayTR" || failure;
      const hash = invitee.replaceAll("-","").repeat(2);
      const order = web ? "cp"+hash.slice(0,28) : "RC"+hash.slice(0,32);
      const raw = JSON.stringify(web ? { merchant_oid: order, status: "success" } : {
        provider:"revenuecat", event_id:hash, product_id:"plus_monthly", transaction_id:order.slice(2),
        type:"INITIAL_PURCHASE", environment:"PRODUCTION", store,
      });
      if (web) {
        await db.query("INSERT INTO payments(user_id, beneficiary_user_id, plan_id, merchant_oid, amount_try) VALUES($1, $1,$2,$3,59900)",[invitee,PLUS,order]);
      } else {
        expect(await json("reserve_store_purchase($1,$2,$3,$4,$5::jsonb)",[invitee,PLUS,order,hash,raw])).toMatchObject({result:"reserved"});
      }
      if (failure) await db.exec("ALTER TABLE pending_referral_payments RENAME TO temporarily_unavailable");
      const finish = () => json("finalize_paytr_payment($1,$2,'success',$3::jsonb)",[order,hash,raw]);
      try {
        expect(await finish()).toMatchObject({result:"completed"});
      } finally {
        if (failure) await db.exec("ALTER TABLE temporarily_unavailable RENAME TO pending_referral_payments");
      }
      // Yanıt alınamadı. Normal callback ödül işlevi hiç çağrılmadı.
      expect((await wallet(start)).bonus_topup_credits).toBe(15);
      expect(await finish()).toEqual({result:"already_processed"});
      const retry = () => json("resume_referral_v2_order($1,300,10)",[order]);
      expect(await retry()).toMatchObject({status: failure ? "none" : "granted"});
      expect(await retry()).toEqual({status:"none"});
      expect((await wallet(start)).bonus_topup_credits).toBe(failure ? 15 : 315);
      expect((await wallet(invitee)).period_credits).toBe(600);
      expect((await db.query("SELECT id FROM credit_ledger WHERE idempotency_key=$1",["paytr:"+order])).rows).toHaveLength(1);
    },
  );

  describe("K065 ve 8.7 · ilk ders ve ilk ödeme davet ödülleri", () => {
    beforeEach(async () => { await db.exec("BEGIN"); });
    afterEach(async () => { await db.exec("ROLLBACK"); });

    // Sadece Supabase taşıma katmanını uyarlıyoruz. Bayrak, cihaz, ödeme ve ödül kayıtları aynı PGlite'ta.
    const rpcParams = {
      claim_device_reward: ["p_device_hash", "p_kind", "p_user_id"],
      grant_referral_v2_lesson: ["p_invitee", "p_amount"],
      grant_referral_v2_payment: ["p_invitee", "p_order", "p_amount", "p_monthly_cap"],
      resume_referral_v2_payment: ["p_invitee", "p_amount", "p_monthly_cap"],
      resume_referral_v2_order: ["p_order", "p_amount", "p_monthly_cap"],
      revert_referral_v2_payment: ["p_order"],
    } as const;
    const service = {
      auth: {
        admin: {
          async getUserById(id: string) {
            const { rows } = await db.query("SELECT raw_app_meta_data AS app_metadata FROM auth.users WHERE id=$1", [id]);
            return { data: { user: rows[0] } };
          },
        },
      },
      from(table: string) {
        const filters: Record<string, string> = {};
        return {
          select() { return this; },
          eq(key: string, value: string) { filters[key] = value; return this; },
          async maybeSingle() {
            if (table === "feature_flags") {
              return { data: (await db.query("SELECT enabled, metadata FROM feature_flags WHERE key=$1", [filters.key])).rows[0] };
            }
            if (table !== "profiles") throw new Error(table);
            return { data: (await db.query("SELECT referred_by FROM profiles WHERE id=$1", [filters.id])).rows[0] };
          },
          async limit() {
            if (table !== "device_rewards") throw new Error(table);
            const { rows } = await db.query("SELECT user_id FROM device_rewards WHERE device_hash=$1 AND user_id=$2 LIMIT 1",
              [filters.device_hash, filters.user_id]);
            return { data: rows };
          },
        };
      },
      async rpc(name: keyof typeof rpcParams, args: Record<string, unknown>) {
        if (!Object.hasOwn(rpcParams, name)) throw new Error(name);
        const values = rpcParams[name].map(key => args[key]);
        const params = values.map((_, index) => "$" + (index + 1)).join(",");
        const { rows } = await db.query<{ data: unknown }>(`SELECT ${name}(${params}) AS data`, values);
        return rows[0]!;
      },
    } as unknown as SupabaseClient;

    async function newUser(inviter: string | null = null, { held = false, verified = true } = {}) {
      const { rows } = await db.query<{ id: string }>(
        "INSERT INTO profiles(id, referred_by) VALUES(gen_random_uuid(), $1) RETURNING id", [inviter]);
      const id = rows[0]!.id;
      if (verified) await db.query("INSERT INTO verified_accounts(user_id) VALUES ($1)", [id]);
      const metadata = held ? { reward_hold: "disposable_email" } : {};
      await db.query("INSERT INTO auth.users(id, email, raw_app_meta_data) VALUES ($1, $2, $3::jsonb)",
        [id, id + "@example.test", JSON.stringify(metadata)]);
      await db.query("INSERT INTO credit_wallets(user_id, balance, free_allowance_remaining) VALUES ($1, 0, 0)", [id]);
      return id;
    }

    const device = (id: string) => id.replaceAll("-", "").repeat(2);
    async function purchase(invitee: string) {
      const hash = device(invitee);
      const order = "cp" + hash.slice(0, 28);
      const raw = JSON.stringify({ merchant_oid: order, status: "success", test_mode: "0" });
      await db.query("INSERT INTO payments(user_id, beneficiary_user_id, plan_id, merchant_oid, amount_try) VALUES ($1, $1, $2, $3, 59900)",
        [invitee, PLUS, order]);
      const finish = () => json("finalize_paytr_payment($1, $2, 'success', $3::jsonb)", [order, hash, raw]);
      expect(await finish()).toMatchObject({ result: "completed" });
      expect(await finish()).toEqual({ result: "already_processed" });
      expect((await wallet(invitee)).period_credits).toBe(600);
      return order;
    }

    const lesson = (inviteeId: string, deviceHash: string | null = device(inviteeId)) =>
      awardReferralLesson(service, { inviteeId, deviceHash });
    const payment = (inviteeId: string, orderId: string) =>
      awardReferralPayment(service, { inviteeId, orderId, payerId: inviteeId, testPayment: false });
    const rewards = async (id: string) =>
      (await db.query("SELECT kind FROM referral_rewards_v2 WHERE invitee_id=$1 ORDER BY kind", [id])).rows;

    it("11 davetlide ders ve ödeme iki sırada da tek ödül verir, aylık 10 ödeme sınırı ve tek iade korunur", async () => {
      const inviter = await newUser();
      const { lessonEach, firstPayment, monthlyPaidCap } = REFERRAL_V2;
      const bonus = (count: number) => count * lessonEach + Math.min(count, monthlyPaidCap) * firstPayment;
      let firstOrder = "";
      for (let i = 0; i < 11; i++) {
        const invitee = await newUser(inviter);
        const earlyOrder = i % 2 === 0 ? await purchase(invitee) : null;
        if (earlyOrder) {
          expect((await payment(invitee, earlyOrder)).status).toBe("unverified_device");
          await resumeReferralOrder(service, earlyOrder);
          expect((await wallet(inviter)).bonus_topup_credits).toBe(bonus(i));
          expect((await wallet(invitee)).bonus_topup_credits).toBe(0);
        }
        expect((await lesson(invitee)).status).toBe("granted");
        expect((await lesson(invitee)).status).toBe("already");
        const order = earlyOrder ?? await purchase(invitee);
        if (i === 0) firstOrder = order;
        const capped = i === 10;
        const expected = earlyOrder ? "already" : "granted";
        expect((await payment(invitee, order)).status).toBe(capped ? "monthly_cap" : expected);
        await resumeReferralOrder(service, order);
        expect((await payment(invitee, order)).status).toBe(capped ? "monthly_cap" : "already");
        expect((await wallet(inviter)).bonus_topup_credits).toBe(bonus(i + 1));
        expect(await wallet(invitee)).toMatchObject({ period_credits: 600, bonus_topup_credits: 15 });
        expect(await rewards(invitee)).toEqual(capped ? [{ kind: "lesson" }] : [{ kind: "lesson" }, { kind: "payment" }]);
      }
      expect((await revertReferralPayment(service, firstOrder)).status).toBe("reverted");
      expect((await revertReferralPayment(service, firstOrder)).status).toBe("none");
      expect((await wallet(inviter)).bonus_topup_credits).toBe(2865);
    }, 30_000);

    it.each([
      ["aynı cihaz", "same_device", "same_device"],
      ["cihaz yok", "no_device", "unverified_device"],
      ["ödül engeli", "held", "held"],
      ["doğrulanmamış hesap", "not_eligible", "not_eligible"],
    ])("%s durumunda tekrarda da iki tarafa ödül verilmez, satın alınan 600 kredi korunur", async (_, lessonStatus, paymentStatus) => {
      const inviter = await newUser();
      const invitee = await newUser(inviter, { held: lessonStatus === "held", verified: lessonStatus !== "not_eligible" });
      const hash = lessonStatus === "no_device" ? null : device(invitee);
      if (lessonStatus === "same_device") await db.query("SELECT claim_device_reward($1, 'welcome', $2)", [hash, inviter]);
      const order = await purchase(invitee);
      for (let i = 0; i < 2; i++) {
        expect((await lesson(invitee, hash)).status).toBe(lessonStatus);
        expect((await payment(invitee, order)).status).toBe(paymentStatus);
        await resumeReferralOrder(service, order);
      }
      expect((await wallet(inviter)).bonus_topup_credits).toBe(0);
      expect(await wallet(invitee)).toMatchObject({ period_credits: 600, bonus_topup_credits: 0 });
      expect(await rewards(invitee)).toEqual([]);
    });
  });

  it("yalnız hizmet rolü fiş ayırabilir, kredi çakışması aboneliği ve fişi geri alır", async () => {
    const fn = "public.reserve_store_purchase(uuid,uuid,text,text,jsonb)";
    const roles = await db.query("SELECT role FROM unnest(ARRAY['anon','authenticated','service_role']) role WHERE has_function_privilege(role,$1,'EXECUTE')", [fn]);
    expect(roles.rows).toEqual([{ role: "service_role" }]);
    const uid = (await db.query<{ id: string }>("INSERT INTO profiles(id) VALUES (gen_random_uuid()) RETURNING id")).rows[0]!.id;
    await db.query("INSERT INTO payments(user_id, beneficiary_user_id, plan_id, merchant_oid, amount_try) VALUES ($1, $1,$2,'oid-collision',59900)", [uid, PLUS]);
    await json("grant_topup_credits($1,3,'paytr:oid-collision')", [uid]);
    await expect(json("finalize_paytr_payment('oid-collision','declined-grant','success')", [])).rejects.toThrow(/payment_grant_unconfirmed/);
    expect((await db.query("SELECT status FROM payments WHERE merchant_oid='oid-collision'")).rows).toEqual([{ status: "pending" }]);
    expect((await db.query("SELECT id FROM payment_webhook_events WHERE merchant_oid='oid-collision'")).rows).toHaveLength(0);
    expect((await db.query("SELECT id FROM subscriptions WHERE user_id=$1", [uid])).rows).toHaveLength(0);
    expect(await wallet(uid)).toMatchObject({ period_credits: 0, bonus_topup_credits: 3 });
  });

  it.each([0, 1, 2])("velinin ödemesi yalnız tek bir uygun isteği kapatır (aday sayısı %i)", async count => {
    const oid = `parent-${count}`;
    const student = (await db.query<{ id: string }>("INSERT INTO profiles(id) VALUES (gen_random_uuid()) RETURNING id")).rows[0]!.id;
    await db.query("INSERT INTO credit_wallets(user_id) VALUES ($1)", [student]);
    const matches = await db.query<{ id: string }>(
      `INSERT INTO parent_payment_requests(student_id, parent_id, plan_id, created_at)
       SELECT $1, $2, $3, now() - interval '5 minutes' FROM generate_series(1, $4::int) RETURNING id`,
      [student, buyer, PLUS, count],
    );
    // Aynı öğrenciye ait başka veli, plan, bağlantı, sonradan gelen istek ve iptal edilmiş istek korunur.
    const other = await db.query<{ id: string; status: string }>(
      `INSERT INTO parent_payment_requests(student_id, parent_id, plan_id, message, status, created_at) VALUES
       ($1, $2, $3, 'link', 'pending', now() - interval '5 minutes'),
       ($1, $2, $3, NULL, 'pending', now()),
       ($1, $2, $3, NULL, 'cancelled', now() - interval '5 minutes'),
       ($1, NULL, $3, NULL, 'pending', now() - interval '5 minutes'),
       ($1, $4, $3, NULL, 'pending', now() - interval '5 minutes'),
       ($1, $2, $5, NULL, 'pending', now() - interval '5 minutes'),
       ($6, $2, $3, NULL, 'pending', now() - interval '5 minutes') RETURNING id, status`,
      [student, buyer, PLUS, freeVerified, WEEK, weekUser],
    );
    await db.query(
      `INSERT INTO payments(user_id, beneficiary_user_id, plan_id, merchant_oid, amount_try, created_at)
       VALUES ($1, $2, $3, $4, 59900, now() - interval '1 minute')`, [buyer, student, PLUS, oid],
    );
    const finalize = (hash: string) => json("finalize_paytr_payment($1, $2, 'success')", [oid, hash]);
    expect(await finalize(oid)).toMatchObject({ result: "completed", beneficiary_id: student, payer_id: buyer });
    expect(await finalize(oid + "-again")).toMatchObject({ result: "already_processed" });
    expect((await wallet(student)).period_credits).toBe(600);
    expect(await ledgerCount(student)).toBe(1);

    const expected = [...other.rows, ...matches.rows.map(({ id }) => ({ id, status: count === 1 ? "paid" : "pending" }))];
    const result = await db.query<{ id: string; status: string; resolved: boolean }>(
      "SELECT id, status, resolved_at IS NOT NULL AS resolved FROM parent_payment_requests WHERE id = ANY($1::uuid[])",
      [expected.map(row => row.id)],
    );
    expect(result.rows).toHaveLength(expected.length);
    for (const row of expected) expect(result.rows).toContainEqual({ ...row, resolved: row.status === "paid" });
  });

  it("veli eşleştirmesinin geri alımı ilk işlevi ve yetkilerini birebir geri getirir", async () => {
    const current = await callback();
    expect(current.acl).toBe(previousCallback.acl);
    expect(current.definition).not.toBe(previousCallback.definition);
    try {
      await db.exec(read(`supabase/rollback/${DELIVERY}.sql`));
      expect(await callback()).toEqual(parentCallback);
      const reserved = await db.query("SELECT to_regprocedure('public.reserve_store_purchase(uuid,uuid,text,text,jsonb)') AS fn");
      expect(reserved.rows).toEqual([{ fn: null }]);
      await db.exec(read("supabase/rollback/20261220_veli_odeme_istegi_geri_al.sql"));
      expect(await callback()).toEqual(previousCallback);
    } finally {
      await db.exec(migration(PARENT_MATCH));
      await db.exec(migration(DELIVERY));
    }
    expect(await callback()).toEqual(current);
  });

  it("ödeme iadesi krediyi ödemenin havuzundan geri alır; aynı iade ikinci kez işlemez; tam abonelik iadesi paketi bitirir", async () => {
    const pay = async (oid: string) =>
      (await db.query<{ id: string }>("SELECT id FROM payments WHERE merchant_oid = $1", [oid])).rows[0]!.id;
    const refund = (paymentId: string, kurus: number, ref: string) =>
      json("apply_payment_refund($1, $2, $3, 'admin')", [paymentId, kurus, ref]);
    // Ek Kredi paketinin yarısı iade: 200'ün yarısı Ek Kredi'den düşer, Paket Kredisi'ne dokunulmaz.
    expect(await refund(await pay("oid-topup"), 9950, "r1")).toMatchObject({ ok: true, reversed: 100, unrecovered: 0 });
    expect(await wallet(buyer)).toMatchObject({ bonus_topup_credits: 100, period_credits: 600 });
    const row = await db.query<{ deducted_from_bonus: number; deducted_from_period: number; feature_key: string }>(
      "SELECT deducted_from_bonus, deducted_from_period, feature_key FROM credit_ledger WHERE user_id = $1 AND feature_key = 'payment_refund'",
      [buyer],
    );
    expect(row.rows).toEqual([{ deducted_from_bonus: 100, deducted_from_period: 0, feature_key: "payment_refund" }]);
    expect(await refund(await pay("oid-topup"), 9950, "r1")).toMatchObject({ ok: true, noop: true });
    expect((await wallet(buyer)).bonus_topup_credits).toBe(100);
    // Abonelik tam iade: Paket Kredisi geri alınır, abonelik biter, paket süresi dolar; Ek Kredi kalır.
    expect(await refund(await pay("oid-plus"), 59900, "r2")).toMatchObject({ ok: true, reversed: 600, cancel_subscription: true });
    expect(await wallet(buyer)).toMatchObject({ period_credits: 0, bonus_topup_credits: 100 });
    const ended = await db.query<{ past: boolean; status: string }>(
      "SELECT w.period_expires_at <= now() AS past, s.status FROM credit_wallets w JOIN subscriptions s ON s.user_id = w.user_id WHERE w.user_id = $1",
      [buyer],
    );
    expect(ended.rows[0]).toEqual({ past: true, status: "cancelled" });
  });

  it.each([0, 180])("199 TL iki parçada iade edilir, tekrarda bakiye değişmez (harcanan %i)", async (spent) => {
    const oid = `split-${spent}`;
    const user = (await db.query<{ id: string }>("INSERT INTO profiles(id) VALUES (gen_random_uuid()) RETURNING id")).rows[0]!.id;
    await db.query("INSERT INTO credit_wallets(user_id) VALUES ($1)", [user]);
    const payment = await db.query<{ id: string }>(
      "INSERT INTO payments(user_id, beneficiary_user_id, plan_id, merchant_oid, amount_try) SELECT $1, $1, id, $2, 19900 FROM plans WHERE slug = 'ek-kredi-200' RETURNING id",
      [user, oid],
    );
    const finalize = (hash: string) => json("finalize_paytr_payment($1, $2, 'success')", [oid, hash]);
    const refund = (amount: number, ref: string) =>
      json("apply_payment_refund($1, $2, $3, 'admin')", [payment.rows[0]!.id, amount, ref]);

    expect(await finalize(oid)).toMatchObject({ result: "completed", credits: 200 });
    expect(await finalize(oid)).toMatchObject({ result: "already_processed" });
    if (spent) await deduct(user, spent, oid);
    expect(await refund(6600, "r1")).toMatchObject({ to_reverse: 66, reversed: spent ? 20 : 66, unrecovered: spent ? 46 : 0 });
    expect(await refund(6600, "r1")).toMatchObject({ noop: true });
    if (spent) await json("grant_topup_credits($1, 200, 'test:reload', '{}'::jsonb)", [user]);
    expect(await refund(13300, "r2")).toMatchObject({ is_full: true, to_reverse: 134, reversed: 134, unrecovered: 0 });
    expect(await refund(13300, "r2")).toMatchObject({ noop: true });
    expect(await finalize(oid + "-retry")).toMatchObject({ result: "already_processed" });
    expect((await wallet(user)).bonus_topup_credits).toBe(spent ? 66 : 0);
    const records = await db.query(
      `SELECT p.status, count(r.id)::int AS refunds, sum(r.amount_try)::int AS total
         FROM payments p JOIN refunds r ON r.payment_id = p.id WHERE p.merchant_oid = $1 GROUP BY p.status`,
      [oid],
    );
    expect(records.rows).toEqual([{ status: "refunded", refunds: 2, total: 19900 }]);
  });

  describe("ödeme ile teslim edilen dönem eşleşmesi", () => {
    async function newAccount() {
      const account = await db.query<{ id: string }>("INSERT INTO profiles(id) VALUES (gen_random_uuid()) RETURNING id");
      const user = account.rows[0]!.id;
      await db.query("INSERT INTO credit_wallets(user_id) VALUES ($1)", [user]);
      return user;
    }
    async function order(user: string, slug = "plus-aylik", payer = user) {
      const row = (await db.query<{ id: string; merchant_oid: string }>(
        `INSERT INTO payments(user_id, beneficiary_user_id, plan_id, merchant_oid, amount_try)
         SELECT $1, $2, id, gen_random_uuid()::text, price_try FROM plans WHERE slug = $3 RETURNING id, merchant_oid`,
        [payer, user, slug],
      )).rows[0]!;
      return {
        ...row,
        pay: () => json("finalize_paytr_payment($1, $2, 'success')", [row.merchant_oid, "event-" + row.id]),
        refund: (amount = 59900, ref = "refund", pendingId?: string) =>
          json("apply_payment_refund($1, $2, $3, 'revenuecat', NULL, NULL, $4)", [row.id, amount, ref, pendingId ?? null]),
      };
    }
    async function snapshot(user: string) {
      const sub = await db.query("SELECT status, plan_id, current_period_end::text FROM subscriptions WHERE user_id = $1", [user]);
      return { subscriptions: sub.rows, wallet: await wallet(user), ledger: await ledgerCount(user) };
    }

    it("geri alma işlevi ve yetkileri geri getirir, boş denetim sürümü ayırır", async () => {
      const current = await refundFunction();
      const probe = () => json("apply_payment_refund(NULL, NULL, NULL, 'schema_probe')", []);
      expect(current.acl).toBe(previousRefund.acl);
      expect(current.definition).not.toBe(previousRefund.definition);
      expect(await probe()).toMatchObject({ ok: false, error: "missing_args", period_guard: true });
      try {
        await db.exec(read("supabase/rollback/20261220_kismi_iade_kredi_geri_al.sql"));
        expect(await refundFunction()).toEqual(previousRefund);
        expect(await probe()).not.toHaveProperty("period_guard");
      } finally {
        await db.exec(migration(PARTIAL_REFUND));
      }
      expect(await refundFunction()).toEqual(current);
    });

    it.each(["sigma-aylik", "plus-aylik"])("bitmiş Plus iadesi yeni %s dönemine dokunmaz", async slug => {
      const user = await newAccount();
      const old = await order(user);
      await old.pay();
      await db.query("UPDATE subscriptions SET status = 'cancelled', current_period_end = now() - interval '1 day' WHERE user_id = $1", [user]);
      await db.query("UPDATE credit_wallets SET period_expires_at = now() - interval '1 day' WHERE user_id = $1", [user]);
      const current = await order(user, slug);
      await current.pay();
      const before = await snapshot(user);
      const refund = await old.refund();
      expect(await snapshot(user)).toEqual(before);
      expect(refund).toMatchObject({ ok: true, is_full: true, reversed: 0, unrecovered: 600, cancel_subscription: false, shrink_period_end: null });
      expect(await old.refund()).toMatchObject({ ok: true, noop: true });
      expect(await snapshot(user)).toEqual(before);
    });

    it("aynı paketin yenilenmesinden sonra önceki siparişin iki parçalı iadesi", async () => {
      const user = await newAccount();
      const first = await order(user);
      await first.pay();
      await (await order(user)).pay();
      const before = await snapshot(user);
      expect(await first.refund(29950, "half")).toMatchObject({ ok: true, reversed: 0, unrecovered: 300, is_full: false });
      expect(await first.refund(29950, "rest")).toMatchObject({ ok: true, reversed: 0, unrecovered: 300, is_full: true });
      expect(await snapshot(user)).toEqual(before);
    });

    it.each(["payment_id", "expires_at", "beneficiary", "merchant_oid", "plan"])(
      "ödeme kaydının %s kanıtı bozuksa kesinti ve dönem değişikliği olmaz", async key => {
        const user = await newAccount();
        const sale = await order(user);
        await sale.pay();
        await db.query(
          "UPDATE credit_ledger SET metadata = metadata || jsonb_build_object($2::text, 'invalid') WHERE user_id = $1",
          [user, key],
        );
        const before = await snapshot(user);
        expect(await sale.refund()).toMatchObject({ ok: true, reversed: 0, skip_subscription: true });
        expect(await snapshot(user)).toEqual(before);
      },
    );

    it("aynı bitiş zamanında yeni bir hak yüklenirse eski ödeme onu geri alamaz", async () => {
      const user = await newAccount();
      const sale = await order(user);
      await sale.pay();
      await json("grant_period_credits($1, 350, (SELECT period_expires_at FROM credit_wallets WHERE user_id = $1), 'promo', '{}'::jsonb)", [user]);
      const before = await snapshot(user);
      expect(await sale.refund()).toMatchObject({ ok: true, reversed: 0, skip_subscription: true });
      expect(await snapshot(user)).toEqual(before);
    });

    it("veli ödemesinde yalnız öğrencinin eşleşen güncel döneminden keser", async () => {
      const student = await newAccount();
      const parent = await newAccount();
      const sale = await order(student, "plus-aylik", parent);
      await sale.pay();
      const before = await wallet(parent);
      expect(await sale.refund(29950, "half")).toMatchObject({ ok: true, reversed: 300, is_full: false });
      expect((await wallet(student)).period_credits).toBe(300);
      expect(await sale.refund(29950, "rest")).toMatchObject({ ok: true, reversed: 300, cancel_subscription: true });
      expect((await wallet(student)).period_credits).toBe(0);
      expect(await wallet(parent)).toEqual(before);
    });

    it("iade edilmiş görünen siparişin eksik geçmişi tamamlanırken aboneliğe tekrar dokunulmaz", async () => {
      const user = await newAccount();
      const sale = await order(user);
      await sale.pay();
      expect(await sale.refund(29950, "half")).toMatchObject({ ok: true, reversed: 300, is_full: false });
      await db.query("UPDATE payments SET status = 'refunded' WHERE id = $1", [sale.id]);
      const before = await snapshot(user);
      expect(await sale.refund(29950, "rest")).toMatchObject({
        ok: true, is_full: true, reversed: 0, unrecovered: 300, cancel_subscription: false, skip_subscription: true,
      });
      expect(await sale.refund(29950, "rest")).toMatchObject({ ok: true, noop: true });
      expect(await snapshot(user)).toEqual(before);
    });

    it("bekleyen siparişe gelen iade, ödeme onayından sonra aynı kimlikle uygulanabilir", async () => {
      const user = await newAccount();
      const sale = await order(user);
      const early = await sale.refund();
      const count = await db.query("SELECT id FROM refunds WHERE payment_id = $1", [sale.id]);
      await sale.pay();
      const accepted = await sale.refund();
      expect((await wallet(user)).period_credits).toBe(0);
      expect(early).toMatchObject({ ok: false, error: "payment_not_paid" });
      expect(count.rows).toHaveLength(0);
      expect(accepted).toMatchObject({ ok: true, reversed: 600, cancel_subscription: true });
      expect(await sale.refund()).toMatchObject({ ok: true, noop: true });
    });

    async function pendingRenewal(timing: "ordered" | "same") {
      const user = await newAccount();
      const a = await order(user);
      const b = await order(user);
      await a.pay();
      await b.pay();
      // PGlite ardışık işlemlere aynı zamanı verebilir. Yalnız bu iki hak kaydının sırasını sabitle.
      const grants = await db.query(
        `UPDATE credit_ledger a SET created_at = b.created_at - $4::interval
           FROM credit_ledger b
          WHERE a.user_id = $1 AND b.user_id = a.user_id
            AND a.entry_type = 'period_grant' AND b.entry_type = 'period_grant'
            AND a.idempotency_key = $2 AND b.idempotency_key = $3
          RETURNING a.created_at = b.created_at AS simultaneous`,
        [user, "paytr:" + a.merchant_oid, "paytr:" + b.merchant_oid, timing === "ordered" ? "1 second" : "0 seconds"],
      );
      expect(grants.rows).toEqual([{ simultaneous: timing === "same" }]);
      const pending = (await db.query<{ id: string }>(
        "INSERT INTO refunds(payment_id, amount_try, reason) VALUES ($1, 59900, $2) RETURNING id",
        [b.id, JSON.stringify({ kind: "payment_refund", state: "pending", ref: "held", payment_id: b.id })],
      )).rows[0]!.id;
      return { user, a, b, pending };
    }

    it("başka siparişin bekleyen iadesini veya başka bir referansı kullanmaz", async () => {
      const { user, a, b, pending } = await pendingRenewal("ordered");
      const before = await snapshot(user);
      expect(await a.refund(59900, "held", pending)).toMatchObject({ ok: false, error: "pending_refund_mismatch" });
      expect(await b.refund(100, "held", pending)).toMatchObject({ ok: false, error: "pending_refund_mismatch" });
      expect(await b.refund(59900, "other", pending)).toMatchObject({ ok: false, error: "pending_refund_mismatch" });
      expect(await snapshot(user)).toEqual(before);
      expect(await b.refund(59900, "held", pending)).toMatchObject({
        ok: true, refund_id: pending, reversed: 600, unrecovered: 0, skip_subscription: false,
      });
      expect((await wallet(user)).period_credits).toBe(0);
      expect(await b.refund(59900, "held", pending)).toMatchObject({ ok: true, noop: true });
    });

    it("aynı anda yazılan iki dönem hakkı ayırt edilemezse 600 kredi korunur ve iade bir kez kaydedilir", async () => {
      const { user, b, pending } = await pendingRenewal("same");
      const before = await snapshot(user);
      expect(before.wallet.period_credits).toBe(600);
      expect(await b.refund(59900, "held", pending)).toMatchObject({
        ok: true, refund_id: pending, is_full: true, to_reverse: 600, reversed: 0, unrecovered: 600,
        skip_subscription: true, cancel_subscription: false, shrink_period_end: null,
      });
      expect(await snapshot(user)).toEqual(before);
      expect(await b.refund(59900, "held", pending)).toMatchObject({ ok: true, noop: true });
      expect(await snapshot(user)).toEqual(before);
      const records = await db.query(
        `SELECT p.status, r.id, r.amount_try, r.reason::jsonb AS detail
           FROM payments p JOIN refunds r ON r.payment_id = p.id WHERE p.id = $1`,
        [b.id],
      );
      expect(records.rows).toMatchObject([{
        status: "refunded", id: pending, amount_try: 59900,
        detail: { state: "applied", ref: "held", reversed: 0, unrecovered: 600, skip_subscription: true },
      }]);
    });
  });

  it("planlar ve Ek Kredi paketleri kodla aynı; eski paketler satıştan kalktı", async () => {
    const plans = await db.query<{ slug: string; monthly_allowance: number | null; credit_amount: number; price_try: number; active: boolean }>(
      "SELECT slug, monthly_allowance, credit_amount, price_try, active FROM plans",
    );
    const bySlug = Object.fromEntries(plans.rows.map((row) => [row.slug, row]));
    for (const plan of PLAN_CREDIT_GRANTS) expect(bySlug[plan.slug]?.monthly_allowance).toBe(plan.credits);
    for (const pack of TOPUP_PACKS) {
      expect(bySlug[pack.slug]).toMatchObject({ credit_amount: pack.credits, price_try: pack.priceTry * 100, active: true });
    }
    expect(bySlug["ek-kredi-50"]?.active).toBe(false);
  });

  it("SQL sabitleri ve credit_rules aynası tek kaynakla (config.ts) eşit", async () => {
    const welcome = await db.query<{ n: number }>("SELECT welcome_credit_amount() AS n");
    expect(welcome.rows[0]!.n).toBe(WELCOME_CREDITS);
    const rules = await db.query<{ action_code: string; credit_cost: number }>("SELECT action_code, credit_cost FROM credit_rules");
    for (const rule of rules.rows) {
      const code = rule.action_code as ActionCode;
      if (code === "DOCUMENT_UPLOAD" || code === "DOCUMENT_PAGE_PROCESS") {
        expect(rule.credit_cost).toBe(actionCreditCost(code, 1));
        continue;
      }
      expect(rule.credit_cost, code).toBe(actionCreditCost(code));
    }
    const sql = migration(MERKEZI);
    expect(sql).toContain(`v_gift integer := ${REWARD_CREDITS.referral};`);
    expect(sql).toContain(`v_amount constant integer := ${REWARD_CREDITS.classClone};`);
    expect(CREDIT_COSTS.live_voice_minute).toBe(15);
  });

  /*
    Kapı ile sunucu aynı kararı verir (eski `hak-sistemi-karakterizasyon` testinin Merkezi Kredi'deki karşılığı): her
    eylem × cüzdan için SQL ayırması (`credit_reserve_amount`) başarılıysa kapı kilitli değildir, başarısızsa kilitlidir.
    Kurucu SQL'de muaf, kapıda açık. Paket kilidi yok: ücretsiz ve ücretli hesap aynı kurala tabidir.
  */
  it("kapı (getGate) ile SQL ayırması her eylem × cüzdanda aynı kararı verir", async () => {
    const future = new Date(Date.now() + 7 * 86_400_000).toISOString();
    const cases = [
      { id: "99999999-0000-4000-8000-000000000001", plan: "free" as const, period: 0, bonus: 0 },
      { id: "99999999-0000-4000-8000-000000000002", plan: "free" as const, period: 0, bonus: 3 },
      { id: "99999999-0000-4000-8000-000000000003", plan: "free" as const, period: 0, bonus: 25 },
      { id: "99999999-0000-4000-8000-000000000004", plan: "plus" as const, period: 2, bonus: 2 },
      { id: "99999999-0000-4000-8000-000000000005", plan: "plus" as const, period: 11, bonus: 1 },
      { id: "99999999-0000-4000-8000-000000000006", plan: "week" as const, period: 350, bonus: 0 },
      { id: "99999999-0000-4000-8000-000000000007", plan: "sigma" as const, period: 0, bonus: 0 },
    ];
    for (const row of cases) {
      await db.query(
        "INSERT INTO credit_wallets(user_id, period_credits, period_credits_total, period_expires_at, bonus_topup_credits) VALUES ($1, $2, $2, $3, $4)",
        [row.id, row.period, future, row.bonus],
      );
    }
    const scenarios = [...cases, { id: admin, plan: "founder" as const, period: 0, bonus: 0 }];
    let index = 0;
    for (const row of scenarios) {
      for (const action of Object.keys(ACTION_CODE) as Action[]) {
        const code = ACTION_CODE[action];
        const amount = actionCost(action);
        if (!code || amount === 0) continue;
        let sqlOk = true;
        try {
          const reserved = await db.query<{ id: string }>(
            "SELECT credit_reserve_amount($1, $2, $3, $4, '{}'::jsonb) AS id",
            [row.id, code, amount, `parity:${index++}`],
          );
          await db.query("SELECT credit_refund($1)", [reserved.rows[0]!.id]);
        } catch {
          sqlOk = false;
        }
        const paid = row.plan !== "free" && row.plan !== "founder";
        const gate = getGate(
          {
            plan: row.plan,
            ...(paid ? { quota: { remaining: row.period, allowance: 600, usedPercent: 0 } } : {}),
            balance: paid ? row.bonus : row.period + row.bonus,
          },
          action,
        );
        expect(gate.state !== "locked", `${row.plan} ${row.period}+${row.bonus} · ${action} (${amount})`).toBe(sqlOk);
      }
      // Ayırmalar iade edildi: bakiye değişmedi.
      if (row.plan !== "founder") {
        expect(await wallet(row.id)).toMatchObject({ period_credits: row.period, bonus_topup_credits: row.bonus });
      }
    }
  });
  it("10.10 · kredi işlevini geri alınca on açık ders, deneme, süre ve tek iade korunur", async () => {
    const initial = migration("20250825120000_init");
    const parity = migration("20260830120000_plus_parity_exam_flow");
    await db.exec(initial.slice(initial.indexOf("CREATE TABLE public.exam_preps ("),initial.indexOf("CREATE TABLE public.practice_exam_attempts (")));
    await db.exec(`
      CREATE TABLE practice_exam_attempts(
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),exam_id uuid,user_id uuid,score numeric,analysis text,
        completed_at timestamptz,created_at timestamptz DEFAULT now(),answers jsonb,
        topic_report jsonb,flagged_ids uuid[],duration_seconds int);
      CREATE TABLE practice_exam_item_reviews(
        attempt_id uuid,question_id uuid,user_answer text,is_correct boolean,explanation text,
        points_earned numeric,points_max numeric,verdict text,feedback jsonb,UNIQUE(attempt_id,question_id));
      ALTER TABLE practice_exams ADD COLUMN started_at timestamptz, ADD COLUMN deadline_at timestamptz;
      ALTER TABLE exam_preps ADD COLUMN title text;
      CREATE TABLE conversations(id uuid PRIMARY KEY);
      ${parity.slice(parity.indexOf("CREATE TABLE IF NOT EXISTS public.exam_prep_lessons"),parity.indexOf("ALTER TABLE public.practice_exams"))}
      SET cp.rehearsal='synthetic';
      CREATE TEMP TABLE trial_learners AS SELECT gen_random_uuid() id FROM generate_series(1,10);
      INSERT INTO profiles(id) SELECT id FROM trial_learners;`);
    await db.exec(migration("20261228183000_exam_handoff"));
    await db.exec(read("scripts/kesinti-provasi.sql"));
    await db.exec(read("supabase/rollback/20261228200000_credit_reservation_scope.sql"));
    // Olumsuz kontrol. Sınav sayacı azıcık bile değişirse kabul edilmez.
    await db.exec("BEGIN; UPDATE practice_exams SET deadline_at=deadline_at+interval '1 second';");
    await expect(db.query("SELECT pg_temp.confirm_trial()")).rejects.toThrow(/verisi değişti/);
    await db.exec("ROLLBACK");
    expect((await db.query("SELECT pg_temp.confirm_trial() AS ok")).rows).toEqual([{ ok: 10 }]);
    await db.exec(migration("20261228200000_credit_reservation_scope"));
  }, 30_000);
  it("K015 · Bilge sesli komut, beş kayıt, tek ücret, yanıt kaybı ve tam iade", async () => {
    const { checkBilgeTask } = await import("../local/bilge-task");
    await checkBilgeTask(db);
  }, 90_000);

});
