import { beforeEach, describe, expect, it, vi } from "vitest";
import { createParentPayToken, PARENT_LINK_TTL_MS, verifyParentPayToken } from "@/lib/payments/parent-link";
import { confirmParentLinkPayment } from "@/lib/payments/parent-link-confirm";
import { POST as create } from "@/app/api/billing/parent-link/route";
import { POST as checkout } from "@/app/api/payments/parent-link/checkout/route";
import { POST as status } from "@/app/api/billing/parent-link/status/route";

vi.mock("@/lib/env", () => ({ env: { APP_SECRET: "test-parent-order" } }));
vi.mock("@/lib/api/guards", () => ({
  withUser: () => ({ ok: true, ctx: { userId: studentId, service } }),
  guestLimit: () => null,
}));
vi.mock("@/lib/supabase/server", () => ({ createServiceClient: () => service }));
vi.mock("@/lib/payments/paytr", () => ({ isPaytrConfigured: () => true }));
vi.mock("@/lib/payments/purchase-contract", () => ({ sendParentContractCopy: vi.fn() }));
vi.mock("@/lib/notifications/in-app", () => ({ notifyInApp: vi.fn() }));
const start = vi.fn();
vi.mock("@/lib/payments/checkout", () => ({
  requestUserIp: () => "127.0.0.1",
  createPaytrCheckout: (...args: unknown[]) => start(...args),
}));

const studentId = "11111111-2222-4333-8444-555555555555";
const planId = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
const oidA = "cp" + "a".repeat(28);
const oidB = "cp" + "b".repeat(28);
const request = (body: unknown) => new Request("https://example.test", { method: "POST", body: JSON.stringify(body) });

type Row = Record<string, unknown>;
let db: Record<string, Row[]>;
let badTable: string | null;

// Aynı öğrenci ve pakete ait birden çok satır. Yalnız rotaların uyguladığı süzgeçleri kullan.
const service = {
  from(table: string) {
    let rows = db[table]!;
    let patch: Row | undefined;
    const query = {
      select: () => query,
      limit: (n: number) => { rows = rows.slice(0, n); return query; },
      eq(key: string, value: unknown) {
        rows = rows.filter((row) => key.split("->>").reduce<unknown>((obj, k) => (obj as Row)?.[k], row) === value);
        return query;
      },
      in(key: string, values: string[]) { rows = rows.filter((row) => values.includes(String(row[key]))); return query; },
      gte(key: string, at: string) { rows = rows.filter((row) => String(row[key]) >= at); return query; },
      maybeSingle: () => ({ data: rows[0] }),
      insert: async (row: Row) => { rows.push(row); },
      update: (row: Row) => { patch = row; return query; },
      then(resolve: (answer: unknown) => void) {
        if (patch) rows.forEach((row) => Object.assign(row, patch));
        resolve({ data: rows, error: table === badTable ? {} : null });
      },
    };
    return query;
  },
};

beforeEach(() => {
  badTable = null;
  db = {
    plans: [{ id: planId, active: true, name: "Plus", price_try: 10000, billing_period: "monthly" }],
    profiles: [{ id: studentId, full_name: "Test" }],
    parent_payment_requests: [], audit_logs: [], payments: [],
  };
  start.mockReset().mockResolvedValue({ ok: true, merchantOid: oidA, iframeUrl: "https://example.test/pay" });
});

function order(merchant_oid: string, nonce: string | undefined, state = "paid") {
  const payment = {
    merchant_oid, user_id: studentId, beneficiary_user_id: studentId, plan_id: planId,
    created_at: new Date().toISOString(), status: state,
  };
  const audit = {
    actor_id: studentId, action: "payment.token.created", entity_type: "payment", entity_id: merchant_oid,
    metadata: { via: "parent_link", parent_link_nonce: nonce },
  };
  db.payments!.push(payment);
  db.audit_logs!.push(audit);
  return { payment, audit };
}

async function check(token: string, siparis?: string) {
  const res = await status(request(siparis ? { scope: "order", token, siparis } : { scope: "link", token }));
  expect(res.headers.get("Cache-Control")).toBe("no-store");
  expect(res.status).toBe(200);
  return res.json();
}

describe("Veli ödeme bağlantısı ve sipariş eşleşmesi", () => {
  it("iki eş zamanlı bağlantının yalnız ödenen isteğini kapatır", async () => {
    const first = await (await create(request({ planId }))).json();
    const second = await (await create(request({ planId }))).json();
    const nonce = db.parent_payment_requests![0]!.id as string;
    expect(verifyParentPayToken(first.token)).toMatchObject({ ok: true, claims: { nonce } });
    const res = await checkout(request({ token: first.token, email: "veli@example.test", legalAccepted: true, performanceConsent: true }));
    expect(await res.json()).toMatchObject({ merchantOid: oidA });
    expect(start).toHaveBeenCalledWith(service, expect.objectContaining({ via: "parent_link", parentLinkNonce: nonce }));
    order(oidA, nonce);
    expect(await check(first.token, oidA)).toEqual({ paid: true, pending: false });
    expect((await check(first.token)).paid).toBe(true);
    expect((await check(second.token, oidA)).paid).toBe(false);
    expect((await check(second.token)).paid).toBe(false);
    expect(await confirmParentLinkPayment(service as never, oidA)).toBe(true);
    expect(db.parent_payment_requests!.map((row) => row.status)).toEqual(["paid", "pending"]);
  });

  it("aynı bağlantıda ikinci sipariş ilkinden onay alamaz, eski biçimli bağlantı hâlâ çalışır", async () => {
    const token = createParentPayToken({ studentId, planId }, Date.now(), "oldNonce")!;
    order(oidA, "oldNonce");
    const { payment } = order(oidB, "oldNonce", "pending");
    expect(await check(token, oidB)).toEqual({ paid: false, pending: true });
    payment.status = "paid";
    expect(await check(token, oidB)).toEqual({ paid: true, pending: false });
    payment.status = "failed";
    expect(await check(token, oidB)).toEqual({ paid: false, pending: false, failed: true });
    expect(await check(token, oidA)).toEqual({ paid: true, pending: false });
    expect(await check(createParentPayToken({ studentId, planId }, Date.now(), "otherNonce")!, oidB))
      .toEqual({ paid: false, pending: false });
    payment.status = "refunded";
    expect((await check(token, oidB)).paid).toBe(false);
  });

  it("bağlantı kaydı, öğrenci, hak sahibi, tarih, plan ve veli yolu eşleşmelidir", async () => {
    const token = createParentPayToken({ studentId, planId }, Date.now(), "nonce")!;
    const { payment, audit } = order(oidA, undefined);
    expect((await check(token, oidA)).paid).toBe(false);
    audit.metadata.parent_link_nonce = "nonce";
    audit.metadata.via = "self";
    expect((await check(token, oidA)).paid).toBe(false);
    audit.metadata.via = "parent_link";
    for (const key of ["user_id", "beneficiary_user_id", "plan_id", "created_at"] as const) {
      const original = payment[key];
      payment[key] = key === "created_at" ? new Date(0).toISOString() : "other";
      expect((await check(token, oidA)).paid).toBe(false);
      payment[key] = original;
    }
    badTable = "audit_logs";
    expect((await status(request({ scope: "link", token }))).status).toBe(503);
  });

  it("eksik, geçersiz ve çelişkili sipariş bilgisi bağlantı sorgusuna dönüşmez", async () => {
    const token = createParentPayToken({ studentId, planId })!;
    for (const query of [{}, { scope: "order" }, { scope: "order", siparis: "abc" }, { scope: "link", siparis: oidA }]) {
      expect((await status(request({ ...query, token }))).status).toBe(400);
    }
    const expired = createParentPayToken({ studentId, planId }, Date.now() - PARENT_LINK_TTL_MS)!;
    expect((await status(request({ scope: "order", token: expired, siparis: oidA }))).status).toBe(410);
    expect((await status(request({ scope: "link", token: token + "x" }))).status).toBe(404);
  });
});
