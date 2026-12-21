import { prepInviteReturnPath } from "@/lib/learning/prep-invite-return";
import { createClient } from "@/lib/supabase/client";
import { cortexDevice, nativePluginHasMethod } from "@/lib/platform/native-device";
import { appUrlPath } from "@/lib/platform/native-links";
import { safeNextPath } from "@/lib/auth/safe-next-path";
import { providerQueryParams } from "@/lib/auth/oauth-start";
import type { SocialProvider } from "@/lib/auth/sign-in-providers";

/**
 * Mobil uygulamada Google ve Apple ile giriş (4 Aralık 2026). Google uygulamanın web görünümünde girişi reddeder
 * ("disallowed_useragent"); giriş sistemin güvenli penceresinde açılır (iOS ASWebAuthenticationSession, Android
 * telefonun tarayıcısı) ve `app.cortexplus.mobile://auth/callback?code=…` ile uygulamaya döner. Kod, sitenin bugünkü
 * `/auth/callback` ucunda oturuma çevrilir (PKCE doğrulayıcısı web görünümünün kalıcı çerezinde): sonrası web'deki
 * girişle aynı tek işlevden (`after-provider-sign-in.ts`).
 *
 * Apple App Store 4.8: uygulamada Google ile giriş varsa Apple ile giriş de sunulur. Hangi düğmenin çizileceği
 * `sign-in-providers.ts`'te (Supabase'de açık sağlayıcılar + `MOBILE_NATIVE_OAUTH`).
 *
 * 10 Aralık 2026: dönüş adresi sağlayıcı işaretini taşır (`&p=`); uygulama arka planda kapatılmışken gelen dönüş
 * soğuk açılışta da işlenir (`consumeAuthReturn`, açılış adresi); aynı dönüş iki kez işlenmez.
 */

export const NATIVE_AUTH_SCHEME = "app.cortexplus.mobile";
export const NATIVE_AUTH_CALLBACK = `${NATIVE_AUTH_SCHEME}://auth/callback`;

export type NativeOAuthProvider = SocialProvider;
export type NativeOAuthOutcome = "redirected" | "opened" | "cancelled" | "unavailable" | "failed";

/** Uygulamanın dönüş adresi → sitenin `/auth/callback` yolu (yalnız bu yol; başka her adres yok sayılır). */
export function nativeAuthCallbackPath(url: string | null | undefined): string | null {
  const path = appUrlPath(url);
  return path && (path === "/auth/callback" || path.startsWith("/auth/callback?")) ? path : null;
}

/** Girişten sonra gidilecek yol dönüş adresine `next` olarak eklenir; yalnız site içi yol. */
export function nativeAuthRedirectTo(next: string, provider?: SocialProvider, options: { link?: boolean } = {}): string {
  const params = new URLSearchParams({ next: safeNextPath(next) });
  if (provider) params.set("p", provider);
  if (options.link) params.set("l", "1");
  return `${NATIVE_AUTH_CALLBACK}?${params.toString()}`;
}

/** Aynı dönüş iki kez işlenmesin (açılış adresi her yeniden yüklemede yine okunur; kod tek kullanımlık). */
export const AUTH_RETURN_KEY = "cp.native.auth-return";

/**
 * Uygulamayı açan adres bir giriş dönüşüyse yolunu verir ve "işlendi" diye işaretler; daha önce işlendiyse ya da
 * dönüş değilse `null`.
 */
export function consumeAuthReturn(url: string | null | undefined): string | null {
  const path = appUrlPath(url);
  if (!path || !path.startsWith("/auth/")) return null;
  try {
    if (window.sessionStorage.getItem(AUTH_RETURN_KEY) === url) return null;
    window.sessionStorage.setItem(AUTH_RETURN_KEY, url ?? "");
  } catch {
    /* depolama kapalıysa yine işlenir */
  }
  return path;
}

/**
 * İlk davet dinleyiciden önce gelmiş olabilir. Yeniden yüklemede aynı açılış adresi bir daha
 * uygulanmaz. İmzalı davetin kendisi yerine yalnız bu oturumda ele alındığı saklanır.
 */
export function consumeLaunchInvite(url: string | null | undefined, deliveredByEvent: boolean): string | null {
  const invite = prepInviteReturnPath(appUrlPath(url)?.split(/[?#]/, 1)[0]);
  if (!invite) return null;
  try {
    const key = "cp.native.invite-launched";
    if (window.sessionStorage.getItem(key) === "1") return null;
    window.sessionStorage.setItem(key, "1");
  } catch {
    /* Depo kapalı olsa da ilk davet açılabilir. */
  }
  return deliveredByEvent ? null : invite;
}

/** `link: true` (G-3): oturum açıkken sağlayıcıyı bu hesaba bağlar (`linkIdentity`); dönüş aynı yoldan. */
export async function startNativeOAuth(
  provider: NativeOAuthProvider,
  next: string,
  options: { link?: boolean } = {},
): Promise<NativeOAuthOutcome> {
  const device = await cortexDevice();
  if (!device?.startAuthSession || !nativePluginHasMethod("startAuthSession")) return "unavailable";
  const supabase = createClient();
  const queryParams = providerQueryParams(provider);
  const credentials = {
    provider,
    options: {
      redirectTo: nativeAuthRedirectTo(next, provider, { link: options.link }),
      skipBrowserRedirect: true,
      ...(queryParams ? { queryParams } : {}),
    },
  };
  const { data, error } = options.link
    ? await supabase.auth.linkIdentity(credentials)
    : await supabase.auth.signInWithOAuth(credentials);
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
  // Android: tarayıcı açıldı; dönüş `appUrlOpen` ya da soğuk açılışta açılış adresiyle gelir (`native-bootstrap.tsx`).
  if (result.opened) return "opened";
  return result.error && result.error !== "start_failed" ? "failed" : "cancelled";
}
