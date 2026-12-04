/**
 * Supabase oturum çerezlerinin bayrakları (güvenlik denetimi, 4 Aralık 2026).
 *
 * `@supabase/ssr` varsayılanı `SameSite=Lax`, `Path=/` ama `Secure` yok. HTTPS'te `Secure` eklenir: çerez hiçbir
 * koşulda düz HTTP'den gitmez (HSTS'e ek olarak). Yerel `http://` sunucuda (geliştirme, e2e) eklenmez; yoksa
 * tarayıcı çerezi hiç saklamaz.
 *
 * `HttpOnly` bilerek yok: tarayıcıdaki Supabase istemcisi (`createBrowserClient`) oturumu bu çerezden okur ve
 * yeniler; `HttpOnly` tarayıcıdan girişi ve canlı oturum yenilemeyi bozar (@supabase/ssr tasarımı). Çerez yalnız
 * kendi kökenimizde okunur; içerik güvenlik politikası (CSP) ve XSS korumaları bu riski taşır.
 */
export function supabaseCookieOptions(secure: boolean): { path: string; sameSite: "lax"; secure: boolean } {
  return { path: "/", sameSite: "lax", secure };
}

/** Sunucu: Vercel dağıtımları (üretim ve önizleme) her zaman HTTPS. */
export function serverCookieSecure(env: Record<string, string | undefined> = process.env): boolean {
  return env.VERCEL === "1";
}
