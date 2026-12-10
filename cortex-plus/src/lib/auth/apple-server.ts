import "server-only";
import { createPrivateKey, sign, type KeyObject } from "crypto";
import type { SupabaseClient, User } from "@supabase/supabase-js";
import { auditLog } from "@/lib/audit";
import { decryptToken, encryptToken, tokenCryptoReady } from "@/lib/security/token-crypto";

/**
 * Apple belirtecini saklama ve iptal (10 Aralık 2026, G-3; App Store 5.1.1(v): Apple ile açılmış hesap silinirken
 * Apple'daki yetkilendirme de iptal edilmeli). Apple belgeleri (REST API, "Token validation", "Token revocation",
 * "Creating a client secret"):
 *
 * - Belirteç: `POST https://appleid.apple.com/auth/token` (`client_id`, `client_secret`, `code`,
 *   `grant_type=authorization_code`); kod tek kullanımlık ve 5 dakika geçerli. iPhone'da yerel girişin kodu uygulama
 *   kimliğiyle (paket kimliği) takas edilir. Web ve Android'de Supabase oturumunun `provider_refresh_token`'ı (Services ID).
 * - İptal: `POST https://appleid.apple.com/auth/revoke` (`client_id`, `client_secret`, `token`, `token_type_hint`);
 *   başarı ya da önceden geçersiz belirteç 200, gövdesiz.
 * - İstemci sırrı: ES256 (P-256) imzalı JWT; başlık `kid`, gövde `iss` (Team ID), `iat`, `exp` (en çok 15.777.000 sn),
 *   `aud` "https://appleid.apple.com", `sub` (istemci kimliği). Burada her istekte 5 dakikalık sır üretilir.
 *
 * Sırlar ortamdan (`APPLE_TEAM_ID`, `APPLE_KEY_ID`, `APPLE_PRIVATE_KEY`, `APPLE_SERVICES_ID`). Biri eksikse saklama ve
 * iptal atlanır, `/admin/sistem` satırı kırmızıdır. Belirteç `APP_SECRET`'ten türeyen anahtarla şifreli saklanır.
 */

export const APPLE_BUNDLE_ID = "app.cortexplus.mobile";
export const APPLE_ISSUER = "https://appleid.apple.com";
export const APPLE_TOKEN_URL = "https://appleid.apple.com/auth/token";
export const APPLE_REVOKE_URL = "https://appleid.apple.com/auth/revoke";
export const APPLE_TOKEN_TABLE = "apple_sign_in_tokens";
export const APPLE_TOKEN_PURPOSE = "apple-refresh-token";
/** Çalışma anında üretilen istemci sırrının ömrü (Apple'ın sınırı 6 ay; burada kısa tutulur). */
export const APPLE_RUNTIME_SECRET_SECONDS = 300;
const APPLE_TIMEOUT_MS = 8_000;

type Env = Record<string, string | undefined>;
type Fetcher = typeof fetch;

export type AppleServerConfig = { teamId: string; keyId: string; key: KeyObject; servicesId: string | null };

export const APPLE_REQUIRED_ENV = ["APPLE_TEAM_ID", "APPLE_KEY_ID", "APPLE_PRIVATE_KEY", "APPLE_SERVICES_ID"] as const;

/** `.p8` içeriği: ortamda tek satıra `\n` ile yazılmış olabilir. */
export function normalizePrivateKey(raw: string | undefined): string {
  return (raw ?? "").replace(/\\n/g, "\n").trim();
}

function parseKey(raw: string | undefined): KeyObject | null {
  const pem = normalizePrivateKey(raw);
  if (!pem.includes("PRIVATE KEY")) return null;
  try {
    const key = createPrivateKey(pem);
    const details = key.asymmetricKeyDetails;
    return key.asymmetricKeyType === "ec" && details?.namedCurve === "prime256v1" ? key : null;
  } catch {
    return null;
  }
}

/** Eksik ya da bozuk sırlar (adlarıyla); boşsa kurulum tamam. Değer hiçbir zaman yazılmaz. */
export function appleConfigProblems(env: Env = process.env): string[] {
  const problems: string[] = APPLE_REQUIRED_ENV.filter((name) => !env[name]?.trim()).map((name) => `${name} eksik`);
  if (env.APPLE_PRIVATE_KEY?.trim() && !parseKey(env.APPLE_PRIVATE_KEY)) {
    problems.push("APPLE_PRIVATE_KEY okunamadı (P-256 .p8 anahtarı olmalı)");
  }
  if (!tokenCryptoReady(env.APP_SECRET)) problems.push("APP_SECRET eksik (belirteç şifrelenemez)");
  return problems;
}

/** Saklama ve iptal için yapılandırma; eksikse `null`. Services ID yalnız web / Android belirteçleri için gerekir. */
export function appleServerConfig(env: Env = process.env): AppleServerConfig | null {
  const teamId = env.APPLE_TEAM_ID?.trim();
  const keyId = env.APPLE_KEY_ID?.trim();
  const key = parseKey(env.APPLE_PRIVATE_KEY);
  if (!teamId || !keyId || !key || !tokenCryptoReady(env.APP_SECRET)) return null;
  return { teamId, keyId, key, servicesId: env.APPLE_SERVICES_ID?.trim() || null };
}

const b64url = (value: string | Buffer) => Buffer.from(value).toString("base64url");

/** Apple'ın istemci sırrı (ES256, IEEE P1363 imza biçimi; JWT'nin istediği). */
export function appleClientSecret(
  config: Pick<AppleServerConfig, "teamId" | "keyId" | "key">,
  clientId: string,
  now: Date = new Date(),
  lifetimeSeconds: number = APPLE_RUNTIME_SECRET_SECONDS,
): string {
  const iat = Math.floor(now.getTime() / 1000);
  const header = b64url(JSON.stringify({ alg: "ES256", kid: config.keyId }));
  const payload = b64url(
    JSON.stringify({ iss: config.teamId, iat, exp: iat + lifetimeSeconds, aud: APPLE_ISSUER, sub: clientId }),
  );
  const signature = sign("sha256", Buffer.from(`${header}.${payload}`), { key: config.key, dsaEncoding: "ieee-p1363" });
  return `${header}.${payload}.${b64url(signature)}`;
}

async function postForm(fetcher: Fetcher, url: string, form: Record<string, string>): Promise<Response | null> {
  try {
    return await fetcher(url, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams(form).toString(),
      signal: AbortSignal.timeout(APPLE_TIMEOUT_MS),
    });
  } catch {
    return null;
  }
}

/** iPhone'daki yetkilendirme kodunu yenileme belirtecine çevirir; olmazsa `null` (belirteç ve kod günlüğe yazılmaz). */
export async function exchangeAppleCode(
  code: string,
  config: AppleServerConfig,
  fetcher: Fetcher = fetch,
  clientId: string = APPLE_BUNDLE_ID,
): Promise<string | null> {
  const response = await postForm(fetcher, APPLE_TOKEN_URL, {
    client_id: clientId,
    client_secret: appleClientSecret(config, clientId),
    code,
    grant_type: "authorization_code",
  });
  if (!response?.ok) {
    console.warn("apple_code_exchange_failed", { status: response?.status ?? null });
    return null;
  }
  const body = (await response.json().catch(() => null)) as { refresh_token?: unknown } | null;
  return typeof body?.refresh_token === "string" && body.refresh_token ? body.refresh_token : null;
}

/** Apple'da iptal; 200 ise `true` (önceden geçersiz belirteç de 200 döner). */
export async function revokeAppleToken(
  token: string,
  clientId: string,
  config: AppleServerConfig,
  fetcher: Fetcher = fetch,
): Promise<boolean> {
  const response = await postForm(fetcher, APPLE_REVOKE_URL, {
    client_id: clientId,
    client_secret: appleClientSecret(config, clientId),
    token,
    token_type_hint: "refresh_token",
  });
  return response?.status === 200;
}

/** Hesabın Apple kimliğindeki `sub` (Apple'ın kullanıcı kimliği); Apple ile bağlı değilse `null`. */
export function appleSubOf(user: Pick<User, "identities"> | null | undefined): string | null {
  const identity = (user?.identities ?? []).find((item) => item.provider === "apple");
  if (!identity) return null;
  const sub = identity.identity_data?.sub ?? identity.id;
  return typeof sub === "string" && sub ? sub : null;
}

export type StoreInput = { userId: string; appleSub: string; clientId: string; refreshToken: string };

/** Belirteci şifreli saklar (hesap başına tek satır; yeni giriş eskisinin yerine geçer). */
export async function storeAppleToken(
  service: SupabaseClient,
  input: StoreInput,
  secret: string | undefined = process.env.APP_SECRET,
): Promise<boolean> {
  let sealed: string;
  try {
    sealed = encryptToken(input.refreshToken, APPLE_TOKEN_PURPOSE, secret);
  } catch {
    return false;
  }
  const now = new Date().toISOString();
  const { error } = await service.from(APPLE_TOKEN_TABLE).upsert(
    {
      user_id: input.userId,
      apple_sub: input.appleSub,
      client_id: input.clientId,
      refresh_token_enc: sealed,
      revoke_pending_at: null,
      revoke_attempts: 0,
      updated_at: now,
    },
    { onConflict: "user_id" },
  );
  if (error) console.warn("apple_token_store_failed", { userId: input.userId, code: error.code ?? null });
  return !error;
}

type CaptureDeps = { env?: Env; fetcher?: Fetcher };

/** iPhone yerel girişi: kodu takas et ve sakla. Hiçbir zaman atmaz; girişi etkilemez. */
export async function captureAppleTokenFromCode(
  service: SupabaseClient,
  user: Pick<User, "id" | "identities">,
  code: string,
  deps: CaptureDeps = {},
): Promise<boolean> {
  try {
    const config = appleServerConfig(deps.env);
    const appleSub = appleSubOf(user);
    if (!config || !appleSub || !code) return false;
    const refreshToken = await exchangeAppleCode(code, config, deps.fetcher);
    if (!refreshToken) return false;
    return await storeAppleToken(
      service,
      { userId: user.id, appleSub, clientId: APPLE_BUNDLE_ID, refreshToken },
      deps.env?.APP_SECRET ?? process.env.APP_SECRET,
    );
  } catch {
    return false;
  }
}

/** Web / Android: Supabase oturumunun `provider_refresh_token`'ı (Services ID ile verilmiştir). Hiçbir zaman atmaz. */
export async function captureAppleProviderToken(
  service: SupabaseClient,
  user: Pick<User, "id" | "identities">,
  refreshToken: string | null | undefined,
  deps: CaptureDeps = {},
): Promise<boolean> {
  try {
    const config = appleServerConfig(deps.env);
    const appleSub = appleSubOf(user);
    if (!config?.servicesId || !appleSub || !refreshToken) return false;
    return await storeAppleToken(
      service,
      { userId: user.id, appleSub, clientId: config.servicesId, refreshToken },
      deps.env?.APP_SECRET ?? process.env.APP_SECRET,
    );
  } catch {
    return false;
  }
}

type TokenRow = { user_id: string; apple_sub: string; client_id: string; refresh_token_enc: string; revoke_attempts: number };

export type RevokeOutcome = "none" | "revoked" | "pending" | "unreadable";

/**
 * Hesap silinirken (`purgeUserData`'nın başında): saklı belirteç varsa Apple'da iptal eder. Başarıda satır silinir;
 * başarısızsa satır "bekliyor" işaretlenir (günlük tur bir kez daha dener) ve denetim kaydına yazılır. Silmeyi asla
 * durdurmaz.
 */
export async function revokeStoredAppleToken(
  service: SupabaseClient,
  userId: string,
  deps: CaptureDeps = {},
): Promise<RevokeOutcome> {
  const { data, error } = await service
    .from(APPLE_TOKEN_TABLE)
    .select("user_id, apple_sub, client_id, refresh_token_enc, revoke_attempts")
    .eq("user_id", userId)
    .maybeSingle();
  if (error || !data) return "none";
  const row = data as TokenRow;
  const token = decryptToken(row.refresh_token_enc, APPLE_TOKEN_PURPOSE, deps.env?.APP_SECRET ?? process.env.APP_SECRET);
  if (!token) {
    // Çözülemeyen belirteç iptal edilemez; tutmanın anlamı yok.
    await service.from(APPLE_TOKEN_TABLE).delete().eq("user_id", userId);
    await auditLog(service, {
      action: "auth.apple_revoke_failed",
      entityType: "user",
      entityId: userId,
      metadata: { reason: "unreadable" },
    }).catch(() => undefined);
    return "unreadable";
  }
  const config = appleServerConfig(deps.env);
  const ok = config ? await revokeAppleToken(token, row.client_id, config, deps.fetcher) : false;
  if (ok) {
    await service.from(APPLE_TOKEN_TABLE).delete().eq("user_id", userId);
    return "revoked";
  }
  await service
    .from(APPLE_TOKEN_TABLE)
    .update({
      revoke_pending_at: new Date().toISOString(),
      revoke_attempts: (row.revoke_attempts ?? 0) + 1,
      updated_at: new Date().toISOString(),
    })
    .eq("user_id", userId);
  await auditLog(service, {
    action: "auth.apple_revoke_failed",
    entityType: "user",
    entityId: userId,
    metadata: { reason: config ? "apple_error" : "not_configured", attempt: (row.revoke_attempts ?? 0) + 1 },
  }).catch(() => undefined);
  return "pending";
}

export type RetrySummary = { tried: number; revoked: number; failed: number };

/** Günlük tur: bekleyen iptalleri bir kez daha dener; sonuç ne olursa olsun satır silinir (belirteç tutulmaz). */
export async function retryPendingAppleRevokes(
  service: SupabaseClient,
  deps: CaptureDeps = {},
  limit = 50,
): Promise<RetrySummary> {
  const summary: RetrySummary = { tried: 0, revoked: 0, failed: 0 };
  const { data, error } = await service
    .from(APPLE_TOKEN_TABLE)
    .select("user_id, apple_sub, client_id, refresh_token_enc, revoke_attempts")
    .not("revoke_pending_at", "is", null)
    .limit(limit);
  if (error || !data) return summary;
  const config = appleServerConfig(deps.env);
  for (const row of data as TokenRow[]) {
    summary.tried += 1;
    const token = decryptToken(row.refresh_token_enc, APPLE_TOKEN_PURPOSE, deps.env?.APP_SECRET ?? process.env.APP_SECRET);
    const ok = Boolean(token && config && (await revokeAppleToken(token, row.client_id, config, deps.fetcher)));
    if (ok) summary.revoked += 1;
    else {
      summary.failed += 1;
      await auditLog(service, {
        action: "auth.apple_revoke_failed",
        entityType: "user",
        entityId: row.user_id,
        metadata: { reason: "retry_failed", attempt: (row.revoke_attempts ?? 0) + 1 },
      }).catch(() => undefined);
    }
    await service.from(APPLE_TOKEN_TABLE).delete().eq("user_id", row.user_id);
  }
  return summary;
}
