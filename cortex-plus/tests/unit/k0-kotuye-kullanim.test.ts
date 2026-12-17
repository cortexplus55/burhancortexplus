import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

/*
  K0 (17 Aralık 2026): kötüye kullanım kapıları. Kapılar yalnız ödül bayrakları (free_daily_credits, referral_v2) ve
  tarife bayrağı (credit_tariff_v2) açıkken; kapalıyken bugünkü davranış.
*/

const state = vi.hoisted(() => ({
  flags: new Set<string>(),
  premium: false,
  exempt: false,
  paidCount: 0,
  rpc: vi.fn(async (_name: string, _args?: unknown) => ({ data: null as unknown, error: null as unknown })),
  blockedDomain: false,
}));

vi.mock("@/lib/admin/feature-flags", () => ({
  isFeatureEnabled: async (_service: unknown, key: string) => state.flags.has(key),
}));
vi.mock("@/lib/billing/entitlements", () => ({ isPremiumUser: async () => state.premium }));
vi.mock("@/lib/billing/free-preview", () => ({ billingExempt: async () => state.exempt }));

const {
  DEVICE_COOKIE,
  deviceHash,
  nativeDeviceValue,
  readDeviceHash,
  validDeviceCookie,
} = await import("@/lib/abuse/device-id");
const { rewardDecision, screenProviderSignup, freeDailyIpAllowed, FREE_DAILY_IP_CAP, REWARD_HOLD_KEY } = await import(
  "@/lib/abuse/reward-gate"
);
const { failClosedBlocks, sharedCounterAvailable } = await import("@/lib/abuse/fail-closed");
const rateLimit = await import("@/lib/rate-limit");

function service() {
  return {
    rpc: state.rpc,
    from: (table: string) => {
      if (table === "blocked_email_domains") {
        return { select: () => ({ eq: () => ({ limit: async () => ({ data: state.blockedDomain ? [{ domain: "x" }] : [] }) }) }) };
      }
      if (table === "payments") {
        return { select: () => ({ eq: () => ({ eq: async () => ({ count: state.paidCount }) }) }) };
      }
      throw new Error(`beklenmeyen tablo ${table}`);
    },
  } as never;
}

beforeEach(() => {
  state.flags.clear();
  state.premium = false;
  state.exempt = false;
  state.paidCount = 0;
  state.blockedDomain = false;
  state.rpc.mockReset();
  rateLimit.resetRedisBreaker();
  vi.unstubAllEnvs();
});

describe("cihaz kimliği", () => {
  it("web çerezi yoksa yazılır, varsa aynı özet döner; ham kimlik saklanmaz", () => {
    const store = new Map<string, string>();
    const jar = {
      get: (name: string) => (store.has(name) ? { value: store.get(name)! } : undefined),
      set: (name: string, value: string) => store.set(name, value),
    };
    const first = readDeviceHash(jar, { issue: true });
    expect(first).toMatch(/^[0-9a-f]{64}$/);
    expect(validDeviceCookie(store.get(DEVICE_COOKIE))).toBe(true);
    expect(readDeviceHash(jar, { issue: true })).toBe(first);
    expect(readDeviceHash({ get: () => undefined })).toBeNull();
  });

  it("yerel kimlik özetlenir; geçersiz ya da sıfır kimlik reddedilir", () => {
    const value = nativeDeviceValue("9774d56d682e549c");
    expect(value).toMatch(/^n\.[0-9a-f]{48}$/);
    expect(value).not.toContain("9774d56d682e549c");
    expect(nativeDeviceValue("00000000-0000-0000-0000-000000000000")).toBeNull();
    expect(nativeDeviceValue("<script>")).toBeNull();
    expect(deviceHash(value!)).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe("ödül kararı", () => {
  it("aynı cihazdan ikinci hesap hoş geldin alamaz", async () => {
    state.rpc.mockResolvedValueOnce({ data: true, error: null }).mockResolvedValueOnce({ data: false, error: null });
    const hash = "a".repeat(64);
    expect(await rewardDecision(service(), { userId: "u1", kind: "welcome", deviceHash: hash })).toEqual({ allowed: true });
    expect(await rewardDecision(service(), { userId: "u2", kind: "welcome", deviceHash: hash })).toEqual({
      allowed: false,
      reason: "device_taken",
    });
  });

  it("kayıt elemesine takılan hesap ve cihazsız istek ödül almaz", async () => {
    expect(
      await rewardDecision(service(), { userId: "u1", kind: "welcome", deviceHash: "a".repeat(64), appMetadata: { [REWARD_HOLD_KEY]: "disposable_email" } }),
    ).toEqual({ allowed: false, reason: "held" });
    expect(await rewardDecision(service(), { userId: "u1", kind: "welcome", deviceHash: null })).toEqual({
      allowed: false,
      reason: "no_device",
    });
    expect(state.rpc).not.toHaveBeenCalled();
  });

  it("cihaz tablosu henüz yoksa (göç uygulanmadı) cihaz kuralı atlanır", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    state.rpc.mockResolvedValueOnce({ data: null, error: { code: "42883" } });
    expect(await rewardDecision(service(), { userId: "u1", kind: "welcome", deviceHash: "a".repeat(64) })).toEqual({ allowed: true });
  });
});

describe("Google ve Apple kaydında eleme", () => {
  const fresh = new Date().toISOString();

  it("Google ile geçici e-posta: hesap tutulur (ödül yok)", async () => {
    expect(await screenProviderSignup(service(), { email: "x@mailinator.com", createdAt: fresh, ipKey: null })).toBe("disposable_email");
    state.blockedDomain = true;
    expect(await screenProviderSignup(service(), { email: "x@yeni-gecici.test", createdAt: fresh, ipKey: null })).toBe("disposable_email");
  });

  it("Apple aktarım adresi ve eski hesap elenmez", async () => {
    state.blockedDomain = true;
    expect(await screenProviderSignup(service(), { email: "abc@privaterelay.appleid.com", createdAt: fresh, ipKey: null })).toBeNull();
    const old = new Date(Date.now() - 60 * 60_000).toISOString();
    expect(await screenProviderSignup(service(), { email: "x@mailinator.com", createdAt: old, ipKey: null })).toBeNull();
  });

  it("aynı IP'den saatlik kayıt sınırı dolunca hesap tutulur", async () => {
    const ipKey = `test-ip-${Math.random()}`;
    const results: (string | null)[] = [];
    for (let i = 0; i < 6; i += 1) {
      results.push(await screenProviderSignup(service(), { email: `k${i}@gmail.com`, createdAt: fresh, ipKey }));
    }
    expect(results.slice(0, 5)).toEqual([null, null, null, null, null]);
    expect(results[5]).toBe("ip_signup_limit");
  });

  it("IP başına günlük kredi sınırı", async () => {
    const ip = `ip-${Math.random()}`;
    for (let i = 1; i <= FREE_DAILY_IP_CAP; i += 1) expect(await freeDailyIpAllowed(ip, `u${i}`)).toBe(true);
    expect(await freeDailyIpAllowed(ip, "fazla")).toBe(false);
  });
});

describe("Redis yoksa kapalı çalış", () => {
  // Canlıda Redis tanımsız = paylaşımlı sayaç yok.
  function tripBreaker() {
    vi.stubEnv("VERCEL_ENV", "production");
  }

  it("canlıda Redis yokken ücretsiz kullanıcı tahta (5 kredi) açamaz; ödeyen ve ucuz iş sürer", async () => {
    tripBreaker();
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    expect(sharedCounterAvailable()).toBe(false);
    state.flags.add("credit_tariff_v2");
    expect(await failClosedBlocks(service(), "u1", 5)).toBe(true);
    expect(await failClosedBlocks(service(), "u1", 1)).toBe(false);
    state.paidCount = 1;
    expect(await failClosedBlocks(service(), "u1", 25)).toBe(false);
    state.paidCount = 0;
    state.premium = true;
    expect(await failClosedBlocks(service(), "u1", 25)).toBe(false);
  });

  it("bayrak kapalıyken ya da Redis sağlamken bugünkü davranış", async () => {
    tripBreaker();
    expect(await failClosedBlocks(service(), "u1", 25)).toBe(false);
    vi.unstubAllEnvs();
    state.flags.add("credit_tariff_v2");
    expect(sharedCounterAvailable()).toBe(true);
    expect(await failClosedBlocks(service(), "u1", 25)).toBe(false);
  });
});

describe("cihaz göçü (gerçek Postgres)", () => {
  let pg: PGlite;
  const U1 = "11111111-1111-4111-8111-111111111111";
  const U2 = "22222222-2222-4222-8222-222222222222";
  const H = "b".repeat(64);

  beforeAll(async () => {
    pg = new PGlite();
    await pg.exec(`
      CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
      CREATE TABLE public.profiles (id uuid PRIMARY KEY);
    `);
    await pg.query("INSERT INTO public.profiles (id) VALUES ($1), ($2)", [U1, U2]);
    await pg.exec(readFileSync("supabase/migrations/20261217120000_device_rewards.sql", "utf8"));
  });
  afterAll(async () => {
    await pg.close();
  });

  const claim = async (hash: string, kind: string, user: string) =>
    (await pg.query<{ ok: boolean }>("SELECT public.claim_device_reward($1, $2, $3::uuid) AS ok", [hash, kind, user])).rows[0]!.ok;

  it("ilk hesap alır, aynı hesap yine alır, ikinci hesap alamaz; türler ayrı", async () => {
    expect(await claim(H, "welcome", U1)).toBe(true);
    expect(await claim(H, "welcome", U1)).toBe(true);
    expect(await claim(H, "welcome", U2)).toBe(false);
    expect(await claim(H, "referral", U2)).toBe(true);
  });

  it("hesap silinince cihaz kullanılmış kalır", async () => {
    const H2 = "c".repeat(64);
    expect(await claim(H2, "welcome", U2)).toBe(true);
    await pg.query("DELETE FROM public.profiles WHERE id = $1", [U2]);
    await pg.query("INSERT INTO public.profiles (id) VALUES ($1)", [U2]);
    expect(await claim(H2, "welcome", U2)).toBe(false);
  });

  it("biçimsiz özet ve bilinmeyen tür reddedilir", async () => {
    await expect(claim("kisa", "welcome", U1)).rejects.toThrow();
    await expect(claim(H, "baska", U1)).rejects.toThrow();
  });
});

describe("bağlantılar", () => {
  it("hoş geldin kredisi ve kredi ayırma kapıları kullanır; uç ham kimliği döndürmez", () => {
    expect(readFileSync("src/lib/credits/welcome.ts", "utf8")).toContain('rewardGatesActive(service, userId, "welcome")');
    expect(readFileSync("src/lib/credits/service.ts", "utf8")).toContain("failClosedBlocks(service, userId, amount)");
    const after = readFileSync("src/lib/auth/after-provider-sign-in.ts", "utf8");
    expect(after.indexOf("deps.screenSignup(user)")).toBeLessThan(after.indexOf("deps.grantWelcome(user.id)"));
    expect(readFileSync("src/app/api/app/device/route.ts", "utf8")).not.toMatch(/json\(\{[^}]*id/);
    expect(readFileSync("android/app/src/main/java/app/cortexplus/mobile/CortexDevicePlugin.java", "utf8")).toContain("public void getDeviceId");
    expect(readFileSync("ios/App/App/CortexDevicePlugin.swift", "utf8")).toContain('CAPPluginMethod(name: "getDeviceId"');
  });
});
