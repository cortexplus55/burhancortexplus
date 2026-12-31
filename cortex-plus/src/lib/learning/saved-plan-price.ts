import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { billingExempt } from "@/lib/billing/free-preview";
import { poolSliceForTopic } from "@/lib/content-pool/serve";
import { actionCreditCost } from "@/lib/credits/config";
import { firstTopicFree } from "@/lib/credits/free-plan";
import { creditTariff } from "@/lib/credits/tariff";

/** Yalnız kayıtlı ilk dersin açılış fiyatı. Hiçbir rezervasyon yapmaz. */
export async function savedPlanPrice(service: SupabaseClient, input: {
  userId: string; prepId: string; topicId: string; topicLabel: string; preferences: unknown;
}): Promise<number | null> {
  const { userId, prepId, topicId, topicLabel, preferences } = input;
  if (!topicId || !topicLabel) return null;
  const [exempt, free, tariff] = await Promise.all([
    billingExempt(service, userId),
    firstTopicFree(service, { userId, prepId, kind: "lesson", topicId }),
    creditTariff(service, userId),
  ]);
  if (exempt) return 0;
  if (free) {
    // Tek kazanım yolu (outcome-start) K4 istisnasını uygulamıyor. Hangi içerik
    // sunulacağı kesinleşmeden bu adım için ücretsiz açılış sözü verme.
    const slice = poolSliceForTopic(preferences, topicLabel);
    if (slice?.codes?.size === 1 && slice.units.length === 1) return null;
    return 0;
  }
  const generation = actionCreditCost("STUDY_PLAN_GENERATE", 1, tariff);
  return generation === actionCreditCost("POOL_LESSON_VIEW", 1, tariff) ? generation : null;
}
