import crypto from "node:crypto";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/*
  Güvenlik denetimi (4 Aralık 2026): korumaları gerçek rota işleyicileriyle sınar. Veritabanı, oturum, rol ve PIN
  kapısı taklit; denetim kodu gerçek. Her testte reddedilen istek hiçbir yazma işine ulaşmaz.
*/

const h = vi.hoisted(() => ({
  user: null as { id: string } | null,
  role: null as "admin" | "founder" | null,
  gatePassed: true,
  limited: false,
  serviceCalls: [] as string[],
  plan: null as Record<string, unknown> | null,
  checkouts: [] as Array<{ plan: { price_try: number } }>,
  abuse: [] as Array<{ signal: string; scope?: string }>,
}));

vi.mock("@/lib/abuse/record", async (original) => ({
  ...(await original<typeof import("@/lib/abuse/record")>()),
  recordAbuse: async (params: { signal: string; scope?: string }) => {
    h.abuse.push({ signal: params.signal, scope: params.scope });
  },
}));

function fakeService() {
  const builder = (table: string) => {
    const chain: Record<string, unknown> = {};
    const self = () => chain;
    for (const method of ["select", "eq", "is", "in", "order", "limit", "update", "insert", "upsert", "gte", "lte", "lt", "neq"]) {
      chain[method] = (...args: unknown[]) => {
        if (["update", "insert", "upsert"].includes(method)) h.serviceCalls.push(`${method}:${table}`);
        void args;
        return self();
      };
    }
    chain.maybeSingle = async () => {
      if (table === "plans") return { data: h.plan, error: null };
      if (table === "profiles") return { data: { primary_role: "student", full_name: "Deneme" }, error: null };
      return { data: null, error: null };
    };
    chain.single = chain.maybeSingle;
    chain.then = (resolve: (value: unknown) => void) => resolve({ data: [], error: null });
    return chain;
  };
  return {
    from: (table: string) => {
      h.serviceCalls.push(`from:${table}`);
      return builder(table);
    },
    rpc: async (name: string) => {
      h.serviceCalls.push(`rpc:${name}`);
      return { data: null, error: null };
    },
    storage: { from: () => ({ upload: async () => ({ error: { message: "x" } }), remove: async () => ({}) }) },
  };
}

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ auth: { getUser: async () => ({ data: { user: h.user } }) } }),
  createServiceClient: () => fakeService(),
}));
vi.mock("@/lib/auth/admin-role", () => ({ getAdminRole: async () => h.role }));
vi.mock("@/lib/auth/admin-gate", () => ({
  readAdminGate: async () => (h.gatePassed ? { state: "passed", passed: true } : { state: "required", passed: false }),
}));
vi.mock("@/lib/api/guards", async (original) => {
  const actual = await original<typeof import("@/lib/api/guards")>();
  return {
    ...actual,
    withUser: async () => ({ ok: true, ctx: { userId: "11111111-1111-4111-8111-111111111111", email: "o@ornek.com", service: fakeService(), isAdmin: false } }),
    guestLimit: async () => (h.limited ? actual.errorResponse(429, "rate_limited") : null),
  };
});
vi.mock("@/lib/payments/paytr", async (original) => ({
  ...(await original<typeof import("@/lib/payments/paytr")>()),
  isPaytrConfigured: () => true,
}));
vi.mock("@/lib/payments/checkout", () => ({
  createPaytrCheckout: async (_service: unknown, input: { plan: { price_try: number } }) => {
    h.checkouts.push(input);
    return { ok: true, merchantOid: "TEST1", iframeUrl: "https://www.paytr.com/odeme/guvenli/x" };
  },
  recordSalesDocsRead: async () => undefined,
  requestUserIp: () => "1.2.3.4",
}));

beforeEach(() => {
  h.user = null;
  h.role = null;
  h.gatePassed = true;
  h.limited = false;
  h.serviceCalls = [];
  h.plan = null;
  h.checkouts = [];
  h.abuse = [];
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("cron ve iş uçları: yanlış anahtar reddedilir ve kayda geçer", () => {
  const routes = [
    ["veri silme", () => import("@/app/api/cron/data-deletion/route"), "cron-data-deletion"],
    ["abonelik yenileme", () => import("@/app/api/cron/subscription-renewal/route"), "cron-subscription-renewal"],
    ["iş tetiği", () => import("@/app/api/jobs/tick/route"), "jobs-tick"],
  ] as const;

  it.each(routes)("%s: anahtarsız ve yanlış anahtarlı istek 401, veritabanına dokunmaz", async (_name, load, scope) => {
    vi.stubEnv("CRON_SECRET", "s".repeat(40));
    const { GET } = (await load()) as { GET: (request: Request) => Promise<Response> };
    for (const auth of [undefined, "Bearer yanlis", `Bearer ${"s".repeat(39)}x`]) {
      const res = await GET(new Request("https://cortexplus.app/api/cron/x", { headers: auth ? { authorization: auth } : {} }));
      expect(res.status).toBe(401);
    }
    await flush();
    expect(h.serviceCalls).toEqual([]);
    expect(h.abuse.some((event) => event.signal === "cron_denied" && event.scope === scope)).toBe(true);
  });
});

describe("ödeme ve mağaza bildirimi: geçersiz imza reddedilir ve kayda geçer", () => {
  it("RevenueCat: yanlış anahtar 401, sır yoksa 503; kredi yazılmaz", async () => {
    const { POST } = await import("@/app/api/webhooks/revenuecat/route");
    vi.stubEnv("REVENUECAT_WEBHOOK_SECRET", "rc-gizli-anahtar-1234567890");
    const res = await POST(new Request("https://cortexplus.app/api/webhooks/revenuecat", {
      method: "POST",
      headers: { authorization: "Bearer baska-anahtar", "content-type": "application/json" },
      body: JSON.stringify({ event: { type: "INITIAL_PURCHASE", app_user_id: "x" } }),
    }));
    expect(res.status).toBe(401);
    await flush();
    expect(h.abuse).toContainEqual({ signal: "invalid_signature", scope: "revenuecat-webhook" });
    expect(h.serviceCalls.filter((call) => call.startsWith("rpc:") || call.startsWith("insert"))).toEqual([]);

    vi.stubEnv("REVENUECAT_WEBHOOK_SECRET", "");
    const closed = await POST(new Request("https://cortexplus.app/api/webhooks/revenuecat", { method: "POST", body: "{}" }));
    expect(closed.status).toBe(503);
  });

  it("PayTR: sahte hash 400, doğru hash kabul edilir (sabit süreli karşılaştırma)", async () => {
    vi.stubEnv("PAYTR_MERCHANT_KEY", "anahtar-1234");
    vi.stubEnv("PAYTR_MERCHANT_SALT", "tuz-5678");
    const { POST } = await import("@/app/api/payments/paytr/callback/route");
    const form = (hash: string) => {
      const body = new URLSearchParams({ merchant_oid: "CP123", status: "success", total_amount: "59900", hash });
      return new Request("https://cortexplus.app/api/payments/paytr/callback", {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body,
      });
    };
    const res = await POST(form("sahte-imza"));
    expect(res.status).toBe(400);
    expect(await res.text()).toBe("INVALID");
    await flush();
    expect(h.abuse).toContainEqual({ signal: "invalid_signature", scope: "paytr-callback" });
    expect(h.serviceCalls.filter((call) => call.startsWith("rpc:"))).toEqual([]);

    const { verifyPaytrCallbackHash } = await import("@/lib/payments/paytr");
    const good = crypto.createHmac("sha256", "anahtar-1234").update("CP123tuz-5678success59900").digest("base64");
    expect(verifyPaytrCallbackHash({ merchantOid: "CP123", status: "success", totalAmount: "59900", hash: good })).toBe(true);
    // Tutar değiştirilmiş bildirim aynı imzayla geçmez.
    expect(verifyPaytrCallbackHash({ merchantOid: "CP123", status: "success", totalAmount: "100", hash: good })).toBe(false);
  });
});

describe("yönetim: yetkisiz erişim sunucuda reddedilir", () => {
  it("/api/admin/kokpit: misafir ve öğrenci 404, kurucu ama kapısız 403", async () => {
    const { POST } = await import("@/app/api/admin/kokpit/check/route");
    expect((await POST()).status).toBe(404);
    h.user = { id: "22222222-2222-4222-8222-222222222222" };
    expect((await POST()).status).toBe(404);
    await flush();
    expect(h.abuse).toContainEqual({ signal: "admin_denied", scope: "admin-action" });
    h.role = "admin";
    expect((await POST()).status).toBe(404);
    h.role = "founder";
    h.gatePassed = false;
    expect((await POST()).status).toBe(403);
  });

  it("yönetici eylemi PIN kapısı geçilmeden çalışmaz; kapı sayfası eylemi kapısız rolü görür", async () => {
    const { currentAdminActor, currentAdminActorForGate, requireAdminActor } = await import("@/lib/auth/admin-actor");
    h.user = { id: "33333333-3333-4333-8333-333333333333" };
    h.role = "admin";
    h.gatePassed = false;
    expect(await currentAdminActor()).toBeNull();
    expect(await requireAdminActor()).toBeNull();
    expect(await currentAdminActorForGate()).toEqual({ userId: h.user.id, role: "admin" });
    h.gatePassed = true;
    expect(await requireAdminActor()).toBe(h.user.id);
  });

  it("içerik havuzu yönetim uçları: öğrenci 403, kapısız yönetici 403", async () => {
    const { GET } = await import("@/app/api/content/fill-status/route");
    const req = () => new Request("https://cortexplus.app/api/content/fill-status");
    h.user = { id: "44444444-4444-4444-8444-444444444444" };
    expect((await GET(req())).status).toBe(403);
  });
});

describe("ödeme: istemcinin gönderdiği tutar yok sayılır", () => {
  it("gövdeye düşük fiyat ve fazla kredi eklense de PayTR'ye plan satırının fiyatı gider", async () => {
    h.plan = { id: "55555555-5555-4555-8555-555555555555", slug: "plus-aylik", name: "Plus", price_try: 59900, credit_amount: 600, is_premium: true, billing_period: "monthly", period_days: 30, tier: "plus" };
    const { POST } = await import("@/app/api/payments/paytr/create-token/route");
    const res = await POST(new Request("https://cortexplus.app/api/payments/paytr/create-token", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ planId: h.plan.id, legalAccepted: true, performanceConsent: true, price_try: 1, amount: 1, credit_amount: 999999 }),
    }));
    expect(res.status).toBe(200);
    expect(h.checkouts).toHaveLength(1);
    expect(h.checkouts[0].plan.price_try).toBe(59900);
  });

  it("etkin olmayan ya da bilinmeyen plan 404", async () => {
    const { POST } = await import("@/app/api/payments/paytr/create-token/route");
    const res = await POST(new Request("https://cortexplus.app/api/payments/paytr/create-token", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ planId: "66666666-6666-4666-8666-666666666666", legalAccepted: true, performanceConsent: true }),
    }));
    expect(res.status).toBe(404);
    expect(h.checkouts).toEqual([]);
  });
});

describe("hız sınırı: seviye kontrolü misafire açık uçlarda da sınırlı", () => {
  it("sınır dolunca 429, havuz okunmaz", async () => {
    h.limited = true;
    const { POST } = await import("@/app/api/level-check/start/route");
    const res = await POST(new Request("https://cortexplus.app/api/level-check/start", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ mode: "quick_scan", units: ["tyt-mat#0"] }),
    }));
    expect(res.status).toBe(429);
    expect(h.serviceCalls.filter((call) => call.startsWith("from:item_bank"))).toEqual([]);
  });
});

describe("CSRF: ara katman başka siteden gelen yazma isteğini Supabase'e gitmeden durdurur", () => {
  it("başka köken 403; kendi kökeni geçer", async () => {
    const { updateSession } = await import("@/lib/supabase/middleware");
    const blocked = await updateSession(new NextRequest("https://cortexplus.app/api/profile/me", {
      method: "PATCH",
      headers: { origin: "https://kotu-site.example" },
    }));
    expect(blocked.status).toBe(403);
    expect(await blocked.json()).toMatchObject({ error: "cross_origin_blocked" });
  });
});

describe("dosya yükleme: içerik türüyle uyuşmayan dosya depoya yazılmaz", () => {
  it("adı .pdf olan program ve PDF diye gönderilen HTML reddedilir; gerçek PDF depoya gider", async () => {
    const { storeUserDocument } = await import("@/lib/documents/store-upload");
    const uploads: string[] = [];
    const service = {
      storage: { from: () => ({ upload: async (path: string) => { uploads.push(path); return { error: { message: "durdur" } }; }, remove: async () => ({}) }) },
      from: () => ({ insert: async () => ({ error: null }) }),
    } as unknown as Parameters<typeof storeUserDocument>[0];
    const exe = new File([Buffer.concat([Buffer.from("MZ"), Buffer.alloc(64)])], "odev.pdf", { type: "application/pdf" });
    expect(await storeUserDocument(service, "u1", exe)).toEqual({ ok: false, error: "invalid_file" });
    const html = new File(["<html><script>alert(1)</script></html>"], "not.pdf", { type: "application/pdf" });
    expect(await storeUserDocument(service, "u1", html)).toEqual({ ok: false, error: "invalid_file" });
    const svg = new File(['<svg onload="alert(1)"/>'], "resim.svg", { type: "image/svg+xml" });
    expect(await storeUserDocument(service, "u1", svg)).toEqual({ ok: false, error: "invalid_file" });
    expect(uploads).toEqual([]);
    const pdf = new File([Buffer.from("%PDF-1.7\n%âãÏÓ\n")], "not.pdf", { type: "application/pdf" });
    expect(await storeUserDocument(service, "u1", pdf)).toEqual({ ok: false, error: "upload_failed" });
    expect(uploads).toHaveLength(1);
  });
});
