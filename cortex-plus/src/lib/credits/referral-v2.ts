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

/** Davetlinin cihazı davet edenin daha önce kullandığı cihaz mı (aynı kişi iki hesap). Doğrulama yapılamazsa ödülü ertele. */
async function sameDeviceAsInviter(service: SupabaseClient, inviteeId: string, deviceHash: string): Promise<boolean | null> {
  try {
    const { data: profile, error: profileError } = await service.from("profiles").select("referred_by").eq("id", inviteeId).maybeSingle();
    if (profileError || !profile) return null;
    const inviter = (profile as { referred_by?: string | null } | null)?.referred_by;
    if (!inviter) return null;
    const { data, error } = await service.from("device_rewards").select("user_id").eq("device_hash", deviceHash).eq("user_id", inviter).limit(1);
    if (error || !Array.isArray(data)) return null;
    return data.length > 0;
  } catch {
    return null;
  }
}

/** Davetli ilk dersini bitirdi: iki tarafa 15 (çift başına bir kez). */
export async function awardReferralLesson(
  service: SupabaseClient,
  input: { inviteeId: string; deviceHash: string | null },
): Promise<ReferralOutcome> {
  try {
    if (!(await rewardGatesActive(service, input.inviteeId, "referral"))) return { status: "flag_off" };
    const { data: auth, error: authError } = await service.auth.admin.getUserById(input.inviteeId);
    if (authError || !auth?.user) return { status: "unavailable" };
    const decision = await rewardDecision(service, {
      userId: input.inviteeId,
      kind: "referral",
      deviceHash: input.deviceHash,
      appMetadata: (auth?.user?.app_metadata ?? null) as Record<string, unknown> | null,
    });
    if (!decision.allowed) return { status: decision.reason };
    if (!input.deviceHash) return { status: "no_device" };
    const shared = await sameDeviceAsInviter(service, input.inviteeId, input.deviceHash);
    if (shared === null) return { status: "unavailable" };
    if (shared) return { status: "same_device" };
    const { data, error } = await service.rpc("grant_referral_v2_lesson", { p_invitee: input.inviteeId, p_amount: REFERRAL_V2.lessonEach });
    if (error) return { status: "unavailable" };
    const status = String((data as { status?: string } | null)?.status ?? "unknown");
    // Ödeme önce geldiyse, doğrulanmış dersin ardından birikmiş siparişi dene.
    // Ödül ayrı bir işlemdir. Ağ hatasında ilk ders ödülünü geri alma.
    if (status === "granted" || status === "already") {
      try {
        const { error: retryError } = await service.rpc("resume_referral_v2_payment", {
          p_invitee: input.inviteeId,
          p_amount: REFERRAL_V2.firstPayment,
          p_monthly_cap: REFERRAL_V2.monthlyPaidCap,
        });
        if (retryError) console.warn("referral_payment_pending");
      } catch {
        console.warn("referral_payment_pending");
      }
    }
    return { status };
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
      const { data: profile, error: profileError } = await service.from("profiles").select("referred_by").eq("id", input.inviteeId).maybeSingle();
      if (profileError || !profile) return { status: "unavailable" };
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

/** Kesinleşmiş fişin tekrarı yalnız teslim sırasında kuyruğa alınan daveti
 * sürdürür. Sipariş sahibi, pilot ve cihaz kuralları veritabanında denetlenir. */
export async function resumeReferralOrder(service: SupabaseClient, orderId: string): Promise<void> {
  try {
    const { error } = await service.rpc("resume_referral_v2_order", {
      p_order: orderId,
      p_amount: REFERRAL_V2.firstPayment,
      p_monthly_cap: REFERRAL_V2.monthlyPaidCap,
    });
    if (error) console.warn("referral_payment_pending");
  } catch {
    console.warn("referral_payment_pending");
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
