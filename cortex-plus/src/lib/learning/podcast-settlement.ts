import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { refundCredits } from "@/lib/credits/service";

export type PodcastSettlement = "not_charged" | "pending" | "refunded";

/** credit_refund can succeed as a no-op, e.g. after a concurrent commit.
 * A lost RPC response can also hide a successful refund. Only report an
 * actual return of money after checking the matching, user-scoped ledger. */
export async function podcastRefundState(
  service: SupabaseClient,
  userId: string,
  reservationId: string,
): Promise<PodcastSettlement> {
  try {
    const { data, error } = await service
      .from("credit_reservations")
      .select("status,amount,ledger_key")
      .eq("id", reservationId)
      .eq("user_id", userId)
      .maybeSingle();
    if (error || !data) return "pending";
    if (data.amount === 0) return "not_charged";
    if (data.status !== "refunded" || !data.ledger_key || !(data.amount > 0)) return "pending";
    const entry = await service
      .from("credit_ledger")
      .select("delta")
      .eq("user_id", userId)
      .eq("entry_type", "refund")
      .eq("idempotency_key", `refund:${data.ledger_key}`)
      .maybeSingle();
    if (!entry.error && entry.data?.delta === data.amount) return "refunded";
  } catch {
    // Keep the outcome unresolved if either read failed.
  }
  return "pending";
}

export async function releasePodcastCredits(
  service: SupabaseClient,
  userId: string,
  reservationId: string | null,
): Promise<PodcastSettlement> {
  if (!reservationId) return "not_charged";
  await refundCredits(service, reservationId).catch(() => undefined);
  return podcastRefundState(service, userId, reservationId);
}
