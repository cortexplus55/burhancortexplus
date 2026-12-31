import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "fs";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { STORE_TRIAL_DAYS, storeTrialCredits } from "@/lib/credits/config";
import { parseRevenueCatBody, planRevenueCatEvent, type RevenueCatEvent } from "@/lib/billing/revenuecat-webhook";
import { applyRevenueCatEvent } from "@/lib/billing/revenuecat-apply";
import {
  TRIAL_CTA,
  TRIAL_END_WINDOW_HOURS,
  continueWithCreditsLabel,
  offersStoreTrial,
  storeTrialEndedNotice,
  trialDaysFromIntro,
  trialDaysFromPhase,
  trialEndNotice,
  trialOfferAccountState,
  trialOfferPathAllowed,
  trialPriceCard,
  trialPriceLine,
  trialTimeline,
} from "@/lib/billing/store-trial";
import { matchStoreTrials } from "@/lib/billing/store-trial-server";
import { trialReminderWindow, trialSubscriptionFor } from "@/lib/notifications/jobs/store-trial";
import { istanbulClock } from "@/lib/notifications/schedule";
import { dedupeKeys } from "@/lib/notifications/dispatch-guard";
import { jobsForSlot } from "@/lib/notifications/jobs/plan";
import { storeTrialCounts } from "@/lib/admin/store-trial-cockpit";
import { cockpitWindows } from "@/lib/admin/cockpit-math";
import { TERMS_SECTIONS } from "@/lib/legal/terms-text";
import { LEGAL_CHANGE_NOTES, LEGAL_VERSIONS } from "@/lib/legal/versions";
import { renderStoreTrialEnding } from "@/lib/email/templates/store-trial-ending";

/**
 * Mağaza aboneliğinin ücretsiz denemesi (11 Aralık 2026, L-2): olay planı (RevenueCat belgesindeki `period_type` ve
 * `is_trial_conversion`), uygulama (ödeme satırı açılmaz), SQL işlevi PGlite'ta (60 Paket Kredisi, aynı işlem bir kez,
 * deneme kredisi hesap başına bir kez, ücretli dönem ezilmez, ücretliye geçiş 600'e yeniler), "ücretsiz" sözünün yalnız
 * sunulan denemede yazılması, hatırlatma penceresi, kokpit sayımı ve hukuki metin.
 */

const USER = "6f1c2d3e-4a5b-4c6d-8e9f-0a1b2c3d4e5f";
const NOW = Date.parse("2026-12-11T09:00:00Z");

function event(over: Partial<RevenueCatEvent> & { type: string }): RevenueCatEvent {
  return {
    id: "evt-1",
    app_user_id: USER,
    original_app_user_id: USER,
    aliases: [],
    product_id: "plus_monthly",
    transaction_id: "2000000123456789",
    original_transaction_id: "2000000123456789",
    expiration_at_ms: NOW + STORE_TRIAL_DAYS * 86_400_000,
    environment: "SANDBOX",
    store: "APP_STORE",
    cancel_reason: null,
    period_type: "NORMAL",
    is_trial_conversion: false,
    ...over,
  };
}

describe("olay planı: deneme ödeme değildir", () => {
  it("gövdeden period_type ve is_trial_conversion okunur (büyük harfe çevrilir)", () => {
    const parsed = parseRevenueCatBody({
      event: { id: "e", type: "initial_purchase", period_type: "trial", is_trial_conversion: true, product_id: "plus_monthly" },
    });
    expect(parsed).toMatchObject({ type: "INITIAL_PURCHASE", period_type: "TRIAL", is_trial_conversion: true });
    expect(parseRevenueCatBody({ event: { id: "e", type: "RENEWAL" } })).toMatchObject({ period_type: null, is_trial_conversion: false });
  });

  it("INITIAL_PURCHASE + TRIAL (Plus aylık) → trial_start; bitiş mağazanın bitişi, sipariş RC + işlem", () => {
    const plan = planRevenueCatEvent(event({ type: "INITIAL_PURCHASE", period_type: "TRIAL" }), NOW);
    expect(plan).toEqual({
      kind: "trial_start",
      userId: USER,
      slug: "plus-aylik",
      orderId: "RC2000000123456789",
      expiresAt: new Date(NOW + 3 * 86_400_000).toISOString(),
      days: STORE_TRIAL_DAYS,
    });
    // Bitiş yoksa ya da geçmişteyse koddaki süre.
    const noEnd = planRevenueCatEvent(event({ type: "INITIAL_PURCHASE", period_type: "TRIAL", expiration_at_ms: null }), NOW);
    expect(noEnd).toMatchObject({ kind: "trial_start", expiresAt: new Date(NOW + STORE_TRIAL_DAYS * 86_400_000).toISOString() });
  });

  it("başka üründe deneme ve INITIAL_PURCHASE dışındaki deneme dönemi yok sayılır (ödeme satırı asla açılmaz)", () => {
    expect(planRevenueCatEvent(event({ type: "INITIAL_PURCHASE", period_type: "TRIAL", product_id: "sigma_monthly" }), NOW)).toEqual({
      kind: "ignore",
      reason: "trial_unsupported_product",
    });
    expect(planRevenueCatEvent(event({ type: "INITIAL_PURCHASE", period_type: "TRIAL", product_id: "plus_monthly:aylik" }), NOW)).toMatchObject({
      kind: "trial_start",
    });
    expect(planRevenueCatEvent(event({ type: "RENEWAL", period_type: "TRIAL" }), NOW)).toEqual({ kind: "ignore", reason: "trial_unexpected_type" });
  });

  it("denemeden ücretliye geçiş bugünkü satın alma yolu (işaretli); düz satın alma değişmedi", () => {
    expect(planRevenueCatEvent(event({ type: "RENEWAL", is_trial_conversion: true, transaction_id: "200001" }), NOW)).toEqual({
      kind: "purchase",
      userId: USER,
      slug: "plus-aylik",
      productKind: "subscription",
      orderId: "RC200001",
      trialConversion: true,
    });
    expect(planRevenueCatEvent(event({ type: "INITIAL_PURCHASE" }), NOW)).toEqual({
      kind: "purchase",
      userId: USER,
      slug: "plus-aylik",
      productKind: "subscription",
      orderId: "RC2000000123456789",
    });
  });
});

describe("uygulama: deneme ödeme satırı açmaz", () => {
  it("trial_start yalnız start_store_trial'ı çağırır; payments'a yazılmaz; işlev yoksa yeniden denenir", async () => {
    const calls: string[] = [];
    const rpc = vi.fn(async (name: string, args: Record<string, unknown>) => {
      calls.push(`rpc:${name}`);
      expect(args).toMatchObject({ p_user_id: USER, p_plan_slug: "plus-aylik", p_credits: storeTrialCredits(), p_days: STORE_TRIAL_DAYS });
      return { data: { ok: true, already_processed: false, credited: true, subscription: "trial" }, error: null };
    });
    const from = vi.fn((table: string) => {
      calls.push(`from:${table}`);
      return { insert: vi.fn(async () => ({ error: null })) };
    });
    const ev = event({ type: "INITIAL_PURCHASE", period_type: "TRIAL" });
    const outcome = await applyRevenueCatEvent({ rpc, from } as never, ev, planRevenueCatEvent(ev, NOW));
    expect(outcome).toMatchObject({ status: "processed", detail: "trial_started", userId: USER });
    expect(calls).not.toContain("from:payments");
    expect(calls).toContain("rpc:start_store_trial");

    const missing = vi.fn(async () => ({ data: null, error: { code: "PGRST202", message: "Could not find the function" } }));
    const retry = await applyRevenueCatEvent({ rpc: missing, from } as never, ev, planRevenueCatEvent(ev, NOW));
    expect(retry).toEqual({ status: "retry", detail: "trial_function_missing" });
  });
});

describe("start_store_trial (PGlite)", () => {
  const db = new PGlite();
  const read = (path: string) => readFileSync(path, "utf8");
  const migration = (name: string) => read(`supabase/migrations/${name}.sql`);
  const PLUS = "aaaaaaaa-0000-4000-8000-000000000001";
  const SIGMA = "aaaaaaaa-0000-4000-8000-000000000003";
  const fresh = "11111111-1111-4111-8111-111111111111";
  const paid = "22222222-2222-4222-8222-222222222222";

  beforeAll(async () => {
    const initial = read("supabase/migrations/20250825120000_init.sql");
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
      CREATE TABLE payments(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid, beneficiary_user_id uuid,
        plan_id uuid, merchant_oid text UNIQUE, amount_try integer, status text DEFAULT 'pending',
        updated_at timestamptz DEFAULT now());
      CREATE TABLE payment_webhook_events(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), merchant_oid text,
        payload_hash text UNIQUE, status text, raw_payload jsonb DEFAULT '{}', processed_at timestamptz,
        created_at timestamptz DEFAULT now());
      CREATE TABLE notifications(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid, title text, body text);
      CREATE TABLE refunds(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), payment_id uuid, amount_try integer, reason text,
        created_at timestamptz DEFAULT now());
      CREATE TABLE parent_payment_requests(student_id uuid, status text, resolved_at timestamptz);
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
        ('${PLUS}', 'plus-aylik', 'Plus', 59900, 0, true, 'monthly', 'plus', 30, 600),
        ('${SIGMA}', 'sigma-aylik', 'Sigma', 199900, 0, true, 'monthly', 'sigma', 30, 2200);`);
    for (const user of [fresh, paid]) {
      await db.exec(`INSERT INTO profiles(id) VALUES ('${user}'); INSERT INTO auth.users(id) VALUES ('${user}');
        INSERT INTO credit_wallets(user_id, balance, free_allowance_remaining) VALUES ('${user}', 0, 0);`);
    }
    await db.exec(migration("20261203120000_merkezi_kredi_sistemi"));
    await db.exec(`INSERT INTO subscriptions(user_id, plan_id, status, current_period_end) VALUES
        ('${paid}', '${SIGMA}', 'active', now() + interval '20 days');`);
    await db.exec(migration("20261211140000_store_trial"));
  }, 120_000);
  afterAll(() => db.close());

  const start = async (user: string, order: string, days = STORE_TRIAL_DAYS) =>
    (
      await db.query<{ r: Record<string, unknown> }>(
        "SELECT start_store_trial($1, $2, $3, 'plus-aylik', now() + make_interval(days => $4), $5, $4) AS r",
        [user, order, `orig-${order}`, days, storeTrialCredits(days)],
      )
    ).rows[0]!.r;
  const wallet = async (user: string) =>
    (await db.query<{ period_credits: number; bonus_topup_credits: number }>("SELECT period_credits, bonus_topup_credits FROM credit_wallets WHERE user_id = $1", [user])).rows[0]!;
  const count = async (sql: string, params: unknown[]) => Number((await db.query<{ n: number }>(sql, params)).rows[0]!.n);

  it("deneme: abonelik deneme olarak açılır, 60 Paket Kredisi, ödeme satırı yok, bildirim var", async () => {
    expect(storeTrialCredits()).toBe(60);
    expect(await start(fresh, "RCtrial1")).toMatchObject({ ok: true, already_processed: false, credited: true, subscription: "trial" });
    expect((await wallet(fresh)).period_credits).toBe(60);
    expect(await count("SELECT count(*)::int AS n FROM payments WHERE user_id = $1", [fresh])).toBe(0);
    const sub = await db.query<{ same: boolean; status: string }>(
      "SELECT trial_until = current_period_end AS same, status FROM subscriptions WHERE user_id = $1",
      [fresh],
    );
    expect(sub.rows[0]).toEqual({ same: true, status: "active" });
    expect(await count("SELECT count(*)::int AS n FROM notifications WHERE user_id = $1", [fresh])).toBe(1);
  });

  it("aynı mağaza işlemi ikinci kez hiçbir şey yazmaz", async () => {
    expect(await start(fresh, "RCtrial1")).toEqual({ ok: true, already_processed: true });
    expect((await wallet(fresh)).period_credits).toBe(60);
    expect(await count("SELECT count(*)::int AS n FROM notifications WHERE user_id = $1", [fresh])).toBe(1);
    expect(await count("SELECT count(*)::int AS n FROM credit_ledger WHERE user_id = $1 AND idempotency_key LIKE 'store-trial:%'", [fresh])).toBe(1);
  });

  it("ikinci deneme (başka işlem) kredi yazmaz: deneme kredisi hesap başına bir kez", async () => {
    await db.query("UPDATE credit_wallets SET period_credits = 5 WHERE user_id = $1", [fresh]);
    expect(await start(fresh, "RCtrial2")).toMatchObject({ ok: true, credited: false });
    expect((await wallet(fresh)).period_credits).toBe(5);
  });

  it("ücretli dönemi süren hesapta dönem ezilmez ve deneme kredisi yazılmaz", async () => {
    expect(await start(paid, "RCtrialPaid")).toMatchObject({ ok: true, credited: false, subscription: "kept" });
    const sub = await db.query<{ plan_id: string; trial: string | null }>("SELECT plan_id, trial_until::text AS trial FROM subscriptions WHERE user_id = $1", [paid]);
    expect(sub.rows[0]).toEqual({ plan_id: SIGMA, trial: null });
  });

  it("denemeden ücretliye geçiş: ödeme satırı + 600 Paket Kredisi (60'ın üstüne değil, yenilenir)", async () => {
    await db.query("INSERT INTO payments(user_id, beneficiary_user_id, plan_id, merchant_oid, amount_try) VALUES ($1, $1, $2, 'RCrenew1', 59900)", [fresh, PLUS]);
    const result = (await db.query<{ r: Record<string, unknown> }>("SELECT finalize_paytr_payment('RCrenew1', 'h-renew-1', 'success', '{}'::jsonb) AS r")).rows[0]!.r;
    expect(result).toMatchObject({ result: "completed", period_credits: 600 });
    expect((await wallet(fresh)).period_credits).toBe(600);
    const sub = await db.query<{ same: boolean }>("SELECT trial_until = current_period_end AS same FROM subscriptions WHERE user_id = $1", [fresh]);
    expect(sub.rows[0]!.same).toBe(false);
  });

  it("geçersiz girdi hiçbir şey yazmaz; işlev yalnız service_role", async () => {
    const r = (await db.query<{ r: Record<string, unknown> }>("SELECT start_store_trial(NULL, '', NULL, '', NULL, 0, 0) AS r")).rows[0]!.r;
    expect(r).toEqual({ ok: false, reason: "invalid_request" });
    const grants = await db.query<{ role: string }>(
      "SELECT grantee AS role FROM information_schema.routine_privileges WHERE routine_name = 'start_store_trial' AND privilege_type = 'EXECUTE'",
    );
    const roles = grants.rows.map((row) => row.role);
    expect(roles).toContain("service_role");
    expect(roles).not.toContain("authenticated");
    expect(roles).not.toContain("anon");
  });
});

describe("'ücretsiz' yalnız sunulan denemede", () => {
  it("Google Play ücretsiz evresi ve App Store ücretsiz tanıtım fiyatı gün sayısına çevrilir; ücretli tanıtım deneme değil", () => {
    expect(trialDaysFromPhase({ unit: "DAY", value: 3 })).toBe(3);
    expect(trialDaysFromPhase({ unit: "WEEK", value: 1 })).toBe(7);
    expect(trialDaysFromPhase({ unit: "MONTH", value: 1 })).toBeNull();
    expect(trialDaysFromPhase(null)).toBeNull();
    expect(trialDaysFromIntro({ price: 0, periodUnit: "DAY", periodNumberOfUnits: 3, cycles: 1 })).toBe(3);
    expect(trialDaysFromIntro({ price: 9.99, periodUnit: "DAY", periodNumberOfUnits: 3, cycles: 1 })).toBeNull();
    expect(offersStoreTrial(3)).toBe(true);
    // Mağazadaki süre farklıysa söz verilmez.
    expect(offersStoreTrial(7)).toBe(false);
    expect(offersStoreTrial(null)).toBe(false);
  });

  it("metinler sabitlerden; fiyat ve iptal kuralı aynı satırda; geri sayım ve aciliyet yok", () => {
    expect(TRIAL_CTA).toBe("3 gün ücretsiz dene");
    expect(trialPriceLine(59900)).toBe("Sonra ₺599 / ay. Deneme bitmeden en az 24 saat önce mağazadan iptal edersen ücret alınmaz.");
    const stops = trialTimeline(new Date("2026-12-11T09:00:00+03:00"), 59900);
    expect(stops.map((stop) => [stop.label, stop.date])).toEqual([
      ["BAŞLANGIÇ", "11 Ara"],
      ["HATIRLATMA", "12 Ara – 13 Ara"],
      ["3. GÜN", "14 Ara"],
    ]);
    expect(stops[0]!.body).toContain("60 Paket Kredisi");
    expect(stops[2]!.body).toContain("₺599 / ay");
    const all = JSON.stringify(stops);
    expect(all).not.toMatch(/son \d+ (saat|dakika)|acele|kaçırma|sınırlı süre/i);
    expect(continueWithCreditsLabel(25)).toBe("25 Kredi ile devam et");
    expect(continueWithCreditsLabel(null)).toBe("Şimdi değil");
  });

  it("takvim, fiyat kartı, abonelik ve hatırlatma aynı 24 saatlik iptal koşulunu gösterir", () => {
    const endsAt = "2026-12-14T06:00:00.000Z";
    const end = trialTimeline(new Date("2026-12-11T06:00:00.000Z"), 59900).find((stop) => stop.key === "end");
    const rule = trialPriceCard(59900).body;
    expect(rule).toContain("en az 24 saat önce");
    for (const text of [end?.body, trialPriceLine(59900), trialEndNotice(endsAt).body]) {
      expect(text).toContain(rule);
      expect(text).not.toMatch(/o güne kadar|bugün mağaza/i);
    }
  });

  it("teklif kapısı: kurucu ve planı olan hesap yok; yeni hesap ve deneme almamış hesap kendiliğinden; yalnız ana sekmeler", () => {
    const now = new Date("2026-12-11T09:00:00Z");
    const base = { now, premium: false, founder: false, hadStoreTrial: false };
    expect(trialOfferAccountState({ ...base, createdAt: "2026-12-10T09:00:00Z" })).toEqual({ offer: true, auto: true });
    expect(trialOfferAccountState({ ...base, createdAt: "2026-11-01T09:00:00Z" })).toEqual({ offer: true, auto: false });
    expect(trialOfferAccountState({ ...base, createdAt: "2026-12-10T09:00:00Z", hadStoreTrial: true })).toEqual({ offer: true, auto: false });
    expect(trialOfferAccountState({ ...base, createdAt: "2026-12-10T09:00:00Z", premium: true })).toEqual({ offer: false, auto: false });
    expect(trialOfferAccountState({ ...base, createdAt: "2026-12-10T09:00:00Z", founder: true })).toEqual({ offer: false, auto: false });
    expect(trialOfferPathAllowed("/ogretmen")).toBe(true);
    expect(trialOfferPathAllowed("/deneme-sinavlari/")).toBe(true);
    expect(trialOfferPathAllowed("/deneme-sinavlari/abc/dugum/def")).toBe(false);
    expect(trialOfferPathAllowed("/pay")).toBe(false);
  });
});

describe("hatırlatma, bitiş ve kokpit", () => {
  it("her gündüz turunda deneme hatırlatması koşar (önce)", () => {
    expect(jobsForSlot({ hour: 10, minute: 0, weekday: 3 })[0]).toEqual({ kind: "trial_end" });
    expect(jobsForSlot({ hour: 18, minute: 30, weekday: 3 })[0]).toEqual({ kind: "trial_end" });
    expect(jobsForSlot({ hour: 23, minute: 0, weekday: 3 })).toEqual([]);
    expect(jobsForSlot({ hour: 7, minute: 30, weekday: 3 })).toEqual([]);
  });

  it("1.440 farklı bitiş dakikasının her birinde sessiz saatler dışında 24 saatten erken bir tur vardır", () => {
    const { from, to } = TRIAL_END_WINDOW_HOURS;
    expect({ from, to }).toEqual({ from: 18, to: 37 });
    const minute = 60_000;
    const midnight = Date.parse("2026-12-15T00:00:00+03:00");
    const slots: ReturnType<typeof trialReminderWindow>[] = [];
    for (let offset = -48 * 60; offset < 24 * 60; offset += 30) {
      const clock = istanbulClock(new Date(midnight + offset * minute));
      if (jobsForSlot(clock).some((job) => job.kind === "trial_end")) {
        expect(clock.hour).toBeGreaterThanOrEqual(8);
        expect(clock.hour).toBeLessThan(22);
        const window = trialReminderWindow(new Date(midnight + offset * minute));
        expect(window.ascending).toBe(clock.minute === 30);
        slots.push(window);
      }
    }
    for (let end = 0; end < 1440; end++) {
      const endsAt = midnight + end * minute;
      const first = slots.find((slot) => endsAt >= slot.from && endsAt <= slot.to);
      const firstRun = first ? first.to - to * 60 * minute : endsAt;
      expect((endsAt - firstRun) / minute, `Bitiş dakikası ${end}`).toBeGreaterThan(24 * 60);
    }
    // Önceden gönderilen ve geciken bildirimler için aynı kayıt kullanılmalı.
    expect(dedupeKeys.trialEnd("sub-1")).toBe("trial_end_24h:sub-1");
  });

  it("hatırlatma yalnız aynı anda biten deneme aboneliğine; kodla açılan denemeyle karışmaz", () => {
    const trial = { order_id: "RC1", user_id: USER, ends_at: "2026-12-14T06:00:00.000Z" };
    const subs = [
      { id: "s-other", user_id: USER, current_period_end: "2026-12-20T06:00:00.000Z", trial_until: "2026-12-20T06:00:00.000Z" },
      { id: "s-trial", user_id: USER, current_period_end: "2026-12-14T06:00:00.000Z", trial_until: "2026-12-14T06:00:00.000Z" },
    ];
    expect(trialSubscriptionFor(trial, subs)?.id).toBe("s-trial");
    expect(trialSubscriptionFor(trial, [{ ...subs[1]!, trial_until: null }])).toBeNull();
    const notice = trialEndNotice("2026-12-14T06:00:00.000Z");
    expect(notice.title).toBe("Plus denemen bitiyor");
    expect(notice.body).toMatch(/14 Aralık 2026.*09:00 .*Türkiye saati/);
    expect(notice.body).not.toMatch(/yarın|bugün|₺/i);
    expect(notice.body).toContain("en az 24 saat önce mağazadan iptal edersen ücret alınmaz");
  });

  it("yenileme turu mağaza denemesine 'ücretsize dönersin' demez; iptal edilende 'ücret alınmadı'", () => {
    const subs = [{ id: "s1", user_id: USER, current_period_end: "2026-12-14T06:00:00.000Z", trial_until: "2026-12-14T06:00:00.000Z" }];
    const marks = matchStoreTrials(subs, [{ user_id: USER, ends_at: "2026-12-14T06:00:00.000Z", cancelled_at: "2026-12-12T10:00:00Z", converted_at: null }]);
    expect(marks.get("s1")).toEqual({ cancelled: true, converted: false });
    expect(matchStoreTrials(subs, []).size).toBe(0);
    expect(storeTrialEndedNotice(true).body).toContain("ücret alınmadı");
    expect(storeTrialEndedNotice(false).body).not.toMatch(/ücret alınmadı|ücretsize dön/);
  });

  it("kokpit: başlatan, ücretliye geçen, iptal eden pencere başına", () => {
    const windows = cockpitWindows(new Date("2026-12-11T09:00:00Z"));
    const counts = storeTrialCounts(
      [
        { started_at: "2026-12-11T08:00:00Z", converted_at: null, cancelled_at: null },
        { started_at: "2026-12-05T08:00:00Z", converted_at: "2026-12-08T08:00:00Z", cancelled_at: null },
        { started_at: "2026-11-20T08:00:00Z", converted_at: null, cancelled_at: "2026-11-21T08:00:00Z" },
      ],
      windows,
    );
    expect(counts.started).toEqual({ today: 1, week: 2, month: 3 });
    expect(counts.converted).toEqual({ today: 0, week: 1, month: 1 });
    expect(counts.cancelled).toEqual({ today: 0, week: 0, month: 1 });
  });

  it("e-posta hizmet bildirimi: iptal yolu ve gerçek bitiş saati; çıkış bağlantısı yok", () => {
    const mail = renderStoreTrialEnding({ firstName: "Elif", endsAt: "2026-12-14T06:00:00.000Z", origin: "https://cortexplus.app" });
    expect(mail.subject).toBe("Plus denemen bitiyor");
    expect(mail.text).toMatch(/14 Aralık 2026.*09:00 .*Türkiye saati/);
    expect(mail.html).not.toMatch(/yarın|bugün|₺/i);
    expect(mail.text).toContain("abonelik ayarlarından");
    expect(mail.text).toContain("en az 24 saat önce");
    expect(mail.html).not.toMatch(/bildirim-tercihleri/);
  });
});

describe("hukuki metin: tek yeni sürüm", () => {
  it("Kullanım Koşulları denemeyi ve hediye görüşmeyi anlatır; sürüm 2026-12-11 ya da sonrası ve değişiklik notu", () => {
    const store = TERMS_SECTIONS.find((section) => section.heading === "Mobil uygulamada mağaza aboneliği");
    const text = (store?.body ?? []).join(" ");
    expect(text).toContain(`${STORE_TRIAL_DAYS} gün ücretsiz denemeyle`);
    expect(text).toContain(`${storeTrialCredits()} Paket Kredisi`);
    expect(text).toContain("en az 24 saat önce");
    expect(text).toMatch(/ilk 2 dakikası, e-postası doğrulanmış hesaba bir kez hediyedir/);
    // G7 (17 Aralık 2026) metni yeniden güncelledi; deneme ve hediye cümleleri yerinde.
    expect(LEGAL_VERSIONS.kullanim_kosullari >= "2026-12-11").toBe(true);
    expect(LEGAL_CHANGE_NOTES.kullanim_kosullari).toMatch(/ücretsiz deneme/);
    // Web satışı için "otomatik olarak yenilenmez" aynen.
    expect(JSON.stringify(TERMS_SECTIONS)).toContain("Web sitesinden alınan abonelikler otomatik olarak yenilenmez");
  });
});
