import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { CreditSettlement } from "@/lib/credits/refund-state";
import { refundCredits } from "@/lib/credits/service";
import { studioRefundVerified } from "./studio-podcast-settlement";

export type PodcastSettlement = CreditSettlement;

// Hazırlık ve Stüdyo aynı kesinti → iade zincirini kanıtlar.
// İade RPC'sinin dönmesi ya da eski işin "refunded" bayrağı yeterli değil.
export async function podcastRefundState(
  service: SupabaseClient, userId: string, reservationId: string, attempt?: string,
): Promise<PodcastSettlement> {
  try {
    const { data, error } = await service.from("credit_reservations").select("id,status,amount,ledger_key")
      .eq("id", reservationId).eq("user_id", userId).eq("action_code", "PODCAST_GENERATE").maybeSingle();
    if (error || !data) return "pending";
    if (data.amount === 0) return "not_charged";
    if (await studioRefundVerified(service, userId, data, attempt)) return "refunded";
  } catch {
    // Cüzdan okunana kadar yeni işlem başlatma.
  }
  return "pending";
}

export async function releasePodcastCredits(
  service: SupabaseClient, userId: string, reservationId: string | null, attempt?: string,
): Promise<PodcastSettlement> {
  if (!reservationId) return "not_charged";
  await refundCredits(service, reservationId).catch(() => undefined);
  return podcastRefundState(service, userId, reservationId, attempt);
}
