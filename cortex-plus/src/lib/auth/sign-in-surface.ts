import "server-only";
import { loadAuthProviders } from "@/lib/auth/provider-settings";
import type { SocialSignInConfig } from "@/lib/auth/sign-in-providers";

/**
 * Giriş ve kayıt sayfasına giden sağlayıcı ayarı (10 Aralık 2026): Supabase'de açık sağlayıcılar ve uygulamanın
 * `MOBILE_NATIVE_OAUTH` anahtarı. Sayfa durağan kalır (60 sn'de bir tazelenir); isteğe bağlı kısım (uygulama mı,
 * Google'ın reddettiği bir tarayıcı mı) tarayıcıda seçilir (`useSocialProviders`).
 */
export async function socialSignInConfig(env: Record<string, string | undefined> = process.env): Promise<SocialSignInConfig> {
  return {
    enabled: await loadAuthProviders({ env }),
    nativeOAuth: env.MOBILE_NATIVE_OAUTH?.trim().toLowerCase() === "on",
    under13Gate: env.AGE_UNDER13_GATE?.trim().toLowerCase() === "on",
    appleNative: env.MOBILE_APPLE_NATIVE?.trim().toLowerCase() === "on",
  };
}
