import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { HINT_DAILY_FREE_V2, HINT_OVERAGE_CREDITS_V2 } from "@/lib/credits/config";
import { creditTariff } from "@/lib/credits/tariff";
import { canIssuePrefetch } from "@/lib/credits/cost-cap";
import { isPayingUser } from "@/lib/abuse/fail-closed";
import { parseInsufficient } from "@/lib/credits/service";
import { invalidateSessionUserContext } from "@/lib/auth/session-context";
import { rateLimit } from "@/lib/rate-limit";
import { istanbulDay } from "@/lib/istanbul-day";

/*
  K1 (17 Aralık 2026): "İki şık arasında kaldım" ve ikiz soru yeni tarifede günlük ücretsiz haktan sonra 1 kredi.
  Ücretli kullanıcıya günde 10, ücretsize 3 ücretsiz (İstanbul günü).
  Bayrak kapalıyken her zaman ücretsiz (bugünkü davranış). Kesinti tek SQL işleviyle ve soru başına tek anahtarla.
*/

export type HintFeature = "two_option_hint" | "twin_question";
export type HintCharge = { ok: true; charged: number } | { ok: false; required: number; available: number; deficit: number };

export async function chargeHintIfNeeded(
  service: SupabaseClient,
  userId: string,
  feature: HintFeature,
  /** Aynı soru için ikinci istek ikinci kez düşmesin. */
  idempotencyKey: string,
): Promise<HintCharge> {
  if ((await creditTariff(service, userId)) !== "v2") return { ok: true, charged: 0 };
  // Aylık maliyet tavanı dolduysa kredisiz ekstra kalmaz: her ipucu 1 kredi.
  const allowance = !(await canIssuePrefetch(service, userId))
    ? 0
    : (await isPayingUser(service, userId))
      ? HINT_DAILY_FREE_V2.paid
      : HINT_DAILY_FREE_V2.free;
  const counter = await rateLimit(`cortex:d:hint-${feature}:${userId}:${istanbulDay()}`, allowance, 90_000).catch(() => null);
  if (!counter || counter.allowed) return { ok: true, charged: 0 };
  const { error } = await service.rpc("deduct_user_credits", {
    p_user_id: userId,
    p_amount: HINT_OVERAGE_CREDITS_V2,
    p_feature_key: feature,
    p_idempotency_key: `mk:${feature}:${idempotencyKey}`,
    p_metadata: { source: "hint_overage" },
  });
  if (error) {
    const shortfall = parseInsufficient(error.message ?? "");
    if (shortfall) return { ok: false, ...shortfall };
    // Kesinti okunamadı: öğrencinin sorusu kesilmez (tutar 1 kredi; sigorta günlük sayaçta).
    console.warn("hint_charge_failed", { feature });
    return { ok: true, charged: 0 };
  }
  await invalidateSessionUserContext(userId).catch(() => undefined);
  return { ok: true, charged: HINT_OVERAGE_CREDITS_V2 };
}
