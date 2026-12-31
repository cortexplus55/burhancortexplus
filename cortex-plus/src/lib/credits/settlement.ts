import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { refundCredits } from "@/lib/credits/service";

import { creditRefundState, type CreditSettlement } from "@/lib/credits/refund-state";

export { creditRefundState, type CreditSettlement };

export async function releaseVerifiedCredits(
  service: SupabaseClient,
  userId: string,
  reservationId: string | null,
): Promise<CreditSettlement> {
  if (!reservationId) return "not_charged";
  await refundCredits(service, reservationId).catch(() => undefined);
  return creditRefundState(service, userId, reservationId);
}
