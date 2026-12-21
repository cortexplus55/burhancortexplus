import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { minuteChargeKey } from "@/lib/tutor/realtime/billing";

const migration = (name: string) => readFileSync(`supabase/migrations/${name}.sql`, "utf8");
const fix = migration("20261221143000_kredi_donem_anahtarlari");
const rollback = readFileSync("supabase/rollback/20261221_kredi_donem_anahtarlari_geri_al.sql", "utf8");
const users = ["10000000-0000-4000-8000-000000000001", "10000000-0000-4000-8000-000000000002"] as const;
const dailyUsers = ["20000000-0000-4000-8000-000000000001", "20000000-0000-4000-8000-000000000002"] as const;

const legacyUsers = ["30000000-0000-4000-8000-000000000001", "30000000-0000-4000-8000-000000000002"] as const;

describe("aynı gün veya aynı bitiş saati olan iki hesap", () => {
  const db = new PGlite();
  const definitions = async () => (await db.query<{ body: string; acl: string }>(`
    SELECT pg_get_functiondef(oid) AS body, proacl::text AS acl FROM pg_proc
    WHERE proname IN ('credit_expire_period', 'grant_free_daily_credits') ORDER BY proname
  `)).rows;
  const records = async () => (await db.query(`
    SELECT (SELECT jsonb_agg(w ORDER BY user_id) FROM credit_wallets w) AS wallets,
           (SELECT jsonb_agg(l ORDER BY id) FROM credit_ledger l) AS ledger
  `)).rows;
  let previous: Awaited<ReturnType<typeof definitions>>;

  beforeAll(async () => {
    const initial = migration("20250825120000_init");
    const indexes = migration("20250825120200_rag_and_policies");
    const central = migration("20261203120000_merkezi_kredi_sistemi");
    await db.exec(`
      CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
      CREATE TABLE public.profiles (id uuid PRIMARY KEY);
      CREATE TABLE public.subscriptions (user_id uuid, status text, current_period_end timestamptz);
      ${initial.slice(initial.indexOf("CREATE TABLE public.credit_wallets"), initial.indexOf("CREATE TABLE public.payments"))}
      ALTER TABLE public.credit_ledger ADD COLUMN balance_before integer;
      ${indexes.slice(indexes.indexOf("CREATE UNIQUE INDEX IF NOT EXISTS credit_ledger_purchase_key"), indexes.indexOf("CREATE INDEX IF NOT EXISTS documents_user_idx"))}
      ${central.slice(central.indexOf("ALTER TABLE public.credit_wallets"), central.indexOf("CREATE OR REPLACE FUNCTION public.refund_user_credits"))}
      ${central.slice(central.indexOf("REVOKE ALL ON FUNCTION public.credit_expire_period"), central.indexOf("REVOKE ALL ON FUNCTION public.deduct_user_credits"))}
      ${migration("20261217130000_free_daily_credits")}
    `);
    previous = await definitions();
    for (const id of [...users, ...dailyUsers, ...legacyUsers]) await db.query("INSERT INTO profiles (id) VALUES ($1)", [id]);
    // Eski işlev ilk öğrencinin süresini kapatmış, ikincinin ise aynı anahtarla çakışmış.
    for (const id of legacyUsers) {
      await db.query(`INSERT INTO credit_wallets(user_id,period_credits,period_expires_at,bonus_topup_credits)
        VALUES ($1,5,'2020-02-01T21:00:00Z',25)`, [id]);
    }
    await db.query("SELECT credit_expire_period($1)", [legacyUsers[0]]);
    await expect(db.query("SELECT credit_expire_period($1)", [legacyUsers[1]]))
      .rejects.toMatchObject({ code: "23505", constraint: "credit_ledger_purchase_key" });
    await db.exec(fix);
  }, 120_000);
  afterAll(() => db.close());

  it("süresi aynı anda dolan iki öğrenci kendi ek kredisiyle sesli görüşme açabilir", async () => {
    for (const [i, id] of users.entries()) {
      await db.query(`INSERT INTO credit_wallets(user_id,period_credits,period_expires_at,bonus_topup_credits)
        VALUES ($1,5,'2020-01-01T21:00:00Z',25)`, [id]);
      const charge = async () => (await db.query<{ result: unknown }>(
        "SELECT deduct_user_credits($1, 15, 'live_voice_minute', $2, '{}'::jsonb) AS result",
        [id, minuteChargeKey("session-" + i, 1)],
      )).rows[0]!.result;
      expect(await charge()).toMatchObject({ ok: true, charged: 15, balance: 10 });
      expect(await charge()).toMatchObject({ ok: true, already_processed: true, charged: 0, balance: 10 });
    }
    const { rows } = await db.query(`
      SELECT entry_type, count(*)::int AS n FROM credit_ledger
      WHERE user_id IN ($1,$2) AND entry_type IN ('debit','period_expire') GROUP BY entry_type ORDER BY entry_type
    `, [...users]);
    expect(rows).toEqual([{ entry_type: "debit", n: 2 }, { entry_type: "period_expire", n: 2 }]);
  });

  it("eski kayda takılan ikinci hesapta yalnız süresi dolmuş kredi bir kez kapanır", async () => {
    const [first, pending] = legacyUsers;
    const wallet = async (id: string) => (await db.query(
      "SELECT period_credits, bonus_topup_credits FROM credit_wallets WHERE user_id = $1", [id],
    )).rows[0];
    expect(await wallet(pending)).toEqual({ period_credits: 5, bonus_topup_credits: 25 });
    await db.query("SELECT credit_expire_period($1)", [pending]);
    expect(await wallet(pending)).toEqual({ period_credits: 0, bonus_topup_credits: 25 });
    const afterExpiry = await records();
    await db.query("SELECT credit_expire_period($1)", [pending]);
    expect(await records()).toEqual(afterExpiry);
    const entries = (await db.query(`
      SELECT entry_type, delta, balance_before, balance_after FROM credit_ledger WHERE user_id = $1
    `, [pending])).rows;
    expect(entries).toEqual([{ entry_type: "period_expire", delta: -5, balance_before: 30, balance_after: 25 }]);
    const charge = async () => (await db.query<{ result: unknown }>(
      "SELECT deduct_user_credits($1, 15, 'live_voice_minute', $2, '{}'::jsonb) AS result",
      [pending, minuteChargeKey("legacy-recovery", 1)],
    )).rows[0]!.result;
    expect(await charge()).toMatchObject({ ok: true, charged: 15, deducted_from_period: 0, deducted_from_bonus: 15 });
    expect(await charge()).toMatchObject({ ok: true, charged: 0, already_processed: true });
    expect(await wallet(pending)).toEqual({ period_credits: 0, bonus_topup_credits: 10 });
    expect(await wallet(first)).toEqual({ period_credits: 0, bonus_topup_credits: 25 });
  });

  it("aynı gün her hesap günlük hakkını bir kez alır", async () => {
    for (const id of dailyUsers) {
      const grant = async () => (await db.query<{ result: unknown }>(
        "SELECT grant_free_daily_credits($1,'2099-01-01',5,'2099-01-01T21:00:00Z') AS result", [id],
      )).rows[0]!.result;
      expect(await grant()).toMatchObject({ granted: 5 });
      expect(await grant()).toMatchObject({ granted: 0, reason: "already" });
    }
  });

  it("eski günlük anahtar yalnızca hakkı alan hesabın tekrarını engeller", async () => {
    await db.query(`INSERT INTO credit_ledger (user_id, delta, balance_after, entry_type, idempotency_key, metadata)
      VALUES ($1, 5, 5, 'period_grant', 'free_daily:2099-01-02', '{"source":"free_daily"}')`, [dailyUsers[0]]);
    const grant = async (id: string) => (await db.query<{ result: unknown }>(
      "SELECT grant_free_daily_credits($1,'2099-01-02',5,'2099-01-02T21:00:00Z') AS result", [id],
    )).rows[0]!.result;
    expect(await grant(dailyUsers[0])).toMatchObject({ granted: 0, reason: "already" });
    expect(await grant(dailyUsers[1])).toMatchObject({ granted: 5 });
  });

  it("aynı satın alma anahtarı farklı hesaba da yazılamaz", async () => {
    const purchase = (id: string) => db.query(`
      INSERT INTO credit_ledger (user_id, delta, balance_after, entry_type, idempotency_key)
      VALUES ($1, 1, 1, 'purchase', 'paytr:test-order')
    `, [id]);
    await purchase(users[0]);
    await expect(purchase(users[1])).rejects.toMatchObject({ code: "23505", constraint: "credit_ledger_purchase_key" });
  });

  it("yeniden uygulama ve geri alma işlev yetkilerini, bakiyeyi ve defteri korur", async () => {
    const originalData = await records();
    const updated = await definitions();
    expect(updated).toHaveLength(2);
    expect(updated.map(row => row.acl)).toEqual(previous.map(row => row.acl));
    await db.exec(fix);
    expect(await definitions()).toEqual(updated);
    await db.exec(rollback);
    expect(await definitions()).toEqual(previous);
    expect(await records()).toEqual(originalData);
    await db.exec(fix);
    expect(await definitions()).toEqual(updated);
    expect(await records()).toEqual(originalData);
  });

  it("salt okunur doğrulama eski anahtarları ayırt eder ve tarayıcı yetkisini denetler", async () => {
    // Diğer göçlerin nesneleri katalogda aranıyor. Fiyat ve vektör sayımı için de geçici tablolar gerekiyor.
    await db.exec(`
      CREATE SCHEMA supabase_migrations;
      CREATE TABLE supabase_migrations.schema_migrations (version text);
      CREATE TABLE public.document_embeddings (id uuid);
      CREATE TABLE public.ai_model_prices (
        model text PRIMARY KEY, input_per_1k numeric(12,6), output_per_1k numeric(12,6)
      );
    `);
    const sql = readFileSync("scripts/goc-sonrasi-dogrulama.sql", "utf8");
    const priceStatus = async () => {
      const result = await db.exec(sql);
      return result.flatMap(r => r.rows).find(r => r.goc === "17 canli_yazi_maliyeti")?.durum;
    };
    expect(await priceStatus()).toBe("EKSIK");
    const price = migration("20261221150000_canli_yazi_maliyeti");
    await db.exec(price);
    expect(await priceStatus()).toBe("tamam");
    await db.exec("UPDATE public.ai_model_prices SET input_per_1k=1.5 WHERE model='gpt-live-transcribe'");
    await db.exec(price);
    const saved = await db.query("SELECT input_per_1k::text AS cost FROM public.ai_model_prices");
    expect(saved.rows).toEqual([{ cost: "1.500000" }]);
    const checks = async () => {
      const result = await db.exec(sql);
      return result.flatMap(r => r.rows).filter(r => r.goc === "16 kredi_donem_anahtarlari").map(r => r.durum);
    };
    expect(await checks()).toEqual(["tamam", "tamam", "tamam"]);
    await db.exec("GRANT EXECUTE ON FUNCTION public.credit_expire_period(uuid) TO authenticated;");
    expect(await checks()).toEqual(["tamam", "tamam", "EKSIK"]);
    await db.exec(rollback);
    expect(await checks()).toEqual(["EKSIK", "EKSIK", "tamam"]);
    await db.exec(fix);
    expect(await checks()).toEqual(["tamam", "tamam", "tamam"]);
  });
});
