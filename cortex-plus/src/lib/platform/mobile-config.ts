import type { AuthProviders } from "@/lib/auth/sign-in-providers";
import { storeBillingFor } from "@/lib/billing/store-billing-config";
import { appVersionStatus, storeUrl, versionPolicy, type AppStorePlatform, type AppVersionStatus } from "@/lib/platform/app-version";

/**
 * Mobil uygulamanın tek ayar cevabı (4 Aralık 2026, `/api/mobile/config`). Saf; oturum istemez, kişisel veri taşımaz.
 * Sürüm kuralı `app-version.ts`, satın alma anahtarı `store-billing-config.ts`.
 *
 * - `maintenanceMode`: `MOBILE_MAINTENANCE_MODE=on` iken uygulama kapatılamayan "Kısa bir bakım" ekranı gösterir
 *   (mesaj `MOBILE_MAINTENANCE_MESSAGE`, yoksa varsayılan). Web sitesi etkilenmez.
 * - `nativeOAuth`: `MOBILE_NATIVE_OAUTH=on` iken uygulamada "Google ile devam et" ve "Apple ile devam et" görünür.
 *   Yalnız Supabase'de Apple sağlayıcısı açıldıktan ve `app.cortexplus.mobile://auth/callback` yönlendirme adresi
 *   izin listesine eklendikten sonra açılır (ürün sahibinin işi); kapalıyken uygulamada e-posta ile giriş.
 * - `revenueCatApiKey`: RevenueCat'in genel SDK anahtarı; yalnız satın alma açıkken dolu.
 * - `providers` (10 Aralık 2026): Supabase'de açık giriş sağlayıcıları (`provider-settings.ts`); bilinmiyorsa `null`.
 *   Uygulamanın ilk açılış akışı düğmeleri bununla ve `nativeOAuth` ile seçer (`signInProviders`).
 * - `appleNative` (10 Aralık 2026, G-2): `MOBILE_APPLE_NATIVE=on` iken iPhone'da "Apple ile devam et" sistemin kendi
 *   Apple sayfasını açar (`apple-native.ts`). Yalnız Supabase'de Apple sağlayıcısının "Client IDs" listesine paket
 *   kimliği (`app.cortexplus.mobile`) eklendikten sonra açılır; kapalıyken güvenli pencere akışı.
 */

type Env = Record<string, string | undefined>;

export type MobileConfig = {
  platform: AppStorePlatform;
  status: AppVersionStatus;
  minSupportedVersion: string;
  latestVersion: string;
  storeUrl: string | null;
  storeBillingLive: boolean;
  revenueCatApiKey: string | null;
  maintenanceMode: { active: boolean; message: string | null };
  nativeOAuth: boolean;
  appleNative: boolean;
  /** G7 (17 Aralık 2026): kayıtta "13 yaşından küçüğüm" seçeneği (`AGE_UNDER13_GATE=on`). */
  ageUnder13Gate: boolean;
  providers: AuthProviders | null;
  /** U1 (bayrak `ui.v2.ilkdeneyim`, genel): ilk açılış beş adım. */
  firstRunShort: boolean;
  guestLesson?: boolean;
};

export const MAINTENANCE_DEFAULT_MESSAGE =
  "Cortex Plus kısa bir bakımda. Birkaç dakika içinde yeniden açılacak; ilerlemen hesabında duruyor.";

function on(value: string | undefined): boolean {
  return value?.trim().toLowerCase() === "on";
}

export function buildMobileConfig(
  platform: AppStorePlatform,
  version: string | null,
  env: Env = process.env,
  providers: AuthProviders | null = null,
  options: { firstRunShort?: boolean } = {},
): MobileConfig {
  const policy = versionPolicy(platform, env);
  const billing = storeBillingFor(platform, env);
  const maintenance = on(env.MOBILE_MAINTENANCE_MODE);
  const message = env.MOBILE_MAINTENANCE_MESSAGE?.trim();
  return {
    platform,
    status: appVersionStatus(platform, version, env),
    minSupportedVersion: policy.minimum,
    latestVersion: policy.latest,
    storeUrl: storeUrl(platform, env),
    storeBillingLive: billing.live,
    revenueCatApiKey: billing.apiKey,
    maintenanceMode: { active: maintenance, message: maintenance ? (message || MAINTENANCE_DEFAULT_MESSAGE) : null },
    nativeOAuth: on(env.MOBILE_NATIVE_OAUTH),
    appleNative: on(env.MOBILE_APPLE_NATIVE),
    ageUnder13Gate: on(env.AGE_UNDER13_GATE),
    providers,
    ...(on(env.MOBILE_GUEST_LESSON) ? { guestLesson: true } : {}),
    firstRunShort: options.firstRunShort === true,
  };
}
