import "server-only";
import { createPublicKey, verify, type JsonWebKey } from "crypto";
import { APPLE_BUNDLE_ID, APPLE_ISSUER } from "@/lib/auth/apple-server";

/**
 * Apple'ın sunucudan sunucuya bildirimleri (10 Aralık 2026, G-3). Apple belgesi ("Processing changes for Sign in with
 * Apple accounts"): istek gövdesi `{ "payload": "<JWS>" }`; JWS Apple'ın özel anahtarıyla imzalı, başlıktaki `alg` ile
 * doğrulanır; açık anahtarlar `https://appleid.apple.com/auth/keys`. Olay `events` iddiasında: `type`
 * (`email-enabled`, `email-disabled`, `consent-revoked`, `account-deleted`), `sub`, `event_time`. Apple `events`'i bazen
 * JSON dizgesi olarak gönderir; ikisi de okunur.
 */

export const APPLE_KEYS_URL = "https://appleid.apple.com/auth/keys";
const KEYS_TTL_MS = 60 * 60 * 1000;

export type AppleEventType = "email-enabled" | "email-disabled" | "consent-revoked" | "account-deleted";
export type AppleEvent = { type: AppleEventType; sub: string; eventTime: number | null };

type Jwk = JsonWebKey & { kid?: string };
type KeySet = { keys: Jwk[] };
type Fetcher = typeof fetch;

let cache: { at: number; keys: Jwk[] } | null = null;

export function resetAppleKeysForTests(): void {
  cache = null;
}

async function loadKeys(fetcher: Fetcher, force: boolean, now: number): Promise<Jwk[]> {
  if (!force && cache && now - cache.at < KEYS_TTL_MS) return cache.keys;
  const response = await fetcher(APPLE_KEYS_URL, { signal: AbortSignal.timeout(5_000) });
  if (!response.ok) throw new Error("apple_keys_unavailable");
  const body = (await response.json()) as KeySet;
  const keys = Array.isArray(body?.keys) ? body.keys : [];
  cache = { at: now, keys };
  return keys;
}

function decodeJson(part: string): Record<string, unknown> | null {
  try {
    const value = JSON.parse(Buffer.from(part, "base64url").toString("utf8"));
    return value && typeof value === "object" ? (value as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

const EVENT_TYPES = new Set<AppleEventType>(["email-enabled", "email-disabled", "consent-revoked", "account-deleted"]);

/** Olay iddiasını okur (nesne ya da JSON dizgesi). */
export function parseAppleEvent(raw: unknown): AppleEvent | null {
  let events = raw;
  if (typeof events === "string") {
    try {
      events = JSON.parse(events);
    } catch {
      return null;
    }
  }
  if (!events || typeof events !== "object") return null;
  const record = events as Record<string, unknown>;
  const type = record.type as AppleEventType;
  const sub = record.sub;
  if (!EVENT_TYPES.has(type) || typeof sub !== "string" || !sub) return null;
  const time = Number(record.event_time);
  return { type, sub, eventTime: Number.isFinite(time) ? time : null };
}

export type VerifyResult = { ok: true; event: AppleEvent } | { ok: false; reason: string };

/**
 * İmzayı Apple'ın anahtarıyla doğrular, yayıncıyı ve alıcıyı denetler. Alıcı uygulamanın paket kimliği ya da Services ID
 * olmalı. Anahtar bulunamazsa anahtar listesi bir kez tazelenir (Apple anahtar döndürür).
 */
export async function verifyAppleNotification(
  jws: unknown,
  options: { fetcher?: Fetcher; servicesId?: string | null; now?: number } = {},
): Promise<VerifyResult> {
  if (typeof jws !== "string") return { ok: false, reason: "no_payload" };
  const parts = jws.split(".");
  if (parts.length !== 3) return { ok: false, reason: "malformed" };
  const header = decodeJson(parts[0]!);
  const claims = decodeJson(parts[1]!);
  if (!header || !claims) return { ok: false, reason: "malformed" };
  if (header.alg !== "RS256" || typeof header.kid !== "string") return { ok: false, reason: "algorithm" };

  const fetcher = options.fetcher ?? fetch;
  const now = options.now ?? Date.now();
  let keys: Jwk[];
  try {
    keys = await loadKeys(fetcher, false, now);
    if (!keys.some((key) => key.kid === header.kid)) keys = await loadKeys(fetcher, true, now);
  } catch {
    return { ok: false, reason: "keys_unavailable" };
  }
  const jwk = keys.find((key) => key.kid === header.kid);
  if (!jwk) return { ok: false, reason: "unknown_key" };

  let valid = false;
  try {
    valid = verify(
      "RSA-SHA256",
      Buffer.from(`${parts[0]}.${parts[1]}`),
      createPublicKey({ key: jwk, format: "jwk" }),
      Buffer.from(parts[2]!, "base64url"),
    );
  } catch {
    valid = false;
  }
  if (!valid) return { ok: false, reason: "signature" };

  if (claims.iss !== APPLE_ISSUER) return { ok: false, reason: "issuer" };
  const audiences = new Set([APPLE_BUNDLE_ID, options.servicesId].filter((value): value is string => Boolean(value)));
  const aud = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  if (!aud.some((value) => typeof value === "string" && audiences.has(value))) return { ok: false, reason: "audience" };

  const event = parseAppleEvent(claims.events);
  if (!event) return { ok: false, reason: "event" };
  return { ok: true, event };
}
