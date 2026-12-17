import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { REFERRAL_V2 } from "@/lib/credits/config";
import { REFERRAL_V2_FLAG, rewardDecision, rewardGatesActive } from "@/lib/abuse/reward-gate";
import { isFeatureEnabled } from "@/lib/admin/feature-flags";

/*
  K3 (17 Aralık 2026): davet ödülü v2, bayrak `referral_v2` (davetlinin hesabında). Kapalıyken hiçbir şey yazılmaz.
  Kurallar SQL'de (tek seferlik, aylık tavan, aynı posta kutusu, doğrulanmış hesap); kod yalnız tetikler ve cihaz /
  kayıt elemesi / test ödemesi kapılarını uygular. Asla atmaz: ödül düşse de ders ve ödeme akışı sürer.
*/

export type ReferralOutcome = { status: string };

/** Davetlinin cihazı davet edenin daha önce kullandığı cihaz mı (aynı kişi iki hesap). Tablo yoksa `false`. */
async function sameDeviceAsInviter(service: SupabaseClient, inviteeId: string, deviceHash: string): Promise<boolean> {
  try {
    const { data: profile } = await service.from("profiles").select("referred_by").eq("id", inviteeId).maybeSingle();
    const inviter = (profile as { referred_by?: string | null } | null)?.referred_by;
    if (!inviter) return false;
    const { data } = await service.from("device_rewards").select("user_id").eq("device_hash", deviceHash).eq("user_id", inviter).limit(1);
    return (data ?? []).length > 0;
  } catch {
    return false;
  }
}

/** Davetli ilk dersini bitirdi: iki tarafa 15 (çift başına bir kez). */
export async function awardReferralLesson(
  service: SupabaseClient,
  input: { inviteeId: string; deviceHash: string | null },
): Promise<ReferralOutcome> {
  try {
    if (!(await rewardGatesActive(service, input.inviteeId, "referral"))) return { status: "flag_off" };
    const { data: auth } = await service.auth.admin.getUserById(input.inviteeId);
    const decision = await rewardDecision(service, {
      userId: input.inviteeId,
      kind: "referral",
      deviceHash: input.deviceHash,
      appMetadata: (auth?.user?.app_metadata ?? null) as Record<string, unknown> | null,
    });
    if (!decision.allowed) return { status: decision.reason };
    if (input.deviceHash && (await sameDeviceAsInviter(service, input.inviteeId, input.deviceHash))) return { status: "same_device" };
    const { data, error } = await service.rpc("grant_referral_v2_lesson", { p_invitee: input.inviteeId, p_amount: REFERRAL_V2.lessonEach });
    if (error) return { status: "unavailable" };
    return { status: String((data as { status?: string } | null)?.status ?? "unknown") };
  } catch {
    return { status: "error" };
  }
}

/**
 * Davetli ilk kez ücretli paket aldı: davet edene 300. Test ödemesi (canlıda PayTR test_mode=1, mağaza SANDBOX) ödül
 * vermez; G2'nin incelemeye aldığı ödeme buraya hiç gelmez (kesinleşmez). Ödeyen davet edenin kendisiyse (kendi
 * davetlisine paket alan) ödül yok.
 */
export async function awardReferralPayment(
  service: SupabaseClient,
  input: { inviteeId: string; orderId: string; payerId: string | null; testPayment: boolean },
): Promise<ReferralOutcome> {
  try {
    if (input.testPayment) return { status: "test_payment" };
    if (!(await isFeatureEnabled(service, REFERRAL_V2_FLAG, input.inviteeId).catch(() => false))) return { status: "flag_off" };
    if (input.payerId && input.payerId !== input.inviteeId) {
      const { data: profile } = await service.from("profiles").select("referred_by").eq("id", input.inviteeId).maybeSingle();
      if ((profile as { referred_by?: string | null } | null)?.referred_by === input.payerId) return { status: "inviter_paid" };
    }
    const { data, error } = await service.rpc("grant_referral_v2_payment", {
      p_invitee: input.inviteeId,
      p_order: input.orderId,
      p_amount: REFERRAL_V2.firstPayment,
      p_monthly_cap: REFERRAL_V2.monthlyPaidCap,
    });
    if (error) return { status: "unavailable" };
    return { status: String((data as { status?: string } | null)?.status ?? "unknown") };
  } catch {
    return { status: "error" };
  }
}

/** Ödeme iade edildi: o siparişten verilmiş 300 geri alınır (harcanmışsa kalanı). Bayraktan bağımsız. */
export async function revertReferralPayment(service: SupabaseClient, orderId: string): Promise<ReferralOutcome> {
  try {
    const { data, error } = await service.rpc("revert_referral_v2_payment", { p_order: orderId });
    if (error) return { status: "unavailable" };
    return { status: String((data as { status?: string } | null)?.status ?? "unknown") };
  } catch {
    return { status: "error" };
  }
}
