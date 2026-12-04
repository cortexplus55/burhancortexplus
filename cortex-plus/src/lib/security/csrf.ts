/**
 * CSRF koruması: köken (Origin) denetimi (güvenlik denetimi, 4 Aralık 2026).
 *
 * Oturum çerezleri `SameSite=Lax`: başka siteden gelen POST zaten çerezsiz gider. Bu denetim ikinci kattır:
 * tarayıcının gönderdiği `Origin` başlığı izinli kökenlerden biri değilse yazma isteği (POST, PUT, PATCH,
 * DELETE) ara katmanda 403 alır. Sunucudan sunucuya gelen istekler (PayTR, RevenueCat, cron, e-posta
 * sağlayıcısının tek tık abonelikten çıkması) `Origin` taşımaz ya da imzayla doğrulanır; onların yolları muaf.
 *
 * İzinli kökenler: isteğin kendi kökeni (yerel geliştirme, önizleme), `NEXT_PUBLIC_APP_URL`, cortexplus.app ve
 * www, Capacitor'ın yerel kökenleri (`capacitor://localhost`, `https://localhost`). Uygulama canlı siteyi açtığı
 * için kökeni zaten cortexplus.app; yerel kökenler ileride paketli yükleme için.
 *
 * Saf modül: ara katman (edge) ve testler aynı kararı kullanır. `server-only` yok, Node API'si yok.
 */

export const CSRF_SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

export const PRODUCTION_ORIGINS = ["https://cortexplus.app", "https://www.cortexplus.app"] as const;
export const CAPACITOR_ORIGINS = ["capacitor://localhost", "https://localhost"] as const;

/** İmzayla ya da sunucudan sunucuya doğrulanan, `Origin` denetimine girmeyen yollar. */
export const CSRF_EXEMPT_PREFIXES = [
  "/api/payments/paytr/callback",
  "/api/webhooks/",
  "/api/cron/",
  "/api/jobs/",
  "/api/csp-report",
  // RFC 8058 tek tık abonelikten çıkma: e-posta sağlayıcısı POST eder, oturum çerezi yok, imzalı belirteç var.
  "/api/email/abonelik",
  "/api/bildirim-tercihleri/abonelik",
] as const;

function originOf(value: string | null | undefined): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    // `capacitor://localhost` gibi özel şemalarda `origin` "null" döner; şema + konak elle kurulur.
    return url.origin !== "null" ? url.origin : `${url.protocol}//${url.host}`;
  } catch {
    return null;
  }
}

export function allowedOrigins(input: { requestOrigin: string; appUrl?: string | null }): Set<string> {
  const set = new Set<string>([...PRODUCTION_ORIGINS, ...CAPACITOR_ORIGINS]);
  const own = originOf(input.requestOrigin);
  if (own) {
    set.add(own);
    // Yerel sunucu `localhost` ile `127.0.0.1`'i aynı kabul eder (Playwright 127.0.0.1 kullanıyor): aynı bağlantı
    // noktasında iki yazım da kendi kökendir. Yalnız geri döngü adresinde; gerçek bir alan adına uygulanmaz.
    const url = new URL(own);
    if (url.hostname === "localhost" || url.hostname === "127.0.0.1") {
      for (const host of ["localhost", "127.0.0.1"]) set.add(`${url.protocol}//${host}${url.port ? `:${url.port}` : ""}`);
    }
  }
  const app = originOf(input.appUrl ?? null);
  if (app) set.add(app);
  return set;
}

export type CsrfDecision = { ok: true } | { ok: false; origin: string };

/**
 * Yazma isteğinin kökeni izinli mi. `Origin` yoksa (eski tarayıcı, sunucudan sunucuya) ya da "null" ise
 * (gizlilik bağlamı) karar `SameSite` korumasına bırakılır: geçer.
 */
export function csrfDecision(input: {
  method: string;
  pathname: string;
  origin: string | null;
  requestOrigin: string;
  appUrl?: string | null;
}): CsrfDecision {
  if (CSRF_SAFE_METHODS.has(input.method.toUpperCase())) return { ok: true };
  if (CSRF_EXEMPT_PREFIXES.some((prefix) => input.pathname === prefix || input.pathname.startsWith(prefix))) {
    return { ok: true };
  }
  const raw = input.origin?.trim();
  if (!raw || raw === "null") return { ok: true };
  const origin = originOf(raw);
  if (origin && allowedOrigins(input).has(origin)) return { ok: true };
  return { ok: false, origin: (origin ?? raw).slice(0, 120) };
}
