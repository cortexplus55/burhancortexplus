import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { isFeatureEnabled } from "@/lib/admin/feature-flags";
import { TARIFF_V2_FLAG } from "@/lib/abuse/reward-gate";
import type { CreditTariff } from "@/lib/credits/config";
import { rateLimitBy, userKey } from "@/lib/rate-limit";

/*
  K1 (17 Aralık 2026): hangi tarife geçerli? Yalnız `credit_tariff_v2` bayrağı belirler (kullanıcı bazında açılabilir;
  ilk açılış Burhan'ın hesabında). Ödeyen abone yok: geçiş kuralı yazılmadı. Bayrak okunamazsa bugünkü tarife.
*/

export async function creditTariff(service: SupabaseClient, userId: string): Promise<CreditTariff> {
  try {
    return (await isFeatureEnabled(service, TARIFF_V2_FLAG, userId)) ? "v2" : "v1";
  } catch {
    return "v1";
  }
}

/** Saatte en çok bu kadar kredi harcanabilir (ücretli kullanıcının günlük normal kullanımı bunun çok altında). */
export const HOURLY_CREDIT_LIMIT = 300;
export const HOURLY_LIMIT_WAIT_MINUTES = 10;
export const HOURLY_LIMIT_CODE = "credit_rate_limit";
export const HOURLY_LIMIT_MESSAGE = `Biraz hızlı gidiyorsun, ${HOURLY_LIMIT_WAIT_MINUTES} dakika sonra devam edebilirsin.`;

/**
 * Bu harcama saatlik sınırı aşıyor mu. Sayaç saatlik pencere; aşan istek sayaçta kalır ama kredi düşmez. Sayaç okunamazsa
 * (Redis yok) K0'ın "kapalı çalış" kuralı ücretsizde pahalı işi zaten durdurur; burada geçirilir.
 */
export async function hourlyCreditLimitHit(userId: string, amount: number): Promise<boolean> {
  if (amount <= 0) return false;
  try {
    const result = await rateLimitBy(userKey(userId, "credit-hour"), amount, HOURLY_CREDIT_LIMIT, 3600);
    return !result.allowed;
  } catch {
    return false;
  }
}
