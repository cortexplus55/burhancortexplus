import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import {
  liveTestModeBlocked,
  paytrHoldReason,
  resolvePaytrTestMode,
} from "@/lib/payments/payment-guard";

const state = vi.hoisted(() => ({
  flag: false,
  readError: false,
  query: vi.fn<(_oid: string) => Promise<Record<string, unknown>>>(),
  rpc: vi.fn(async (_name: string, _args?: unknown) => ({ data: { result: "completed", payer_id: "p1" } as unknown, error: null as unknown })),
  payment: { user_id: "p1", status: "pending", amount_try: 59_900 } as Record<string, unknown> | null,
  auditLog: vi.fn(async (_service: unknown, _params: unknown) => undefined),
  apply: vi.fn(async () => ({ status: "applied", detail: "ok", userId: "u1" })),
}));

vi.mock("@/lib/supabase/server", () => ({
  createServiceClient: () => ({
    rpc: state.rpc,
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: state.payment, error: state.readError ? { code: "timeout" } : null }) }) }) }),
  }),
}));
vi.mock("@/lib/admin/feature-flags", () => ({ isFeatureEnabled: async () => state.flag }));
vi.mock("@/lib/audit", () => ({ auditLog: state.auditLog }));
vi.mock("@/lib/stars/invite", () => ({ awardInviteSubscribed: async () => 0 }));
vi.mock("@/lib/payments/parent-link-confirm", () => ({ confirmParentLinkPayment: async () => undefined }));
vi.mock("@/lib/auth/session-context", () => ({ invalidateSessionUserContext: async () => undefined }));
vi.mock("@/lib/payments/paytr", async (orig) => ({
  ...(await orig<typeof import("@/lib/payments/paytr")>()),
  verifyPaytrCallbackHash: () => true,
  queryPaytrStatus: state.query,
}));
vi.mock("@/lib/billing/revenuecat-apply", () => ({ applyRevenueCatEvent: state.apply }));

beforeEach(() => {
  state.flag = false;
  state.readError = false;
  state.query.mockReset().mockResolvedValue({ ok: true, status: "success", testMode: "0", currency: "TL",
    paymentAmount: "599.00", paymentTotal: "599.00", returns: [] });
  state.payment = { user_id: "p1", status: "pending", amount_try: 59_900 };
  state.rpc.mockClear();
  state.auditLog.mockClear();
  state.apply.mockClear();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("saf kararlar", () => {
  it.each([[undefined, "1"], ["", "1"], [" 0 ", "0"], ["1", "1"], ["evet", "1"]])(
    "test modu %j", (value, expected) => expect(resolvePaytrTestMode(value)).toBe(expected),
  );

  it("yalnız açık canlı ayarıyla production ödemesi başlatılır", () => {
    expect(liveTestModeBlocked({ vercelEnv: "production", testMode: "1" })).toBe(true);
    expect(liveTestModeBlocked({ vercelEnv: "production", testMode: "0" })).toBe(false);
    expect(liveTestModeBlocked({ vercelEnv: "preview", testMode: "1" })).toBe(false);
    expect(liveTestModeBlocked({ vercelEnv: "preview", testMode: "0" })).toBe(true);
  });

  it("eksik veya geçersiz tutar ve test ödemeleri incelemeye ayrılır", () => {
    const base = { status: "success", testModeField: "0", paidKurus: 59_900, expectedKurus: 59_900 };
    expect(paytrHoldReason(base)).toBeNull();
    expect(paytrHoldReason({ ...base, testModeField: "1" })).toBe("test_mode");
    expect(paytrHoldReason({ ...base, paidKurus: 100 })).toBe("amount_mismatch");
    expect(paytrHoldReason({ ...base, paidKurus: 62_000 })).toBeNull();
    expect(paytrHoldReason({ ...base, status: "failed", testModeField: "1" })).toBeNull();
    expect(paytrHoldReason({ ...base, paidKurus: null })).toBe("amount_mismatch");
  });


});

function paytrRequest(fields: Record<string, string>) {
  const form = new FormData();
  for (const [key, value] of Object.entries({ merchant_oid: "cp" + "a".repeat(28), currency: "TL", payment_amount: "59900", status: "success", total_amount: "59900", hash: "h", ...fields })) {
    form.set(key, value);
  }
  return new Request("https://cortexplus.app/api/payments/paytr/callback", { method: "POST", body: form });
}

describe("PayTR bildirimi", () => {
  it("bayrak kapalıyken bile test ödemesi gerçek hak vermez", async () => {
    vi.stubEnv("VERCEL_ENV", "production");
    const { POST } = await import("@/app/api/payments/paytr/callback/route");
    const response = await POST(paytrRequest({ test_mode: "1" }));
    expect(await response.text()).toBe("OK");
    expect(state.rpc).not.toHaveBeenCalled();
  });

  it("bayrak açık: canlıda test ödemesi kredi vermez, incelemeye düşer, PayTR'ye OK döner", async () => {
    vi.stubEnv("VERCEL_ENV", "production");
    state.flag = true;
    const { POST } = await import("@/app/api/payments/paytr/callback/route");
    const response = await POST(paytrRequest({ test_mode: "1" }));
    expect(await response.text()).toBe("OK");
    expect(state.rpc).not.toHaveBeenCalled();
    expect(state.auditLog).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ action: "payment.held_for_review", metadata: expect.objectContaining({ reason: "test_mode" }) }),
    );
  });

  it("bayrak açık: fiyattan az ödenen tutar incelemeye düşer", async () => {
    state.flag = true;
    const { POST } = await import("@/app/api/payments/paytr/callback/route");
    await POST(paytrRequest({ total_amount: "100" }));
    expect(state.rpc).not.toHaveBeenCalled();
    expect(state.auditLog).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ metadata: expect.objectContaining({ reason: "amount_mismatch", expected_kurus: 59_900, paid_kurus: 100 }) }),
    );
  });

  it("bayrak açık: zaten ödenmiş sipariş tekrar incelemeye alınmaz (PayTR yeniden gönderdi)", async () => {
    state.flag = true;
    state.payment = { user_id: "p1", status: "paid", amount_try: 59_900 };
    const { POST } = await import("@/app/api/payments/paytr/callback/route");
    await POST(paytrRequest({ total_amount: "100" }));
    expect(state.rpc).not.toHaveBeenCalled();
  });

  const validFields: Record<string, string>[] = [{}, { test_mode: "0" }];
  it.each(validFields)("sağlayıcıda doğrulanan tutar geçer (%j)", async fields => {
    vi.stubEnv("VERCEL_ENV", "production");
    const { POST } = await import("@/app/api/payments/paytr/callback/route");
    expect((await POST(paytrRequest(fields))).status).toBe(200);
    expect(state.query).toHaveBeenCalledWith("cp" + "a".repeat(28));
    expect(state.rpc).toHaveBeenCalledWith("finalize_paytr_payment", expect.anything());
  });

  it.each([{ testMode: "1" }, { testMode: undefined }, { paymentTotal: "599.01" }, { paymentAmount: "598" },
    { paymentTotal: "5.99e2" }, { currency: "EUR" }, { returns: [{ returnAmountTry: 1 }] }])(
    "sağlayıcı kanıtı eksik veya çelişkili ise teslim yok (%j)", async fields => {
      vi.stubEnv("VERCEL_ENV", "production");
      state.query.mockResolvedValueOnce({ ok: true, status: "success", testMode: "0", currency: "TL",
        paymentAmount: "599", paymentTotal: "599", returns: [], ...fields });
      const { POST } = await import("@/app/api/payments/paytr/callback/route");
      await POST(paytrRequest({}));
      expect(state.rpc).not.toHaveBeenCalled();
    },
  );

  it("taksitli ödeme toplamını bağımsız doğrular", async () => {
    vi.stubEnv("VERCEL_ENV", "production");
    state.query.mockResolvedValueOnce({ ok: true, status: "success", testMode: "0", currency: "TRY",
      paymentAmount: "599", paymentTotal: "612,30", returns: [] });
    const { POST } = await import("@/app/api/payments/paytr/callback/route");
    await POST(paytrRequest({ total_amount: "61230" }));
    expect(state.rpc).toHaveBeenCalledTimes(1);
  });

  it.each(["read", "missing", "offline", "review", "not_ready"])("geçici hatada %s yeniden deneme istenir", async problem => {
    vi.stubEnv("VERCEL_ENV", "production");
    if (problem === "read") state.readError = true;
    if (problem === "missing") state.payment = null;
    if (problem === "offline") state.query.mockRejectedValueOnce(new Error("timeout"));
    if (problem === "review") state.auditLog.mockRejectedValueOnce(new Error("unavailable"));
    if (problem === "not_ready") state.query.mockResolvedValueOnce({ ok: false, status: "error" });
    const { POST } = await import("@/app/api/payments/paytr/callback/route");
    const res = await POST(paytrRequest(problem === "review" ? { test_mode: "1" } : {}));
    expect(res.status).toBe(500);
    expect(state.rpc).not.toHaveBeenCalled();
  });

  const invalidFields: Record<string, string>[] = [{ total_amount: "59900.0" }, { total_amount: "6e4" }, { total_amount: "9007199254740993" },
    { status: "other" }, { payment_amount: "59899" }, { currency: "USD" }, { test_mode: "?" },
    { merchant_oid: "RC123" }];
  it.each(invalidFields)("geçersiz bilgi hak yazmaz (%j)", async fields => {
    vi.stubEnv("VERCEL_ENV", "production");
    const { POST } = await import("@/app/api/payments/paytr/callback/route");
    await POST(paytrRequest(fields));
    expect(state.rpc).not.toHaveBeenCalled();
  });

  it("iade edilmiş siparişe gelen ikinci bildirim işlem başlatmaz", async () => {
    state.payment = { status: "refunded", amount_try: 59900 };
    const { POST } = await import("@/app/api/payments/paytr/callback/route");
    for (const status of ["failed", "success"]) expect((await POST(paytrRequest({ status }))).status).toBe(200);
    expect(state.rpc).not.toHaveBeenCalled();
  });
});

describe("RevenueCat bildirimi", () => {
  function rcRequest(environment?: string, store = "PLAY_STORE") {
    return new Request("https://cortexplus.app/api/webhooks/revenuecat", {
      method: "POST",
      headers: { authorization: "Bearer sir", "content-type": "application/json" },
      body: JSON.stringify({
        event: {
          id: "ev1",
          type: "INITIAL_PURCHASE",
          app_user_id: "11111111-1111-4111-8111-111111111111",
          product_id: "plus_monthly",
          transaction_id: "tx1",
          environment, store,
          period_type: "NORMAL",
        },
      }),
    });
  }

  it("bayrak açık, canlıda SANDBOX: uygulanmaz, kaydedilir", async () => {
    vi.stubEnv("REVENUECAT_WEBHOOK_SECRET", "sir");
    vi.stubEnv("VERCEL_ENV", "production");
    state.flag = true;
    const { POST } = await import("@/app/api/webhooks/revenuecat/route");
    const response = await POST(rcRequest("SANDBOX"));
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ status: "ignored", detail: "sandbox_in_production" });
    expect(state.apply).not.toHaveBeenCalled();
    expect(state.auditLog).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ action: "payment.store_sandbox_ignored" }));
  });

  it.each(["SANDBOX", "UNKNOWN", "sandbox", "", undefined])(
    "canlıda %s bildirimi istisna veya bayrakla geçirilemez", async environment => {
      vi.stubEnv("REVENUECAT_WEBHOOK_SECRET", "sir");
      vi.stubEnv("VERCEL_ENV", "production");
      vi.stubEnv("REVENUECAT_ALLOW_SANDBOX", "1");
      const { POST } = await import("@/app/api/webhooks/revenuecat/route");
      for (const flag of [false, true]) {
        state.flag = flag;
        expect((await POST(rcRequest(environment))).status).toBe(200);
      }
      expect(state.apply).not.toHaveBeenCalled();
    },
  );

  it("canlıda yalnız iki desteklenen mağaza uygulanır", async () => {
    vi.stubEnv("REVENUECAT_WEBHOOK_SECRET", "sir");
    vi.stubEnv("VERCEL_ENV", "production");
    const { POST } = await import("@/app/api/webhooks/revenuecat/route");
    for (const store of ["", "TEST_STORE", "STRIPE", "MAC_APP_STORE"]) await POST(rcRequest("PRODUCTION", store));
    expect(state.apply).not.toHaveBeenCalled();
    for (const store of ["APP_STORE", "PLAY_STORE"]) await POST(rcRequest("PRODUCTION", store));
    expect(state.apply).toHaveBeenCalledTimes(2);
  });

  it("önizlemede SANDBOX için ayrı doğrulanmış veritabanı gerekir", async () => {
    vi.stubEnv("REVENUECAT_WEBHOOK_SECRET", "sir");
    vi.stubEnv("VERCEL_ENV", "preview");
    vi.stubEnv("REVENUECAT_ALLOW_SANDBOX", "1");
    const { POST } = await import("@/app/api/webhooks/revenuecat/route");
    const { EXPECTED_SUPABASE_PROJECT_REF: live } = await import("@/lib/supabase/config-check");
    vi.stubEnv("REVENUECAT_SANDBOX_PROJECT_REF", live);
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://" + live + ".supabase.co");
    await POST(rcRequest("SANDBOX"));
    vi.stubEnv("REVENUECAT_SANDBOX_PROJECT_REF", "x".repeat(20));
    await POST(rcRequest("SANDBOX"));
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://" + "x".repeat(20) + ".supabase.co");
    await POST(rcRequest("PRODUCTION"));
    expect(state.apply).not.toHaveBeenCalled();
    await POST(rcRequest("SANDBOX"));
    expect(state.apply).toHaveBeenCalledTimes(1);
  });
});

describe("kaynak kuralları", () => {
  it("yönetici sorgusu yalnızca okur, denetim kaydından kredi vermez", () => {
    const actions = readFileSync("src/app/admin/odeme-inceleme-actions.ts", "utf8");
    expect(actions).not.toContain("finalize_paytr_payment");
    expect(actions).not.toContain("approveHeldPayment");
    expect(actions).toMatch(/export async function recheckPaytrPayment[\s\S]{0,200}requireAdminActor\(\)/);
  });
});
