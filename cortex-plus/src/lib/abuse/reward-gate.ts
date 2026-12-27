import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { isFeatureEnabled } from "@/lib/admin/feature-flags";
import { emailDomain, isDisposableEmail } from "@/lib/auth/email-policy";
import { isAppleRelayEmail } from "@/lib/auth/apple-relay";
import { FREE_SIGNUP_PER_IP_HOUR, FREE_SIGNUP_WINDOW_SECONDS } from "@/lib/auth/signup-limits";
import { peekCount, rateLimit, trackDistinct } from "@/lib/rate-limit";
import { istanbulDay } from "@/lib/istanbul-day";

/*
  Ödül kapıları (K0, 17 Aralık 2026). Hoş geldin kredisi, K4'ün günlük ücretsiz kredisi ve K3'ün davet ödülü buradan
  geçer. Kapılar yalnız o işin bayrağı açıkken uygulanır; bayraklar kapalıyken davranış bugünkü gibi.

  - Cihaz kuralı: aynı cihazdan (`deviceHash`) ikinci hesap aynı türde ödül alamaz (SQL `claim_device_reward`).
  - Kayıt elemesi: Google ya da Apple ile ilk kayıtta e-posta kaydındaki IP sınırı ve geçici e-posta engeli. Takılan
    hesap açılır ama ödül almaz (`app_metadata.reward_hold`).
  - IP başına günlük sınır: aynı IP'den bir günde en çok `FREE_DAILY_IP_CAP` hesap günlük kredi alır.
*/

export const FREE_DAILY_FLAG = "free_daily_credits";
export const REFERRAL_V2_FLAG = "referral_v2";
export const TARIFF_V2_FLAG = "credit_tariff_v2";
export const REWARD_HOLD_KEY = "reward_hold";
/** Okul ya da yurt ağı: bir IP'den günde en çok bu kadar hesap günlük kredi alır. */
export const FREE_DAILY_IP_CAP = 20;
/** Sağlayıcıyla açılan hesap bu süreden yeniyse "ilk kayıt" sayılır. */
export const NEW_ACCOUNT_WINDOW_MS = 15 * 60_000;

export type RewardKind = "welcome" | "free_daily" | "referral";
export type RewardHoldReason = "disposable_email" | "ip_signup_limit";

/** Bu ödül için kapılar devrede mi (o işin bayrağı bu kullanıcıda açık mı). */
export async function rewardGatesActive(service: SupabaseClient, userId: string, kind: RewardKind): Promise<boolean> {
  const flag = kind === "referral" ? REFERRAL_V2_FLAG : FREE_DAILY_FLAG;
  return isFeatureEnabled(service, flag, userId).catch(() => false);
}

/** Hesap ödülden alıkonmuş mu (sağlayıcı kaydı elemesine takıldı). */
export function rewardHeld(appMetadata: Record<string, unknown> | null | undefined): boolean {
  const value = appMetadata?.[REWARD_HOLD_KEY];
  return typeof value === "string" && value.length > 0;
}

export type DeviceClaim = "ok" | "taken" | "unavailable";

/** Cihazı bu ödül için bu hesaba bağlar; aynı hesap ikinci kez sorunca "ok". Tablo yoksa "unavailable". */
export async function claimDeviceReward(
  service: SupabaseClient,
  input: { deviceHash: string; kind: RewardKind; userId: string },
): Promise<DeviceClaim> {
  try {
    const { data, error } = await service.rpc("claim_device_reward", {
      p_device_hash: input.deviceHash,
      p_kind: input.kind,
      p_user_id: input.userId,
    });
    if (error) {
      console.warn("device_reward_unavailable", { kind: input.kind, code: (error as { code?: string }).code ?? null });
      return "unavailable";
    }
    return data === true ? "ok" : "taken";
  } catch {
    return "unavailable";
  }
}

export type RewardDecision = { allowed: true } | { allowed: false; reason: "held" | "no_device" | "device_taken" | "unavailable" };

/**
 * Ödül verilebilir mi. Çağıran yalnız kapılar devredeyken çağırır. Cihaz kimliği yoksa verilmez (tembel deneme cihaz
 * çerezi oluşunca yeniden sorar). Davet ödülü için doğrulama zorunludur. Diğer türlerin önceki davranışını koru.
 */
export async function rewardDecision(
  service: SupabaseClient,
  input: { userId: string; kind: RewardKind; deviceHash: string | null; appMetadata?: Record<string, unknown> | null },
): Promise<RewardDecision> {
  if (rewardHeld(input.appMetadata)) return { allowed: false, reason: "held" };
  if (!input.deviceHash) return { allowed: false, reason: "no_device" };
  const claim = await claimDeviceReward(service, { deviceHash: input.deviceHash, kind: input.kind, userId: input.userId });
  if (claim === "unavailable" && input.kind === "referral") return { allowed: false, reason: "unavailable" };
  return claim === "taken" ? { allowed: false, reason: "device_taken" } : { allowed: true };
}

/** E-posta kayıt kapısıyla aynı kural: geçici adres (yedek liste + `blocked_email_domains`); Apple aktarımı serbest. */
export async function blockedSignupEmail(service: SupabaseClient, email: string | null | undefined): Promise<boolean> {
  const address = (email ?? "").trim().toLowerCase();
  if (!address || isAppleRelayEmail(address)) return false;
  if (isDisposableEmail(address)) return true;
  try {
    const { data } = await service.from("blocked_email_domains").select("domain").eq("domain", emailDomain(address)).limit(1);
    return (data ?? []).length > 0;
  } catch {
    return false;
  }
}

/**
 * Google ya da Apple ile ilk kayıtta eleme (yalnız hesap yeniyse). Geçici e-posta ya da IP'nin saatlik kayıt sınırı
 * dolmuşsa sebebi döner; değilse IP sayacını bir artırır (e-posta kaydıyla aynı sayaç) ve `null`.
 */
export async function screenProviderSignup(
  service: SupabaseClient,
  input: { email: string | null | undefined; createdAt: string | null | undefined; ipKey: string | null; now?: number },
): Promise<RewardHoldReason | null> {
  const created = input.createdAt ? Date.parse(input.createdAt) : Number.NaN;
  const now = input.now ?? Date.now();
  if (!Number.isFinite(created) || now - created > NEW_ACCOUNT_WINDOW_MS) return null;
  if (await blockedSignupEmail(service, input.email)) return "disposable_email";
  if (!input.ipKey) return null;
  if ((await peekCount(input.ipKey).catch(() => 0)) >= FREE_SIGNUP_PER_IP_HOUR) return "ip_signup_limit";
  await rateLimit(input.ipKey, FREE_SIGNUP_PER_IP_HOUR, FREE_SIGNUP_WINDOW_SECONDS).catch(() => undefined);
  return null;
}

/** K4'ün günlük kredisi: bu IP'den bugün kaç ayrı hesap aldı; sınırın içindeyse true. */
export async function freeDailyIpAllowed(ipHash: string | null, userId: string, now = new Date()): Promise<boolean> {
  if (!ipHash) return true;
  const count = await trackDistinct(`free-daily-ip:${ipHash}:${istanbulDay(now)}`, userId, 86_400).catch(() => 0);
  return count <= FREE_DAILY_IP_CAP;
}
