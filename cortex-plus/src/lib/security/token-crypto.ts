import "server-only";
import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "crypto";

/**
 * Saklanan sağlayıcı belirteçlerinin şifrelenmesi (10 Aralık 2026, G-3). AES-256-GCM; anahtar `APP_SECRET`'ten amaca
 * göre HKDF-SHA256 ile türetilir (aynı sır başka bir amaçla aynı anahtarı vermez). Biçim `v1.<base64url(iv|etiket|şifreli)>`.
 * Düz metin hiçbir yere yazılmaz; sır yoksa şifreleme yapılmaz (çağıran saklamayı atlar).
 */

const VERSION = "v1";
const SALT = "cortexplus-token-crypto";
const IV_BYTES = 12;
const TAG_BYTES = 16;

function keyFor(secret: string, purpose: string): Buffer {
  return Buffer.from(hkdfSync("sha256", Buffer.from(secret, "utf8"), SALT, purpose, 32));
}

function secretOrNull(secret: string | undefined): string | null {
  const value = secret?.trim();
  return value && value.length >= 16 ? value : null;
}

/** Şifreleme yapılabilir mi (`APP_SECRET` tanımlı ve en az 16 karakter). */
export function tokenCryptoReady(secret: string | undefined = process.env.APP_SECRET): boolean {
  return secretOrNull(secret) !== null;
}

export function encryptToken(plain: string, purpose: string, secret: string | undefined = process.env.APP_SECRET): string {
  const value = secretOrNull(secret);
  if (!value) throw new Error("token_crypto_unavailable");
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv("aes-256-gcm", keyFor(value, purpose), iv);
  const encrypted = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return `${VERSION}.${Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString("base64url")}`;
}

/** Çözer; biçim, sır ya da etiket tutmazsa `null` (değiştirilmiş kayıt asla düz metin vermez). */
export function decryptToken(sealed: string, purpose: string, secret: string | undefined = process.env.APP_SECRET): string | null {
  const value = secretOrNull(secret);
  if (!value || typeof sealed !== "string") return null;
  const [version, body] = sealed.split(".");
  if (version !== VERSION || !body) return null;
  try {
    const raw = Buffer.from(body, "base64url");
    if (raw.length <= IV_BYTES + TAG_BYTES) return null;
    const decipher = createDecipheriv("aes-256-gcm", keyFor(value, purpose), raw.subarray(0, IV_BYTES));
    decipher.setAuthTag(raw.subarray(IV_BYTES, IV_BYTES + TAG_BYTES));
    return Buffer.concat([decipher.update(raw.subarray(IV_BYTES + TAG_BYTES)), decipher.final()]).toString("utf8");
  } catch {
    return null;
  }
}
