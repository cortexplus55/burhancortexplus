import { readFileSync } from "fs";
import { createSign, generateKeyPairSync, verify as verifySignature, type KeyObject } from "crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";

/*
  Google ve Apple ile giriş, G-3 (10 Aralık 2026): Apple belirtecinin şifreli saklanması ve hesap silmede iptali,
  Apple'ın sunucudan sunucuya bildirimlerinin doğrulanması, gizli anahtarın süresi, giriş yöntemleri kuralı, betik ve göç.
  Apple uçları sahte (`fetch` yerine verilen işlev); gerçek Apple'a istek yok.
*/

import { decryptToken, encryptToken, tokenCryptoReady } from "@/lib/security/token-crypto";
import {
  APPLE_BUNDLE_ID,
  APPLE_REVOKE_URL,
  APPLE_TOKEN_PURPOSE,
  APPLE_TOKEN_URL,
  appleClientSecret,
  appleConfigProblems,
  appleServerConfig,
  appleSubOf,
  captureAppleProviderToken,
  captureAppleTokenFromCode,
  exchangeAppleCode,
  retryPendingAppleRevokes,
  revokeAppleToken,
  revokeStoredAppleToken,
} from "@/lib/auth/apple-server";
import { parseAppleEvent, resetAppleKeysForTests, verifyAppleNotification } from "@/lib/auth/apple-notifications";
import {
  appleSecretExpiry,
  appleSecretReminderCandidates,
  appleSignInHealth,
  daysLeft,
} from "@/lib/auth/apple-secret-expiry";
import { canRemoveIdentity, signInMethodRows } from "@/lib/auth/sign-in-methods";
import { shouldSendAlert } from "@/lib/founder-cockpit/alerts";

const read = (path: string) => readFileSync(path, "utf8").replace(/\r\n/g, "\n");
const SECRET = "uygulama-sirri-en-az-on-alti-karakter";
const { privateKey: EC_PRIVATE, publicKey: EC_PUBLIC } = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
const PEM = EC_PRIVATE.export({ type: "pkcs8", format: "pem" }).toString();
const ENV = {
  APP_SECRET: SECRET,
  APPLE_TEAM_ID: "TEAM123456",
  APPLE_KEY_ID: "KEY1234567",
  APPLE_PRIVATE_KEY: PEM.replace(/\n/g, "\\n"),
  APPLE_SERVICES_ID: "app.cortexplus.web",
};

function decodeJwt(token: string) {
  const [header, payload, signature] = token.split(".");
  return {
    header: JSON.parse(Buffer.from(header!, "base64url").toString()),
    payload: JSON.parse(Buffer.from(payload!, "base64url").toString()),
    signed: `${header}.${payload}`,
    signature: Buffer.from(signature!, "base64url"),
  };
}

/** Yalnız Apple belirteç tablosunu ve denetim kaydını bilen küçük sahte servis istemcisi. */
function fakeService() {
  const rows = new Map<string, Record<string, unknown>>();
  const audit: Record<string, unknown>[] = [];
  const table = (name: string) => {
    if (name === "audit_logs") return { insert: async (row: Record<string, unknown>) => (audit.push(row), { error: null }) };
    return {
      select: () => ({
        eq: (_column: string, value: string) => ({ maybeSingle: async () => ({ data: rows.get(value) ?? null, error: null }) }),
        not: () => ({
          limit: async () => ({ data: [...rows.values()].filter((row) => row.revoke_pending_at), error: null }),
        }),
      }),
      upsert: async (row: Record<string, unknown>) => (rows.set(row.user_id as string, { ...rows.get(row.user_id as string), ...row }), { error: null }),
      update: (values: Record<string, unknown>) => ({
        eq: async (_column: string, value: string) => {
          if (rows.has(value)) rows.set(value, { ...rows.get(value), ...values });
          return { error: null };
        },
      }),
      delete: () => ({ eq: async (_column: string, value: string) => (rows.delete(value), { error: null }) }),
    };
  };
  return { rows, audit, client: { from: table } as never };
}

const appleUser = { id: "u-1", identities: [{ provider: "apple", id: "001.sub", identity_data: { sub: "001.sub" } }] } as never;

describe("belirteç şifreleme (AES-256-GCM, APP_SECRET'ten)", () => {
  it("gidiş dönüş; şifreli metin düz metni taşımaz; başka amaç ve değiştirilmiş kayıt çözülmez", () => {
    const sealed = encryptToken("rt-gizli-belirtec", APPLE_TOKEN_PURPOSE, SECRET);
    expect(sealed.startsWith("v1.")).toBe(true);
    expect(sealed).not.toContain("rt-gizli-belirtec");
    expect(decryptToken(sealed, APPLE_TOKEN_PURPOSE, SECRET)).toBe("rt-gizli-belirtec");
    expect(decryptToken(sealed, "baska-amac", SECRET)).toBeNull();
    expect(decryptToken(sealed, APPLE_TOKEN_PURPOSE, `${SECRET}-x`)).toBeNull();
    const body = Buffer.from(sealed.slice(3), "base64url");
    body[body.length - 1] ^= 1;
    expect(decryptToken(`v1.${body.toString("base64url")}`, APPLE_TOKEN_PURPOSE, SECRET)).toBeNull();
    expect(encryptToken("a", APPLE_TOKEN_PURPOSE, SECRET)).not.toBe(encryptToken("a", APPLE_TOKEN_PURPOSE, SECRET));
  });

  it("sır yoksa şifreleme yapılmaz", () => {
    expect(tokenCryptoReady("")).toBe(false);
    expect(() => encryptToken("a", APPLE_TOKEN_PURPOSE, "")).toThrow();
    expect(decryptToken("v1.xx", APPLE_TOKEN_PURPOSE, "")).toBeNull();
  });
});

describe("Apple istemci sırrı ve yapılandırma", () => {
  it("ES256, kid başlıkta; iss Team ID, aud Apple, sub istemci kimliği, 5 dakika; Apple'ın açık anahtarıyla doğrulanır", () => {
    const config = appleServerConfig(ENV)!;
    const now = new Date("2026-12-10T12:00:00Z");
    const token = decodeJwt(appleClientSecret(config, APPLE_BUNDLE_ID, now));
    expect(token.header).toEqual({ alg: "ES256", kid: "KEY1234567" });
    expect(token.payload).toEqual({
      iss: "TEAM123456",
      iat: Math.floor(now.getTime() / 1000),
      exp: Math.floor(now.getTime() / 1000) + 300,
      aud: "https://appleid.apple.com",
      sub: APPLE_BUNDLE_ID,
    });
    expect(token.signature).toHaveLength(64);
    expect(
      verifySignature("sha256", Buffer.from(token.signed), { key: EC_PUBLIC, dsaEncoding: "ieee-p1363" }, token.signature),
    ).toBe(true);
  });

  it("eksik ya da bozuk sırlar adlarıyla; değer yazılmaz", () => {
    expect(appleConfigProblems(ENV)).toEqual([]);
    expect(appleConfigProblems({})).toEqual([
      "APPLE_TEAM_ID eksik",
      "APPLE_KEY_ID eksik",
      "APPLE_PRIVATE_KEY eksik",
      "APPLE_SERVICES_ID eksik",
      "APP_SECRET eksik (belirteç şifrelenemez)",
    ]);
    const rsa = generateKeyPairSync("rsa", { modulusLength: 2048 }).privateKey.export({ type: "pkcs8", format: "pem" }).toString();
    const problems = appleConfigProblems({ ...ENV, APPLE_PRIVATE_KEY: rsa });
    expect(problems).toEqual(["APPLE_PRIVATE_KEY okunamadı (P-256 .p8 anahtarı olmalı)"]);
    expect(problems.join(" ")).not.toContain("PRIVATE KEY-----");
    expect(appleServerConfig({ ...ENV, APPLE_KEY_ID: "" })).toBeNull();
  });

  it("Apple kimliğindeki sub", () => {
    expect(appleSubOf(appleUser)).toBe("001.sub");
    expect(appleSubOf({ identities: [{ provider: "google" }] } as never)).toBeNull();
  });
});

describe("Apple uçları (sahte)", () => {
  const config = () => appleServerConfig(ENV)!;

  it("kod takası: paket kimliği, istemci sırrı, grant_type; yenileme belirtecini döner", async () => {
    const calls: { url: string; form: URLSearchParams }[] = [];
    const fetcher = (async (url: string, init: RequestInit) => {
      calls.push({ url, form: new URLSearchParams(String(init.body)) });
      return new Response(JSON.stringify({ refresh_token: "rt-1", id_token: "x" }), { status: 200 });
    }) as typeof fetch;
    await expect(exchangeAppleCode("c0de", config(), fetcher)).resolves.toBe("rt-1");
    expect(calls[0]!.url).toBe(APPLE_TOKEN_URL);
    expect(Object.fromEntries(calls[0]!.form)).toMatchObject({
      client_id: APPLE_BUNDLE_ID,
      code: "c0de",
      grant_type: "authorization_code",
    });
    expect(decodeJwt(calls[0]!.form.get("client_secret")!).payload.sub).toBe(APPLE_BUNDLE_ID);
    const failing = (async () => new Response("{}", { status: 400 })) as unknown as typeof fetch;
    await expect(exchangeAppleCode("c0de", config(), failing)).resolves.toBeNull();
  });

  it("iptal: 200 başarı, başka durum ya da ağ hatası başarısız", async () => {
    const forms: URLSearchParams[] = [];
    const ok = (async (url: string, init: RequestInit) => {
      expect(url).toBe(APPLE_REVOKE_URL);
      forms.push(new URLSearchParams(String(init.body)));
      return new Response(null, { status: 200 });
    }) as typeof fetch;
    await expect(revokeAppleToken("rt-1", "app.cortexplus.web", config(), ok)).resolves.toBe(true);
    expect(Object.fromEntries(forms[0]!)).toMatchObject({ client_id: "app.cortexplus.web", token: "rt-1", token_type_hint: "refresh_token" });
    const bad = (async () => new Response("{}", { status: 400 })) as unknown as typeof fetch;
    await expect(revokeAppleToken("rt-1", "x", config(), bad)).resolves.toBe(false);
    const down = (async () => {
      throw new Error("ağ yok");
    }) as unknown as typeof fetch;
    await expect(revokeAppleToken("rt-1", "x", config(), down)).resolves.toBe(false);
  });
});

describe("saklama ve hesap silmede iptal", () => {
  let service: ReturnType<typeof fakeService>;
  beforeEach(() => {
    service = fakeService();
  });
  const tokenFetch = (async () => new Response(JSON.stringify({ refresh_token: "rt-yerel" }), { status: 200 })) as unknown as typeof fetch;

  it("iPhone kodu takas edilip şifreli saklanır; sırlar yoksa hiçbir şey saklanmaz", async () => {
    await expect(captureAppleTokenFromCode(service.client, appleUser, "c0de", { env: ENV, fetcher: tokenFetch })).resolves.toBe(true);
    const row = service.rows.get("u-1")!;
    expect(row).toMatchObject({ apple_sub: "001.sub", client_id: APPLE_BUNDLE_ID, revoke_pending_at: null });
    expect(String(row.refresh_token_enc)).not.toContain("rt-yerel");

    const empty = fakeService();
    await expect(captureAppleTokenFromCode(empty.client, appleUser, "c0de", { env: {}, fetcher: tokenFetch })).resolves.toBe(false);
    expect(empty.rows.size).toBe(0);
  });

  it("web / Android: Supabase'in sağlayıcı belirteci Services ID ile saklanır", async () => {
    await expect(captureAppleProviderToken(service.client, appleUser, "rt-web", { env: ENV })).resolves.toBe(true);
    expect(service.rows.get("u-1")).toMatchObject({ client_id: "app.cortexplus.web" });
    await expect(captureAppleProviderToken(service.client, appleUser, null, { env: ENV })).resolves.toBe(false);
  });

  it("silmede iptal başarılıysa satır silinir; Apple'a doğru belirteç gider", async () => {
    await captureAppleTokenFromCode(service.client, appleUser, "c0de", { env: ENV, fetcher: tokenFetch });
    const revoked: string[] = [];
    const ok = (async (_url: string, init: RequestInit) => {
      revoked.push(new URLSearchParams(String(init.body)).get("token")!);
      return new Response(null, { status: 200 });
    }) as typeof fetch;
    await expect(revokeStoredAppleToken(service.client, "u-1", { env: ENV, fetcher: ok })).resolves.toBe("revoked");
    expect(revoked).toEqual(["rt-yerel"]);
    expect(service.rows.size).toBe(0);
    await expect(revokeStoredAppleToken(service.client, "u-1", { env: ENV, fetcher: ok })).resolves.toBe("none");
  });

  it("iptal başarısızsa silme durmaz: satır bekliyor, denetim kaydı; günlük tur bir kez daha dener ve satırı siler", async () => {
    await captureAppleTokenFromCode(service.client, appleUser, "c0de", { env: ENV, fetcher: tokenFetch });
    const bad = (async () => new Response("{}", { status: 400 })) as unknown as typeof fetch;
    await expect(revokeStoredAppleToken(service.client, "u-1", { env: ENV, fetcher: bad })).resolves.toBe("pending");
    expect(service.rows.get("u-1")).toMatchObject({ revoke_attempts: 1 });
    expect(service.rows.get("u-1")!.revoke_pending_at).toBeTruthy();
    expect(service.audit.map((row) => row.action)).toEqual(["auth.apple_revoke_failed"]);
    expect(JSON.stringify(service.audit)).not.toContain("rt-yerel");

    const summary = await retryPendingAppleRevokes(service.client, { env: ENV, fetcher: bad });
    expect(summary).toEqual({ tried: 1, revoked: 0, failed: 1 });
    expect(service.rows.size).toBe(0);
  });

  it("hesap silme iptali en başta çağırır ve hatası silmeyi durdurmaz (kaynak)", () => {
    const source = read("src/lib/privacy/account-deletion.ts");
    const revoke = source.indexOf("await revokeStoredAppleToken(service, userId).catch(");
    expect(revoke).toBeGreaterThan(0);
    expect(revoke).toBeLessThan(source.indexOf('let step = "profile_disable";'));
    expect(read("src/app/api/cron/subscription-renewal/route.ts")).toContain("apple = await runAppleDailyTasks(service, now);");
  });
});

describe("Apple'ın sunucudan sunucuya bildirimi", () => {
  const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const jwk = { ...publicKey.export({ format: "jwk" }), kid: "anahtar-1", alg: "RS256", use: "sig" };
  const sign = (claims: Record<string, unknown>, header: Record<string, unknown> = { alg: "RS256", kid: "anahtar-1" }, key: KeyObject = privateKey) => {
    const head = Buffer.from(JSON.stringify(header)).toString("base64url");
    const body = Buffer.from(JSON.stringify(claims)).toString("base64url");
    const signer = createSign("RSA-SHA256");
    signer.update(`${head}.${body}`);
    return `${head}.${body}.${signer.sign(key).toString("base64url")}`;
  };
  const claims = (events: unknown, extra: Record<string, unknown> = {}) => ({
    iss: "https://appleid.apple.com",
    aud: APPLE_BUNDLE_ID,
    iat: 1797336000,
    jti: "j-1",
    events,
    ...extra,
  });
  let keyCalls = 0;
  const fetcher = (async () => {
    keyCalls += 1;
    return new Response(JSON.stringify({ keys: [jwk] }), { status: 200 });
  }) as unknown as typeof fetch;

  beforeEach(() => {
    resetAppleKeysForTests();
    keyCalls = 0;
  });

  it("geçerli imza: olay JSON dizgesi ya da nesne olarak okunur", async () => {
    const event = { type: "consent-revoked", sub: "001.sub", event_time: 1797336000 };
    for (const events of [JSON.stringify(event), event]) {
      const result = await verifyAppleNotification(sign(claims(events)), { fetcher });
      expect(result).toEqual({ ok: true, event: { type: "consent-revoked", sub: "001.sub", eventTime: 1797336000 } });
    }
    expect(keyCalls).toBe(1);
  });

  it("Services ID de alıcı olabilir; başka alıcı, yayıncı, bozuk imza, alg ve bilinmeyen olay reddedilir", async () => {
    const event = { type: "email-disabled", sub: "001.sub" };
    expect((await verifyAppleNotification(sign(claims(event, { aud: "app.cortexplus.web" })), { fetcher, servicesId: "app.cortexplus.web" })).ok).toBe(true);
    expect(await verifyAppleNotification(sign(claims(event, { aud: "com.baska.app" })), { fetcher })).toEqual({ ok: false, reason: "audience" });
    expect(await verifyAppleNotification(sign(claims(event, { iss: "https://kotu.example" })), { fetcher })).toEqual({ ok: false, reason: "issuer" });
    const other = generateKeyPairSync("rsa", { modulusLength: 2048 }).privateKey;
    expect(await verifyAppleNotification(sign(claims(event), undefined, other), { fetcher })).toEqual({ ok: false, reason: "signature" });
    expect(await verifyAppleNotification(sign(claims(event), { alg: "none", kid: "anahtar-1" }), { fetcher })).toEqual({ ok: false, reason: "algorithm" });
    expect(await verifyAppleNotification(sign(claims({ type: "baska", sub: "x" })), { fetcher })).toEqual({ ok: false, reason: "event" });
    expect(await verifyAppleNotification(undefined, { fetcher })).toEqual({ ok: false, reason: "no_payload" });
  });

  it("bilinmeyen anahtar kimliğinde anahtar listesi bir kez tazelenir", async () => {
    await verifyAppleNotification(sign(claims({ type: "email-enabled", sub: "s" })), { fetcher });
    const result = await verifyAppleNotification(sign(claims({ type: "email-enabled", sub: "s" }), { alg: "RS256", kid: "yok" }), { fetcher });
    expect(result).toEqual({ ok: false, reason: "unknown_key" });
    expect(keyCalls).toBe(2);
  });

  it("olay ayrıştırma", () => {
    expect(parseAppleEvent("{bozuk")).toBeNull();
    expect(parseAppleEvent({ type: "account-deleted", sub: "s" })).toEqual({ type: "account-deleted", sub: "s", eventTime: null });
  });
});

describe("Apple gizli anahtarının süresi", () => {
  const env = (date: string) => ({ APPLE_OAUTH_SECRET_EXPIRES_AT: date });

  it("tarih okunur; geçersiz tarih yok sayılır", () => {
    expect(appleSecretExpiry(env("2027-06-08"))).toBe("2027-06-08");
    expect(appleSecretExpiry(env("2027-02-30"))).toBeNull();
    expect(appleSecretExpiry(env("yarın"))).toBeNull();
    expect(daysLeft("2026-12-10", "2027-01-09")).toBe(30);
  });

  it("30 ve 7 gün kala ve süresi geçince birer kez (anahtar eşiğe bağlı)", () => {
    const keys = (today: string) => appleSecretReminderCandidates(env("2027-01-09"), today).map((item) => item.key);
    expect(keys("2026-11-30")).toEqual([]);
    expect(keys("2026-12-10")).toEqual(["apple-oauth-secret:2027-01-09:30"]);
    expect(keys("2026-12-20")).toEqual(["apple-oauth-secret:2027-01-09:30"]);
    expect(keys("2027-01-02")).toEqual(["apple-oauth-secret:2027-01-09:7"]);
    expect(keys("2027-01-09")).toEqual(["apple-oauth-secret:2027-01-09:7"]);
    expect(keys("2027-01-10")).toEqual(["apple-oauth-secret:2027-01-09:expired"]);
    expect(appleSecretReminderCandidates({}, "2027-01-10")).toEqual([]);
    const [candidate] = appleSecretReminderCandidates(env("2027-01-09"), "2027-01-02");
    expect(candidate!.kind).toBe("credential");
    expect(candidate!.summary).toContain("iPhone'daki yerel Apple girişi bu anahtara bağlı değil");
    expect(shouldSendAlert(candidate!, null, new Date())).toBe(true);
    expect(shouldSendAlert(candidate!, "2027-01-02T06:00:00Z", new Date("2027-01-03T06:00:00Z"))).toBe(false);
  });

  it("sistem satırı: sırlar yoksa kırmızı ve mağaza uyarısı; süre durumuna göre", () => {
    const today = "2026-12-10";
    const missing = appleSignInHealth({ problems: ["APPLE_KEY_ID eksik"], expiry: "2027-06-08", todayIso: today });
    expect(missing.state).toBe("critical");
    expect(missing.detail).toContain("Apple iptali kurulmadı; mağazaya gönderme");
    expect(appleSignInHealth({ problems: [], expiry: null, todayIso: today }).state).toBe("warn");
    expect(appleSignInHealth({ problems: [], expiry: "2026-12-30", todayIso: today }).state).toBe("warn");
    expect(appleSignInHealth({ problems: [], expiry: "2026-12-01", todayIso: today }).state).toBe("critical");
    const ok = appleSignInHealth({ problems: [], expiry: "2027-06-08", todayIso: today });
    expect(ok.state).toBe("ok");
    expect(ok.detail).toContain("180 gün");
  });
});

describe("giriş yöntemleri kuralı", () => {
  const identities = (...providers: string[]) =>
    providers.map((provider) => ({ provider, identity_data: { email: provider === "apple" ? "x@privaterelay.appleid.com" : "elif@example.com" } }));
  const enabled = { google: true, apple: true };

  it("bağlama kapalıyken yalnız liste; kapalı sağlayıcı satırı çizilmez", () => {
    const rows = signInMethodRows({ identities: identities("email"), email: "elif@example.com", manualLinking: false, enabled });
    expect(rows.map((row) => row.id)).toEqual(["email"]);
    expect(rows[0]).toMatchObject({ linked: true, canLink: false, canUnlink: false, detail: "elif@example.com" });
  });

  it("bağlama açıkken bağlanmamış sağlayıcıda Bağla; son yöntem kaldırılamaz", () => {
    const rows = signInMethodRows({ identities: identities("apple"), email: "x@privaterelay.appleid.com", manualLinking: true, enabled });
    expect(rows.map((row) => [row.id, row.linked, row.canLink, row.canUnlink])).toEqual([
      ["email", false, false, false],
      ["google", false, true, false],
      ["apple", true, false, false],
    ]);
    expect(rows[2]!.detail).toBe("Apple ile gizlenen e-posta");
    expect(canRemoveIdentity(identities("apple"), "apple")).toBe(false);
  });

  it("iki yöntem varken kaldırılabilir; Apple kapalıysa Apple bağlanamaz", () => {
    const rows = signInMethodRows({ identities: identities("email", "google"), email: "elif@example.com", manualLinking: true, enabled: { google: true, apple: false } });
    expect(rows.find((row) => row.id === "google")).toMatchObject({ linked: true, canUnlink: true });
    expect(rows.some((row) => row.id === "apple")).toBe(false);
    expect(canRemoveIdentity(identities("email", "google"), "google")).toBe(true);
    expect(canRemoveIdentity(identities("email"), "google")).toBe(false);
  });
});

describe("gizli anahtar betiği", () => {
  it("en çok 6 ay; imza doğrulanır; bitiş tarihi yazılır", async () => {
    const { buildClientSecret, MAX_SECONDS, parseArgs } = await import("../../scripts/apple-client-secret.mjs");
    const now = new Date("2026-12-10T00:00:00Z");
    const result = buildClientSecret({ pem: PEM, teamId: "T", keyId: "K", clientId: "app.cortexplus.web", days: 400, now });
    const token = decodeJwt(result.secret);
    expect(token.payload.exp - token.payload.iat).toBe(MAX_SECONDS);
    expect(token.payload).toMatchObject({ iss: "T", sub: "app.cortexplus.web", aud: "https://appleid.apple.com" });
    expect(verifySignature("sha256", Buffer.from(token.signed), { key: EC_PUBLIC, dsaEncoding: "ieee-p1363" }, token.signature)).toBe(true);
    expect(buildClientSecret({ pem: PEM, teamId: "T", keyId: "K", clientId: "c", now }).expiresAt).toBe("2027-06-08");
    expect(parseArgs(["--p8", "a.p8", "--team", "T"])).toEqual({ p8: "a.p8", team: "T" });
  });
});

describe("kaynak kuralları", () => {
  it("bildirim ucu köken denetiminden muaf (imzalı), denetim etiketleri Türkçe", () => {
    expect(read("src/lib/security/csrf.ts")).toContain('"/api/webhooks/"');
    const labels = read("src/lib/admin/labels.ts");
    for (const action of [
      "auth.apple_revoke_failed",
      "auth.apple_consent_revoked",
      "auth.apple_account_deleted",
      "auth.apple_email_disabled",
      "auth.apple_email_enabled",
      "auth.identity_unlinked",
    ]) {
      expect(labels).toContain(`"${action}":`);
    }
  });

  it("belirteç ve kod günlüğe yazılmaz", () => {
    for (const file of ["src/lib/auth/apple-server.ts", "src/app/api/webhooks/apple-signin/route.ts", "src/app/api/auth/provider-session/route.ts"]) {
      const source = read(file);
      expect(source, file).not.toMatch(/console\.\w+\([^)]*(refreshToken|refresh_token|authorizationCode|token\b)/);
    }
  });
});

describe("göç: Apple belirteç tablosu (PGlite)", () => {
  const db = new PGlite();
  const MIGRATION = "supabase/migrations/20261210120000_apple_sign_in_tokens.sql";
  const USER = "11111111-1111-4111-8111-111111111111";

  beforeAll(async () => {
    await db.exec(`
      DO $$ BEGIN CREATE ROLE anon; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
      DO $$ BEGIN CREATE ROLE authenticated; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
      DO $$ BEGIN CREATE ROLE service_role; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
      ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated, service_role;
      GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
    `);
    await db.exec(read(MIGRATION));
    await db.exec(read(MIGRATION));
  });

  afterAll(async () => {
    await db.close();
  });

  it("satır güvenliği açık; tarayıcı rolleri ne okur ne yazar; sunucu yazar", async () => {
    const { rows } = await db.query<{ relrowsecurity: boolean }>(
      `SELECT relrowsecurity FROM pg_class WHERE oid = 'public.apple_sign_in_tokens'::regclass`,
    );
    expect(rows[0]!.relrowsecurity).toBe(true);
    for (const role of ["anon", "authenticated"]) {
      const { rows: grants } = await db.query<{ ok: boolean }>(
        `SELECT has_table_privilege($1, 'public.apple_sign_in_tokens', 'SELECT') OR has_table_privilege($1, 'public.apple_sign_in_tokens', 'INSERT') AS ok`,
        [role],
      );
      expect(grants[0]!.ok, role).toBe(false);
    }
    const { rows: service } = await db.query<{ ok: boolean }>(
      `SELECT has_table_privilege('service_role', 'public.apple_sign_in_tokens', 'INSERT') AS ok`,
    );
    expect(service[0]!.ok).toBe(true);
  });

  it("hesap başına tek satır; deneme sayısı eksi olamaz; hesaba yabancı anahtar yok (silmeden sonra yaşar)", async () => {
    await db.query(`INSERT INTO public.apple_sign_in_tokens (user_id, apple_sub, client_id, refresh_token_enc) VALUES ($1, 's', 'c', 'v1.x')`, [USER]);
    await expect(
      db.query(`INSERT INTO public.apple_sign_in_tokens (user_id, apple_sub, client_id, refresh_token_enc) VALUES ($1, 's', 'c', 'v1.y')`, [USER]),
    ).rejects.toThrow();
    await expect(db.query(`UPDATE public.apple_sign_in_tokens SET revoke_attempts = -1`)).rejects.toThrow();
    const { rows } = await db.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM pg_constraint WHERE conrelid = 'public.apple_sign_in_tokens'::regclass AND contype = 'f'`,
    );
    expect(rows[0]!.n).toBe(0);
  });

  it("Apple sub'ından hesap: auth.identities yoksa null, varsa kullanıcı; yalnız sunucu çağırır", async () => {
    const { rows: none } = await db.query<{ id: string | null }>(`SELECT public.user_id_for_apple_sub('001.sub') AS id`);
    expect(none[0]!.id).toBeNull();
    await db.exec(`CREATE SCHEMA IF NOT EXISTS auth; CREATE TABLE auth.identities (user_id uuid, provider text, provider_id text);`);
    await db.query(`INSERT INTO auth.identities VALUES ($1, 'apple', '001.sub'), ($1, 'google', '001.sub')`, [USER]);
    const { rows } = await db.query<{ id: string | null }>(`SELECT public.user_id_for_apple_sub('001.sub') AS id`);
    expect(rows[0]!.id).toBe(USER);
    const { rows: grants } = await db.query<{ anon: boolean; service: boolean }>(
      `SELECT has_function_privilege('anon', 'public.user_id_for_apple_sub(text)', 'EXECUTE') AS anon,
              has_function_privilege('service_role', 'public.user_id_for_apple_sub(text)', 'EXECUTE') AS service`,
    );
    expect(grants[0]).toEqual({ anon: false, service: true });
  });
});
