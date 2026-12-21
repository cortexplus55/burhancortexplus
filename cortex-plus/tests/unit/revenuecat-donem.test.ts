import { describe, expect, it, vi } from "vitest";
import { applyRevenueCatEvent, storedEventPayload } from "@/lib/billing/revenuecat-apply";
import { parseRevenueCatBody, planRevenueCatEvent } from "@/lib/billing/revenuecat-webhook";

vi.mock("@/lib/audit", () => ({ auditLog: vi.fn() }));
vi.mock("@/lib/credits/referral-v2", () => ({ revertReferralPayment: vi.fn() }));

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
    metadata: { payment_id: "p", merchant_oid: order, plan, expires_at: until } };
  const sale = { merchant_oid: order, status: "success", processed_at: sub.current_period_start,
    raw_payload: storedEventPayload(event("RENEWAL")) };
  const trial = { order_id: order, user_id: user, original_transaction_id: "GPA.12", plan_slug: plan,
    subscription_applied: true, ends_at: until, converted_at: null, cancelled_at: null };
  const rows: Record<string, Row[]> = {
    subscriptions: [sub], plans: [{ id: "plan", slug: plan, price_try: 59900 }],
    payments: [payment], credit_ledger: [grant], payment_webhook_events: [sale], store_trials: [],
  };
  const hooks = { failTable: "", race: false, guard: true, refund: { ok: true } as Row | null };
  const rpc = vi.fn(async (_name: string, args: Row) => ({
    data: args.p_source === "schema_probe" ? { ok: false, error: "missing_args", period_guard: hooks.guard } : hooks.refund,
    error: null,
  }));
  const db = {
    rpc,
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
  return { sub, rows, grant, sale, trial, payment, hooks, rpc, apply };
}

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

  it("geçerli deneme kapanır ve ilk hesap dışındaki işaretler korunur", async () => {
    const { apply, sub, rows, trial } = fixture();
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
    hooks.refund = { ok: true, skip_subscription: true, reversed: 0 };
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
    hooks.refund = { ok: false, error: "payment_not_paid" };
    expect((await apply("REFUND")).status).toBe("retry");
  });
  it("boş işlem yanıtı iade kabul edilmez", async () => {
    const { apply, hooks } = fixture();
    hooks.refund = null;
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
