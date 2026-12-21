import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { POST } from "@/app/api/payments/store-status/route";
import { storeOrderId } from "@/lib/billing/revenuecat-webhook";

const mocks = vi.hoisted(() => ({ guard: vi.fn(), billing: vi.fn() }));
vi.mock("@/lib/api/guards", () => ({ withUser: mocks.guard }));
vi.mock("@/lib/billing/store-billing-config", () => ({ storeBillingFor: mocks.billing }));

const user = "student";
const tx = "GPA.1234-5678-9012-34567";
const order = storeOrderId(tx)!;
const product = "plus_monthly";
const slug = "plus-aylik";
const now = new Date().toISOString();
const end = new Date(Date.now() + 86_400_000).toISOString();
const stale = new Date(Date.now() - 86_400_000).toISOString();
type Row = Record<string, unknown>;
const db: Record<string, Row[]> = {};
let failure = "";

// Yalnız okuma. Gerçek sorgu filtreleri uygulanmadığında başka bir kullanıcının satırı da eşleşir.
const from = vi.fn((table: string) => {
  let rows = db[table];
  function filter(key: string, accept: (v: unknown) => boolean) {
    rows = rows.filter(row => accept(key.split(".").reduce<unknown>((x, k) => (x as Row)?.[k], row)));
    return query;
  }
  const query = {
    select: () => query,
    eq: (key: string, v: unknown) => filter(key, val => val === v),
    is: (key: string, v: unknown) => filter(key, val => val === v),
    not: (key: string, op: string, v: unknown) => filter(key, val => op === "is" && val !== v),
    gt: (key: string, v: string) => filter(key, val => String(val) > v),
    gte: (key: string, v: string) => filter(key, val => String(val) >= v),
    maybeSingle: async () => ({ data: rows[0] ?? null, error: failure === table || rows.length > 1 ? { code: "read" } : null }),
  };
  return query;
});

afterEach(() => vi.unstubAllEnvs());

beforeEach(() => {
  vi.stubEnv("VERCEL_ENV", "production");
  vi.clearAllMocks();
  failure = "";
  mocks.guard.mockResolvedValue({ ok: true, ctx: { userId: user, service: { from } } });
  mocks.billing.mockReturnValue({ live: true });
  db.payments = [{ user_id: user, beneficiary_user_id: user, id: "p", plan_id: "plan", plans: { slug },
    merchant_oid: order, status: "paid", created_at: now, refunds: [] }];
  db.payment_webhook_events = [{ merchant_oid: order, processed_at: now, status: "success",
    raw_payload: { provider: "revenuecat", environment: "PRODUCTION", transaction_id: tx, store: "PLAY_STORE", product_id: product + ":aylik" } }];
  db.credit_ledger = [{ user_id: user, idempotency_key: "paytr:" + order, entry_type: "period_grant",
    metadata: { payment_id: "p", plan: slug, expires_at: end }, amount: 600, delta: 0 }];
  db.subscriptions = [{ user_id: user, id: "sub", plan_id: "plan", plans: { slug }, current_period_end: end,
    status: "active", trial_until: null, cancel_at_period_end: false }];
  db.store_trials = [];
  db.audit_logs = [];
});

function request(body: unknown = { productId: product, transactionId: tx }, platform = "android") {
  return POST(new Request("https://example.test/api/payments/store-status", {
    method: "POST", headers: { "user-agent": platform ? "CortexPlusApp/1 (" + platform + ")" : "Browser" },
    body: JSON.stringify(body),
  }));
}

async function status(body?: unknown, platform?: string) {
  const response = await request(body, platform);
  expect(response.headers.get("cache-control")).toContain("no-store");
  expect(response.status).toBe(200);
  return response.json();
}

function trial() {
  db.payments = [];
  db.payment_webhook_events = [];
  db.credit_ledger = [];
  db.store_trials = [{ user_id: user, order_id: order, original_transaction_id: tx, plan_slug: slug,
    started_at: now, ends_at: end, subscription_applied: true, converted_at: null, cancelled_at: null }];
  db.subscriptions[0].trial_until = end;
  db.audit_logs = [{ actor_id: user, entity_type: "payment", entity_id: tx, action: "subscription.store_trial_started",
    metadata: { provider: "revenuecat", event_id: "trial-start", type: "INITIAL_PURCHASE", environment: "PRODUCTION",
      store: "PLAY_STORE", product_id: product + ":aylik", transaction_id: tx, original_transaction_id: tx,
      slug, order, ends_at: end, subscription: "trial" } }];

}

it("aynı işlem, aynı öğrenci ve tam dönem hakkı doğrulanır, sıfır bakiye farkı engel değildir", async () => {
  expect(await status()).toEqual({ state: "subscription" });
  expect(mocks.guard).toHaveBeenCalledWith(expect.any(Request), expect.objectContaining({
    scope: "store-payment-status", limit: expect.any(Number), dailyLimit: expect.any(Number),
  }));
  expect(await status({ productId: product + ":aylik", transactionId: tx })).toEqual({ state: "subscription" });
});

it("App Store Ek Kredi için doğru hesaba tam miktarda süresiz hak yazılmalıdır", async () => {
  const body = { productId: "ek_kredi_200", transactionId: "4000000123456789" };
  const key = storeOrderId(body.transactionId);
  Object.assign(db.payments[0], { plans: { slug: "ek-kredi-200" }, merchant_oid: key });
  Object.assign(db.payment_webhook_events[0], { merchant_oid: key, raw_payload: {
    provider: "revenuecat", environment: "PRODUCTION", transaction_id: body.transactionId, product_id: body.productId, store: "APP_STORE",
  } });
  const grant = db.credit_ledger[0];
  Object.assign(grant, { idempotency_key: "paytr:" + key, entry_type: "topup_grant",
    metadata: { payment_id: "p", plan: "ek-kredi-200" }, amount: 200, delta: 200 });
  db.subscriptions = [];
  expect(await status(body, "ios")).toEqual({ state: "credits" });
  grant.amount = 199;
  expect(await status(body, "ios")).toEqual({ state: "pending" });
  grant.amount = 200;
  grant.entry_type = "period_grant";
  expect(await status(body, "ios")).toEqual({ state: "pending" });
});

it.each([
  ["payments", { user_id: "other" }], ["payments", { beneficiary_user_id: "other" }],
  ["payments", { merchant_oid: "RCother" }], ["payments", { status: "pending" }],
  ["payments", { status: "failed" }], ["payments", { created_at: stale }],
  ["payments", { plans: { slug: "sigma-aylik" } }], ["payments", { refunds: [{ id: "r" }] }],
  ["payment_webhook_events", { processed_at: null }], ["credit_ledger", { user_id: "other" }],
  ["credit_ledger", { idempotency_key: "paytr:RColder" }], ["credit_ledger", { amount: 599 }],
  ["credit_ledger", { metadata: { payment_id: "other", plan: slug, expires_at: end } }],
  ["subscriptions", { user_id: "other" }], ["subscriptions", { status: "cancelled" }],
  ["subscriptions", { current_period_end: stale }], ["subscriptions", { plan_id: "other" }],
  ["subscriptions", { current_period_end: new Date(Date.now() + 2 * 86_400_000).toISOString() }],
] as const)("başka, eski veya eksik kayıt başarı değildir • %s %j", async (table, changes) => {
  Object.assign(db[table][0], changes);
  expect(await status()).toEqual({ state: "pending" });
});

it("işlem numarası sıkıştırıldığında aynı anahtarı oluşturan başka kimliği kabul etmez", async () => {
  const other = tx.replace(".", "-");
  expect(storeOrderId(other)).toBe(order);
  expect(await status({ productId: product, transactionId: other })).toEqual({ state: "pending" });
  expect(await status({ productId: product, transactionId: tx }, "ios")).toEqual({ state: "pending" });
  expect(await status({ productId: product + ":haftalik", transactionId: tx })).toEqual({ state: "pending" });
});

it("yalnız eşleşen iade görünür, defterde eski hak kalsa da başarı vermez", async () => {
  db.payments[0].status = "refunded";
  expect(await status()).toEqual({ state: "refunded" });
  db.payments[0].user_id = "other";
  expect(await status()).toEqual({ state: "pending" });
});

it("siparişe uygulanan güncel deneme ve ücretli işlem ayrıdır", async () => {
  trial();
  expect(await status()).toEqual({ state: "trial" });
  db.subscriptions[0].trial_until = null;
  expect(await status()).toEqual({ state: "pending" });
});

it.each([{ user_id: "other" }, { plan_slug: "sigma-aylik" }, { order_id: "other" }, { started_at: stale },
  { ends_at: stale }, { subscription_applied: false }, { cancelled_at: now }, { converted_at: now }])(
  "uygulanmamış veya geçersiz deneme başarı sayılmaz • %j", async change => {
    trial();
    Object.assign(db.store_trials[0], change);
    expect(await status()).toEqual({ state: "pending" });
  },
);

it.each(["SANDBOX", "INVALID", null, undefined])("canlı ortamda %s fişi teslim veya iade kanıtı olmaz", async environment => {
  (db.payment_webhook_events[0].raw_payload as Row).environment = environment;
  expect(await status()).toEqual({ state: "pending" });
  db.payments[0].status = "refunded";
  expect(await status()).toEqual({ state: "pending" });
});

it("asıl işlemle mağazanın güncel işlem kimliği farklı olabilir, her ikisi ayrı karşılaştırılır", async () => {
  trial();
  db.store_trials[0].original_transaction_id = "original";
  (db.audit_logs[0].metadata as Row).original_transaction_id = "original";
  expect(await status()).toEqual({ state: "trial" });
  expect(await status(undefined, "ios")).toEqual({ state: "pending" });
  expect(await status({ transactionId: tx, productId: product + ":weekly" })).toEqual({ state: "pending" });
  db.audit_logs = [];
  expect(await status()).toEqual({ state: "pending" });
});

it.each([{ environment: "SANDBOX" }, { store: "APP_STORE" }, { provider: "other" }, { slug: "sigma-aylik" },
  { transaction_id: tx.replace(".", "-") }, { original_transaction_id: "other" }, { order: "RC2" }, { ends_at: stale },
  { product_id: "sigma_monthly" }, { subscription: "kept" }, { type: "RENEWAL" }])(
  "deneme belgesi eşleşmelidir • %j", async change => {
    trial();
    Object.assign(db.audit_logs[0].metadata as Row, change);
    expect(await status()).toEqual({ state: "pending" });
  });

it("başka hesapta açılan deneme ya da eksik belge doğrulanmaz", async () => {
  trial();
  db.audit_logs[0].actor_id = "other";
  expect(await status()).toEqual({ state: "pending" });
  db.audit_logs = [];
  expect(await status()).toEqual({ state: "pending" });
});

it("okuma hatasında başarı ya da başka bir satın alma sonucu dönmez", async () => {
  for (failure of Object.keys(db)) {
    if (failure === "store_trials") trial();
    const response = await request();
    expect(response.status).toBe(503);
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(await response.json()).toEqual({ state: "pending" });
  }
});

it("kapalı platform, eksik oturum ve bozuk ya da yetki taşıyan girdi sipariş sorgulatmaz", async () => {
  expect(await status(undefined, "")).toEqual({ state: "pending" });
  mocks.billing.mockReturnValueOnce({ live: false });
  expect(await status()).toEqual({ state: "pending" });
  expect((await request({ productId: product, transactionId: tx, userId: "other" })).status).toBe(400);
  expect((await request({ productId: product, transactionId: "" })).status).toBe(400);
  mocks.guard.mockResolvedValueOnce({ ok: false, response: new Response(null, { status: 401 }) });
  expect((await request()).status).toBe(401);
  expect(from).not.toHaveBeenCalled();
});

it.each(["android", "ios"])("Go için yalnız yedi gün içindeki eşleşen etkin dönem fişi onaylanır · %s", async platform => {
  const body = { productId: "sinav_haftasi", transactionId: tx };
  const sale = {
    provider: "revenuecat", environment: "PRODUCTION", transaction_id: tx, product_id: body.productId,
    store: platform === "android" ? "PLAY_STORE" : "APP_STORE", type: "NON_RENEWING_PURCHASE",
  };
  db.payment_webhook_events[0].raw_payload = sale;
  Object.assign(db.payments[0], { plans: { slug: "plus-haftalik" }, created_at: stale });
  Object.assign(db.credit_ledger[0], { amount: 350, metadata: { payment_id: "p", plan: "plus-haftalik", expires_at: end } });
  expect(await status(body, platform)).toEqual({ state: "pass" });
  sale.type = "RENEWAL";
  expect(await status(body, platform)).toEqual({ state: "pending" });
  sale.type = "NON_RENEWING_PURCHASE";
  db.subscriptions[0].current_period_end = stale;
  expect(await status(body, platform)).toEqual({ state: "pending" });
  db.payments[0].status = "refunded";
  expect(await status(body, platform)).toEqual({ state: "refunded" });
  db.payments[0].status = "paid";
  db.subscriptions[0].current_period_end = end;
  db.payments[0].created_at = new Date(Date.now() - 8 * 86_400_000).toISOString();
  expect(await status(body, platform)).toEqual({ state: "pending" });
});
