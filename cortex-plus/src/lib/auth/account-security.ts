import { createHmac, timingSafeEqual } from "node:crypto";
import type { SocialProvider } from "@/lib/auth/sign-in-providers";

/**
 * Güvenli elle bağlama (11 Aralık 2026, G-4): Ayarlar → Giriş yöntemleri'nde "Bağla" ve "Kaldır"ın saf kuralları.
 * Veritabanına ve ağa dokunmaz; uçlar (`/api/auth/reauth`, `/api/auth/identity/*`) ve testler aynı işlevleri kullanır.
 *
 * Dört koruma:
 * 1. Taze kimlik: bağlamadan ve kaldırmadan önce öğrenci son 10 dakikada giriş yapmış olmalı (oturum jetonunun `amr`
 *    iddiası) ya da şifresiyle / e-posta koduyla yeniden doğrulamalı (imzalı, httpOnly `cp_reauth` çerezi, aynı oturum).
 * 2. Haber: her bağlama ve kaldırmada e-posta + bildirim; e-postadaki "Bu ben değilim" bağlantısı imzalıdır.
 * 3. Kilit: yeni bağlanan yöntemle 24 saat boyunca başka yöntem kaldırılamaz (yalnız yeni bağlanan geri alınabilir).
 * 4. Sınır: günde en çok 3 bağlama / kaldırma.
 *
 * Asıl kapı veritabanında (`guard_identity_link` tetikleyicisi): izin olmadan farklı e-postalı Google / Apple kimliği
 * hesaba eklenemez, Supabase'e doğrudan istek de bunu aşamaz.
 */

export const FRESH_AUTH_SECONDS = 10 * 60;
export const REAUTH_COOKIE = "cp_reauth";
export const REAUTH_PROOF_SECONDS = 10 * 60;
export const LINK_PERMIT_SECONDS = 10 * 60;
export const IDENTITY_CHANGES_PER_DAY = 3;
export const LINK_LOCK_HOURS = 24;
export const REAUTH_CODE_SECONDS = 10 * 60;
export const REAUTH_CODE_MAX_ATTEMPTS = 5;
export const REAUTH_CODE_SENDS_PER_WINDOW = 3;
export const REAUTH_CODE_WINDOW_SECONDS = 15 * 60;
export const REAUTH_CODE_RESEND_SECONDS = 30;
export const UNDO_LINK_DAYS = 7;

/** Gerçek bir kimlik doğrulaması sayılan yöntemler (jeton yenileme ve anonim giriş sayılmaz). */
const PROOF_METHODS = new Set(["password", "oauth", "otp", "magiclink", "recovery", "sso/saml", "web3", "totp"]);

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Oturumun iddiaları: sunucuda `supabase.auth.getClaims()` (imzası doğrulanmış) ya da ham jeton (yalnız testler ve
 * tarayıcı tarafı okumalar).
 */
export type SessionClaims = Record<string, unknown> | string | null | undefined;

function jwtPayload(input: SessionClaims): Record<string, unknown> | null {
  if (input && typeof input === "object") return input;
  const token = input;
  const part = token?.split(".")[1];
  if (!part) return null;
  try {
    const json = Buffer.from(part, "base64url").toString("utf8");
    const value = JSON.parse(json) as unknown;
    return value && typeof value === "object" ? (value as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/**
 * Oturumun en son gerçek kimlik doğrulaması (Unix saniyesi). İmza burada doğrulanmaz: çağıran aynı jetonu az önce
 * `getUser` ile Supabase'e doğrulatmıştır.
 */
export function lastAuthenticatedAt(accessToken: SessionClaims): number | null {
  const amr = jwtPayload(accessToken)?.amr;
  if (!Array.isArray(amr)) return null;
  let latest: number | null = null;
  for (const entry of amr) {
    if (!entry || typeof entry !== "object") continue;
    const method = (entry as { method?: unknown }).method;
    const timestamp = (entry as { timestamp?: unknown }).timestamp;
    if (typeof method !== "string" || !PROOF_METHODS.has(method)) continue;
    if (typeof timestamp !== "number" || !Number.isFinite(timestamp)) continue;
    if (latest === null || timestamp > latest) latest = timestamp;
  }
  return latest;
}

export function sessionIsFresh(accessToken: SessionClaims, nowSeconds: number): boolean {
  const at = lastAuthenticatedAt(accessToken);
  if (at === null) return false;
  // Saat farkına 60 sn pay; gelecekteki bir zaman da taze sayılır (sunucu saati geride olabilir).
  return nowSeconds - at <= FRESH_AUTH_SECONDS && at <= nowSeconds + 60;
}

/** Jetonun oturum kimliği (cihaz sınırıyla aynı okuma). */
export function sessionIdOf(accessToken: SessionClaims): string | null {
  const id = jwtPayload(accessToken)?.session_id;
  return typeof id === "string" && UUID_RE.test(id) ? id.toLowerCase() : null;
}

function sign(secret: string, message: string): string {
  return createHmac("sha256", secret).update(message).digest("base64url");
}

function sameSignature(expected: string, given: string): boolean {
  const a = Buffer.from(expected);
  const b = Buffer.from(given);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Yeniden doğrulama kanıtı: kullanıcı + oturum + bitiş, imzalı. Başka oturumda ya da süresi geçince geçersiz. */
export function reauthProofValue(input: { userId: string; sessionId: string; expiresAt: number }, secret: string): string {
  const body = `v1.${input.userId}.${input.sessionId}.${input.expiresAt}`;
  return `${body}.${sign(secret, `reauth|${body}`)}`;
}

export function reauthProofValid(
  value: string | null | undefined,
  expected: { userId: string; sessionId: string | null; nowSeconds: number },
  secret: string | null | undefined,
): boolean {
  if (!value || !secret || !expected.sessionId) return false;
  const parts = value.split(".");
  if (parts.length !== 5 || parts[0] !== "v1") return false;
  const [, userId, sessionId, expRaw, signature] = parts;
  const expiresAt = Number(expRaw);
  if (userId !== expected.userId || sessionId !== expected.sessionId) return false;
  if (!Number.isInteger(expiresAt) || expiresAt < expected.nowSeconds) return false;
  if (expiresAt > expected.nowSeconds + REAUTH_PROOF_SECONDS + 60) return false;
  return sameSignature(sign(secret, `reauth|v1.${userId}.${sessionId}.${expRaw}`), signature);
}

/** E-postadaki "Bu ben değilim" bağlantısının belirteci: olay kimliği + bitiş, imzalı. */
export function undoTokenFor(eventId: string, expiresAt: number, secret: string): string {
  const body = `gu.${eventId}.${expiresAt}`;
  return `${body}.${sign(secret, `undo|${body}`)}`;
}

export function parseUndoToken(
  token: string | null | undefined,
  nowSeconds: number,
  secret: string | null | undefined,
): { eventId: string; expiresAt: number } | null {
  if (!token || !secret || token.length > 300) return null;
  const parts = token.split(".");
  if (parts.length !== 4 || parts[0] !== "gu") return null;
  const [, eventId, expRaw, signature] = parts;
  const expiresAt = Number(expRaw);
  if (!UUID_RE.test(eventId) || !Number.isInteger(expiresAt) || expiresAt < nowSeconds) return null;
  if (!sameSignature(sign(secret, `undo|gu.${eventId}.${expRaw}`), signature)) return null;
  return { eventId: eventId.toLowerCase(), expiresAt };
}

/** E-posta kodunun özeti: kullanıcıya bağlı, sırla imzalı (kodun kendisi saklanmaz). */
export function reauthCodeHash(userId: string, code: string, secret: string): string {
  return sign(secret, `reauth-code|${userId}|${code}`);
}

export function reauthCodeMatches(stored: string, userId: string, code: string, secret: string): boolean {
  return sameSignature(reauthCodeHash(userId, code, secret), stored);
}

/** Kod yalnız 6 rakam (boşluk ve tire yok sayılır). */
export function normalizeReauthCode(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const digits = value.replace(/[\s-]/g, "");
  return /^\d{6}$/.test(digits) ? digits : null;
}

export type SecurityEvent = {
  id?: string;
  kind: "identity_linked" | "identity_unlinked";
  provider: SocialProvider;
  created_at: string;
  undone_at?: string | null;
};

/** Son 24 saatteki bağlama / kaldırma sayısı sınıra ulaştı mı. */
export function changeLimitReached(events: readonly SecurityEvent[], nowMs: number): boolean {
  const since = nowMs - 24 * 60 * 60_000;
  return events.filter((event) => Date.parse(event.created_at) >= since).length >= IDENTITY_CHANGES_PER_DAY;
}

/**
 * Kilit: son 24 saatte bağlanmış (ve geri alınmamış) bir yöntem varsa, onun dışındaki yöntemler kaldırılamaz.
 * Kilit varsa yeni yöntemi ve kilidin bittiği anı döndürür.
 */
export function recentLinkLock(
  events: readonly SecurityEvent[],
  removing: SocialProvider,
  nowMs: number,
): { provider: SocialProvider; until: string } | null {
  const windowMs = LINK_LOCK_HOURS * 60 * 60_000;
  let latest: SecurityEvent | null = null;
  for (const event of events) {
    if (event.kind !== "identity_linked" || event.undone_at) continue;
    const at = Date.parse(event.created_at);
    if (!Number.isFinite(at) || nowMs - at >= windowMs) continue;
    if (event.provider === removing) continue;
    if (!latest || at > Date.parse(latest.created_at)) latest = event;
  }
  if (!latest) return null;
  return { provider: latest.provider, until: new Date(Date.parse(latest.created_at) + windowMs).toISOString() };
}
