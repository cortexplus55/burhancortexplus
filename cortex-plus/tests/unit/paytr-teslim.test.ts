import { createHmac } from "node:crypto";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { POST } from "@/app/api/payments/paytr/callback/route";

// İmzalı örnek form, gerçek ayrıştırıcı ve denetim kaydı. Yalnız dış ortamlar taklit.
let paymentStatus = "pending";
const oid = "cp" + "b".repeat(28);
const rpc = vi.fn(async () => ({ data: { result: "already_processed" }, error: null }));
const insert = vi.fn();
const provider = vi.fn();
vi.mock("@/lib/supabase/server", () => ({
  createServiceClient: () => ({
    rpc,
    from: (table: string) => {
      if (table === "audit_logs") return { insert };
      if (table !== "payments") throw Error("unexpected_table");
      return { select: () => ({ eq: () => ({ maybeSingle: async () => ({
        data: { status: paymentStatus, amount_try: 19900 }, error: null,
      }) }) }) };
    },
  }),
}));
vi.mock("@/lib/security/security-event", () => ({ logSecurityEvent: vi.fn() }));
const result = { status: "success", merchant_oid: oid, payment_amount: "199.00", payment_total: "205,75",
  currency: "TL", test_mode: "0" };
function sample() {
  const hash = createHmac("sha256", "local-key").update(oid + "local-saltsuccess20575").digest("base64");
  return new URLSearchParams({ merchant_oid: oid, status: "success", total_amount: "20575", currency: "TL",
    payment_amount: "19900", hash, unexpected: "ignored" });
}
const send = (body: URLSearchParams) => POST(new Request("https://local.invalid/api/payments/paytr/callback", { method: "POST", body }));

beforeEach(() => {
  vi.stubEnv("VERCEL_ENV", "production");
  vi.stubEnv("PAYTR_MERCHANT_ID", "123");
  vi.stubEnv("PAYTR_MERCHANT_KEY", "local-key");
  vi.stubEnv("PAYTR_MERCHANT_SALT", "local-salt");
  vi.stubEnv("PAYTR_TEST_MODE", "0");
  paymentStatus = "pending";
  rpc.mockClear();
  insert.mockReset().mockResolvedValue({ error: null });
  provider.mockReset().mockImplementation(async () => Response.json(result));
  vi.stubGlobal("fetch", provider);
});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.restoreAllMocks(); });

it("taksit farkını iki kaynaktan doğrular, imzayı veya ek alanları saklamaz", async () => {
  expect(await (await send(sample())).text()).toBe("OK");
  expect(provider).toHaveBeenCalledTimes(1);
  expect(String(provider.mock.calls[0][1].body)).toContain("merchant_oid=" + oid);
  expect(rpc).toHaveBeenCalledWith("finalize_paytr_payment", expect.objectContaining({
    p_merchant_oid: oid, p_raw_payload: {
      merchant_oid: oid, status: "success", total_amount: "20575", currency: "TL", payment_amount: "19900",
    },
  }));
});
it("denetim yazılmadıysa yeniden bildirim ister, hiçbir hak yazmaz", async () => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  insert.mockResolvedValueOnce({ error: { message: "offline" } });
  for (const status of [500, 200]) {
    provider.mockResolvedValueOnce(Response.json({ ...result, test_mode: "1" }));
    expect((await send(sample())).status).toBe(status);
  }
  expect(insert).toHaveBeenCalledTimes(2);
  expect(rpc).not.toHaveBeenCalled();
});
it("tekrarlanan tutar alanını ödeme sorgusundan önce reddeder", async () => {
  const input = sample();
  input.append("total_amount", "20575");
  expect((await send(input)).status).toBe(400);
  expect(provider).not.toHaveBeenCalled();
  expect(rpc).not.toHaveBeenCalled();
});
it("sağlayıcıya ulaşılamazsa bekler ve geçerli tekrar geldiğinde bir kez işler", async () => {
  provider.mockRejectedValueOnce(new Error("offline"));
  expect((await send(sample())).status).toBe(500);
  expect(rpc).not.toHaveBeenCalled();
  expect((await send(sample())).status).toBe(200);
  expect(rpc).toHaveBeenCalledTimes(2);
  expect(rpc).toHaveBeenNthCalledWith(1, "finalize_paytr_payment", expect.objectContaining({ p_merchant_oid: oid }));
  expect(rpc).toHaveBeenNthCalledWith(2, "resume_referral_v2_order", expect.objectContaining({ p_order: oid }));
});

it("önizleme canlı cüzdana bağlıysa yazım yapılmaz", async () => {
  const { EXPECTED_SUPABASE_PROJECT_REF: ref } = await import("@/lib/supabase/config-check");
  vi.stubEnv("VERCEL_ENV", "preview");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://" + ref + ".supabase.co");
  expect((await send(sample())).status).toBe(500);
  expect(provider).not.toHaveBeenCalled();
  expect(rpc).not.toHaveBeenCalled();
});

it("kesinleşmiş satışta kopan yanıtı yinelerken yalnız bekleyen daveti dener, iadeyi atlar", async () => {
  paymentStatus = "paid";
  expect((await send(sample())).status).toBe(200);
  expect(rpc).toHaveBeenCalledWith("resume_referral_v2_order", { p_order: oid, p_amount: 300, p_monthly_cap: 10 });
  paymentStatus = "refunded";
  expect((await send(sample())).status).toBe(200);
  expect(rpc).toHaveBeenCalledTimes(1);
  expect(provider).not.toHaveBeenCalled();
});
