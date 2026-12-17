/**
 * Model çağırmadan açılan adımın kredisi (Merkezi Kredi, 3 Aralık 2026). Hazır müfredat (havuz) dersi, kartları ve
 * testi; kayıtlardan kurulan odaklı pratik, son kontrol ve zayıf nokta seti de tarifedeki işin karşılığıdır (ders 5,
 * kartlar 3, test 4, pratik seti 4). Kayıt açılmadan önce kredi ayrılır; kayıt yazılamazsa iade, yazılırsa kesinleşir.
 * Aynı istek kimliği ikinci kez kesmez (`credit_reserve_amount` idempotent). Açılmış içeriği yeniden açmak bu yoldan
 * geçmez (0 Kredi: `reopenSavedAttempt`, `findResumableAttempt`).
 */
import "server-only";
import type { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { ActionCode } from "@/lib/env";
import { creditRefusalResponse, errorResponse } from "@/lib/api/guards";
import { commitCredits, refundCredits, reserveCredits } from "@/lib/credits/service";
import { creditIdempotencyKeyForStart } from "@/lib/learning/attempt-lifecycle";
import { onNodeFailure } from "@/lib/learning/node/shared";

export type OpenCharge =
  | { ok: true; settle: (saved: boolean) => Promise<void> }
  | { ok: false; response: NextResponse };

export async function chargeNodeOpen(
  service: SupabaseClient,
  input: {
    userId: string;
    nodeId: string;
    requestId: string;
    actionCode: ActionCode;
    site: "pool" | "outcome" | "local";
    /** K4: ücretsiz planda ilk konunun adımı kredisiz. */
    free?: boolean;
  },
): Promise<OpenCharge> {
  if (input.free) return { ok: true, settle: async () => undefined };
  const reservation = await reserveCredits(
    service,
    input.userId,
    input.actionCode,
    `${creditIdempotencyKeyForStart({ userId: input.userId, nodeId: input.nodeId, clientRequestId: input.requestId })}_${input.site}`,
  );
  if (!reservation.ok) {
    return {
      ok: false,
      response:
        reservation.reason === "insufficient_credits"
          ? creditRefusalResponse(reservation)
          : errorResponse(409, "generation_in_progress"),
    };
  }
  return {
    ok: true,
    settle: async (saved) => {
      const settle = saved ? commitCredits : refundCredits;
      await settle(service, reservation.reservationId).catch(
        onNodeFailure("node_credit_settle_failed", {
          reservationId: reservation.reservationId,
          outcome: saved ? "commit" : "refund",
          site: input.site,
        }),
      );
    },
  };
}
