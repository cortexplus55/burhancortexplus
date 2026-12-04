/**
 * Ara katmanın zaman bütçesi (4 Aralık 2026, yük testi).
 *
 * 50 eşzamanlı öğrencide veritabanı yavaşlayınca ara katman oturum ve hesap sorgularını 25 sn bekledi; Vercel 25 sn'de
 * isteği `MIDDLEWARE_INVOCATION_TIMEOUT` (504) ile kesti ve öğrenci boş sayfa gördü. Artık ara katmanın bütün ağ işi
 * bir tavanla sınırlı: süre dolunca beklenmez, istek geçirilir. Geçirmek güvenlidir, çünkü ara katman güvenlik sınırı
 * değildir: her korumalı sayfa ve her API ucu oturumu kendisi denetler (`requireUser`, `withUser`, RLS).
 *
 * İki tavan:
 * - Normal istek 3,5 sn.
 * - Erişim belirtecinin süresi dolmuş ya da dolmak üzereyse (saatte bir) 8 sn. Bu istek oturumu yeniler ve Supabase
 *   yenileme belirtecini döndürür; yarıda bırakılırsa tarayıcı eski belirteçle kalır, birkaç saniye sonra eski
 *   belirteç "zaten kullanılmış" sayılıp oturum düşebilir. Öğrenciyi sistemden atmamak için bu tek adıma daha uzun
 *   süre tanınır (yine Vercel'in 25 sn sınırının çok altında).
 *
 * Bu dosya hiçbir şey içe aktarmaz: Edge'de ve testte aynen çalışır.
 */

export const MIDDLEWARE_BUDGET_MS = 3_500;
export const MIDDLEWARE_REFRESH_BUDGET_MS = 8_000;
/** Supabase istemcisi belirteci bitişine 90 sn kala yeniler (`EXPIRY_MARGIN_MS`); biz biraz daha erken sayarız. */
export const SESSION_REFRESH_MARGIN_MS = 120_000;
/** Askı ya da silinmede çıkış isteğine bütçe bitmiş olsa da tanınan en kısa süre. */
export const SIGN_OUT_FLOOR_MS = 500;

export const BUDGET_TIMED_OUT: unique symbol = Symbol("middleware_budget_timed_out");

export type MiddlewareBudget = {
  /** Kalan süre (ms), en az 0. */
  remaining(): number;
  elapsed(): number;
};

export function startBudget(totalMs: number, now: () => number = Date.now): MiddlewareBudget {
  const started = now();
  return {
    remaining: () => Math.max(0, totalMs - (now() - started)),
    elapsed: () => now() - started,
  };
}

/**
 * İşi en çok `ms` kadar bekler. Süre yoksa iş hiç başlatılmaz (boşuna sorgu açılmasın). Süre dolunca
 * `BUDGET_TIMED_OUT` döner; geç biten işin hatası yutulur (işlenmemiş ret kalmasın). İş süre içinde fırlatırsa hata
 * çağırana gider.
 */
export async function withinBudget<T>(work: () => Promise<T>, ms: number): Promise<T | typeof BUDGET_TIMED_OUT> {
  if (!(ms > 0)) return BUDGET_TIMED_OUT;
  const pending = work();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<typeof BUDGET_TIMED_OUT>((resolve) => {
    timer = setTimeout(() => resolve(BUDGET_TIMED_OUT), ms);
  });
  try {
    return await Promise.race([pending, timeout]);
  } finally {
    if (timer) clearTimeout(timer);
    pending.catch(() => undefined);
  }
}

export type SessionCookieState = "none" | "valid" | "refresh";

const AUTH_COOKIE = /^(sb-.+-auth-token)(?:\.(\d+))?$/;

/** Supabase oturum çerezinin adı mı (parçalı çerez dahil; PKCE doğrulayıcısı değil)? */
export function isAuthTokenCookie(name: string): boolean {
  return AUTH_COOKIE.test(name);
}

function decodeBase64Url(input: string): string {
  const base64 = input.replace(/-/g, "+").replace(/_/g, "/");
  const padded = base64 + "=".repeat((4 - (base64.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

function expiresAtOf(raw: string): number | null {
  try {
    const text = raw.startsWith("base64-") ? decodeBase64Url(raw.slice("base64-".length)) : raw;
    const parsed = JSON.parse(text) as { expires_at?: unknown } | null;
    const value = parsed && typeof parsed === "object" ? Number(parsed.expires_at) : Number.NaN;
    return Number.isFinite(value) && value > 0 ? value : null;
  } catch {
    return null;
  }
}

/**
 * Çerezdeki oturumun durumu, ağa gitmeden: çerez yok, belirteç geçerli ya da yenilenecek. Okunamayan çerez
 * "yenilenecek" sayılır (uzun bütçe güvenli yöndür: yalnız daha çok bekler).
 */
export function sessionCookieState(
  cookies: ReadonlyArray<{ name: string; value: string }>,
  nowMs: number = Date.now(),
  /** Bu projenin çerez adı (`sb-<ref>-auth-token`); verilirse yalnız o okunur, başka projenin artığı sayılmaz. */
  storageKey?: string,
): SessionCookieState {
  const groups = new Map<string, { whole?: string; chunks: Map<number, string> }>();
  for (const cookie of cookies) {
    const match = AUTH_COOKIE.exec(cookie.name);
    if (!match) continue;
    if (storageKey && match[1] !== storageKey) continue;
    const group = groups.get(match[1]!) ?? { chunks: new Map<number, string>() };
    if (match[2] === undefined) group.whole = cookie.value;
    else group.chunks.set(Number(match[2]), cookie.value);
    groups.set(match[1]!, group);
  }
  let state: SessionCookieState = "none";
  for (const group of groups.values()) {
    const raw =
      group.whole ??
      [...group.chunks.entries()]
        .sort(([a], [b]) => a - b)
        .map(([, value]) => value)
        .join("");
    if (!raw) continue;
    const expiresAt = expiresAtOf(raw);
    // Birden çok aday varsa yenilenecek olan kazanır: uzun bütçe güvenli yöndür.
    if (expiresAt == null || expiresAt * 1000 - nowMs <= SESSION_REFRESH_MARGIN_MS) return "refresh";
    state = "valid";
  }
  return state;
}

/** Supabase istemcisinin varsayılan çerez adı: `sb-<proje kodu>-auth-token`. */
export function authStorageKey(supabaseUrl: string): string | undefined {
  try {
    const ref = new URL(supabaseUrl).hostname.split(".")[0];
    return ref ? `sb-${ref}-auth-token` : undefined;
  } catch {
    return undefined;
  }
}
