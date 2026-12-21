// @vitest-environment jsdom
import { createClient } from "@supabase/supabase-js";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as actions from "@/app/admin/odeme-inceleme-actions";
import { HeldPaymentActions } from "@/components/admin/held-payment-actions";

const merchantOid = "cp" + "a".repeat(28);
const otherOid = "cp" + "b".repeat(28);
const order = { merchant_oid: merchantOid, amount_try: 19900, status: "pending" };
const live = {
  merchant_oid: merchantOid, status: "success", test_mode: "0", currency: "TL",
  payment_amount: "199.00", payment_total: "199.00", returns: [],
};
const admin = vi.fn();
const paytr = vi.fn();
const calls: string[] = [];
const audit: Record<string, unknown>[] = [];
let payment: Record<string, unknown> | null;

vi.mock("@/lib/auth/admin-actor", () => ({ requireAdminActor: () => admin() }));
vi.mock("@/lib/supabase/server", () => ({ createServiceClient: () => service }));

// PayTR ve Supabase isteklerinin ikisi de bellekte kalır.
const service = createClient("https://local.invalid", "test", {
  auth: { persistSession: false },
  global: {
    fetch: async (input, init) => {
      const url = new URL(String(input));
      const path = url.pathname.replace("/rest/v1/", "");
      calls.push(`${init?.method} ${path}`);
      if (path === "payments" && init?.method === "GET") {
        if (!payment) return new Response(null, { status: 403 });
        const match = [...url.searchParams].every(([key, value]) =>
          !value.startsWith("eq.") || value.slice(3) === String(payment?.[key]));
        return Response.json(match ? [payment] : []);
      }
      if (path === "audit_logs" && init?.method === "POST") {
        audit.push(JSON.parse(String(init.body)));
        return new Response(null, { status: 201 });
      }
      return new Response(null, { status: 400 });
    },
  },
});

beforeEach(() => {
  payment = order;
  calls.length = audit.length = 0;
  admin.mockReset().mockResolvedValue("admin");
  paytr.mockReset().mockImplementation(async () => Response.json(live));
  vi.stubGlobal("fetch", paytr);
  vi.stubEnv("PAYTR_MERCHANT_ID", "123456");
  vi.stubEnv("PAYTR_MERCHANT_KEY", "local-key");
  vi.stubEnv("PAYTR_MERCHANT_SALT", "local-salt");
});

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  expect(calls.filter(call => call !== "GET payments" && call !== "POST audit_logs")).toEqual([]);
});

const query = () => actions.recheckPaytrPayment({ merchantOid });

describe("PayTR incelemesi", () => {
  it("istemcinin gönderdiği maskeli kayıtla onay vermez, gerçek tutarı PayTR'den okur", async () => {
    expect(actions).not.toHaveProperty("approveHeldPayment");
    const input = { merchantOid, payload_hash: "[redacted]", raw_payload: { test_mode: "0", total_amount: "19900" } };
    paytr.mockResolvedValueOnce(Response.json({ ...live, test_mode: "1", payment_total: "0.10" }));
    expect((await actions.recheckPaytrPayment(input)).ok).toBe(false);
    expect(calls).toEqual(["GET payments", "POST audit_logs"]);
  });

  it("yönetici ekranında yalnız sorgu bulunur ve sonucun yanında izlenecek adım kalır", async () => {
    render(createElement(HeldPaymentActions, { merchantOid }));
    expect(screen.getAllByRole("button")).toHaveLength(1);
    const button = screen.getByRole("button", { name: /yeniden sorgula/ });
    paytr.mockResolvedValueOnce(Response.json({ ...live, test_mode: "1" }));
    fireEvent.click(button);
    expect((await screen.findByRole("status")).textContent).toContain("test ödemesi");
    fireEvent.click(button);
    expect((await screen.findByRole("status")).textContent).toMatch(/bildirimi.*yeniden/i);
    expect(screen.getAllByRole("button")).toHaveLength(1);
  });

  it("yöneticinin yetkisi olmadan siparişi okumaz", async () => {
    admin.mockResolvedValue(null);
    expect((await query()).ok).toBe(false);
    expect(calls).toEqual([]);
    expect(paytr).not.toHaveBeenCalled();
  });

  it.each(["", "rc12345678", " " + merchantOid, merchantOid + "/"])("geçersiz sipariş %s", async value => {
    expect((await actions.recheckPaytrPayment({ merchantOid: value })).ok).toBe(false);
    expect(calls).toEqual([]);
    expect(paytr).not.toHaveBeenCalled();
  });

  it.each([
    null, { ...order, merchant_oid: otherOid }, { ...order, status: "paid" }, { ...order, status: "refunded" },
    { ...order, status: "failed" }, { ...order, amount_try: null }, { ...order, amount_try: 0 }, { ...order, amount_try: 1.5 },
  ])("bekleyen sipariş veya fiyat doğrulanamadığında PayTR sorgulanmaz (%j)", async row => {
    payment = row;
    expect((await query()).ok).toBe(false);
    expect(paytr).not.toHaveBeenCalled();
  });

  it.each([
    { test_mode: "1" }, { test_mode: undefined }, { test_mode: "" }, { merchant_oid: otherOid },
    { status: "failed" }, { currency: "USD" }, { currency: undefined }, { payment_amount: undefined },
    { payment_amount: "198.99" }, { payment_amount: "200.00" }, { payment_amount: "199.001" },
    { payment_total: "198.99" }, { payment_total: undefined }, { returns: [{ return_amount: "0.01" }] },
  ])("uyumsuz veya eksik ödeme kanıtıyla başarı bildirmez (%j)", async changes => {
    paytr.mockResolvedValueOnce(Response.json({ ...live, ...changes }));
    expect((await query()).ok).toBe(false);
    expect(audit).toMatchObject([{ action: "payment.paytr_status_checked", metadata: { verified: false } }]);
  });

  it("erişim hatasını ve HTTP hatasıyla gelen başarı gövdesini reddeder", async () => {
    paytr.mockRejectedValueOnce(new Error("local failure")).mockResolvedValueOnce(Response.json(live, { status: 503 }));
    expect((await query()).ok).toBe(false);
    expect((await query()).ok).toBe(false);
  });

  it.each([{ currency: "TL", payment_total: "199.00" }, { currency: "TRY", payment_total: "220.45" }])(
    "doğrulanmış siparişte yalnız bildirimin tekrarını ister (%j)", async changes => {
      paytr.mockResolvedValueOnce(Response.json({ ...live, ...changes }));
      const result = await query();
      expect(result).toMatchObject({ ok: true, message: expect.stringMatching(/bildirimi.*yeniden/i) });
      expect(paytr).toHaveBeenCalledOnce();
      const init = paytr.mock.calls[0]![1] as RequestInit;
      expect(new URLSearchParams(String(init.body)).get("merchant_oid")).toBe(merchantOid);
      expect(calls).toEqual(["GET payments", "POST audit_logs"]);
      expect(audit).toMatchObject([{
        actor_id: "admin", action: "payment.paytr_status_checked", entity_id: merchantOid, metadata: { verified: true },
      }]);
    },
  );
});
