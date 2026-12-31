import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";

/*
  Merkezi Kredi (3 Aralık 2026): cüzdan ucu, hoş geldin hediyesinin kötüye kullanım koruması, PayTR bildiriminin
  tekilliği, satılabilir planlar ve mağaza ürün kimlikleri. Ders bağımsız; veritabanı sahte, ağ isteği yok.
*/

const UID = "11111111-1111-4111-8111-111111111111";

const h = vi.hoisted(() => ({
  service: null as unknown,
  isAdmin: false,
  preview: null as unknown,
  notify: [] as Array<Record<string, unknown>>,
  invalidated: [] as string[],
  audit: [] as Array<Record<string, unknown>>,
  after: 0,
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/session-context", () => ({
  invalidateSessionUserContext: async (userId: string) => {
    h.invalidated.push(userId);
  },
}));
vi.mock("@/lib/notifications/in-app", () => ({
  notifyInApp: async (_service: unknown, input: Record<string, unknown>) => {
    h.notify.push(input);
    return { ok: true };
  },
}));
vi.mock("@/lib/api/guards", async (original) => ({
  ...(await original<typeof import("@/lib/api/guards")>()),
  withUser: async () => ({ ok: true, ctx: { userId: UID, service: h.service, isAdmin: h.isAdmin } }),
}));
vi.mock("@/lib/billing/free-preview", () => ({ freePreview: async () => h.preview }));
vi.mock("@/lib/supabase/server", () => ({ createServiceClient: () => h.service }));
vi.mock("@/lib/payments/paytr", () => ({ verifyPaytrCallbackHash: () => true }));
vi.mock("@/lib/audit", () => ({
  auditLog: async (_service: unknown, entry: Record<string, unknown>) => {
    h.audit.push(entry);
  },
}));
vi.mock("@/lib/stars/invite", () => ({ awardInviteSubscribed: async () => undefined }));
vi.mock("@/lib/payments/parent-link-confirm", () => ({ confirmParentLinkPayment: async () => undefined }));
vi.mock("@/lib/payments/purchase-contract", () => ({ sendPurchaseContract: async () => undefined }));
vi.mock("@/lib/email/lifecycle", () => ({ sendPurchaseMail: async () => undefined }));
vi.mock("next/server", async (original) => ({
  ...(await original<typeof import("next/server")>()),
  after: () => {
    h.after += 1;
  },
}));

/* ---------------------------------------------------------------------------------------------------------------- */
/* Sahte veritabanı: `grant_welcome_credits` SQL'in kuralını taklit eder (doğrulanmamış hesap 0; doğrulanmış bir kez). */

type Wallet = {
  verified: boolean;
  welcomeAt: string | null;
  period: number;
  periodTotal: number;
  expires: string | null;
  bonus: number;
};

type Ledger = { id: string; created_at: string; entry_type: string; delta: number; feature_key?: string | null; idempotency_key?: string | null; metadata?: Record<string, unknown> | null };

function chain(result: () => { data: unknown; error: unknown }, record: (method: string, args: unknown[]) => void) {
  const query: Record<string, unknown> = {};
  for (const method of ["select", "eq", "in", "order", "limit"]) {
    query[method] = (...args: unknown[]) => {
      record(method, args);
      return query;
    };
  }
  query.maybeSingle = async () => result();
  query.then = (resolve: (value: unknown) => unknown, reject: (reason: unknown) => unknown) => Promise.resolve(result()).then(resolve, reject);
  return query;
}

function fakeDb(wallet: Wallet, ledger: Ledger[] = []) {
  const calls: Array<{ table: string; method: string; args: unknown[] }> = [];
  const rpcCalls: string[] = [];
  const db = {
    calls,
    rpcCalls,
    rpc: async (name: string, args: Record<string, unknown>) => {
      rpcCalls.push(name);
      if (name !== "grant_welcome_credits") return { data: null, error: { message: `unexpected ${name}` } };
      expect(args).toEqual({ p_user_id: UID });
      if (!wallet.verified) return { data: { granted: 0, error: "NOT_VERIFIED" }, error: null };
      if (wallet.welcomeAt) return { data: { granted: 0 }, error: null };
      wallet.welcomeAt = "2026-12-03T10:00:00.000Z";
      wallet.bonus += 25;
      ledger.unshift({ id: "w1", created_at: wallet.welcomeAt, entry_type: "welcome_grant", delta: 25 });
      return { data: { granted: 25 }, error: null };
    },
    from: (table: string) =>
      chain(
        () => {
          if (table === "credit_wallets") {
            return {
              data: {
                period_credits: wallet.period,
                period_credits_total: wallet.periodTotal,
                period_expires_at: wallet.expires,
                bonus_topup_credits: wallet.bonus,
                welcome_credits_granted_at: wallet.welcomeAt,
              },
              error: null,
            };
          }
          if (table === "credit_ledger") return { data: ledger, error: null };
          return { data: null, error: null };
        },
        (method, args) => calls.push({ table, method, args }),
      ),
  };
  return db;
}

beforeEach(async () => {
  h.notify.length = 0;
  h.invalidated.length = 0;
  h.audit.length = 0;
  h.after = 0;
  h.isAdmin = false;
  h.preview = null;
  const { resetLazyWelcomeForTests } = await import("@/lib/credits/welcome");
  resetLazyWelcomeForTests();
});

describe("hoş geldin hediyesi: doğrulamadan önce 0, sonra 25, tekrarında yine 25", () => {
  it("doğrulanmamış hesap hiçbir şey almaz; doğrulanınca bir kez 25 ve tek bildirim", async () => {
    const { grantWelcomeWithNotice, WELCOME_NOTICE_TITLE } = await import("@/lib/credits/welcome");
    const wallet: Wallet = { verified: false, welcomeAt: null, period: 0, periodTotal: 0, expires: null, bonus: 0 };
    const db = fakeDb(wallet);
    const service = db as never;

    expect(await grantWelcomeWithNotice(service, UID)).toEqual({ granted: 0, verified: false });
    expect(wallet.bonus).toBe(0);
    expect(h.notify).toEqual([]);

    wallet.verified = true;
    expect(await grantWelcomeWithNotice(service, UID)).toEqual({ granted: 25, verified: true });
    expect(wallet.bonus).toBe(25);
    expect(h.notify).toHaveLength(1);
    expect(h.notify[0]).toMatchObject({
      userId: UID,
      kind: "account",
      title: WELCOME_NOTICE_TITLE,
      actionUrl: "/krediler",
      dedupeKey: `welcome_credits:${UID}`,
    });
    expect(WELCOME_NOTICE_TITLE).toBe("25 Kredi Hediye hesabına eklendi");
    // Oturum bağlamı tazelenir (gösterge yeni bakiyeyi okur).
    expect(h.invalidated).toEqual([UID]);

    // Tekrar (ikinci cihaz, ikinci doğrulama bağlantısı, Google girişi): bakiye yine 25, ikinci bildirim yok.
    for (let index = 0; index < 3; index += 1) {
      expect(await grantWelcomeWithNotice(service, UID)).toEqual({ granted: 0, verified: true });
    }
    expect(wallet.bonus).toBe(25);
    expect(h.notify).toHaveLength(1);
  });

  it("kimliksiz çağrı ve düşen RPC hiçbir şey yazmaz, atmaz", async () => {
    const { grantWelcomeWithNotice } = await import("@/lib/credits/welcome");
    expect(await grantWelcomeWithNotice({} as never, null)).toEqual({ granted: 0, verified: false });
    const broken = { rpc: async () => ({ data: null, error: { message: "down" } }) } as never;
    expect(await grantWelcomeWithNotice(broken, UID)).toEqual({ granted: 0, verified: false });
    const throwing = {
      rpc: async () => {
        throw new Error("network");
      },
    } as never;
    expect(await grantWelcomeWithNotice(throwing, UID)).toEqual({ granted: 0, verified: false });
    expect(h.notify).toEqual([]);
  });

  it("dört tetik aynı işlevi çağırır: doğrulama ucu, Google dönüşü, kayıt tamamlama, kurulum", () => {
    const read = (path: string) => readFileSync(path, "utf8");
    expect(read("src/app/api/auth/eposta-dogrula/route.ts")).toContain("grantWelcomeWithNotice(");
    // Google / Apple dönüşü tek işlevden (10 Aralık 2026, `after-provider-sign-in.ts`).
    expect(read("src/app/auth/callback/route.ts")).toContain("providerSignInDeps(");
    expect(read("src/lib/auth/after-provider-sign-in.ts")).toContain("grantWelcomeWithNotice(");
    // Kayıt tamamlama (`completeSignup`) ve kurulum yolu (`triggerWelcomeEmail`, /onboarding) aynı dosyada.
    const actions = read("src/app/kayit/actions.ts");
    expect(actions.match(/grantWelcomeWithNotice\(/g)).toHaveLength(2);
    expect(read("src/app/onboarding/page.tsx")).toContain("triggerWelcomeEmail()");
  });

  it("tembel deneme süreç başına kullanıcı başına 10 dakikada bir", async () => {
    const { shouldTryLazyWelcome } = await import("@/lib/credits/welcome");
    const base = Date.parse("2026-12-03T10:00:00.000Z");
    expect(shouldTryLazyWelcome(UID, base)).toBe(true);
    expect(shouldTryLazyWelcome(UID, base + 9 * 60_000)).toBe(false);
    expect(shouldTryLazyWelcome(UID, base + 10 * 60_000)).toBe(true);
  });
});

describe("GET /api/credits/wallet", () => {
  const get = (query = "") => new Request(`https://cortexplus.test/api/credits/wallet${query}`);

  it("iki havuz, toplam ve son 20 defter kaydı (yalnız yeni türler, yalnız kendi satırları)", async () => {
    const wallet: Wallet = { verified: true, welcomeAt: "2026-12-01T09:00:00.000Z", period: 420, periodTotal: 600, expires: "2027-01-05T09:00:00.000Z", bonus: 120, };
    const ledger: Ledger[] = [
      { id: "a", created_at: "2026-12-02T10:00:00.000Z", entry_type: "debit", delta: -5, feature_key: "LESSON_GENERATE", metadata: { feature: "topic_lesson" } },
      { id: "b", created_at: "2026-12-02T11:00:00.000Z", entry_type: "topup_grant", delta: 200, idempotency_key: "paytr:abc" },
      { id: "c", created_at: "2026-12-01T09:00:00.000Z", entry_type: "period_grant", delta: 600, metadata: { plan: "plus-aylik" } },
    ];
    const db = fakeDb(wallet, ledger);
    h.service = db;
    const { GET } = await import("@/app/api/credits/wallet/route");
    const response = await GET(get());
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    const body = (await response.json()) as { wallet: Record<string, unknown>; ledger: Array<Record<string, unknown>>; welcomeGranted: number };
    expect(body.wallet).toEqual({
      periodCredits: 420,
      periodCreditsTotal: 600,
      periodExpiresAt: "2027-01-05T09:00:00.000Z",
      bonusTopupCredits: 120,
      totalCredits: 540,
      unlimited: false,
    });
    expect(body.welcomeGranted).toBe(0);
    expect(body.ledger.map((row) => [row.label, row.delta])).toEqual([
      ["Ek Kredi yüklendi", 200],
      [expect.any(String), -5],
      [expect.stringContaining("Paket Kredisi yenilendi"), 600],
    ]);
    // Hediye zaten verilmiş: RPC'ye hiç gidilmez.
    expect(db.rpcCalls).toEqual([]);
    const ledgerCalls = db.calls.filter((call) => call.table === "credit_ledger");
    expect(ledgerCalls).toContainEqual({ table: "credit_ledger", method: "eq", args: ["user_id", UID] });
    expect(ledgerCalls).toContainEqual({
      table: "credit_ledger",
      method: "in",
      args: ["entry_type", ["welcome_grant", "period_grant", "topup_grant", "debit", "refund", "period_expire"]],
    });
    expect(ledgerCalls).toContainEqual({ table: "credit_ledger", method: "limit", args: [20] });
  });

  it("?ozet=1 yalnız havuzlar; defter okunmaz", async () => {
    const db = fakeDb({ verified: true, welcomeAt: "2026-12-01T09:00:00.000Z", period: 0, periodTotal: 0, expires: null, bonus: 25 });
    h.service = db;
    const { GET } = await import("@/app/api/credits/wallet/route");
    const body = (await (await GET(get("?ozet=1"))).json()) as Record<string, unknown>;
    expect(body).not.toHaveProperty("ledger");
    expect(body.wallet).toMatchObject({ totalCredits: 25, bonusTopupCredits: 25, periodCredits: 0 });
    expect(db.calls.some((call) => call.table === "credit_ledger")).toBe(false);
  });

  it("tembel hediye: doğrulanmış ve hediyesi verilmemiş hesap ilk okumada 25 alır, sonra 25'te kalır", async () => {
    const wallet: Wallet = { verified: true, welcomeAt: null, period: 0, periodTotal: 0, expires: null, bonus: 0 };
    const db = fakeDb(wallet);
    h.service = db;
    const { GET } = await import("@/app/api/credits/wallet/route");
    const first = (await (await GET(get("?ozet=1"))).json()) as { wallet: { totalCredits: number }; welcomeGranted: number };
    expect(first).toMatchObject({ welcomeGranted: 25, wallet: { totalCredits: 25 } });
    const second = (await (await GET(get("?ozet=1"))).json()) as { wallet: { totalCredits: number }; welcomeGranted: number };
    expect(second).toMatchObject({ welcomeGranted: 0, wallet: { totalCredits: 25 } });
    expect(db.rpcCalls).toEqual(["grant_welcome_credits"]);
    expect(h.notify).toHaveLength(1);
  });

  it("doğrulanmamış hesap: 0 Kredi, hediye yok; deneme 10 dakikada bir", async () => {
    const wallet: Wallet = { verified: false, welcomeAt: null, period: 0, periodTotal: 0, expires: null, bonus: 0 };
    const db = fakeDb(wallet);
    h.service = db;
    const { GET } = await import("@/app/api/credits/wallet/route");
    for (let index = 0; index < 3; index += 1) {
      const body = (await (await GET(get("?ozet=1"))).json()) as { wallet: { totalCredits: number }; welcomeGranted: number };
      expect(body).toMatchObject({ welcomeGranted: 0, wallet: { totalCredits: 0 } });
    }
    expect(db.rpcCalls).toEqual(["grant_welcome_credits"]);
    expect(h.notify).toEqual([]);
  });

  it("kurucu sınırsız; 'Ücretsiz gibi gör' açıkken değil", async () => {
    h.service = fakeDb({ verified: true, welcomeAt: "2026-12-01T09:00:00.000Z", period: 0, periodTotal: 0, expires: null, bonus: 0 });
    h.isAdmin = true;
    const { GET } = await import("@/app/api/credits/wallet/route");
    expect(((await (await GET(get("?ozet=1"))).json()) as { wallet: { unlimited: boolean } }).wallet.unlimited).toBe(true);
    h.preview = { active: true };
    expect(((await (await GET(get("?ozet=1"))).json()) as { wallet: { unlimited: boolean } }).wallet.unlimited).toBe(false);
  });

  it("cüzdan okunamazsa 503 (uydurma bakiye yok)", async () => {
    h.service = { from: () => chain(() => ({ data: null, error: { message: "down" } }), () => undefined), rpc: async () => ({ data: null, error: null }) };
    const { GET } = await import("@/app/api/credits/wallet/route");
    expect((await GET(get("?ozet=1"))).status).toBe(503);
  });
});

describe("PayTR bildirimi: finalize bir kez, sonuç işlenir (tekillik SQL'de)", () => {
  function callback(status = "success") {
    const form = new FormData();
    form.set("merchant_oid", "cp" + "a".repeat(28));
    form.set("currency", "TL");
    form.set("payment_amount", "19900");
    form.set("status", status);
    form.set("total_amount", "19900");
    form.set("hash", "imza");
    return new Request("https://cortexplus.test/api/payments/paytr/callback", { method: "POST", body: form });
  }

  function paytrDb(results: Array<{ data: unknown; error: unknown }>) {
    const rpc: Array<{ name: string; args: Record<string, unknown> }> = [];
    return {
      rpc: async (name: string, args: Record<string, unknown>) => {
        rpc.push({ name, args });
        return results.shift() ?? { data: { result: "already_processed" }, error: null };
      },
      from: () => chain(() => ({ data: { amount_try: 19900, status: "pending" }, error: null }), () => undefined),
      calls: rpc,
    };
  }

  it("ilk bildirim kesinleştirir, tekrarda yalnız aynı siparişin bekleyen davet ödülü sorgulanır", async () => {
    const db = paytrDb([{ data: { result: "completed", payer_id: UID, beneficiary_id: UID, payment_id: "p1", credits: 200 }, error: null }]);
    h.service = db;
    const { POST } = await import("@/app/api/payments/paytr/callback/route");

    const first = await POST(callback());
    expect(first.status).toBe(200);
    expect(await first.text()).toBe("OK");
    expect(db.calls).toHaveLength(1);
    expect(db.calls[0]).toMatchObject({ name: "finalize_paytr_payment", args: { p_merchant_oid: "cp" + "a".repeat(28), p_status: "success" } });
    expect(h.audit.filter((entry) => entry.action === "payment.completed")).toHaveLength(1);
    expect(h.invalidated).toContain(UID);
    const sideEffects = h.after;

    const again = await POST(callback());
    expect(again.status).toBe(200);
    expect(await again.text()).toBe("OK");
    // Aynı siparişin ikinci doğrulaması yeni hak açamaz. Yalnız fişle
    // birlikte kaydedilmiş, kesintide bekleyen davet ödülü sorgulanabilir.
    expect(db.calls).toEqual([
      { name: "finalize_paytr_payment", args: db.calls[0].args },
      { name: "finalize_paytr_payment", args: db.calls[0].args },
      { name: "resume_referral_v2_order", args: {
        p_order: db.calls[0].args.p_merchant_oid, p_amount: 300, p_monthly_cap: 10,
      } },
    ]);
    // Tekrar: ikinci denetim kaydı, ikinci e-posta ya da ikinci kredi yok (SQL `already_processed`).
    expect(h.audit.filter((entry) => entry.action === "payment.completed")).toHaveLength(1);
    expect(h.after).toBe(sideEffects);
  });

  it("veritabanı hatasında 500 (PayTR yeniden dener; SQL işlemi bütün ya da hiç)", async () => {
    h.service = paytrDb([{ data: null, error: { message: "timeout" } }]);
    const { POST } = await import("@/app/api/payments/paytr/callback/route");
    const response = await POST(callback());
    expect(response.status).toBe(500);
    expect(h.audit).toEqual([]);
  });
});

describe("satılabilir planlar ve ödeme dönüşü", () => {
  it("Ek Kredi yalnız tek kaynaktaki paketler; abonelik yalnız paket kademeleri", async () => {
    const { purchasableKind } = await import("@/lib/payments/purchasable");
    expect(purchasableKind({ slug: "ek-kredi-200", billing_period: "one_time", is_premium: false })).toBe("topup");
    expect(purchasableKind({ slug: "ek-kredi-600", billing_period: "one_time", is_premium: false })).toBe("topup");
    for (const slug of ["ek-kredi-50", "ek-kredi-150", "ek-kredi-400"]) {
      expect(purchasableKind({ slug, billing_period: "one_time", is_premium: false }), slug).toBeNull();
    }
    expect(purchasableKind({ slug: "plus-aylik", billing_period: "monthly", is_premium: true, tier: "plus" })).toBe("subscription");
    expect(purchasableKind({ slug: "plus-haftalik", billing_period: "weekly", is_premium: true, tier: "plus" })).toBe("subscription");
    expect(purchasableKind({ slug: "sigma-aylik", billing_period: "monthly", is_premium: true, tier: "sigma" })).toBe("subscription");
    expect(purchasableKind({ slug: "ucretsiz", billing_period: "monthly", is_premium: false, tier: "free" })).toBeNull();
  });

  it("dönüş adresi güvenli iç yol; ödeme ve kredi sayfası değil; Ek Kredi dönüşü türü ve miktarı taşır", async () => {
    const { paymentOkPath, paymentReturnPath } = await import("@/lib/payments/purchasable");
    expect(paymentReturnPath("/deneme-sinavlari/abc?x=1")).toBe("/deneme-sinavlari/abc?x=1");
    for (const bad of ["https://evil.test/x", "//evil.test", "/pay?x=1", "/odeme/basarili", "/api/x", null, ""]) {
      expect(paymentReturnPath(bad), String(bad)).toBeNull();
    }
    const topup = new URL(paymentOkPath({ kind: "topup", forChild: false, returnTo: "/ogretmen", credits: 200 }), "https://cortexplus.test");
    expect(topup.pathname).toBe("/odeme/basarili");
    expect(topup.searchParams.get("tur")).toBe("ek-kredi");
    expect(topup.searchParams.get("miktar")).toBe("200");
    expect(topup.searchParams.get("donus")).toBe("/ogretmen");
    const plan = new URL(paymentOkPath({ kind: "subscription", forChild: false, returnTo: "/pay" }), "https://cortexplus.test");
    expect(plan.searchParams.get("tur")).toBeNull();
    expect(plan.searchParams.get("donus")).toBeNull();
  });

  it("create-token planı türüyle doğrular, dönüşü taşır; veli bağlantısı abonelikle sınırlı kalır", () => {
    const route = readFileSync("src/app/api/payments/paytr/create-token/route.ts", "utf8");
    expect(route).toContain("purchasableKind(");
    expect(route).toContain("paymentOkPath(");
    expect(route).toContain("returnTo");
  });
});

describe("mağaza ve PayTR ürün kimlikleri", () => {
  it("mağazada iki tüketilebilir Ek Kredi ürünü; mağaza satışı kapalı", async () => {
    const { STORE_CONSUMABLES, STORE_PRODUCTS, storeConsumableOffers } = await import("@/lib/billing/store-products");
    const { STORE_BILLING_LIVE } = await import("@/lib/billing/store-billing");
    expect(STORE_CONSUMABLES.map((item) => item.productId)).toEqual(["ek_kredi_200", "ek_kredi_600"]);
    expect(STORE_PRODUCTS.map((item) => item.productId)).toEqual(["sinav_haftasi", "plus_monthly", "sigma_monthly"]);
    expect(STORE_BILLING_LIVE).toBe(false);
    const offers = storeConsumableOffers([
      { slug: "ek-kredi-200", price_try: 19900 },
      { slug: "ek-kredi-600", price_try: 59900 },
      { slug: "ek-kredi-150", price_try: 14900 },
    ] as never);
    expect(offers.map((offer) => [offer.productId, offer.priceKurus])).toEqual([
      ["ek_kredi_200", 19900],
      ["ek_kredi_600", 59900],
    ]);
  });
});

describe("402 metni: sayılarla tek cümle", () => {
  it("INSUFFICIENT_CREDITS ve eski kod aynı cümle; sayılar varsa sayılarla", async () => {
    const { errorResponse } = await import("@/lib/api/guards");
    const { INSUFFICIENT_CREDITS_LINE } = await import("@/lib/credits/credit-events");
    const numbered = (await (errorResponse(402, "INSUFFICIENT_CREDITS", { required: 5, available: 2, deficit: 3 }) as Response).json()) as Record<string, unknown>;
    expect(numbered).toMatchObject({ error: "Bu işlem için 5 Kredi gerekiyor; bakiyen 2 Kredi.", required: 5, available: 2, deficit: 3 });
    const legacy = (await (errorResponse(402, "insufficient_credits") as Response).json()) as Record<string, unknown>;
    expect(legacy.error).toBe(INSUFFICIENT_CREDITS_LINE);
    expect(String(legacy.error)).not.toMatch(/Plus|hakkın|yenilen/);
  });
});
