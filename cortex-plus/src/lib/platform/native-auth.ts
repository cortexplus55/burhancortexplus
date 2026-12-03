import { createClient } from "@/lib/supabase/client";
import { cortexDevice } from "@/lib/platform/native-device";
import { appUrlPath } from "@/lib/platform/native-links";

/**
 * Mobil uygulamada Google ve Apple ile giriş (4 Aralık 2026). Google uygulamanın web görünümünde girişi reddeder
 * ("disallowed_useragent"); giriş sistemin güvenli penceresinde açılır (iOS ASWebAuthenticationSession, Android
 * telefonun tarayıcısı) ve `app.cortexplus.mobile://auth/callback?code=…` ile uygulamaya döner. Kod, sitenin bugünkü
 * `/auth/callback` ucunda oturuma çevrilir (PKCE doğrulayıcısı web görünümünün çerezinde): profil, hoş geldin kredisi,
 * onay kayıtları web'deki girişle aynı yoldan.
 *
 * Apple App Store 4.8: uygulamada Google ile giriş varsa Apple ile giriş de sunulur; ikisi aynı anahtarla açılır
 * (`MOBILE_NATIVE_OAUTH`, `/api/mobile/config`). Ürün sahibinin işi: Supabase'de Apple sağlayıcısı ve yönlendirme
 * izin listesine `app.cortexplus.mobile://auth/callback` (`docs/delivery/MOBIL-MAGAZA-TESLIMAT.md`).
 */

export const NATIVE_AUTH_SCHEME = "app.cortexplus.mobile";
export const NATIVE_AUTH_CALLBACK = `${NATIVE_AUTH_SCHEME}://auth/callback`;

export type NativeOAuthProvider = "google" | "apple";
export type NativeOAuthOutcome = "redirected" | "opened" | "cancelled" | "unavailable" | "failed";

/** Uygulamanın dönüş adresi → sitenin `/auth/callback` yolu (yalnız bu yol; başka her adres yok sayılır). */
export function nativeAuthCallbackPath(url: string | null | undefined): string | null {
  const path = appUrlPath(url);
  return path && (path === "/auth/callback" || path.startsWith("/auth/callback?")) ? path : null;
}

/** Girişten sonra gidilecek yol dönüş adresine `next` olarak eklenir; yalnız site içi yol. */
export function nativeAuthRedirectTo(next: string): string {
  const safe = next.startsWith("/") && !next.startsWith("//") ? next : "/ogretmen";
  return `${NATIVE_AUTH_CALLBACK}?next=${encodeURIComponent(safe)}`;
}

export async function startNativeOAuth(provider: NativeOAuthProvider, next: string): Promise<NativeOAuthOutcome> {
  const device = await cortexDevice();
  if (!device?.startAuthSession) return "unavailable";
  const supabase = createClient();
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider,
    options: {
      redirectTo: nativeAuthRedirectTo(next),
      skipBrowserRedirect: true,
      ...(provider === "google" ? { queryParams: { prompt: "select_account" } } : {}),
    },
  });
  if (error || !data?.url) return "failed";
  let result;
  try {
    result = await device.startAuthSession({ url: data.url, callbackScheme: NATIVE_AUTH_SCHEME });
  } catch {
    return "failed";
  }
  if (result.callbackUrl) {
    const path = nativeAuthCallbackPath(result.callbackUrl);
    if (!path) return "failed";
    window.location.assign(path);
    return "redirected";
  }
  // Android: tarayıcı açıldı; dönüş `appUrlOpen` ile gelir (`native-bootstrap.tsx`).
  if (result.opened) return "opened";
  return result.error && result.error !== "start_failed" ? "failed" : "cancelled";
}
