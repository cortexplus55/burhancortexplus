import "server-only";
import type { AuthProviders } from "@/lib/auth/sign-in-providers";

/**
 * Supabase'de hangi giriş sağlayıcısı açık (10 Aralık 2026). Tek kaynak Supabase Auth'un herkese açık ayar ucu:
 * `GET <SUPABASE_URL>/auth/v1/settings` (yalnız genel anahtar; cevapta `external.google`, `external.apple`). Böylece
 * ürün sahibi Supabase panelinde Apple'ı açınca düğmeler kendiliğinden görünür; kapalıyken ölü düğme çizilmez.
 *
 * Sonuç 5 dakika süreç belleğinde tutulur; okuma düşerse son bilinen değer döner. Hiç bilinmiyorsa `null`
 * (`signInProviders` o zaman Google'ı bugünkü gibi çizer, Apple'ı çizmez). Asla atmaz.
 */

export const PROVIDER_SETTINGS_TTL_MS = 5 * 60_000;
/**
 * Next veri önbelleği (V1, 17 Aralık 2026): 300 → 3600 sn. Daha kısa süre durağan giriş sayfasının yeniden çizim
 * süresini de kısaltıyordu (sayfa en kısa veri süresini alır). Supabase'de sağlayıcı açılınca düğme en geç bir saatte
 * görünür.
 */
export const PROVIDER_SETTINGS_FETCH_REVALIDATE_S = 3600;
const FETCH_TIMEOUT_MS = 2_500;

type Env = Record<string, string | undefined>;
type Cache = { value: AuthProviders; at: number } | null;

let cache: Cache = null;
let inflight: Promise<AuthProviders | null> | null = null;

/** Ayar cevabından iki sağlayıcı; biçim tutmazsa `null`. */
export function parseAuthSettings(body: unknown): AuthProviders | null {
  if (!body || typeof body !== "object") return null;
  const external = (body as { external?: unknown }).external;
  if (!external || typeof external !== "object") return null;
  const google = (external as Record<string, unknown>).google;
  const apple = (external as Record<string, unknown>).apple;
  if (typeof google !== "boolean" || typeof apple !== "boolean") return null;
  return { google, apple };
}

async function fetchProviders(env: Env, fetcher: typeof fetch): Promise<AuthProviders | null> {
  const url = env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const key = env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim();
  if (!url || !key || !/^https?:\/\//.test(url)) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    // Next'in veri önbelleği 1 saat (durağan giriş sayfası `no-store` yüzünden dinamiğe dönmesin).
    const response = await fetcher(`${url.replace(/\/$/, "")}/auth/v1/settings`, {
      headers: { apikey: key },
      next: { revalidate: PROVIDER_SETTINGS_FETCH_REVALIDATE_S },
      signal: controller.signal,
    } as RequestInit);
    if (!response.ok) return null;
    return parseAuthSettings(await response.json().catch(() => null));
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function loadAuthProviders(
  options: { env?: Env; fetcher?: typeof fetch; now?: number } = {},
): Promise<AuthProviders | null> {
  const env = options.env ?? process.env;
  const now = options.now ?? Date.now();
  if (cache && now - cache.at < PROVIDER_SETTINGS_TTL_MS) return cache.value;
  inflight ??= fetchProviders(env, options.fetcher ?? fetch).finally(() => {
    inflight = null;
  });
  const fresh = await inflight;
  if (fresh) {
    cache = { value: fresh, at: now };
    return fresh;
  }
  if (!cache) console.warn("auth_provider_settings_unavailable");
  return cache?.value ?? null;
}

/** Yalnız testler için. */
export function resetAuthProvidersForTests(): void {
  cache = null;
  inflight = null;
}
