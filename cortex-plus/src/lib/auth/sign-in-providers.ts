/**
 * Google ve Apple ile giriş: hangi düğme, hangi sırayla (10 Aralık 2026). Saf; sunucuda (giriş ve kayıt sayfası) ve
 * tarayıcıda (uygulamanın ilk açılış akışı) aynı karar.
 *
 * Kurallar (ürün sahibinin kararı):
 * - İki sağlayıcı üç platformda, girişte ve kayıtta sunulur; ama düğme ancak çalışacaksa çizilir (ölü düğme yok):
 *   sağlayıcı Supabase'de açık olmalı (`provider-settings.ts`), uygulamada ayrıca `MOBILE_NATIVE_OAUTH` açık olmalı.
 * - Sıra: iPhone'da Apple, Google; Android'de ve web'de Google, Apple. E-posta her zaman en sonda (çağıranın işi).
 * - iPhone'da Google ancak Apple da çiziliyorsa çizilir (App Store 4.8).
 * - Google uygulamaların kendi tarayıcısında (Instagram, Facebook, TikTok) girişi reddeder: orada çizilmez, Apple çizilir.
 * - Sağlayıcı ayarı hiç okunamadıysa (bilinmiyor): Google bugünkü gibi çizilir, Apple çizilmez (gerileme yok).
 */

export type SocialProvider = "google" | "apple";
export type SignInPlatform = "ios" | "android" | "web";
/** Supabase'de açık sağlayıcılar; `null` = hiç bilinmiyor. */
export type AuthProviders = { google: boolean; apple: boolean };

export const SOCIAL_PROVIDER_NAME: Record<SocialProvider, string> = { google: "Google", apple: "Apple" };

export const SOCIAL_SIGN_IN_COPY = {
  apple: "Apple ile devam et",
  google: "Google ile devam et",
  email: "E-posta ile devam et",
  failed: "Giriş başlatılamadı. Bağlantını kontrol edip yeniden dene.",
  update: "Bu giriş için uygulamanın yeni sürümü gerekiyor. Uygulamayı güncelleyebilir ya da e-postanla devam edebilirsin.",
  retry: "Tekrar dene",
  busy: "Açılıyor…",
} as const;

export function signInProviders(input: {
  platform: SignInPlatform;
  enabled: AuthProviders | null;
  /** Uygulamada `MOBILE_NATIVE_OAUTH`; web'de yok sayılır. */
  nativeOAuth?: boolean;
  /** Google'ın reddettiği uygulama tarayıcısı (Instagram, Facebook, TikTok). */
  googleBlocked?: boolean;
}): SocialProvider[] {
  const { platform, enabled } = input;
  if (platform !== "web" && !input.nativeOAuth) return [];
  let google = enabled ? enabled.google : true;
  const apple = enabled ? enabled.apple : false;
  if (input.googleBlocked && platform === "web") google = false;
  if (platform === "ios" && !apple) google = false;
  const order: SocialProvider[] = platform === "ios" ? ["apple", "google"] : ["google", "apple"];
  return order.filter((provider) => (provider === "google" ? google : apple));
}

/** "Google ile", "Apple ya da Google ile": cümle başı (düğme sırasıyla). */
export function providerConsentLead(providers: SocialProvider[]): string {
  return `${providers.map((provider) => SOCIAL_PROVIDER_NAME[provider]).join(" ya da ")} ile`;
}

/** Sayfaya sunucudan giden ayar (`sign-in-surface.ts`); platforma göre seçim tarayıcıda. */
export type SocialSignInConfig = {
  enabled: AuthProviders | null;
  nativeOAuth: boolean;
  /** iPhone'da yerel Apple girişi (`MOBILE_APPLE_NATIVE`, 10 Aralık 2026, G-2); kapalıyken güvenli pencere. */
  appleNative?: boolean;
  /** G7: kayıtta "13 yaşından küçüğüm" seçeneği (`AGE_UNDER13_GATE=on`). */
  under13Gate?: boolean;
};

/** Dönüş adresindeki sağlayıcı işareti (`?p=`); başka her değer yok sayılır. */
export function parseSocialProvider(value: string | null | undefined): SocialProvider | null {
  return value === "google" || value === "apple" ? value : null;
}
