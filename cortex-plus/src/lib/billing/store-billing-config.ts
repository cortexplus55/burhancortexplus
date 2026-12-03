import type { NativePlatform } from "@/lib/platform/native-ua";

/**
 * Mağaza satın almasının sunucu ayarı (4 Aralık 2026, mobil mağaza hazırlığı). Yalnız sunucuda okunur; tarayıcıya
 * yalnız sonucu gider (`/pay` sayfası ve `/api/mobile/config`).
 *
 * Satın alma ancak üçü birlikte varken açılır, biri eksikse uygulamada düğme kapalı kalır ve hiçbir ödeme başlamaz:
 * - `MOBILE_STORE_BILLING=on`: ürün sahibinin açma kararı (mağaza ürünleri ve RevenueCat hazır, webhook sandbox'ta
 *   denendi).
 * - `REVENUECAT_WEBHOOK_SECRET`: mağaza bildirimini işleyen uç (`/api/webhooks/revenuecat`) kimliği doğrulayabiliyor.
 *   Bu yoksa mağaza ücret alır ama plan açılmaz; bu yüzden şart.
 * - Platformun RevenueCat genel SDK anahtarı (`REVENUECAT_IOS_API_KEY`, `REVENUECAT_ANDROID_API_KEY`). Bunlar gizli
 *   değildir (uygulamanın içine gömülen genel anahtarlar), yine de depoya yazılmaz; Vercel'de durur.
 *
 * Kod varsayılanı `STORE_BILLING_LIVE = false` (`store-billing.ts`) ortam anahtarı yokken geçerlidir.
 */

type Env = Record<string, string | undefined>;

export type StoreBillingConfig = {
  /** Satın alma düğmesi açık mı. */
  live: boolean;
  /** RevenueCat genel SDK anahtarı; yalnız `live` iken dolu. */
  apiKey: string | null;
};

function clean(value: string | undefined): string | null {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

export function storeBillingSwitchOn(env: Env = process.env): boolean {
  return clean(env.MOBILE_STORE_BILLING)?.toLowerCase() === "on" && Boolean(clean(env.REVENUECAT_WEBHOOK_SECRET));
}

export function revenueCatApiKey(platform: NativePlatform, env: Env = process.env): string | null {
  return clean(platform === "ios" ? env.REVENUECAT_IOS_API_KEY : env.REVENUECAT_ANDROID_API_KEY);
}

export function storeBillingFor(platform: NativePlatform, env: Env = process.env): StoreBillingConfig {
  const apiKey = revenueCatApiKey(platform, env);
  const live = storeBillingSwitchOn(env) && Boolean(apiKey);
  return { live, apiKey: live ? apiKey : null };
}
