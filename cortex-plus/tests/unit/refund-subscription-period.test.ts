import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  applyPaymentRefund, computeRefundPlan, insertPendingRefundLock, previewPaymentRefund,
} from "@/lib/payments/refund";
import { revertReferralPayment } from "@/lib/credits/referral-v2";

vi.mock("@/lib/auth/session-context", () => ({ invalidateSessionUserContext: vi.fn() }));
vi.mock("@/lib/credits/referral-v2", () => ({ revertReferralPayment: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const now = "2026-12-21T10:00:00Z";
const end = "2027-01-10T10:00:00Z";
const start = "2026-12-11T10:00:00Z";
const later = "2027-01-30T10:00:00Z";
const input = { paymentId: "p", refundKurus: 59900, source: "admin" as const, providerRef: "r" };
const metadata = { payment_id: "p", beneficiary: "u", plan: "plus-aylik", merchant_oid: "cp1", expires_at: end };
const grant = { id: "g", user_id: "u", entry_type: "period_grant", idempotency_key: "paytr:cp1",
  amount: 600, created_at: start, metadata };

type Row = Record<string, unknown>;
function fixture() {
  const tables: Record<string, Row[]> = {
    payments: [{ id: "p", user_id: "payer", beneficiary_user_id: "u", status: "paid", plan_id: "plus",
      amount_try: 59900, merchant_oid: "cp1" }],
    plans: [{ id: "plus", slug: "plus-aylik", tier: "plus", is_premium: true, period_days: 30 }],
    credit_ledger: [structuredClone(grant)],
    credit_wallets: [{ user_id: "u", period_credits: 500, period_expires_at: end, bonus_topup_credits: 30 }],
    subscriptions: [{ user_id: "u", plan_id: "plus", status: "active", id: "sub", current_period_end: end }],
    refunds: [],
  };
  let failing = "";
  const from = (table: string) => {
    let rows = tables[table];
    const result = (data: unknown) => failing === table ? { data: null, error: { code: "read" } } : { data, error: null };
    const query: Row = {
      select: () => query,
      eq(key: string, v: string) { rows = rows.filter(x => x[key] === v); return query; },
      in(key: string, values: string[]) { rows = rows.filter(x => values.includes(String(x[key]))); return query; },
      gte(key: string, v: string) { rows = rows.filter(x => String(x[key]) >= v); return query; },
      order: () => query,
      limit(n: number) { rows = rows.slice(0, n); return query; },
      maybeSingle: async () => result(rows[0] ?? null),
      then: (resolve: (value: unknown) => void) => resolve(result(rows)),
    };
    return query;
  };
  const rpc = vi.fn(async (_name: string, args: Row): Promise<{ data: Row | null; error: Row | null }> => ({
    data: args.p_source === "schema_probe" ? { ok: false, error: "missing_args", period_guard: true }
      : { ok: true, cancel_subscription: true, is_full: true, reversed: 500, unrecovered: 100, to_reverse: 600 },
    error: null,
  }));
  const service = { from, rpc } as unknown as SupabaseClient;
  return { service, tables, rpc, fail: (table: string) => { failing = table; } };
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(now));
  vi.clearAllMocks();
});
afterEach(() => { vi.useRealTimers(); });

it("hak sahibinin son ödemesi geçerli dönemi finanse ediyorsa dönem ve kalan Paket Kredisi geri alınabilir", async () => {
  const { service, rpc } = fixture();
  expect(await previewPaymentRefund(service, "p")).toMatchObject({ ok: true, touchSubscription: true,
    plan: { reversed: 500, unrecovered: 100, cancelSubscription: true } });
  expect(await applyPaymentRefund(service, input)).toMatchObject({ ok: true, reversed: 500, cancelSubscription: true });
  expect(rpc).toHaveBeenLastCalledWith("apply_payment_refund", expect.objectContaining({ p_payment_id: "p", p_refund_kurus: 59900 }));
});

it.each([
  ["subscriptions", { current_period_end: later }], ["subscriptions", { status: "cancelled" }],
  ["credit_wallets", { period_expires_at: later }], ["credit_ledger", { metadata: {} }],
  ["credit_ledger", { metadata: { ...metadata, payment_id: "another" } }],
  ["credit_ledger", { metadata: { ...metadata, merchant_oid: "other" } }],
  ["credit_ledger", { metadata: { ...metadata, beneficiary: "payer" } }],
  ["credit_ledger", { metadata: { ...metadata, plan: "other" } }],
  ["credit_ledger", { metadata: { ...metadata, expires_at: "invalid" } }],
] as const)("eksik veya farklı dönem kanıtı ile kesinti gösterilmez • %s %j", async (table, patch) => {
  const { service, tables } = fixture();
  Object.assign(tables[table][0], patch);
  expect(await previewPaymentRefund(service, "p")).toMatchObject({ ok: true, availableBalance: 0,
    plan: { reversed: 0, unrecovered: 600, cancelSubscription: false, skipSubscription: true, shrinkPeriodEnd: null } });
});

it.each([start, now])("aynı anda veya daha sonra verilen başka hak korunur • %s", async createdAt => {
  const { service, tables } = fixture();
  tables.credit_ledger.push({ ...grant, id: "gift", idempotency_key: "promo:gift", created_at: createdAt });
  expect(await previewPaymentRefund(service, "p", 29950)).toMatchObject({ ok: true, availableBalance: 0,
    plan: { reversed: 0, unrecovered: 300, skipSubscription: true } });
});

it("aboneliği korunan iade planı yeni bakiyeyi düşmez", () => {
  expect(computeRefundPlan({ paidKurus: 100, refundKurus: 100, alreadyRefundedKurus: 0,
    alreadyReversedCredits: 0, purchasedCredits: 600, availableBalance: 2200, isSubscription: true,
    touchSubscription: false })).toMatchObject({ reversed: 0, unrecovered: 600 });
});

it.each(["plans", "credit_ledger", "subscriptions", "refunds", "credit_wallets"])("okuma hatasında durur • %s", async table => {
  const { service, fail, rpc } = fixture();
  fail(table);
  expect((await previewPaymentRefund(service, "p")).ok).toBe(false);
  expect((await applyPaymentRefund(service, input)).ok).toBe(false);
  expect(rpc).not.toHaveBeenCalled();
});

it("eski SQL sürümünde ücret iadesi için ön kilit alınmaz ve yedek yolla bakiye değiştirilmez", async () => {
  const { service, rpc } = fixture();
  rpc.mockResolvedValue({ data: { ok: false, error: "missing_args" }, error: null });
  expect((await insertPendingRefundLock(service, { ...input, actorId: "admin", merchantOid: "cp1" })).ok).toBe(false);
  expect(await applyPaymentRefund(service, input)).toMatchObject({ ok: false, errorStep: "refund_guard" });
  expect(rpc.mock.calls.length).toBeGreaterThan(0);
  for (const [name, args] of rpc.mock.calls) {
    expect(name).toBe("apply_payment_refund");
    expect(args).toMatchObject({ p_payment_id: null, p_source: "schema_probe" });
  }
});

it("SQL gerçek başvuruyu reddederse başka ödül geri alınmaz", async () => {
  const { service, rpc } = fixture();
  rpc.mockImplementation(async (_, args) => ({ data: args.p_source === "schema_probe" ?
    { ok: false, error: "missing_args", period_guard: true } : { ok: false, error: "pending_refund_mismatch" }, error: null }));
  expect((await applyPaymentRefund(service, input)).ok).toBe(false);
  expect(revertReferralPayment).not.toHaveBeenCalled();
});

it("iade kaydı sonucu önizlemeden sonra değişirse eski kısaltmayı göstermez", async () => {
  const { service, tables, rpc } = fixture();
  tables.subscriptions[0].current_period_end = later;
  tables.credit_wallets[0].period_expires_at = later;
  tables.credit_ledger[0].metadata = { ...metadata, expires_at: later };
  expect(await previewPaymentRefund(service, "p")).toMatchObject({
    plan: { shrinkPeriodEnd: "2026-12-31T10:00:00.000Z", reversed: 500 },
  });
  rpc.mockResolvedValueOnce({ data: { ok: false, error: "missing_args", period_guard: true }, error: null })
    .mockResolvedValueOnce({ data: { ok: true, skip_subscription: true, shrink_period_end: null, cancel_subscription: false,
      reversed: 0, to_reverse: 600, unrecovered: 600, is_full: true }, error: null });
  expect(await applyPaymentRefund(service, input)).toMatchObject({
    ok: true, shrinkPeriodEnd: null, reversed: 0, unrecovered: 600, cancelSubscription: false,
  });
});

it.each(["failed", "pending"])("ödenmeyen siparişte iade başlatılamaz • %s", async status => {
  const { service, tables, rpc } = fixture();
  tables.payments[0].status = status;
  expect((await insertPendingRefundLock(service, { ...input, actorId: "admin", merchantOid: "cp1" })).ok).toBe(false);
  expect((await applyPaymentRefund(service, input)).ok).toBe(false);
  expect(rpc).not.toHaveBeenCalled();
});

it("gecikmiş kilit önizlemede kapanmaz, tutarı değiştirilemez, aynı referansla tamamlanabilir", async () => {
  const { service, tables, rpc } = fixture();
  tables.refunds.push({ id: "lock", created_at: start, payment_id: "p", amount_try: 59900,
    reason: JSON.stringify({ kind: "payment_refund", payment_id: "p", state: "pending", ref: "r", merchant_oid: "cp1" }) });
  expect((await previewPaymentRefund(service, "p")).ok).toBe(true);
  expect((await insertPendingRefundLock(service, { ...input, actorId: "admin", merchantOid: "cp1" })).ok).toBe(false);
  for (const change of [{ refundKurus: 29950 }, { providerRef: "wrong" }, { pendingRefundId: "wrong" }]) {
    expect((await applyPaymentRefund(service, { ...input, pendingRefundId: "lock", ...change })).ok).toBe(false);
  }
  expect(rpc).not.toHaveBeenCalled();
  expect((await applyPaymentRefund(service, input)).ok).toBe(true);
  expect(rpc).toHaveBeenLastCalledWith("apply_payment_refund", expect.objectContaining({ p_pending_refund_id: "lock" }));
});
