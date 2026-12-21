import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Row = Record<string, unknown>;

const db = vi.hoisted(() => ({
  payments: [] as Row[],
  plans: [] as Row[],
  refunds: [] as Row[],
  credit_ledger: [] as Row[],
  credit_wallets: [] as Row[],
  subscriptions: [] as Row[],
  notifications: [] as Row[],
  rpc: vi.fn(),
  user: null as { id: string } | null,
  adminRow: null as { role: string } | null,
  creditFailOnce: false,
}));

function matches(row: Row, filters: [string, unknown][]) {
  return filters.every(([k, v]) => row[k] === v);
}

function tableApi(name: keyof typeof db) {
  const filters: [string, unknown][] = [];
  let writePayload: Row | null = null;
  let op: "select" | "update" | "insert" = "select";

  const api: Record<string, unknown> = {
    select: () => api,
    eq: (col: string, val: unknown) => {
      filters.push([col, val]);
      return api;
    },
    in: () => api,
    order: () => api,
    limit: () => api,
    update: (payload: Row) => {
      op = "update";
      writePayload = payload;
      return api;
    },
    insert: (payload: Row) => {
      op = "insert";
      writePayload = payload;
      return api;
    },
    maybeSingle: async () => {
      if (op === "insert" && writePayload) {
        const row = {
          id: `id-${Math.random().toString(36).slice(2, 8)}`,
          created_at: new Date().toISOString(),
          ...writePayload,
        };
        (db[name] as Row[]).push(row);
        return { data: row, error: null };
      }
      if (op === "update" && writePayload) {
        const rows = db[name] as Row[];
        const idx = rows.findIndex((r) => matches(r, filters));
        if (idx >= 0) rows[idx] = { ...rows[idx], ...writePayload };
        return { data: idx >= 0 ? rows[idx] : null, error: null };
      }
      const found = (db[name] as Row[]).find((r) => matches(r, filters)) ?? null;
      return { data: found, error: null };
    },
    then: (
      resolve: (v: unknown) => void,
      reject?: (e: unknown) => void,
    ) => {
      try {
        if (op === "insert" && writePayload) {
          const row = {
            id: `id-${Math.random().toString(36).slice(2, 8)}`,
            created_at: new Date().toISOString(),
            ...writePayload,
          };
          (db[name] as Row[]).push(row);
          resolve({ data: [row], error: null });
          return;
        }
        if (op === "update" && writePayload) {
          const rows = db[name] as Row[];
          for (let i = 0; i < rows.length; i++) {
            if (matches(rows[i], filters)) {
              rows[i] = { ...rows[i], ...writePayload };
            }
          }
          resolve({ data: null, error: null });
          return;
        }
        const rows = (db[name] as Row[]).filter((r) => matches(r, filters));
        resolve({ data: rows, error: null });
      } catch (e) {
        reject?.(e);
      }
    },
  };
  return api;
}

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: db.user } }) },
    // 6 Kasım 2026: rol SQL `is_admin` / `is_founder` ile okunuyor.
    rpc: async (name: string) => ({ data: name === "is_admin" ? db.adminRow != null : false, error: null }),
    from: (table: string) => {
      if (table === "user_roles") {
        return {
          select: () => ({
            eq: () => ({
              eq: () => ({
                is: () => ({
                  maybeSingle: async () => ({
                    data: db.adminRow,
                    error: null,
                  }),
                }),
              }),
            }),
          }),
        };
      }
      return tableApi(table as keyof typeof db);
    },
  }),
  createServiceClient: () => ({
    rpc: db.rpc,
    from: (table: string) => tableApi(table as keyof typeof db),
  }),
}));

vi.mock("@/lib/auth/session-context", () => ({ invalidateSessionUserContext: vi.fn() }));
vi.mock("@/lib/credits/referral-v2", () => ({ revertReferralPayment: vi.fn() }));
vi.mock("@/lib/audit", () => ({ auditLog: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/email/smtp", () => ({ verifySmtpConnection: vi.fn() }));

const paytr = vi.hoisted(() => ({
  requestPaytrRefund: vi.fn(),
  queryPaytrStatus: vi.fn(),
}));
vi.mock("@/lib/payments/paytr", async () => {
  const actual = await vi.importActual<typeof import("@/lib/payments/paytr")>(
    "@/lib/payments/paytr",
  );
  return {
    ...actual,
    requestPaytrRefund: paytr.requestPaytrRefund,
    queryPaytrStatus: paytr.queryPaytrStatus,
  };
});

const PAYMENT_ID = "11111111-1111-4111-8111-111111111111";
const USER_ID = "22222222-2222-4222-8222-222222222222";
const ACTOR_ID = "55555555-5555-4555-8555-555555555555";

function resetDb() {
  db.payments = [];
  db.plans = [];
  db.refunds = [];
  db.credit_ledger = [];
  db.credit_wallets = [];
  db.subscriptions = [];
  db.notifications = [];
  db.creditFailOnce = false;
  db.rpc.mockReset();
  // Taklit yalnız bu testlerdeki eski Ek Kredi siparişini ve dönem kesilmeyen
  // geçmiş kayıtları modeller. Gerçek dönem hesabı SQL testleriyle doğrulanır.
  db.rpc.mockImplementation(async (name: string, args: Row) => {
    if (name !== "apply_payment_refund") throw new Error(name);
    if (args.p_source === "schema_probe") {
      return { data: { ok: false, error: "missing_args", period_guard: true }, error: null };
    }
    const payment = db.payments.find(p => p.id === args.p_payment_id)!;
    const wallet = db.credit_wallets.find(w => w.user_id === payment.beneficiary_user_id)!;
    const lock = db.refunds.find(r => r.id === args.p_pending_refund_id);
    if (args.p_pending_refund_id && (!lock || lock.payment_id !== payment.id ||
        lock.amount_try !== args.p_refund_kurus || JSON.parse(String(lock.reason)).ref !== args.p_provider_ref)) {
      return { data: { ok: false, error: "pending_refund_mismatch" }, error: null };
    }
    if (db.creditFailOnce) {
      db.creditFailOnce = false;
      return { data: null, error: { message: "credit_adjust_balance" } };
    }
    const purchased = db.credit_ledger.find(r => r.idempotency_key === "pay_" + payment.merchant_oid);
    const amount = Number(args.p_refund_kurus);
    const toReverse = Math.floor(Number(purchased?.delta ?? 0) * amount / Number(payment.amount_try));
    const reversed = Math.min(toReverse, Number(wallet.bonus_topup_credits ?? 0));
    const isFull = amount === payment.amount_try;
    if (reversed > 0) {
      wallet.bonus_topup_credits = Number(wallet.bonus_topup_credits) - reversed;
      wallet.balance = Number(wallet.balance) - reversed;
      db.credit_ledger.push({ user_id: wallet.user_id, delta: -reversed, entry_type: "adjustment",
        idempotency_key: "payment_refund:" + payment.merchant_oid + ":" + (isFull ? "full" : args.p_provider_ref) });
    }
    if (isFull) payment.status = "refunded";
    const refund: Row = lock ?? { id: "ref-" + db.refunds.length, payment_id: payment.id, amount_try: amount };
    const result = { ok: true, refund_id: refund.id, reversed, unrecovered: toReverse - reversed, to_reverse: toReverse,
      is_full: isFull, cancel_subscription: false, shrink_period_end: null, skip_subscription: true };
    refund.reason = JSON.stringify({ ...result, state: "applied", kind: "payment_refund", source: args.p_source,
      payment_id: payment.id, merchant_oid: payment.merchant_oid, ref: args.p_provider_ref });
    if (!lock) db.refunds.push(refund);
    return { data: result, error: null };
  });
}

function seedCreditPack(balance = 150, purchased = 150) {
  db.payments = [
    {
      id: PAYMENT_ID,
      status: "paid",
      user_id: USER_ID,
      beneficiary_user_id: USER_ID,
      plan_id: "plan-credit",
      merchant_oid: "cpcreditpack01",
      amount_try: 15000,
    },
  ];
  db.plans = [
    {
      id: "plan-credit",
      credit_amount: 150,
      is_premium: false,
      tier: null,
      period_days: null,
      name: "ek-kredi-150",
    },
  ];
  db.credit_ledger = [
    {
      id: "led-purchase",
      user_id: USER_ID,
      delta: purchased,
      entry_type: "purchase",
      idempotency_key: "pay_cpcreditpack01",
    },
  ];
  // Ek Kredi paketi: kredi süresiz havuzda (bonus_topup_credits); `balance` toplamın aynası.
  db.credit_wallets = [{ user_id: USER_ID, balance, reserved: 0, period_credits: 0, bonus_topup_credits: balance }];
}

function seedPlusPaymentActiveSigma(opts?: {
  paymentStatus?: string;
  periodEnd?: string;
}) {
  db.payments = [
    {
      id: PAYMENT_ID,
      status: opts?.paymentStatus ?? "paid",
      user_id: USER_ID,
      beneficiary_user_id: USER_ID,
      plan_id: "plan-plus",
      merchant_oid: "cpplusold0001",
      amount_try: 59900,
    },
  ];
  db.plans = [
    {
      id: "plan-plus",
      credit_amount: 0,
      is_premium: true,
      tier: "plus",
      period_days: 30,
      name: "Plus",
    },
  ];
  db.credit_wallets = [
    {
      user_id: USER_ID,
      balance: 0,
      reserved: 0,
      free_allowance_remaining: 400,
    },
  ];
  db.subscriptions = [
    {
      id: "sub-1",
      user_id: USER_ID,
      plan_id: "plan-sigma",
      status: "active",
      current_period_end:
        opts?.periodEnd ??
        new Date(Date.now() + 10 * 86400000).toISOString(),
    },
  ];
}

function appliedRefundCount() {
  return db.refunds.filter((r) => {
    try {
      return JSON.parse(String(r.reason)).state === "applied";
    } catch {
      return false;
    }
  }).length;
}

function applyingRefundCount() {
  return db.refunds.filter((r) => {
    try {
      return JSON.parse(String(r.reason)).state === "applying";
    } catch {
      return false;
    }
  }).length;
}

const {
  markPaymentRefunded,
  recordExternalRefund,
  reconcilePaymentWithPaytr,
} = await import("@/app/admin/actions");
const { applyPaymentRefund, previewPaymentRefund } = await import("@/lib/payments/refund");
const { createServiceClient } = await import("@/lib/supabase/server");

beforeEach(() => {
  db.user = { id: ACTOR_ID };
  db.adminRow = { role: "admin" };
  resetDb();
  paytr.requestPaytrRefund.mockReset();
  paytr.queryPaytrStatus.mockReset();
});

describe("B1 resume after partial failure", () => {
  it("kredi adımı bir kez düşerse applied yazılmaz; retry tamamlar", async () => {
    seedCreditPack(150);
    // Eski sürümden yarım kalan kayıt. SQL hatasında işlem tümüyle geri alınır.
    db.refunds.push({ id: "ref-old", payment_id: PAYMENT_ID, amount_try: 15000, created_at: "2026-01-01T00:00:00Z",
      reason: JSON.stringify({ kind: "payment_refund", state: "applying", ref: "ref-b1", payment_id: PAYMENT_ID,
        merchant_oid: "cpcreditpack01", source: "admin" }) });
    db.creditFailOnce = true;
    const service = createServiceClient();

    const first = await applyPaymentRefund(service, {
      paymentId: PAYMENT_ID,
      refundKurus: 15000,
      source: "admin",
      providerRef: "ref-b1",
      actorId: ACTOR_ID,
    });
    expect(first.ok).toBe(false);
    expect(first.errorStep).toBe("rpc");
    expect(appliedRefundCount()).toBe(0);
    expect(applyingRefundCount()).toBe(1);
    expect(db.credit_wallets[0].balance).toBe(150);
    expect(db.payments[0].status).toBe("paid");

    const second = await applyPaymentRefund(service, {
      paymentId: PAYMENT_ID,
      refundKurus: 15000,
      source: "admin",
      providerRef: "ref-b1",
      actorId: ACTOR_ID,
    });
    expect(second.ok).toBe(true);
    expect(second.noop).not.toBe(true);
    expect(second.reversed).toBe(150);
    expect(db.credit_wallets[0].balance).toBe(0);
    expect(appliedRefundCount()).toBe(1);
    expect(db.payments[0].status).toBe("refunded");
  });
});

describe("B2/B3 reconcile by amount delta", () => {
  it("reference_no yokken reconcile ×2 → tek uygulama (B2)", async () => {
    seedCreditPack(150);
    paytr.queryPaytrStatus.mockResolvedValue({
      ok: true,
      status: "success",
      paymentAmount: "150,00", paymentTotal: "150,00", currency: "TL", testMode: "0",
      returns: [{ returnAmountTry: 50, referenceNo: undefined, raw: {} }],
      raw: {},
    });

    const a = await reconcilePaymentWithPaytr(PAYMENT_ID);
    const b = await reconcilePaymentWithPaytr(PAYMENT_ID);
    expect(a.ok).toBe(true);
    expect(b.ok).toBe(true);
    expect(appliedRefundCount()).toBe(1);
    expect(db.credit_wallets[0].balance).toBe(100);
    expect(db.payments[0].status).toBe("paid");
  });

  it("kaydet sonra kontrol et çift saymaz (B3)", async () => {
    seedCreditPack(150);
    const recorded = await recordExternalRefund({
      paymentId: PAYMENT_ID,
      amountKurus: 7500,
      // ref yok — eski bug random üretirdi
    });
    expect(recorded.ok).toBe(true);
    expect(db.credit_wallets[0].balance).toBe(75);

    paytr.queryPaytrStatus.mockResolvedValue({
      ok: true,
      status: "success",
      paymentAmount: "150,00", paymentTotal: "150,00", currency: "TL", testMode: "0",
      returns: [{ returnAmountTry: 75, referenceNo: undefined, raw: {} }],
      raw: {},
    });

    const recon = await reconcilePaymentWithPaytr(PAYMENT_ID);
    expect(recon.ok).toBe(true);
    expect(recon.appliedCount).toBe(0);
    expect(appliedRefundCount()).toBe(1);
    expect(db.credit_wallets[0].balance).toBe(75);
    expect(db.payments[0].status).toBe("paid");
  });
});

describe("PayTR kısmi iade mutabakatı", () => {
  const reply = { status: "success", merchant_oid: "cpcreditpack01", currency: "TRY",
    payment_amount: "150,00", payment_total: "150.00", test_mode: "0" };
  let reference: string;
  let pendingId: unknown;

  beforeEach(async () => {
    seedCreditPack(150);
    vi.stubEnv("VERCEL_ENV", "production");
    vi.stubEnv("PAYTR_MERCHANT_ID", "test");
    vi.stubEnv("PAYTR_MERCHANT_KEY", "test");
    vi.stubEnv("PAYTR_MERCHANT_SALT", "test");
    vi.stubGlobal("fetch", vi.fn());
    const actual = await vi.importActual<typeof import("@/lib/payments/paytr")>("@/lib/payments/paytr");
    paytr.queryPaytrStatus.mockImplementation(actual.queryPaytrStatus);
    paytr.requestPaytrRefund.mockResolvedValue({ ok: false, failure: "uncertain", status: "error" });
    expect(await markPaymentRefunded(PAYMENT_ID, 3000)).toMatchObject({ ok: false, errorStep: "paytr_uncertain" });
    reference = JSON.parse(String(db.refunds[0].reason)).ref;
    pendingId = db.refunds[0].id;
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("doğru referans ve tutar eski kilidi kapatır, tekrar saymaz, sonraki kısmi iadeyi açar", async () => {
    vi.mocked(fetch).mockImplementation(async () => Response.json({ ...reply,
      returns: [{ reference_no: reference, return_amount: "30,00", return_ref_num: "bank" }] }));
    expect(await reconcilePaymentWithPaytr(PAYMENT_ID)).toMatchObject({ ok: true, appliedCount: 1, deltaKurus: 3000 });
    expect(db.rpc).toHaveBeenLastCalledWith("apply_payment_refund", expect.objectContaining({
      p_provider_ref: reference, p_pending_refund_id: pendingId, p_refund_kurus: 3000,
    }));
    expect(db.refunds).toHaveLength(1);
    expect(appliedRefundCount()).toBe(1);
    expect(await reconcilePaymentWithPaytr(PAYMENT_ID)).toMatchObject({ ok: true, appliedCount: 0 });
    expect(db.credit_wallets[0].balance).toBe(120);
    expect(paytr.requestPaytrRefund).toHaveBeenCalledTimes(1);
    paytr.requestPaytrRefund.mockResolvedValue({ ok: true, status: "success", raw: {} });
    expect((await markPaymentRefunded(PAYMENT_ID, 2000)).ok).toBe(true);
    expect(db.credit_wallets[0].balance).toBe(100);
  });

  it("eski kısmi iade tutarını yeniden kesmeden, sadece yeni kilidi kapatır", async () => {
    db.refunds.push({ id: "prior", payment_id: PAYMENT_ID, amount_try: 1000, created_at: "2026-01-01T00:00:00Z",
      reason: JSON.stringify({ kind: "payment_refund", state: "applied", ref: "prior", payment_id: PAYMENT_ID,
        merchant_oid: "cpcreditpack01", source: "admin", reversed: 10, unrecovered: 0, to_reverse: 10 }) });
    Object.assign(db.credit_wallets[0], { balance: 140, bonus_topup_credits: 140 });
    vi.mocked(fetch).mockResolvedValue(Response.json({ ...reply, payment_total: "160", test_mode: 0,
      returns: [{ reference_no: "prior", return_amount: "10,00" }, { reference_no: reference, return_amount: 30 }] }));
    expect(await reconcilePaymentWithPaytr(PAYMENT_ID)).toMatchObject({
      ok: true, appliedCount: 1, paytrTotalKurus: 4000, alreadyRefundedKurus: 1000, deltaKurus: 3000,
    });
    expect(db.refunds).toHaveLength(2);
    expect(appliedRefundCount()).toBe(2);
    expect(db.credit_wallets[0].balance).toBe(110);
  });

  it.each([
    ["referans yok", () => ({ returns: [{ return_amount: 30 }] })],
    ["banka numarası", () => ({ returns: [{ return_amount: 30, return_ref_num: reference }] })],
    ["başka iade", () => ({ returns: [{ return_amount: 30, reference_no: "other" }] })],
    ["tekrar", () => ({ returns: [15, 15].map(return_amount => ({ return_amount, reference_no: reference })) })],
    ["farklı tutar", () => ({ returns: [{ return_amount: 31, reference_no: reference }] })],
    ["bozuk tutar", () => ({ returns: [{ return_amount: "3e1", reference_no: reference }] })],
    ["çelişkili tutar", () => ({ returns: [{ return_amount: 30, amount: 25, reference_no: reference }] })],
    ["fazladan işlem", () => ({ returns: [{ return_amount: 30, reference_no: reference }, { return_amount: 1 }] })],
    ["işlemsiz kayıt", () => ({ returns: [] })],
    ["onaysız iade", () => ({ returns: [{ return_amount: 30, reference_no: reference, status: "pending" }] })],
    ["sipariş uyuşmazlığı", () => ({ merchant_oid: "other" })],
    ["sipariş fiyatı", () => ({ payment_amount: 180 })],
    ["bilimsel gösterim", () => ({ payment_amount: "1.5e2" })],
    ["hatalı binlik ayraç", () => ({ payment_amount: "1.50,00" })],
    ["kuruş altı tutar", () => ({ payment_amount: "150.001" })],
    ["eksik tahsilat", () => ({ payment_total: 149.99 })],
    ["döviz", () => ({ currency: "EUR" })],
    ["test tahsilatı", () => ({ test_mode: "1" })],
    ["bilinmeyen kip", () => ({ test_mode: undefined })],
    ["HTTP hatası", () => ({})],
  ] as const)("belirsizse kilit ve bakiye korunur • %s", async (label, patch) => {
    vi.mocked(fetch).mockResolvedValue(Response.json({
      ...reply, returns: [{ return_amount: 30, reference_no: reference }], ...patch(),
    }, { status: label === "HTTP hatası" ? 502 : 200 }));
    expect((await reconcilePaymentWithPaytr(PAYMENT_ID)).ok).toBe(false);
    expect(db.refunds).toHaveLength(1);
    expect(JSON.parse(String(db.refunds[0].reason)).state).toBe("pending");
    expect(db.credit_wallets[0].balance).toBe(150);
    expect(paytr.requestPaytrRefund).toHaveBeenCalledTimes(1);
    expect(db.rpc.mock.calls.map(([, args]) => args.p_source)).toEqual(["schema_probe"]);
  });
});

describe("B5 legacy refunded payment", () => {
  it("eski refunded Plus kaydı yeni aboneliği iptal etmez", async () => {
    seedPlusPaymentActiveSigma({ paymentStatus: "refunded" });
    // refunds yok → legacy
    const service = createServiceClient();
    const result = await applyPaymentRefund(service, {
      paymentId: PAYMENT_ID,
      refundKurus: 59900,
      source: "admin",
      providerRef: "legacy-plus",
      actorId: ACTOR_ID,
    });
    expect(result.ok).toBe(true);
    expect(result.cancelSubscription).toBe(false);
    expect(db.subscriptions[0].status).toBe("active");
    expect(db.credit_wallets[0].free_allowance_remaining).toBe(400);
  });

  it("eski Plus iadesi yeni Sigma dönemini ve bakiyesini korur, güvenli SQL yoksa PayTR çağrılmaz", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      vi.setSystemTime(new Date("2026-12-21T10:00:00Z"));
      db.rpc.mockResolvedValue({ data: null, error: { code: "42883", message: "function does not exist" } });
      const oldEnd = "2026-12-01T10:00:00Z";
      const newEnd = "2027-01-01T10:00:00Z";
      seedPlusPaymentActiveSigma({ paymentStatus: "paid", periodEnd: newEnd });
      db.plans[0].slug = "plus-aylik";
      db.plans.push({ id: "plan-sigma", slug: "sigma-aylik", tier: "sigma", is_premium: true, period_days: 30 });
      db.payments[0].created_at = "2026-11-01T10:00:00Z";
      db.payments.push({ ...db.payments[0], id: "sigma-new", plan_id: "plan-sigma", amount_try: 199900,
        merchant_oid: "cpsigmanew", created_at: "2026-12-02T10:00:00Z" });
      db.credit_ledger = db.payments.map((row, i) => ({
        id: "ledger-" + i, user_id: USER_ID, entry_type: "period_grant", amount: i ? 2200 : 600,
        created_at: row.created_at, idempotency_key: "paytr:" + row.merchant_oid,
        metadata: { payment_id: row.id, beneficiary: USER_ID, merchant_oid: row.merchant_oid,
          plan: db.plans[i].slug, expires_at: i ? newEnd : oldEnd },
      }));
      Object.assign(db.credit_wallets[0], { period_credits: 1800, period_expires_at: newEnd, bonus_topup_credits: 50, balance: 1850 });
      const service = createServiceClient();
      const preview = await previewPaymentRefund(service, PAYMENT_ID, 59900);
      expect(preview).toMatchObject({ ok: true, touchSubscription: false, availableBalance: 0,
        plan: { reversed: 0, unrecovered: 600, skipSubscription: true, cancelSubscription: false, shrinkPeriodEnd: null } });
      expect((await markPaymentRefunded(PAYMENT_ID)).ok).toBe(false);
      expect(paytr.requestPaytrRefund).not.toHaveBeenCalled();
      const result = await applyPaymentRefund(service, {
        paymentId: PAYMENT_ID, refundKurus: 59900, source: "admin", providerRef: "plus-old", actorId: ACTOR_ID,
      });
      expect(result).toMatchObject({ ok: false, errorStep: "refund_guard" });
      expect(db.subscriptions[0]).toMatchObject({ status: "active", plan_id: "plan-sigma", current_period_end: newEnd });
      expect(db.credit_wallets[0]).toMatchObject({ period_credits: 1800, bonus_topup_credits: 50, balance: 1850 });
      expect(db.refunds).toHaveLength(0);
      expect(db.payments.map(row => row.status)).toEqual(["paid", "paid"]);
      expect(db.credit_ledger).toHaveLength(2);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("markPaymentRefunded locks", () => {
  it("eski Ek Kredi siparişinde de dönem kontrolü yoksa PayTR ve genel kredi kesintisi kapalıdır", async () => {
    seedCreditPack(150);
    db.rpc.mockResolvedValue({ data: null, error: { code: "42883", message: "function does not exist" } });
    expect((await markPaymentRefunded(PAYMENT_ID)).ok).toBe(false);
    expect(paytr.requestPaytrRefund).not.toHaveBeenCalled();
    expect(db.refunds).toHaveLength(0);
    expect(db.credit_wallets[0].balance).toBe(150);
    expect(db.rpc.mock.calls.map(([name]) => name)).toEqual(["apply_payment_refund"]);
  });

  it("PayTR dönüşünde SQL kaybolursa kilit korunur ve ikinci kez para gönderilmez", async () => {
    seedCreditPack(150);
    paytr.requestPaytrRefund.mockImplementationOnce(async () => {
      db.rpc.mockResolvedValue({ data: null, error: { code: "42883", message: "function does not exist" } });
      return { ok: true, status: "success", raw: {} };
    });
    expect(await markPaymentRefunded(PAYMENT_ID)).toMatchObject({ ok: false, errorStep: "refund_guard" });
    expect((await markPaymentRefunded(PAYMENT_ID)).ok).toBe(false);
    expect(paytr.requestPaytrRefund).toHaveBeenCalledTimes(1);
    expect(db.credit_wallets[0].balance).toBe(150);
    expect(db.payments[0].status).toBe("paid");
    expect(db.refunds).toHaveLength(1);
    expect(JSON.parse(String(db.refunds[0].reason)).state).toBe("pending");
    expect(db.rpc.mock.calls.map(([, args]) => args.p_source)).toEqual(["schema_probe", "schema_probe"]);
  });

  it("T9: Promise.all çift çağrı → PayTR en fazla 1 (gerçek yarış)", async () => {
    seedCreditPack(150);
    paytr.requestPaytrRefund.mockImplementation(
      async () =>
        new Promise((resolve) =>
          setTimeout(
            () => resolve({ ok: true, status: "success", raw: {} }),
            30,
          ),
        ),
    );

    const results = await Promise.all([
      markPaymentRefunded(PAYMENT_ID),
      markPaymentRefunded(PAYMENT_ID),
    ]);

    expect(paytr.requestPaytrRefund).toHaveBeenCalledTimes(1);
    const oks = results.filter((r) => r.ok).length;
    expect(oks).toBe(1);
  });

  describe("PayTR yanıtı ve iade kilidi", () => {
    beforeEach(async () => {
      seedCreditPack(150);
      vi.stubEnv("PAYTR_MERCHANT_ID", "test");
      vi.stubEnv("PAYTR_MERCHANT_KEY", "test");
      vi.stubEnv("PAYTR_MERCHANT_SALT", "test");
      vi.stubGlobal("fetch", vi.fn());
      const actual = await vi.importActual<typeof import("@/lib/payments/paytr")>("@/lib/payments/paytr");
      paytr.requestPaytrRefund.mockImplementation(actual.requestPaytrRefund);
    });
    afterEach(() => {
      vi.unstubAllGlobals();
      vi.unstubAllEnvs();
    });

    it.each([
      ["zaman aşımı", null, 200],
      ["bozuk yanıt", "<error>", 200],
      ["eksik durum", "{}", 200],
      ["geçici hata", '{"status":"error","err_msg":"gateway"}', 502],
      ["belirsiz ret", '{"status":"error"}', 200],
      ["farklı referans", '{"status":"success","reference_no":"other"}', 200],
      ["başka isteğin reddi", '{"status":"error","err_msg":"ret","reference_no":"other"}', 200],
      ["farklı sipariş", '{"status":"success","merchant_oid":"other"}', 200],
      ["farklı tutar", '{"status":"success","return_amount":"149.99"}', 200],
    ] as const)("teyitsiz iade tekrar gönderilmez • %s", async (_, body, status) => {
      if (body === null) vi.mocked(fetch).mockRejectedValue(new Error("timeout"));
      else vi.mocked(fetch).mockResolvedValue(new Response(body, { status }));
      expect(await markPaymentRefunded(PAYMENT_ID)).toMatchObject({
        ok: false, errorStep: "paytr_uncertain", error: expect.stringContaining("PayTR'den kontrol et"),
      });
      expect((await markPaymentRefunded(PAYMENT_ID)).ok).toBe(false);
      expect(fetch).toHaveBeenCalledTimes(1);
      expect(db.refunds).toHaveLength(1);
      expect(JSON.parse(String(db.refunds[0].reason)).state).toBe("pending");
      expect(db.credit_wallets[0].balance).toBe(150);
      expect(db.payments[0].status).toBe("paid");
    });

    it.each(["kesin ret", "gönderilmedi"])("T10 kilit kalkar, defter değişmez • %s", async reason => {
      if (reason === "gönderilmedi") vi.stubEnv("PAYTR_MERCHANT_ID", "");
      vi.mocked(fetch).mockResolvedValue(new Response('{"status":"error","err_msg":"test mode"}'));
      expect((await markPaymentRefunded(PAYMENT_ID)).ok).toBe(false);
      expect(fetch).toHaveBeenCalledTimes(reason === "gönderilmedi" ? 0 : 1);
      expect(JSON.parse(String(db.refunds[0].reason)).state).toBe("failed");
      expect(db.credit_wallets[0].balance).toBe(150);
      expect(db.payments[0].status).toBe("paid");
      vi.stubEnv("PAYTR_MERCHANT_ID", "test");
      vi.mocked(fetch).mockImplementation(async (_, init) => {
        const sent = new URLSearchParams(String(init?.body));
        return Response.json({ status: "success", merchant_oid: sent.get("merchant_oid"),
          reference_no: sent.get("reference_no"), return_amount: sent.get("return_amount") });
      });
      expect((await markPaymentRefunded(PAYMENT_ID)).ok).toBe(true);
      expect(appliedRefundCount()).toBe(1);
    });
  });

  it("geçersiz tutar reddedilir", async () => {
    seedCreditPack(150);
    const result = await markPaymentRefunded(PAYMENT_ID, Number.NaN as unknown as number);
    expect(result.ok).toBe(false);
    expect(paytr.requestPaytrRefund).not.toHaveBeenCalled();
  });
});

describe("idempotency + errors", () => {
  it("T8: aynı ref iki kez → ikinci noop", async () => {
    seedCreditPack(150);
    const service = createServiceClient();
    const first = await applyPaymentRefund(service, {
      paymentId: PAYMENT_ID,
      refundKurus: 15000,
      source: "admin",
      providerRef: "ref-same",
      actorId: ACTOR_ID,
    });
    expect(first.ok).toBe(true);
    const second = await applyPaymentRefund(service, {
      paymentId: PAYMENT_ID,
      refundKurus: 15000,
      source: "admin",
      providerRef: "ref-same",
      actorId: ACTOR_ID,
    });
    expect(second.noop).toBe(true);
    expect(
      db.credit_ledger.filter((l) =>
        String(l.idempotency_key).startsWith("payment_refund:"),
      ),
    ).toHaveLength(1);
  });

  it("T15 wallet_not_found → applied yazılmaz", async () => {
    seedCreditPack(150);
    db.rpc.mockResolvedValueOnce({ data: { ok: false, error: "missing_args", period_guard: true }, error: null })
      .mockResolvedValueOnce({ data: null, error: { message: "wallet_not_found" } });
    const service = createServiceClient();
    const result = await applyPaymentRefund(service, {
      paymentId: PAYMENT_ID,
      refundKurus: 15000,
      source: "admin",
      providerRef: "err-wallet",
      actorId: ACTOR_ID,
    });
    expect(result.ok).toBe(false);
    expect(result.errorStep).toBe("rpc");
    expect(appliedRefundCount()).toBe(0);
    expect(applyingRefundCount()).toBe(0);
    expect(db.credit_wallets[0].balance).toBe(150);
    expect(db.payments[0].status).toBe("paid");
  });
});

describe("T16 spent credits", () => {
  it("120 bakiye / 150 satın alma → 120 reverse, 30 unrecovered", async () => {
    seedCreditPack(120, 150);
    const service = createServiceClient();
    const result = await applyPaymentRefund(service, {
      paymentId: PAYMENT_ID,
      refundKurus: 15000,
      source: "admin",
      providerRef: "full-spent",
      actorId: ACTOR_ID,
    });
    expect(result.reversed).toBe(120);
    expect(result.unrecovered).toBe(30);
    expect(db.credit_wallets[0].balance).toBe(0);
    expect(db.payments[0].status).toBe("refunded");
  });
});
