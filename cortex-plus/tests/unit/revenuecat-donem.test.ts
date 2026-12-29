import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resumeReferralOrder } from "@/lib/credits/referral-v2";
import { applyRevenueCatEvent, storedEventPayload } from "@/lib/billing/revenuecat-apply";
import { parseRevenueCatBody, planRevenueCatEvent, storePayloadHash } from "@/lib/billing/revenuecat-webhook";

vi.mock("@/lib/audit", () => ({ auditLog: vi.fn() }));
vi.mock("@/lib/credits/referral-v2", () => ({ awardReferralPayment: vi.fn(), resumeReferralOrder: vi.fn(), revertReferralPayment: vi.fn() }));

beforeEach(() => vi.stubEnv("VERCEL_ENV", "production"));
afterEach(() => vi.unstubAllEnvs());

const user = "6f1c2d3e-4a5b-4c6d-8e9f-0a1b2c3d4e5f";
const plan = "plus-aylik";
const order = "RCGPA120";
const now = Date.parse("2026-12-21T05:00:00Z");
const until = "2027-01-12T05:00:00.789123+00:00";
const expired = now - 1_000;
type Row = Record<string, unknown>;

function event(type: string, extra: Row = {}) {
  return parseRevenueCatBody({ event: {
    id: "evt-" + type, type, app_user_id: user, transaction_id: "GPA.12..0",
    original_transaction_id: "GPA.12", product_id: "plus_monthly:monthly",
    environment: "PRODUCTION", store: "PLAY_STORE", period_type: "NORMAL",
    expiration_at_ms: type === "EXPIRATION" ? expired : Date.parse(until),
    ...extra,
  } })!;
}

// Yalnız bu sorguların kullandığı filtreleri çalıştır. Etkilenen abonelik durumu testten okunuyor.
function fixture() {
  const sub = {
    id: "s", user_id: user, plan_id: "plan", status: "active", cancel_at_period_end: false,
    current_period_start: "2026-12-12T05:00:00Z", current_period_end: until, trial_until: null as string | null,
    updated_at: "2026-12-12T05:00:00Z",
  };
  const payment = { id: "p", merchant_oid: order, user_id: user, beneficiary_user_id: user, plan_id: "plan", status: "paid", amount_try: 59900 };
  const grant = { user_id: user, entry_type: "period_grant", idempotency_key: "paytr:" + order, created_at: sub.current_period_start,
    amount: 600, metadata: { payment_id: "p", merchant_oid: order, plan, beneficiary: user, expires_at: until } };
  const sale = { merchant_oid: order, status: "success", processed_at: sub.current_period_start as string | null,
    payload_hash: storePayloadHash("evt-RENEWAL"),
    raw_payload: storedEventPayload(event("RENEWAL")) };
  const trial = { order_id: order, user_id: user, original_transaction_id: "GPA.12", plan_slug: plan, started_at: new Date().toISOString(),
    subscription_applied: true, ends_at: until, converted_at: null, cancelled_at: null };
  const proof = { actor_id: user, entity_type: "payment", entity_id: "GPA.12..0", action: "subscription.store_trial_started",
    metadata: { ...storedEventPayload(event("INITIAL_PURCHASE", { period_type: "TRIAL" })), slug: plan, order,
      ends_at: until, subscription: "trial" } as Row };
  const rows: Record<string, Row[]> = {
    subscriptions: [sub], plans: [{ id: "plan", slug: plan, price_try: 59900 }],
    payments: [payment], credit_ledger: [grant], payment_webhook_events: [sale], store_trials: [], audit_logs: [],
  };
  const hooks = { failTable: "", race: false, guard: true, result: { ok: true } as Row | null };
  const rpc = vi.fn(async (_name: string, args: Row) => ({
    data: args.p_source === "schema_probe" ? { ok: false, error: "missing_args", period_guard: hooks.guard } : hooks.result,
    error: null,
  }));
  const db = {
    rpc: (name: string, args: Row) => name === "reserve_store_purchase"
      ? Promise.resolve({ data: { result: "existing" }, error: null })
      : rpc(name, args),
    from(table: string) {
      let match = rows[table].slice();
      let patch: Row | undefined;
      const filters: Array<(row: Row) => boolean> = [];
      function execute() {
        if (hooks.failTable === table) return { error: { code: "503" }, data: null };
        if (patch && table === "subscriptions" && hooks.race) sub.current_period_end = "2027-02-11T05:00:00Z";
        const result = match.filter(row => filters.every(filter => filter(row)));
        if (patch) for (const row of result) Object.assign(row, patch);
        return { data: result[0] ?? null, error: null };
      }
      const query = {
        async insert(row: Row) {
          if (hooks.failTable === table) return { error: { code: "503" } };
          rows[table].push(row);
          return { error: null };
        },
        select() { return query; }, update(value: Row) { patch = value; return query; },
        eq(k: string, v: unknown) { filters.push(row => row[k] === v); return query; },
        is(k: string, v: unknown) { return query.eq(k, v); },
        not(k: string, op: string, v: unknown) { filters.push(row => op === "is" && row[k] !== v); return query; },
        gt(k: string, v: string) { filters.push(row => Date.parse(String(row[k])) > Date.parse(v)); return query; },
        order(k: string) { match.sort((a, b) => String(b[k]).localeCompare(String(a[k]))); return query; },
        limit(n: number) { match = match.filter(row => filters.every(filter => filter(row))).slice(0, n); return query; },
        async maybeSingle() { return execute(); },
        then(resolve: (r: ReturnType<typeof execute>) => void) { resolve(execute()); },
      };
      return query;
    },
  };
  function apply(type: string, extra?: Row) {
    const evt = event(type, extra);
    return applyRevenueCatEvent(db as never, evt, planRevenueCatEvent(evt, now));
  }
  return { sub, rows, grant, sale, trial, proof, payment, hooks, rpc, apply };
}

describe("Mağaza siparişi tekrar geldiğinde", () => {
  const price = { price_in_purchased_currency: 9, currency: "TRY", commission_percentage: 0.1, tax_percentage: 0.1 };
  it.each(["işlem", "mağaza", "ortam", "asıl işlem", "hesap", "plan", "hak sahibi", "eski fiş", "olay", "kredi", "tutar", "başarısız"])(
    "%s eşleşmiyorsa para ve teslim değişmez, inceleme kaydı yazılır", async field => {
      const { apply, sale, grant, rows, payment, rpc } = fixture();
      if (field === "işlem") sale.raw_payload.transaction_id = "GPA-120";
      if (field === "mağaza") sale.raw_payload.store = "APP_STORE";
      if (field === "ortam") sale.raw_payload.environment = "SANDBOX";
      if (field === "asıl işlem") sale.raw_payload.original_transaction_id = "other";
      if (field === "hesap") payment.user_id = "other";
      if (field === "plan") payment.plan_id = "other";
      if (field === "hak sahibi") payment.beneficiary_user_id = "other";
      if (field === "eski fiş") { payment.status = "pending"; rows.payment_webhook_events = []; }
      if (field === "olay") sale.payload_hash = storePayloadHash("other");
      if (field === "kredi") grant.metadata.payment_id = "other";
      if (field === "tutar") grant.amount = 599;
      if (field === "başarısız") payment.status = "failed";
      const before = { ...payment };
      expect((await apply("RENEWAL", price)).detail).toBe("purchase_review");
      expect(payment).toEqual(before);
      expect(rpc).not.toHaveBeenCalled();
      expect(rows.audit_logs).toEqual([expect.objectContaining({ action: "payment.store_purchase_review", entity_id: order })]);
    });

  it("aynı işlem yeni bildirim kimliğiyle geldiğinde yeniden teslim etmez ve neti değiştirmez", async () => {
    const { apply, payment, rpc } = fixture();
    vi.mocked(resumeReferralOrder).mockClear();
    const before = { ...payment };
    expect((await apply("RENEWAL", { ...price, id: "farklı" })).detail).toBe("already_processed");
    expect(resumeReferralOrder).toHaveBeenCalledWith(expect.anything(), order);
    payment.status = "refunded";
    expect((await apply("RENEWAL", price)).detail).toBe("already_refunded");
    expect(payment).toEqual({ ...before, status: "refunded" });
    expect(resumeReferralOrder).toHaveBeenCalledTimes(1);
    expect(rpc).not.toHaveBeenCalled();
  });
  it("yarıda kalan onayı yalnız özgün fiş sürdürebilir", async () => {
    const { apply, payment, sale, hooks, rpc } = fixture();
    payment.status = "pending";
    sale.processed_at = null;
    hooks.result = { result: "completed", payment_id: payment.id, payer_id: user, beneficiary_id: user };
    expect((await apply("RENEWAL", { id: "başka" })).detail).toBe("purchase_review");
    expect(rpc).not.toHaveBeenCalled();
    expect((await apply("RENEWAL")).detail).toBe("completed");
    expect(rpc).toHaveBeenCalledTimes(1);
  });

  it("eski yazım arasına giren bildirim fiş üretmez, yalnız özgün kayıt gelirse ilerler", async () => {
    const { apply, payment, rows, sale, hooks, rpc } = fixture();
    Object.assign(payment, { status: "pending", created_at: new Date(Date.now() - 1000).toISOString() });
    rows.payment_webhook_events = [];
    expect(await apply("RENEWAL")).toMatchObject({ status: "retry", detail: "original_receipt_pending" });
    expect(rows.payment_webhook_events).toEqual([]);
    expect(rpc).not.toHaveBeenCalled();
    expect(rows.audit_logs).toMatchObject([{ metadata: { reason: "original_receipt_pending" } }]);
    sale.processed_at = null;
    rows.payment_webhook_events.push(sale);
    hooks.result = { result: "completed", payment_id: payment.id, payer_id: user, beneficiary_id: user };
    expect((await apply("RENEWAL")).detail).toBe("completed");
    expect(rpc).toHaveBeenCalledTimes(1);
  });

  it.each([0, 1, 59901])("bekleyen siparişin tutarı doğrulanamıyorsa incelemeye ayırır · %i", async amount => {
    const { apply, payment, sale, rows, rpc } = fixture();
    payment.status = "pending";
    payment.amount_try = amount;
    sale.processed_at = null;
    expect((await apply("RENEWAL")).detail).toBe("purchase_review");
    expect(rpc).not.toHaveBeenCalled();
    expect(rows.audit_logs).toMatchObject([{ metadata: { reason: "pending_amount_mismatch" } }]);
    expect(payment.status).toBe("pending");
    expect(sale.processed_at).toBeNull();
  });
  it("iki okuma arasında işlem biterse tekrar sorgular, yanlış inceleme açmaz", async () => {
    const { apply, payment, rows, rpc } = fixture();
    payment.status = "pending";
    expect((await apply("RENEWAL")).status).toBe("retry");
    payment.status = "paid";
    expect((await apply("RENEWAL")).detail).toBe("already_processed");
    expect(rows.audit_logs).toHaveLength(0);
    expect(rpc).not.toHaveBeenCalled();
  });
  it("işlem kimliği yerine olay kimliğiyle tahsilat yapmaz, inceleme yazılamazsa tekrar dener", async () => {
    const { apply, hooks, rpc } = fixture();
    expect((await apply("RENEWAL", { transaction_id: null })).detail).toBe("purchase_review");
    hooks.failTable = "audit_logs";
    expect((await apply("RENEWAL", { transaction_id: null })).status).toBe("retry");
    expect(rpc).not.toHaveBeenCalled();
  });
});

describe("Mağaza işlemine ait dönem", () => {
  it("aynı işlemin iptalini geri alır, geçerli bitişi işler", async () => {
    const { apply, sub } = fixture();
    expect((await apply("CANCELLATION")).status).toBe("processed");
    expect(sub.cancel_at_period_end).toBe(true);
    expect((await apply("UNCANCELLATION")).status).toBe("processed");
    expect(sub.cancel_at_period_end).toBe(false);
    expect((await apply("EXPIRATION")).status).toBe("processed");
    expect(Date.parse(sub.current_period_end)).toBe(expired);
  });

  it.each(["CANCELLATION", "UNCANCELLATION", "EXPIRATION"])(
    "yenilemeden önceki işlem %s bildirince yeni döneme dokunmaz", async type => {
      const { apply, sub, rows, grant } = fixture();
      sub.cancel_at_period_end = type === "UNCANCELLATION";
      const original = { ...sub };
      rows.credit_ledger.push({ ...grant, idempotency_key: "paytr:RCGPA121", created_at: "2026-12-18T05:00:00Z" });
      expect((await apply(type)).status).toBe("ignored");
      expect(sub).toEqual(original);
    });

  it.each(["bitiş", "web", "kimlik", "işlem", "mağaza", "ortam", "ürün", "asıl işlem", "tutar iadesi", "hesap", "plan", "bağış", "deneme"])(
    "%s uyuşmazlığı geçerli hesabı etkilemez", async what => {
      const { apply, sub, rows, grant, sale, payment } = fixture();
      if (what === "bitiş") grant.metadata.expires_at = "2026-12-01T05:00:00Z";
      if (what === "web") grant.idempotency_key = "paytr:WEB12";
      if (what === "kimlik") rows.payment_webhook_events = [];
      if (what === "işlem") sale.raw_payload.transaction_id = "GPA-120"; // Aynı kısa sipariş kodu
      if (what === "mağaza") sale.raw_payload.store = "APP_STORE";
      if (what === "ortam") sale.raw_payload.environment = "SANDBOX";
      if (what === "ürün") sale.raw_payload.product_id = "sigma_monthly";
      if (what === "asıl işlem") sale.raw_payload.original_transaction_id = "other";
      if (what === "tutar iadesi") payment.status = "refunded";
      if (what === "hesap") payment.user_id = "other";
      if (what === "plan") payment.plan_id = "other";
      if (what === "bağış") payment.beneficiary_user_id = "other";
      if (what === "deneme") sub.trial_until = until;
      const original = { ...sub };
      expect((await apply("EXPIRATION")).status).toBe("ignored");
      expect(sub).toEqual(original);
    });

  it("okuma ile yazma arasındaki yenilemeyi ezmez", async () => {
    const { apply, sub, hooks } = fixture();
    hooks.race = true;
    await apply("EXPIRATION");
    expect(sub.current_period_end).toBe("2027-02-11T05:00:00Z");
    expect(sub.cancel_at_period_end).toBe(false);
  });

  it("geçici okuma hatasında işlem ertelenir", async () => {
    const { apply, sub, hooks } = fixture();
    hooks.failTable = "credit_ledger";
    expect((await apply("CANCELLATION")).status).toBe("retry");
    expect(sub.cancel_at_period_end).toBe(false);
  });

  it.each(["CANCELLATION", "UNCANCELLATION", "EXPIRATION"])("deneme için belge ve olayın mağazası uyuşmalı • %s", async type => {
    const { apply, sub, rows, trial, proof } = fixture();
    sub.trial_until = until;
    sub.cancel_at_period_end = type === "UNCANCELLATION";
    rows.store_trials.push(trial);
    rows.audit_logs.push(proof);
    const original = { ...sub };
    for (const extra of [{ store: "APP_STORE" }, { environment: "SANDBOX" }, { transaction_id: "GPA-120" }, { product_id: "plus_monthly:other" }]) {
      expect((await apply(type, { period_type: "TRIAL", ...extra })).status).not.toBe("processed");
      expect(sub).toEqual(original);
    }
    expect((await apply(type, { period_type: "TRIAL", product_id: "plus_monthly" })).status).toBe("processed");
  });

  it("deneme belgesi gecikince işlem ertelenir, belge daha sonra doğrulanır", async () => {
    const { apply, sub, rows, trial, proof } = fixture();
    sub.trial_until = until;
    rows.store_trials.push(trial);
    const args = { period_type: "TRIAL" };
    expect((await apply("CANCELLATION", args)).status).toBe("retry");
    expect(sub.cancel_at_period_end).toBe(false);
    rows.audit_logs.push(proof);
    expect((await apply("CANCELLATION", args)).status).toBe("processed");
  });

  it("ilk denemeyi kaydeder, aynı sipariş başka mağazadan gelirse belgeyi değiştirmez", async () => {
    const { apply, hooks, rows, trial } = fixture();
    rows.store_trials.push(trial);
    hooks.result = { ok: true, subscription: "trial", credited: true };
    const args = { period_type: "TRIAL" };
    expect((await apply("INITIAL_PURCHASE", args)).detail).toBe("trial_started");
    expect(rows.audit_logs).toHaveLength(1);
    hooks.result = { ok: true, already_processed: true };
    expect((await apply("INITIAL_PURCHASE", args)).detail).toBe("already_processed");
    expect((await apply("INITIAL_PURCHASE", { ...args, store: "APP_STORE" })).status).toBe("ignored");
    expect(rows.audit_logs).toHaveLength(1);
  });

  it("belge yazılamazsa başarı dönmez, eski belgesiz denemeyi sonradan gelen olaya bağlamaz", async () => {
    const { apply, hooks, rows, trial } = fixture();
    rows.store_trials.push(trial);
    hooks.result = { ok: true, subscription: "trial" };
    hooks.failTable = "audit_logs";
    const args = { period_type: "TRIAL" };
    expect((await apply("INITIAL_PURCHASE", args)).status).toBe("retry");
    hooks.failTable = "";
    hooks.result = { ok: true, already_processed: true };
    trial.started_at = "2020-01-01T00:00:00Z";
    expect((await apply("INITIAL_PURCHASE", args)).detail).toBe("trial_receipt_review");
    expect(rows.audit_logs.some(r => r.action === "subscription.store_trial_started")).toBe(false);
  });

  it("ücretli Google Play ürününde temel kimlik kabul edilir, farklı plan eki kabul edilmez", async () => {
    const { apply } = fixture();
    expect((await apply("CANCELLATION", { product_id: "plus_monthly:other" })).status).toBe("ignored");
    expect((await apply("CANCELLATION", { product_id: "plus_monthly" })).status).toBe("processed");
    expect((await apply("REFUND", { product_id: "plus_monthly" })).detail).toBe("refunded");
  });

  it("geçerli deneme kapanır ve ilk hesap dışındaki işaretler korunur", async () => {
    const { apply, sub, rows, trial, proof } = fixture();
    rows.audit_logs.push(proof);
    sub.trial_until = until;
    const other = { ...trial, user_id: "başka", order_id: "RCOTHER" };
    rows.store_trials.push(trial, other);
    rows.payments = rows.credit_ledger = [];
    expect((await apply("CANCELLATION", { period_type: "TRIAL" })).status).toBe("processed");
    expect(sub.cancel_at_period_end).toBe(true);
    expect(trial.cancelled_at).toBeTruthy();
    expect(other.cancelled_at).toBeNull();
  });
});

describe("Satış henüz tamamlanmadan gelen iade", () => {
  it("satış görünene kadar yeniden denenir, aynı işlemle iade edilir", async () => {
    const { apply, rows, payment, rpc } = fixture();
    const data = { event_timestamp_ms: Date.now() };
    rows.payments = [];
    expect((await apply("REFUND", data)).status).toBe("retry");
    rows.payments = [payment];
    payment.status = "pending";
    expect((await apply("REFUND", data)).status).toBe("retry");
    expect(rpc).not.toHaveBeenCalled();
    payment.status = "paid";
    expect((await apply("REFUND", data)).detail).toBe("refunded");
    expect(rpc).toHaveBeenCalledTimes(2);
    expect(rpc.mock.calls.map(([, args]) => args.p_source)).toEqual(["schema_probe", "revenuecat"]);
  });
  it("siparişsiz deneme, eski ve tanınmayan olay olası bir satış gibi bekletilmez", async () => {
    const { apply, rows, rpc } = fixture();
    rows.payments = [];
    for (const extra of [{ period_type: "TRIAL" }, { product_id: "x" }, { event_timestamp_ms: 1 }]) {
      expect((await apply("REFUND", { event_timestamp_ms: Date.now(), ...extra })).status).toBe("ignored");
    }
    expect(rpc).not.toHaveBeenCalled();
  });
});

describe("Hangi ödeme iade edilebilir?", () => {
  it.each([false, true])("korumasız SQL aboneliği kesemez, dönem eski mi = %s", async old => {
    const { apply, sub, grant, hooks, rpc } = fixture();
    hooks.guard = false;
    if (old) grant.idempotency_key = "paytr:RCGPA121";
    expect((await apply("REFUND")).status).toBe("retry");
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith("apply_payment_refund", {
      p_payment_id: null, p_refund_kurus: null, p_provider_ref: null, p_source: "schema_probe",
    });
    expect(sub.current_period_end).toBe(until);
  });
  it("koruma varsa eski ödeme kaydedilir, güncel krediden kesilmez", async () => {
    const { apply, sub, grant, payment, hooks, rpc } = fixture();
    grant.idempotency_key = "paytr:RCGPA121";
    hooks.result = { ok: true, skip_subscription: true, reversed: 0 };
    expect((await apply("REFUND")).detail).toBe("refunded");
    payment.status = "refunded";
    expect((await apply("REFUND")).detail).toBe("already_applied");
    expect(rpc).toHaveBeenCalledTimes(2);
    expect(rpc).toHaveBeenLastCalledWith("apply_payment_refund", expect.objectContaining({
      p_payment_id: payment.id, p_source: "revenuecat", p_provider_ref: "rc:evt-REFUND",
    }));
    expect(sub.current_period_end).toBe(until);
  });
  it("kontrolden sonra yazımda sipariş bekliyorsa yeniden denenir", async () => {
    const { apply, hooks } = fixture();
    hooks.result = { ok: false, error: "payment_not_paid" };
    expect((await apply("REFUND")).status).toBe("retry");
  });
  it("boş işlem yanıtı iade kabul edilmez", async () => {
    const { apply, hooks } = fixture();
    hooks.result = null;
    expect((await apply("REFUND")).status).toBe("retry");
  });
  it("bekleyen ödeme anında iade RPC'sine gönderilmez", async () => {
    const { apply, payment, rpc } = fixture();
    payment.status = "pending";
    expect((await apply("CANCELLATION", { cancel_reason: "CUSTOMER_SUPPORT" })).status).toBe("retry");
    expect(rpc).not.toHaveBeenCalled();
  });
  it("Ek Kredi iadesi ayrı bir ödeme olarak bir kez uygulanır", async () => {
    const { apply, rows, sale, payment, rpc, hooks } = fixture();
    hooks.guard = false;
    rows.subscriptions = [];
    rows.credit_ledger = [];
    rows.plans[0].slug = "ek-kredi-200";
    sale.raw_payload.product_id = "ek_kredi_200";
    sale.raw_payload.type = "NON_RENEWING_PURCHASE";
    payment.amount_try = 19900;
    const args = { product_id: "ek_kredi_200" };
    expect((await apply("REFUND", args)).detail).toBe("refunded");
    payment.status = "refunded";
    expect((await apply("REFUND", args)).detail).toBe("already_applied");
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith("apply_payment_refund", expect.objectContaining({ p_payment_id: "p", p_refund_kurus: 19900 }));
  });
  it("mağazası farklı işlem iade edilmez", async () => {
    const { apply, rpc } = fixture();
    expect((await apply("REFUND", { store: "APP_STORE" })).status).toBe("ignored");
    expect(rpc).not.toHaveBeenCalled();
  });
});

describe("Go tek seferlik dönem hakkı", () => {
  const product_id = "sinav_haftasi";
  function goSale() {
    const f = fixture();
    f.rows.plans[0].slug = "plus-haftalik";
    f.grant.amount = 350;
    f.grant.metadata.plan = "plus-haftalik";
    f.payment.amount_try = 34900;
    const original = event("NON_RENEWING_PURCHASE", { product_id });
    f.sale.raw_payload = storedEventPayload(original);
    f.sale.payload_hash = storePayloadHash(original.id);
    return f;
  }
  it("deneme değildir, Ek Kredi yerine dönem hakkı olarak yalnızca bir kez işlenir", async () => {
    const { apply, rpc } = goSale();
    expect(planRevenueCatEvent(event("NON_RENEWING_PURCHASE", { product_id }))).toMatchObject({
      kind: "purchase", slug: "plus-haftalik", productKind: "pass",
    });
    expect((await apply("NON_RENEWING_PURCHASE", { product_id })).detail).toBe("already_processed");
    expect((await apply("NON_RENEWING_PURCHASE", { product_id, id: "resend" })).detail).toBe("already_processed");
    expect(rpc).not.toHaveBeenCalled();
  });

  it("abonelik olayları Go süresini kesmez, yalnız asıl satışın korumalı iadesi bir kez uygulanır", async () => {
    const { apply, sub, rpc, payment } = goSale();
    for (const type of ["CANCELLATION", "UNCANCELLATION", "EXPIRATION"]) {
      expect((await apply(type, { product_id, expiration_at_ms: Date.parse(until) })).detail).toBe("not_subscription");
    }
    expect(sub.cancel_at_period_end).toBe(false);
    expect(sub.current_period_end).toBe(until);
    expect((await apply("CANCELLATION", { product_id, cancel_reason: "CUSTOMER_SUPPORT" })).detail).toBe("refunded");
    payment.status = "refunded";
    expect((await apply("REFUND", { product_id })).detail).toBe("already_applied");
    expect(rpc).toHaveBeenCalledTimes(2);
    expect(rpc).toHaveBeenNthCalledWith(1, "apply_payment_refund", expect.objectContaining({ p_source: "schema_probe" }));
    expect(rpc).toHaveBeenNthCalledWith(2, "apply_payment_refund", expect.objectContaining({ p_payment_id: "p", p_refund_kurus: 34900 }));
  });

  it("aynı kimlikteki önceki haftalık abonelikleri işlem türüyle korur", async () => {
    const { sale, apply, sub } = goSale();
    sale.raw_payload = storedEventPayload(event("INITIAL_PURCHASE", { product_id }));
    expect((await apply("CANCELLATION", { product_id })).detail).toBe("cancel");
    expect(sub.cancel_at_period_end).toBe(true);
  });
});
