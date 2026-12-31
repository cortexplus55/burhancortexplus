import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "@/app/api/payments/status/route";
import { createPaytrCheckout, type CheckoutInput } from "@/lib/payments/checkout";
import { paymentOkPath } from "@/lib/payments/purchasable";
import { RECENT_PAYMENT_WINDOW_MS } from "@/lib/payments/activation";

// Sipariş numarası ve PayTR formu gerçek koddaki gibi üretilir. İki HTTP bağlantısı da bellekte kalır.
const audit = vi.hoisted(() => vi.fn());
vi.mock("@/lib/audit", () => ({ auditLog: audit }));
vi.mock("@sentry/nextjs", () => ({ captureMessage: vi.fn() }));
vi.mock("@/lib/admin/feature-flags", () => ({ isFeatureEnabled: async () => false }));
vi.mock("@/lib/billing/entitlements", () => ({
  getUserEntitlements: async () => ({ isPremium: true, planName: "Plus Aylık", badge: "Plus" }),
}));
vi.mock("@/lib/api/guards", () => ({
  withUser: async () => viewer
    ? { ok: true, ctx: { userId: viewer, service } }
    : { ok: false, response: Response.json({ error: "AUTH_REQUIRED" }, { status: 401 }) },
}));

const owner = randomUUID();
const child = randomUUID();
const nonce = "AbCd1234";
const origin = "https://local.invalid";
const back = "/ogretmen?sekme=2&konu=ders";
const topup = (credits: number, price: number) => ({
  id: randomUUID(), name: `${credits} Ek Kredi`, price_try: price, slug: `ek-kredi-${credits}`,
  credit_amount: credits, billing_period: "one_time", is_premium: false,
});
const small = topup(200, 19900);
const large = topup(600, 59900);
const plus = { id: randomUUID(), name: "Plus", price_try: 59900, slug: "plus-aylik", billing_period: "monthly", is_premium: true };
type Payment = {
  merchant_oid: string; user_id: string; beneficiary_user_id: string; plan_id: string; created_at: string; status: string;
};
let viewer: string | null;
const payments: Payment[] = [];
const reads: URLSearchParams[] = [];
const forms: URLSearchParams[] = [];
const service = createClient(origin, "test", {
  auth: { persistSession: false },
  global: {
    fetch: async (input, init) => {
      const url = new URL(String(input));
      const params = url.searchParams;
      const match = (row: Record<string, unknown>) => [...params].every(([key, value]) => {
        if (value.startsWith("eq.")) return String(row[key]) === value.slice(3);
        if (value.startsWith("gte.")) return Date.parse(String(row[key])) >= Date.parse(value.slice(4));
        return true;
      });
      if (url.pathname.endsWith("/plans")) return Response.json([small, large, plus].filter(match));
      if (!url.pathname.endsWith("/payments")) return new Response(null, { status: 400 });
      if (init?.method === "POST") {
        payments.push({ ...JSON.parse(String(init.body)), created_at: new Date().toISOString() });
        return new Response(null, { status: 201 });
      }
      if (init?.method === "PATCH") {
        payments.filter(match).forEach(row => Object.assign(row, JSON.parse(String(init.body))));
        return new Response(null, { status: 204 });
      }
      reads.push(params);
      return Response.json(payments.filter(match));
    },
  },
});

beforeEach(() => {
  viewer = owner;
  payments.length = reads.length = forms.length = 0;
  audit.mockClear();
  vi.stubEnv("PAYTR_MERCHANT_ID", "123456");
  vi.stubEnv("PAYTR_MERCHANT_KEY", "local-key");
  vi.stubEnv("PAYTR_MERCHANT_SALT", "local-salt");
  vi.stubEnv("PAYTR_TEST_MODE", "1");
  vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
    forms.push(new URLSearchParams(String(init.body)));
    return Response.json({ status: "success", token: "local-token" });
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

async function checkout(plan: typeof small | typeof plus, via: CheckoutInput["via"] = "self") {
  const path = via === "parent_link" ? "/veli-odeme/yerel/tamam" : paymentOkPath({
    kind: plan.is_premium ? "subscription" : "topup", forChild: via === "parent_account",
    returnTo: back, credits: "credit_amount" in plan ? plan.credit_amount : null,
  });
  const result = await createPaytrCheckout(service, {
    userId: owner, beneficiaryId: via === "parent_account" ? child : owner, actorId: owner, via, plan,
    ...(via === "parent_link" ? { parentLinkNonce: nonce } : {}),
    email: "test@example.invalid", userIp: "127.0.0.1", userName: "Test", productName: plan.name,
    okUrl: origin + path, failUrl: origin + "/odeme/basarisiz",
  });
  if (!result.ok) throw new Error(result.error);
  const row = payments.find(p => p.merchant_oid === result.merchantOid)!;
  const form = forms.at(-1)!;
  const url = new URL(form.get("merchant_ok_url")!);
  expect(form.get("merchant_oid")).toBe(row.merchant_oid);
  expect(new URL(form.get("merchant_fail_url")!).searchParams.getAll("siparis")).toEqual([row.merchant_oid]);
  expect(form.get("payment_amount")).toBe(String(plan.price_try));
  expect(form.get("test_mode")).toBe("1");
  return { row, url };
}

async function status(query: string) {
  const response = await GET(new Request(origin + "/api/payments/status" + query));
  return { status: response.status, body: await response.json(), cache: response.headers.get("cache-control") };
}

describe("PayTR dönüşü yalnız başlatılan siparişi gösterir", () => {
  it("A ödenmiş 200 kredi iken B yalnız kendi 600 kredisinin onayını bekler", async () => {
    const a = await checkout(small);
    a.row.status = "paid";
    a.row.created_at = new Date(Date.now() - 60_000).toISOString();
    const b = await checkout(large);
    const orderId = b.row.merchant_oid;
    const query = `?siparis=${orderId}`;
    const purchase = { kind: "topup", credits: 600 };
    expect(await status(query)).toMatchObject({
      status: 200, cache: "no-store", body: { plus: true, payment: { orderId, status: "pending", forChild: false }, purchase },
    });
    expect(reads[0].get("merchant_oid")).toBe(`eq.${orderId}`);
    expect(reads[0].get("user_id")).toBe(`eq.${owner}`);
    b.row.status = "paid";
    expect((await status(b.url.search)).body).toMatchObject({ payment: { orderId, status: "paid" }, purchase });
    expect((await status(a.url.search)).body).toMatchObject({
      payment: { orderId: a.row.merchant_oid, status: "paid" }, purchase: { kind: "topup", credits: 200 },
    });
  });

  it.each(["self", "parent_account", "parent_link"] as const)("%s dönüşünde kayıtlı numara ve güvenli sorgu korunur", async via => {
    const { url, row } = await checkout(via === "self" ? small : plus, via);
    expect(row.merchant_oid).toMatch(/^cp[0-9a-f]{28}$/);
    expect(url.searchParams.getAll("siparis")).toEqual([row.merchant_oid]);
    expect(url.origin).toBe(origin);
    if (via === "parent_link") {
      expect(url.pathname).toBe("/veli-odeme/yerel/tamam");
      expect(audit.mock.calls[0][1]).toMatchObject({
        entityId: row.merchant_oid, metadata: { via, parent_link_nonce: nonce },
      });
      return;
    }
    expect(url.pathname).toBe("/odeme/basarili");
    expect(url.searchParams.get("donus")).toBe(back);
    expect(url.searchParams.get("kaynak")).toBe(via === "parent_account" ? "veli" : null);
    if (via === "self") {
      expect(url.searchParams.get("tur")).toBe("ek-kredi");
      expect(url.searchParams.get("miktar")).toBe("200");
    }
    const result = await status(`?siparis=${row.merchant_oid}`);
    expect(result.body.payment).toEqual({ orderId: row.merchant_oid, status: "pending", forChild: via === "parent_account" });
  });

  it("oturum yoksa 401, başkasının siparişinde ödeme ve paket bilgisi yok", async () => {
    const { row } = await checkout(small);
    row.status = "paid";
    const query = `?siparis=${row.merchant_oid}`;
    viewer = null;
    expect((await status(query)).status).toBe(401);
    viewer = randomUUID();
    expect(await status(query)).toMatchObject({ status: 200, body: { payment: null, purchase: null } });
  });

  it("süresi geçmiş sipariş için yakın tarihli başka ödeme kullanılmaz", async () => {
    const { row } = await checkout(large);
    row.status = "paid";
    row.created_at = new Date(Date.now() - RECENT_PAYMENT_WINDOW_MS - 1000).toISOString();
    (await checkout(small)).row.status = "paid";
    expect(await status(`?siparis=${row.merchant_oid}`)).toMatchObject({ status: 200, body: { payment: null, purchase: null } });
  });

  it("siparişsiz hesap sorgusu son ödemeyi kullanmaz", async () => {
    (await checkout(small)).row.status = "paid";
    expect(await status("")).toMatchObject({ status: 200, body: { plus: true, payment: null, purchase: null } });
    expect(reads).toHaveLength(0);
  });

  const oid = "cp" + "a".repeat(28);
  it.each(["?siparis=", "?siparis=cp123", `?siparis=${oid}&siparis=${oid}`])("geçersiz veya yinelenen sipariş reddedilir (%s)", async query => {
    expect((await status(query)).status).toBe(400);
    expect(reads).toHaveLength(0);
  });
});

describe("canlı ödeme başlangıcı", () => {
  it.each(["", "1", "evet", undefined])("açık canlı ayarı yoksa %s sipariş ve ödeme açılmaz", async mode => {
    vi.stubEnv("VERCEL_ENV", "production");
    vi.stubEnv("PAYTR_TEST_MODE", mode);
    await expect(checkout(small)).rejects.toThrow();
    expect(forms).toHaveLength(0);
    expect(payments).toHaveLength(0);
  });
});
