/**
 * Örnek ekranlar (`/e2e/*`) ve örnek uçlar (`/api/e2e/*`) açık mı (G9, 17 Aralık 2026). Yalnız `E2E_FIXTURE=1` iken
 * ve canlı yayında asla (`VERCEL_ENV=production`): canlı derlemede ortam değişkeni yanlışlıkla tanımlansa da 404.
 * CI'daki e2e üretim derlemesine (`next build` + `next start`) karşı koştuğu için NODE_ENV'e bakılmaz.
 */
export function e2eFixturesEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return env.E2E_FIXTURE === "1" && env.VERCEL_ENV !== "production";
}

/** Ara katman için: canlıda bu yol hiç açılmaz. */
export function isE2eFixturePath(pathname: string): boolean {
  return pathname === "/e2e" || pathname.startsWith("/e2e/") || pathname.startsWith("/api/e2e/");
}
