import { createHash, randomUUID } from "node:crypto";

/*
  Cihaz kimliği (K0, 17 Aralık 2026). "Cihaz başına bir kez" kuralı (hoş geldin kredisi K4, günlük kredi K4, davet
  ödülü K3) bu kimliğe bakar. Kaynaklar:
  - web: sunucunun verdiği kalıcı, httpOnly çerez (`cp_did`, rastgele, 400 gün);
  - uygulama: yerel eklentinin cihaz kimliği (Android ANDROID_ID, iOS identifierForVendor); sayfa onu bir kez
    `/api/app/device`'a gönderir, sunucu özetini aynı çereze yazar.
  Sunucuya ve veritabanına yalnız SHA-256 özeti gider (`deviceHash`); ham kimlik saklanmaz. Kimlik taklit edilebilir:
  amaç kötüye kullanımı pahalılaştırmak, tek başına kanıt değildir.
*/

export const DEVICE_COOKIE = "cp_did";
export const DEVICE_COOKIE_MAX_AGE = 400 * 24 * 60 * 60;

const COOKIE_VALUE = /^(w|n)\.[A-Za-z0-9-]{8,80}$/;
const NATIVE_ID = /^[A-Za-z0-9-]{6,80}$/;

/** Çerezdeki değer geçerli mi (biçim). */
export function validDeviceCookie(value: string | null | undefined): value is string {
  return typeof value === "string" && COOKIE_VALUE.test(value);
}

/** Yeni web cihazı için çerez değeri. */
export function newWebDeviceValue(): string {
  return `w.${randomUUID()}`;
}

/** Yerel cihaz kimliğinden çerez değeri; ham kimlik çereze yazılmaz, özeti yazılır. */
export function nativeDeviceValue(rawId: string): string | null {
  const id = rawId.trim();
  if (!NATIVE_ID.test(id) || /^0+(-0+)*$/.test(id)) return null;
  return `n.${createHash("sha256").update(`cortex-device:${id}`).digest("hex").slice(0, 48)}`;
}

/** Veritabanına giden özet. */
export function deviceHash(cookieValue: string): string {
  return createHash("sha256").update(`cortex-device-key:${cookieValue}`).digest("hex");
}

export const deviceCookieOptions = {
  httpOnly: true,
  secure: true,
  sameSite: "lax" as const,
  path: "/",
  maxAge: DEVICE_COOKIE_MAX_AGE,
};

type CookieJar = {
  get(name: string): { value: string } | undefined;
  set?: (name: string, value: string, options: typeof deviceCookieOptions) => unknown;
};

/**
 * İsteğin cihaz özeti. Çerez yoksa ve yazılabiliyorsa (rota işleyicisi, sunucu eylemi) yeni bir web kimliği yazılır;
 * yazılamıyorsa `null` (sayfa çizimi). Asla atmaz.
 */
export function readDeviceHash(jar: CookieJar | null | undefined, options: { issue?: boolean } = {}): string | null {
  try {
    const current = jar?.get(DEVICE_COOKIE)?.value;
    if (validDeviceCookie(current)) return deviceHash(current);
    if (!options.issue || !jar?.set) return null;
    const value = newWebDeviceValue();
    jar.set(DEVICE_COOKIE, value, deviceCookieOptions);
    return deviceHash(value);
  } catch {
    return null;
  }
}

/**
 * Rota işleyicisi ve sunucu eylemi için: istek çerezlerinden cihaz özeti, yoksa yeni web kimliği yazar. İstek
 * bağlamı dışında (test, arka plan işi) `null`. Asla atmaz.
 */
export async function requestDeviceHash(options: { issue?: boolean } = {}): Promise<string | null> {
  try {
    const { cookies } = await import("next/headers");
    return readDeviceHash(await cookies(), options);
  } catch {
    return null;
  }
}
