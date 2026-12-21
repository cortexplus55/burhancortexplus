import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import {
  liveTestModeBlocked,
  paytrHoldReason,
  resolvePaytrTestMode,
} from "@/lib/payments/payment-guard";

/*
  G2 (17 Aralık 2026): ödeme güvenliği, `payment_guard_v2` bayrağı arkasında. Bayrak kapalıyken bugünkü davranış:
  test modu varsayılanı "1", test ve SANDBOX ödemesi uygulanır, tutar farkı yalnız günlüğe yazılır.
*/

const state = vi.hoisted(() => ({
  flag: false,
  rpc: vi.fn(async (_name: string, _args?: unknown) => ({ data: { result: "completed", payer_id: "p1" } as unknown, error: null as unknown })),
  payment: { user_id: "p1", status: "pending", amount_try: 59_900 } as Record<string, unknown> | null,
  auditLog: vi.fn(async (_service: unknown, _params: unknown) => undefined),
  apply: vi.fn(async () => ({ status: "applied", detail: "ok", userId: "u1" })),
}));

vi.mock("@/lib/supabase/server", () => ({
  createServiceClient: () => ({
    rpc: state.rpc,
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: state.payment, error: null }) }) }) }),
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
}));
vi.mock("@/lib/billing/revenuecat-apply", () => ({ applyRevenueCatEvent: state.apply }));

beforeEach(() => {
  state.flag = false;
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
  it("test modu: bayrak kapalıyken tanımsız → '1' (bugünkü); açıkken tanımsız → '0'", () => {
    expect(resolvePaytrTestMode(undefined, false)).toBe("1");
    expect(resolvePaytrTestMode("", false)).toBe("1");
    expect(resolvePaytrTestMode(undefined, true)).toBe("0");
    expect(resolvePaytrTestMode(" 0 ", true)).toBe("0");
    expect(resolvePaytrTestMode("1", true)).toBe("1");
    expect(resolvePaytrTestMode("evet", false)).toBe("1");
  });

  it("canlıda test modu yalnız bayrak açıkken ödemeyi durdurur", () => {
    expect(liveTestModeBlocked({ guard: true, vercelEnv: "production", testMode: "1" })).toBe(true);
    expect(liveTestModeBlocked({ guard: true, vercelEnv: "production", testMode: "0" })).toBe(false);
    expect(liveTestModeBlocked({ guard: true, vercelEnv: "preview", testMode: "1" })).toBe(false);
    expect(liveTestModeBlocked({ guard: false, vercelEnv: "production", testMode: "1" })).toBe(false);
  });

  it("PayTR bildirimi: canlıda test ve eksik tutar incelemeye; fazlası (taksit farkı) olağan", () => {
    const base = { guard: true, vercelEnv: "production", status: "success", testModeField: "0", paidKurus: 59_900, expectedKurus: 59_900 };
    expect(paytrHoldReason(base)).toBeNull();
    expect(paytrHoldReason({ ...base, testModeField: "1" })).toBe("test_mode");
    expect(paytrHoldReason({ ...base, paidKurus: 100 })).toBe("amount_mismatch");
    expect(paytrHoldReason({ ...base, paidKurus: 62_000 })).toBeNull();
    expect(paytrHoldReason({ ...base, guard: false, testModeField: "1" })).toBeNull();
    expect(paytrHoldReason({ ...base, status: "failed", testModeField: "1" })).toBeNull();
    expect(paytrHoldReason({ ...base, vercelEnv: "preview", testModeField: "1" })).toBeNull();
    expect(paytrHoldReason({ ...base, paidKurus: null })).toBeNull();
  });


});

function paytrRequest(fields: Record<string, string>) {
  const form = new FormData();
  for (const [key, value] of Object.entries({ merchant_oid: "CP123", status: "success", total_amount: "59900", hash: "h", ...fields })) {
    form.set(key, value);
  }
  return new Request("https://cortexplus.app/api/payments/paytr/callback", { method: "POST", body: form });
}

describe("PayTR bildirimi", () => {
  it("bayrak kapalı: canlıda test ödemesi bugünkü gibi kesinleşir", async () => {
    vi.stubEnv("VERCEL_ENV", "production");
    const { POST } = await import("@/app/api/payments/paytr/callback/route");
    const response = await POST(paytrRequest({ test_mode: "1" }));
    expect(await response.text()).toBe("OK");
    expect(state.rpc).toHaveBeenCalledWith("finalize_paytr_payment", expect.anything());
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
    expect(state.rpc).toHaveBeenCalledWith("finalize_paytr_payment", expect.anything());
  });

  it("bayrak açık, temiz canlı ödeme: bugünkü yol", async () => {
    vi.stubEnv("VERCEL_ENV", "production");
    state.flag = true;
    const { POST } = await import("@/app/api/payments/paytr/callback/route");
    await POST(paytrRequest({ test_mode: "0" }));
    expect(state.rpc).toHaveBeenCalledWith("finalize_paytr_payment", expect.anything());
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
  it("ödeme başlatma bayrağı okur ve canlıda test modunda durur; yönetim listesinde bayrak var", () => {
    const checkout = readFileSync("src/lib/payments/checkout.ts", "utf8");
    expect(checkout).toContain("isFeatureEnabled(service, PAYMENT_GUARD_FLAG, input.actorId)");
    expect(checkout).toContain("liveTestModeBlocked(");
    expect(checkout).toContain("...(guard ? { testMode } : {})");
    expect(readFileSync("src/app/admin/feature-flags/page.tsx", "utf8")).toContain('key: "payment_guard_v2"');
  });

  it("onay yalnız kurucuya; sorgu yöneticiye", () => {
    const actions = readFileSync("src/app/admin/odeme-inceleme-actions.ts", "utf8");
    expect(actions).toMatch(/export async function approveHeldPayment[\s\S]{0,200}checkFounderActor\(\)/);
    expect(actions).toMatch(/export async function recheckPaytrPayment[\s\S]{0,200}requireAdminActor\(\)/);
  });
});
