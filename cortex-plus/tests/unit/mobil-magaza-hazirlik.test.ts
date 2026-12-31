/*
  Mobil mağaza hazırlığı (4 Aralık 2026): RevenueCat bildirimi (tek cüzdan), mağaza satın alma anahtarı, /api/mobile/config,
  evrensel bağlantılar, yerel dosyalar, davet kodunun kayda taşınması, kırpma, geri tuşu, uygulamada Apple ve Google
  ile giriş dönüşü.
*/
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  parseRevenueCatBody,
  planRevenueCatEvent,
  revenueCatAuthorized,
  storeOrderId,
  storePayloadHash,
  storeProductFor,
  storeUserId,
  type RevenueCatEvent,
} from "@/lib/billing/revenuecat-webhook";
import { applyRevenueCatEvent, storedEventPayload } from "@/lib/billing/revenuecat-apply";
import { storeBillingFor, storeBillingSwitchOn } from "@/lib/billing/store-billing-config";
import { buildMobileConfig, MAINTENANCE_DEFAULT_MESSAGE } from "@/lib/platform/mobile-config";
import { ANDROID_APP_LINK_PREFIXES, appleAppSiteAssociation, appleTeamId, WEB_ONLY_LINK_PATTERNS } from "@/lib/platform/universal-links";
import { nativeGuestHomeSearch, NATIVE_MARKETING_PAGES } from "@/lib/platform/native-payment-policy";
import { BACK_EXIT_WINDOW_MS, decideBack } from "@/lib/platform/native-back";
import { CROP_MIN, clampRect, cropPixels, isWholeImage, moveRect, resizeRect } from "@/lib/learning/photo-crop";
import { nativeAuthCallbackPath, nativeAuthRedirectTo } from "@/lib/platform/native-auth";
import { matchesStoreProduct } from "@/lib/platform/native-purchases";
import { pullRefreshAllowed } from "@/components/native/native-pull-refresh";

const ROOT = process.cwd();
const read = (path: string) => readFileSync(join(ROOT, path), "utf8").replace(/\r\n/g, "\n");
const USER = "6f1c2d3e-4a5b-4c6d-8e9f-0a1b2c3d4e5f";

function event(over: Partial<RevenueCatEvent> & { type: string }): RevenueCatEvent {
  return {
    id: "evt-1",
    app_user_id: USER,
    original_app_user_id: USER,
    aliases: [],
    product_id: "plus_monthly",
    transaction_id: "2000000123456789",
    original_transaction_id: "2000000123456789",
    expiration_at_ms: null,
    environment: "PRODUCTION",
    store: "APP_STORE",
    cancel_reason: null,
    period_type: "NORMAL",
    is_trial_conversion: false,
    ...over,
  };
}

describe("RevenueCat bildirimi: kimlik ve gövde", () => {
  it("Authorization başlığı sırla birebir (Bearer önekiyle de); eksik ya da yanlışsa red", () => {
    expect(revenueCatAuthorized("gizli-anahtar", "gizli-anahtar")).toBe(true);
    expect(revenueCatAuthorized("Bearer gizli-anahtar", "gizli-anahtar")).toBe(true);
    expect(revenueCatAuthorized("gizli-anahtaR", "gizli-anahtar")).toBe(false);
    expect(revenueCatAuthorized("", "gizli-anahtar")).toBe(false);
    expect(revenueCatAuthorized("gizli-anahtar", "")).toBe(false);
    expect(revenueCatAuthorized(null, undefined)).toBe(false);
  });

  it("gövde: olay kimliği ve türü zorunlu; alanlar temizlenir", () => {
    expect(parseRevenueCatBody(null)).toBeNull();
    expect(parseRevenueCatBody({ event: { type: "TEST" } })).toBeNull();
    const parsed = parseRevenueCatBody({
      api_version: "1.0",
      event: { id: "abc", type: "initial_purchase", app_user_id: USER, product_id: "plus_monthly", aliases: [USER, 3], expiration_at_ms: 5 },
    });
    expect(parsed).toMatchObject({ id: "abc", type: "INITIAL_PURCHASE", app_user_id: USER, aliases: [USER], expiration_at_ms: 5 });
  });

  it("kullanıcı Supabase kimliğinden; anonim RevenueCat kimliği hesaba bağlanmaz", () => {
    expect(storeUserId(event({ type: "INITIAL_PURCHASE" }))).toBe(USER);
    expect(storeUserId(event({ type: "INITIAL_PURCHASE", app_user_id: "$RCAnonymousID:abc", original_app_user_id: null, aliases: [USER] }))).toBe(USER);
    expect(storeUserId(event({ type: "INITIAL_PURCHASE", app_user_id: "$RCAnonymousID:abc", original_app_user_id: null }))).toBeNull();
  });

  it("ürün kimlikleri #767 ile aynı; Google'ın temel plan eki atılır", () => {
    expect(storeProductFor("sinav_haftasi")).toEqual({ slug: "plus-haftalik", kind: "subscription" });
    expect(storeProductFor("plus_monthly:aylik")).toEqual({ slug: "plus-aylik", kind: "subscription" });
    expect(storeProductFor("sigma_monthly")).toEqual({ slug: "sigma-aylik", kind: "subscription" });
    expect(storeProductFor("ek_kredi_200")).toEqual({ slug: "ek-kredi-200", kind: "consumable" });
    expect(storeProductFor("ek_kredi_600")).toEqual({ slug: "ek-kredi-600", kind: "consumable" });
    expect(storeProductFor("baska_urun")).toBeNull();
  });

  it("sipariş numarası RC + işlemin harf ve rakamları; PayTR siparişiyle karışmaz", () => {
    expect(storeOrderId("2000000123456789")).toBe("RC2000000123456789");
    expect(storeOrderId("GPA.3312-4455-6677-88990")).toBe("RCGPA3312445566778899" + "0");
    expect(storeOrderId("")).toBeNull();
    expect(storePayloadHash("evt-1")).toMatch(/^[0-9a-f]{64}$/);
    expect(storePayloadHash("evt-1")).toBe(storePayloadHash("evt-1"));
  });
});

describe("RevenueCat bildirimi: olay → iş", () => {
  it("satın alma: abonelik ve Ek Kredi; yenileme de satın alma", () => {
    expect(planRevenueCatEvent(event({ type: "INITIAL_PURCHASE" }))).toEqual({
      kind: "purchase", userId: USER, slug: "plus-aylik", productKind: "subscription", orderId: "RC2000000123456789",
    });
    expect(planRevenueCatEvent(event({ type: "RENEWAL", transaction_id: "2000000999" }))).toMatchObject({ kind: "purchase", orderId: "RC2000000999" });
    expect(planRevenueCatEvent(event({ type: "NON_RENEWING_PURCHASE", product_id: "ek_kredi_600" }))).toMatchObject({
      kind: "purchase", slug: "ek-kredi-600", productKind: "consumable",
    });
  });

  it("iade: mağazanın iadesi (CUSTOMER_SUPPORT) ya da REFUND; öğrencinin iptali iade değil", () => {
    expect(planRevenueCatEvent(event({ type: "CANCELLATION", cancel_reason: "CUSTOMER_SUPPORT" }))).toEqual({
      kind: "refund", userId: USER, orderId: "RC2000000123456789",
    });
    expect(planRevenueCatEvent(event({ type: "REFUND", product_id: "ek_kredi_200" }))).toMatchObject({ kind: "refund" });
    expect(planRevenueCatEvent(event({ type: "CANCELLATION", cancel_reason: "UNSUBSCRIBE" }))).toEqual({
      kind: "cancel", userId: USER, slug: "plus-aylik",
    });
    expect(planRevenueCatEvent(event({ type: "UNCANCELLATION" }))).toMatchObject({ kind: "uncancel" });
  });

  it("bitiş anı geçmişteyse o an, gelecekteyse şimdi; ödeme sorunu yalnız kayda geçer", () => {
    const now = Date.UTC(2026, 11, 4);
    expect(planRevenueCatEvent(event({ type: "EXPIRATION", expiration_at_ms: now - 1000 }), now)).toEqual({
      kind: "expire", userId: USER, slug: "plus-aylik", expiresAt: new Date(now - 1000).toISOString(),
    });
    expect(planRevenueCatEvent(event({ type: "EXPIRATION", expiration_at_ms: now + 1000 }), now)).toMatchObject({ expiresAt: new Date(now).toISOString() });
    expect(planRevenueCatEvent(event({ type: "BILLING_ISSUE" }))).toMatchObject({ kind: "billing_issue" });
  });

  it("deneme, bilinmeyen ürün, anonim kullanıcı ve tanınmayan tür yok sayılır", () => {
    expect(planRevenueCatEvent(event({ type: "TEST" }))).toEqual({ kind: "ignore", reason: "test" });
    expect(planRevenueCatEvent(event({ type: "INITIAL_PURCHASE", product_id: "x" }))).toEqual({ kind: "ignore", reason: "unknown_product" });
    expect(planRevenueCatEvent(event({ type: "INITIAL_PURCHASE", app_user_id: "$RCAnonymousID:a", original_app_user_id: null }))).toEqual({
      kind: "ignore", reason: "anonymous_user",
    });
    expect(planRevenueCatEvent(event({ type: "TRANSFER" }))).toEqual({ kind: "ignore", reason: "unhandled_type" });
    expect(planRevenueCatEvent(event({ type: "CANCELLATION", product_id: "ek_kredi_200" }))).toEqual({ kind: "ignore", reason: "not_subscription" });
  });
});

type Call = { table?: string; op: string; args: unknown[] };

/** Supabase istemcisinin bu modülün kullandığı kadarı; her çağrı kayda geçer. */
function fakeService(options: {
  plan?: { id: string; price_try: number } | null;
  planError?: boolean;
  reserveError?: { code?: string } | null;
  finalize?: { data?: unknown; error?: unknown };
  payment?: { id: string; user_id: string; amount_try: number } | null;
  refund?: { data?: unknown; error?: unknown };
  updateError?: boolean;
}) {
  const calls: Call[] = [];
  const periodEnd = "2026-12-31T12:00:00Z";
  const sale = event({ type: "INITIAL_PURCHASE" });
  const order = storeOrderId(sale.transaction_id);
  const service = {
    from(table: string) {
      const chain = {
        select: (...args: unknown[]) => (calls.push({ table, op: "select", args }), chain),
        eq: (...args: unknown[]) => (calls.push({ table, op: "eq", args }), chain),
        gt: (...args: unknown[]) => (calls.push({ table, op: "gt", args }), chain),
        order: () => chain,
        limit: () => chain,
        maybeSingle: async () => {
          if (table === "plans") return options.planError ? { data: null, error: { message: "x" } } : { data: options.plan ?? null, error: null };
          if (table === "payments") return { data: options.payment
            ? { ...options.payment, beneficiary_user_id: options.payment.user_id, status: "paid", plan_id: options.plan?.id } : null, error: null };
          if (table === "payment_webhook_events") return { data: {
            raw_payload: storedEventPayload(sale), processed_at: "2026-12-01T12:00:00Z", payload_hash: storePayloadHash(sale.id),
          }, error: null };
          if (table === "subscriptions") return { data: {
            id: "sub-1", current_period_end: periodEnd, updated_at: "2026-12-01T12:00:00Z",
          }, error: null };
          if (table === "credit_ledger") return { data: {
            idempotency_key: `paytr:${order}`, amount: 600,
            metadata: { merchant_oid: order, plan: "plus-aylik", beneficiary: USER, payment_id: options.payment?.id, expires_at: periodEnd },
          }, error: null };
          return { data: null, error: null };
        },
        update: (...args: unknown[]) => {
          calls.push({ table, op: "update", args });
          const tail = {
            select: () => tail,
            maybeSingle: async () => ({ data: { id: "sub-1" }, error: options.updateError ? { message: "x" } : null }),
            eq: (...eqArgs: unknown[]) => (calls.push({ table, op: "eq", args: eqArgs }), tail),
            gt: (...gtArgs: unknown[]) => (calls.push({ table, op: "gt", args: gtArgs }), tail),
            then: (resolve: (value: { error: unknown }) => void) => resolve({ error: options.updateError ? { message: "x" } : null }),
          };
          return tail;
        },
        insert: async (...args: unknown[]) => {
          calls.push({ table, op: "insert", args });
          return { error: null };
        },
      };
      return chain;
    },
    async rpc(name: string, args: unknown) {
      calls.push({ op: `rpc:${name}`, args: [args] });
      if (name === "reserve_store_purchase") return {
        data: { result: "reserved", id: "pay-1" }, error: options.reserveError ?? null,
      };
      if (name === "finalize_paytr_payment") return {
        data: options.finalize?.data ?? { result: "completed", payment_id: "pay-1", payer_id: USER, beneficiary_id: USER },
        error: options.finalize?.error ?? null,
      };
      if (name === "apply_payment_refund" && (args as { p_source?: string }).p_source === "schema_probe") {
        return { data: { ok: false, error: "missing_args", period_guard: true }, error: null };
      }
      if (name === "apply_payment_refund") return { data: options.refund?.data ?? { ok: true }, error: options.refund?.error ?? null };
      return { data: null, error: null };
    },
  };
  return { service: service as never, calls };
}

describe("RevenueCat bildirimi: tek cüzdan (PayTR ile aynı SQL yolu)", () => {
  beforeEach(() => vi.stubEnv("VERCEL_ENV", "production"));
  afterEach(() => vi.unstubAllEnvs());
  it("satın alma: ödeme satırı sipariş numarasıyla bir kez, sonra finalize_paytr_payment (kredi ve plan SQL'de)", async () => {
    const { service, calls } = fakeService({ plan: { id: "plan-1", price_try: 59900 } });
    const evt = event({ type: "INITIAL_PURCHASE" });
    const outcome = await applyRevenueCatEvent(service, evt, planRevenueCatEvent(evt));
    expect(outcome).toEqual({ status: "processed", detail: "completed", userId: USER });
    const reservation = calls.filter(call => call.op === "rpc:reserve_store_purchase");
    expect(reservation).toHaveLength(1);
    expect(reservation[0]?.args[0]).toEqual({
      p_user_id: USER, p_plan_id: "plan-1", p_merchant_oid: "RC2000000123456789",
      p_payload_hash: storePayloadHash("evt-1"), p_raw_payload: storedEventPayload(evt),
    });
    const finalize = calls.find((call) => call.op === "rpc:finalize_paytr_payment");
    expect(finalize?.args[0]).toMatchObject({ p_merchant_oid: "RC2000000123456789", p_payload_hash: storePayloadHash("evt-1"), p_status: "success" });
    // Saklanan kopyada kişisel alan yok.
    expect(JSON.stringify(finalize?.args[0])).not.toContain(USER);
  });

  it.each(["23505", "PGRST202"])("fiş çakışması veya eksik göçte teslim yapılmaz (%s)", async code => {
    const { service, calls } = fakeService({ plan: { id: "plan-1", price_try: 59900 }, reserveError: { code } });
    const evt = event({ type: "INITIAL_PURCHASE" });
    const outcome = await applyRevenueCatEvent(service, evt, planRevenueCatEvent(evt));
    expect(outcome.status).toBe(code === "23505" ? "ignored" : "retry");
    expect(calls.some(c => c.op === "rpc:finalize_paytr_payment")).toBe(false);
    expect(calls.some(c => c.table === "audit_logs" && c.op === "insert")).toBe(code === "23505");
  });

  it("aynı bildirim ikinci kez: SQL 'zaten işlendi' der, ikinci kredi yok", async () => {
    const { service } = fakeService({
      plan: { id: "plan-1", price_try: 59900 }, payment: { id: "pay-1", user_id: USER, amount_try: 59900 },
      finalize: { data: { result: "already_processed" } },
    });
    const evt = event({ type: "INITIAL_PURCHASE" });
    expect(await applyRevenueCatEvent(service, evt, planRevenueCatEvent(evt))).toMatchObject({ status: "processed", detail: "already_processed" });
  });

  it("bilinmeyen kullanıcı yok sayılır (yeniden denenmez); veritabanı hatası yeniden denenir", async () => {
    const evt = event({ type: "INITIAL_PURCHASE" });
    const unknown = fakeService({ plan: { id: "p", price_try: 1 }, reserveError: { code: "23503" } });
    expect(await applyRevenueCatEvent(unknown.service, evt, planRevenueCatEvent(evt))).toEqual({ status: "ignored", detail: "unknown_user" });
    const down = fakeService({ plan: { id: "p", price_try: 1 }, reserveError: { code: "57P01" } });
    expect((await applyRevenueCatEvent(down.service, evt, planRevenueCatEvent(evt))).status).toBe("retry");
    const finalizeDown = fakeService({ plan: { id: "p", price_try: 1 }, finalize: { error: { message: "x" } } });
    expect((await applyRevenueCatEvent(finalizeDown.service, evt, planRevenueCatEvent(evt))).status).toBe("retry");
    const planDown = fakeService({ planError: true });
    expect((await applyRevenueCatEvent(planDown.service, evt, planRevenueCatEvent(evt))).status).toBe("retry");
  });

  it("iade: apply_payment_refund aynı ödeme satırından, tam tutarla; başka hesabın ödemesine dokunmaz", async () => {
    const evt = event({ type: "CANCELLATION", cancel_reason: "CUSTOMER_SUPPORT" });
    const ok = fakeService({
      plan: { id: "plan-1", price_try: 59900 }, payment: { id: "pay-1", user_id: USER, amount_try: 59900 },
    });
    expect(await applyRevenueCatEvent(ok.service, evt, planRevenueCatEvent(evt))).toMatchObject({ status: "processed", detail: "refunded" });
    const refundCalls = ok.calls.filter(call => call.op === "rpc:apply_payment_refund");
    expect(refundCalls).toHaveLength(2);
    expect(refundCalls[0]?.args[0]).toMatchObject({ p_source: "schema_probe", p_payment_id: null });
    expect(refundCalls[1]?.args[0]).toEqual({
      p_payment_id: "pay-1", p_refund_kurus: 59900, p_provider_ref: "rc:evt-1", p_source: "revenuecat", p_actor_id: null,
      p_note: "Mağaza iadesi (App Store / Google Play)",
    });
    const other = fakeService({ payment: { id: "pay-1", user_id: "baska", amount_try: 59900 } });
    expect(await applyRevenueCatEvent(other.service, evt, planRevenueCatEvent(evt))).toEqual({ status: "ignored", detail: "user_mismatch" });
    const missing = fakeService({ payment: null });
    expect(await applyRevenueCatEvent(missing.service, evt, planRevenueCatEvent(evt))).toEqual({ status: "ignored", detail: "payment_missing" });
  });

  it("öğrenci yenilemeyi kapatınca dönem sonunda biter işareti; geri açınca kalkar", async () => {
    const evt = event({ type: "CANCELLATION", cancel_reason: "UNSUBSCRIBE" });
    const { service, calls } = fakeService({
      plan: { id: "plan-1", price_try: 59900 }, payment: { id: "pay-1", user_id: USER, amount_try: 59900 },
    });
    expect(await applyRevenueCatEvent(service, evt, planRevenueCatEvent(evt))).toMatchObject({ status: "processed", detail: "cancel" });
    const update = calls.find((call) => call.op === "update" && call.table === "subscriptions");
    expect(update?.args[0]).toMatchObject({ cancel_at_period_end: true });
  });
});

describe("webhook ucu", () => {
  const previous = { ...process.env };
  afterEach(() => {
    process.env = { ...previous };
    vi.resetModules();
    vi.doUnmock("@/lib/supabase/server");
  });

  async function post(body: unknown, auth: string | null) {
    const { POST } = await import("@/app/api/webhooks/revenuecat/route");
    const headers: Record<string, string> = { "content-type": "application/json" };
    if (auth) headers.authorization = auth;
    return POST(new Request("https://cortexplus.app/api/webhooks/revenuecat", { method: "POST", headers, body: JSON.stringify(body) }));
  }

  it("sır tanımlı değilse uç kapalı (503); yanlış başlık 401", async () => {
    delete process.env.REVENUECAT_WEBHOOK_SECRET;
    expect((await post({ event: { id: "a", type: "TEST" } }, "x")).status).toBe(503);
    process.env.REVENUECAT_WEBHOOK_SECRET = "sir";
    expect((await post({ event: { id: "a", type: "TEST" } }, "yanlis")).status).toBe(401);
  });

  it("doğru başlıkla deneme olayı 200; geçersiz gövde 400", async () => {
    process.env.REVENUECAT_WEBHOOK_SECRET = "sir";
    vi.doMock("@/lib/supabase/server", () => ({ createServiceClient: () => fakeService({}).service }));
    const ok = await post({ event: { id: "a", type: "TEST" } }, "sir");
    expect(ok.status).toBe(200);
    expect(await ok.json()).toMatchObject({ ok: true, status: "ignored", detail: "test" });
    expect((await post({ nope: true }, "sir")).status).toBe(400);
  });

  it("geçici veritabanı hatası 500 (RevenueCat yeniden gönderir)", async () => {
    process.env.REVENUECAT_WEBHOOK_SECRET = "sir";
    vi.doMock("@/lib/supabase/server", () => ({ createServiceClient: () => fakeService({ planError: true }).service }));
    vi.stubEnv("VERCEL_ENV", "production");
    const response = await post({ event: { id: "b", environment: "PRODUCTION", store: "APP_STORE", type: "INITIAL_PURCHASE", app_user_id: USER, product_id: "plus_monthly", transaction_id: "1" } }, "Bearer sir");
    expect(response.status).toBe(500);
  });
});

describe("satın alma anahtarı ve /api/mobile/config", () => {
  it("satın alma ancak anahtar + webhook sırrı + platform anahtarı birlikteyken açık", () => {
    expect(storeBillingFor("ios", {})).toEqual({ live: false, apiKey: null });
    expect(storeBillingSwitchOn({ MOBILE_STORE_BILLING: "on" })).toBe(false);
    const env = { MOBILE_STORE_BILLING: "on", REVENUECAT_WEBHOOK_SECRET: "s", REVENUECAT_IOS_API_KEY: "appl_x" };
    expect(storeBillingFor("ios", env)).toEqual({ live: true, apiKey: "appl_x" });
    expect(storeBillingFor("android", env)).toEqual({ live: false, apiKey: null });
  });

  it("ayar cevabı: sürüm, satın alma, bakım ve giriş anahtarı", () => {
    const base = buildMobileConfig("android", "1.0", {});
    expect(base).toMatchObject({
      platform: "android",
      status: "ok",
      minSupportedVersion: "1.0",
      latestVersion: "1.0",
      storeBillingLive: false,
      revenueCatApiKey: null,
      maintenanceMode: { active: false, message: null },
      nativeOAuth: false,
    });
    expect(base.storeUrl).toContain("app.cortexplus.mobile");
    const maint = buildMobileConfig("ios", "0.9", { MOBILE_MAINTENANCE_MODE: "on", MOBILE_NATIVE_OAUTH: "on", MOBILE_MIN_VERSION_IOS: "1.0" });
    expect(maint.maintenanceMode).toEqual({ active: true, message: MAINTENANCE_DEFAULT_MESSAGE });
    expect(maint.nativeOAuth).toBe(true);
    expect(maint.status).toBe("update_required");
  });

  it("uç: platform yoksa ve tarayıcı uygulama değilse 400", async () => {
    const { GET } = await import("@/app/api/mobile/config/route");
    expect((await GET(new Request("https://cortexplus.app/api/mobile/config"))).status).toBe(400);
    const ok = await GET(new Request("https://cortexplus.app/api/mobile/config?platform=ios&version=1.0"));
    expect(ok.status).toBe(200);
    expect(await ok.json()).toMatchObject({ platform: "ios", storeBillingLive: false });
  });
});

describe("evrensel bağlantılar ve yerel dosyalar", () => {
  beforeEach(() => vi.resetModules());

  it("Apple dosyası: Team ID yoksa yok; varsa ödeme ve tanıtım sayfaları dışarıda, kök ve davet içeride", () => {
    expect(appleTeamId({})).toBeNull();
    expect(appleTeamId({ APPLE_TEAM_ID: "abcde12345" })).toBe("ABCDE12345");
    expect(appleTeamId({ APPLE_TEAM_ID: "kisa" })).toBeNull();
    const aasa = appleAppSiteAssociation("ABCDE12345");
    const detail = aasa.applinks.details[0];
    expect(detail.appIDs).toEqual(["ABCDE12345.app.cortexplus.mobile"]);
    expect(aasa.webcredentials.apps).toEqual(["ABCDE12345.app.cortexplus.mobile"]);
    const excluded = detail.components.filter((item) => item.exclude).map((item) => item["/"]);
    expect(excluded).toEqual(expect.arrayContaining(["/odeme/*", "/veli-odeme/*", "/pay", "/api/*", "/auth/callback", "/admin/*"]));
    // İlk eşleşen kazanır: dışarıda bırakılanlar dahil edilenlerden önce.
    const firstInclude = detail.components.findIndex((item) => !item.exclude);
    expect(firstInclude).toBe(WEB_ONLY_LINK_PATTERNS.length);
    expect(detail.components.map((item) => item["/"])).toEqual(expect.arrayContaining(["/", "/davet/*", "/kayit*"]));
  });

  it("Apple ucu Team ID yokken 404; assetlinks varsayılan paket app.cortexplus.mobile", async () => {
    const previous = { ...process.env };
    delete process.env.APPLE_TEAM_ID;
    const { GET } = await import("@/app/api/apple-app-site-association/route");
    expect(GET().status).toBe(404);
    process.env.APPLE_TEAM_ID = "ABCDE12345";
    const ok = GET();
    expect(ok.status).toBe(200);
    expect(ok.headers.get("Content-Type")).toBe("application/json");
    delete process.env.ANDROID_PACKAGE_NAME;
    process.env.ANDROID_CERT_FINGERPRINTS = "aa:bb";
    vi.resetModules();
    const links = await import("@/app/api/assetlinks/route");
    const body = await links.GET().json();
    expect(body[0].target.package_name).toBe("app.cortexplus.mobile");
    process.env = previous;
  });

  it("next.config iki dosyayı da yönlendirir", () => {
    const config = read("next.config.ts");
    expect(config).toContain('source: "/.well-known/apple-app-site-association"');
    expect(config).toContain('destination: "/api/apple-app-site-association"');
  });

  it("Android: dikey kilit, doğrulanmış uygulama bağlantıları (liste kodla aynı), giriş dönüş şeması", () => {
    const manifest = read("android/app/src/main/AndroidManifest.xml");
    expect(manifest).toContain('android:screenOrientation="portrait"');
    expect(manifest).toContain('<intent-filter android:autoVerify="true">');
    expect(manifest).toContain('<data android:host="cortexplus.app" />');
    expect(manifest).toContain('<data android:path="/" />');
    const prefixes = [...manifest.matchAll(/android:pathPrefix="([^"]+)"/g)].map((match) => match[1]);
    expect(prefixes).toEqual([...ANDROID_APP_LINK_PREFIXES]);
    expect(manifest).toContain('<data android:scheme="app.cortexplus.mobile" />');
    // Ödeme sayfaları uygulamada açılmaz.
    expect(prefixes.some((prefix) => prefix.startsWith("/odeme") || prefix.startsWith("/pay") || prefix.startsWith("/veli"))).toBe(false);
  });

  it("iOS: evrensel bağlantı ve şifre otomatik doldurma yetkisi, uygulama şeması", () => {
    const entitlements = read("ios/App/App/App.entitlements");
    expect(entitlements).toContain("<string>applinks:cortexplus.app</string>");
    expect(entitlements).toContain("<string>webcredentials:cortexplus.app</string>");
    const plist = read("ios/App/App/Info.plist");
    expect(plist).toMatch(/<key>CFBundleURLSchemes<\/key>\s*<array>\s*<string>app\.cortexplus\.mobile<\/string>/);
    // 10 Aralık 2026 (L-1): 1.0 sürümü yalnız iPhone; iPad yönleri ve iPad çoklu görev kuralı kalktı.
    expect(plist).not.toContain("UISupportedInterfaceOrientations~ipad");
  });

  it("RevenueCat eklentisi iki projede de bağlı; reklam ya da takip SDK'sı yok", () => {
    expect(read("package.json")).toContain('"@revenuecat/purchases-capacitor": "15.1.0"');
    expect(read("android/capacitor.settings.gradle")).toContain(":revenuecat-purchases-capacitor");
    expect(read("ios/App/CapApp-SPM/Package.swift")).toContain("RevenuecatPurchasesCapacitor");
    const pkg = read("package.json");
    for (const banned of ["admob", "AppTrackingTransparency", "facebook-sdk", "appsflyer", "adjust"]) {
      expect(pkg.toLowerCase()).not.toContain(banned.toLowerCase());
    }
    expect(read("ios/App/App/Info.plist")).not.toContain("NSUserTrackingUsageDescription");
  });

  it("yerel giriş penceresi iki platformda da (ASWebAuthenticationSession / tarayıcı)", () => {
    const swift = read("ios/App/App/CortexDevicePlugin.swift");
    expect(swift).toContain('CAPPluginMethod(name: "startAuthSession"');
    expect(swift).toContain("ASWebAuthenticationSession(url: url, callbackURLScheme: scheme)");
    const java = read("android/app/src/main/java/app/cortexplus/mobile/CortexDevicePlugin.java");
    expect(java).toContain("public void startAuthSession(PluginCall call)");
    expect(java).toContain('url.startsWith("https://")');
  });
});

describe("uygulama içi akışlar", () => {
  it("davet kodu ve hedef kayda taşınır; başka parametre taşınmaz; /ornek uygulamada açık", () => {
    expect(nativeGuestHomeSearch(new URLSearchParams("ref=ABC123&utm_source=qr&hedef=tus"))).toBe("?ref=ABC123&hedef=tus");
    expect(nativeGuestHomeSearch(new URLSearchParams("utm_source=qr"))).toBe("");
    expect(nativeGuestHomeSearch(new URLSearchParams(`ref=${"x".repeat(80)}`))).toBe("");
    expect(NATIVE_MARKETING_PAGES).not.toContain("/ornek");
    expect(read("src/lib/supabase/middleware.ts")).toContain("url.search = nativeGuestHomeSearch(request.nextUrl.searchParams);");
  });

  it("geri tuşu: geçmiş varsa geri; kökte ilk basış uyarı, 2 sn içinde ikinci basış çıkış", () => {
    expect(decideBack(true, null, 0)).toEqual({ kind: "back" });
    expect(decideBack(false, null, 1000)).toEqual({ kind: "hint" });
    expect(decideBack(false, 1000, 1000 + BACK_EXIT_WINDOW_MS)).toEqual({ kind: "exit" });
    expect(decideBack(false, 1000, 1001 + BACK_EXIT_WINDOW_MS)).toEqual({ kind: "hint" });
  });

  it("kırpma: çerçeve görüntünün içinde kalır, en küçük boyun altına inmez; piksel hesabı gerçek boyda", () => {
    expect(moveRect({ x: 0.5, y: 0.5, w: 0.4, h: 0.4 }, 0.5, -0.9)).toEqual({ x: 0.6, y: 0, w: 0.4, h: 0.4 });
    const shrunk = resizeRect({ x: 0.1, y: 0.1, w: 0.5, h: 0.5 }, "se", -0.9, -0.9);
    expect(shrunk.w).toBeCloseTo(CROP_MIN);
    expect(shrunk.h).toBeCloseTo(CROP_MIN);
    const grown = resizeRect({ x: 0.2, y: 0.2, w: 0.5, h: 0.5 }, "nw", -0.5, -0.5);
    expect(grown).toEqual({ x: 0, y: 0, w: 0.7, h: 0.7 });
    expect(cropPixels({ x: 0.25, y: 0.5, w: 0.5, h: 0.25 }, 4000, 3000)).toEqual({ sx: 1000, sy: 1500, sw: 2000, sh: 750 });
    expect(clampRect({ x: -1, y: 2, w: 3, h: 0 })).toEqual({ x: 0, y: 1 - CROP_MIN, w: 1, h: CROP_MIN });
    expect(isWholeImage({ x: 0, y: 0, w: 1, h: 1 })).toBe(true);
    expect(isWholeImage({ x: 0.06, y: 0.06, w: 0.88, h: 0.88 })).toBe(false);
  });

  it("Google/Apple dönüşü yalnız /auth/callback; sonraki yol yalnız site içi", () => {
    expect(nativeAuthCallbackPath("app.cortexplus.mobile://auth/callback?code=abc&next=%2Fogretmen")).toBe("/auth/callback?code=abc&next=%2Fogretmen");
    expect(nativeAuthCallbackPath("app.cortexplus.mobile://deneme-sinavlari/x")).toBeNull();
    expect(nativeAuthCallbackPath("https://kotu.example/auth/callback?code=a")).toBeNull();
    expect(nativeAuthRedirectTo("/kayit/tamamla")).toBe("app.cortexplus.mobile://auth/callback?next=%2Fkayit%2Ftamamla");
    expect(nativeAuthRedirectTo("//kotu.example")).toBe("app.cortexplus.mobile://auth/callback?next=%2Fogretmen");
  });

  it("çekerek yenileme yalnız listelerde ve hazırlık sayfasında; ders ve sohbette değil", () => {
    expect(pullRefreshAllowed("/deneme-sinavlari")).toBe(true);
    expect(pullRefreshAllowed("/deneme-sinavlari/abc")).toBe(true);
    expect(pullRefreshAllowed("/deneme-sinavlari/abc/dugum/x")).toBe(false);
    expect(pullRefreshAllowed("/dokumanlar")).toBe(true);
    expect(pullRefreshAllowed("/ogretmen")).toBe(false);
  });

  it("Google Play abonelik kimliği temel plan ekiyle de eşleşir", () => {
    expect(matchesStoreProduct("plus_monthly:aylik", "plus_monthly")).toBe(true);
    expect(matchesStoreProduct("plus_monthly", "plus_monthly")).toBe(true);
    expect(matchesStoreProduct("plus_monthly_eski", "plus_monthly")).toBe(false);
  });
});
