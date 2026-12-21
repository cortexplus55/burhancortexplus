import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { aiSpendFrom } from "@/lib/admin/ops-gauges";
import type { ModelPrice } from "@/lib/billing/model-price";
import { effectiveUsdTry } from "@/lib/admin/cockpit-math";
import { loadUsdTryRate } from "@/lib/founder-cockpit/settings";
import { creditTariff } from "@/lib/credits/tariff";

/*
  K1 (17 Aralık 2026): kullanıcı başına aylık maliyet tavanı. Paket dönemi içinde bu kullanıcının gerçek API maliyeti
  (`ai_usage_events` × `ai_model_prices`, kur Kurucu Kokpiti'nden) TL olarak toplanır. Tavan dolunca önden hazırlama ve
  kredisiz ekstralar durur; krediyle yapılan işler sürer. Öğrenciye ceza dili kullanılmaz (ekran bunu söylemez).
  Yalnız `credit_tariff_v2` bu kullanıcıda açıkken; kapalıyken her zaman izin.

  Yeni tablo gerekmedi: maliyet `ai_usage_events`'te kullanıcıyla kayıtlı. Okunurken dönem başından beri satırlar
  (`user_id`, `created_at`); en çok MAX_ROWS satır. Ölçek büyürse (user_id, created_at) dizini gerekir.
*/

/**
 * İşlem başı tavan (K1 madde 2): bir işin API maliyeti kredi × ₺0,50'yi geçmemeli. Bu sürümde yalnız ölçülür
 * (`operationOverCap`, günlüğe yazılır); kısaltma ya da ucuz modele geçiş A5'in önden hazırlama hattıyla gelir.
 */
export const OPERATION_COST_TL_PER_CREDIT = 0.5;
export function operationOverCap(costTl: number, credits: number): boolean {
  return credits > 0 && costTl > credits * OPERATION_COST_TL_PER_CREDIT;
}

/** Paket başına aylık tavan (TL). Ücretsiz ve plansız hesap `free`. */
export const MONTHLY_COST_CAP_TL = {
  "plus-haftalik": 110,
  "plus-aylik": 200,
  "sigma-aylik": 700,
  store_trial: 25,
  free: 10,
} as const;

export type CapPlan = keyof typeof MONTHLY_COST_CAP_TL;
const MAX_ROWS = 5000;

export function monthlyCapFor(planSlug: string | null | undefined, trial: boolean): number {
  if (trial) return MONTHLY_COST_CAP_TL.store_trial;
  // Güncel plan plus-haftalik. Önceki adı kullanan raporlar aynı sınırda kalır.
  const slug = planSlug === "sinav-haftasi" ? "plus-haftalik" : planSlug;
  if (slug && Object.hasOwn(MONTHLY_COST_CAP_TL, slug)) return MONTHLY_COST_CAP_TL[slug as CapPlan];
  return MONTHLY_COST_CAP_TL.free;
}

/** Dönem başı: etkin aboneliğin dönem başı, yoksa son 30 gün. */
async function periodFor(
  service: SupabaseClient,
  userId: string,
  now: Date,
): Promise<{ sinceIso: string; planSlug: string | null; trial: boolean }> {
  const fallback = new Date(now.getTime() - 30 * 86_400_000).toISOString();
  try {
    const { data } = await service
      .from("subscriptions")
      .select("current_period_start, current_period_end, trial_until, plans(slug)")
      .eq("user_id", userId)
      .eq("status", "active")
      .order("current_period_end", { ascending: false })
      .limit(1)
      .maybeSingle();
    const row = data as {
      current_period_start?: string | null;
      current_period_end?: string | null;
      trial_until?: string | null;
      plans?: { slug?: string } | { slug?: string }[] | null;
    } | null;
    if (!row || (row.current_period_end && Date.parse(row.current_period_end) < now.getTime())) {
      return { sinceIso: fallback, planSlug: null, trial: false };
    }
    const plan = Array.isArray(row.plans) ? row.plans[0] : row.plans;
    const trial = Boolean(row.trial_until && row.current_period_end && row.trial_until === row.current_period_end);
    return { sinceIso: row.current_period_start ?? fallback, planSlug: plan?.slug ?? null, trial };
  } catch {
    return { sinceIso: fallback, planSlug: null, trial: false };
  }
}

/** Bu dönemde bu kullanıcının API maliyeti (TL); okunamazsa `null`. */
export async function userPeriodCostTl(
  service: SupabaseClient,
  userId: string,
  sinceIso: string,
): Promise<number | null> {
  const [events, prices, rate] = await Promise.all([
    service
      .from("ai_usage_events")
      .select("model, tokens_in, tokens_out")
      .eq("user_id", userId)
      .gte("created_at", sinceIso)
      .limit(MAX_ROWS),
    service.from("ai_model_prices").select("model, input_per_1k, output_per_1k"),
    loadUsdTryRate(service).catch(() => null),
  ]);
  if (events.error || !Array.isArray(events.data)) return null;
  const totals = new Map<string, { model: string; calls: number; tokens_in: number; tokens_out: number }>();
  for (const row of events.data as { model: string; tokens_in: number; tokens_out: number }[]) {
    const entry = totals.get(row.model) ?? { model: row.model, calls: 0, tokens_in: 0, tokens_out: 0 };
    entry.calls += 1;
    entry.tokens_in += Number(row.tokens_in) || 0;
    entry.tokens_out += Number(row.tokens_out) || 0;
    totals.set(row.model, entry);
  }
  const priceMap = new Map<string, ModelPrice>(
    ((prices.data ?? []) as { model: string; input_per_1k: unknown; output_per_1k: unknown }[]).map((row) => [
      row.model,
      { input: Number(row.input_per_1k), output: Number(row.output_per_1k) },
    ]),
  );
  const usd = aiSpendFrom([...totals.values()], priceMap).usd;
  return usd * effectiveUsdTry(null, rate).rate;
}

/**
 * Önden hazırlama ve kredisiz ekstralar yapılabilir mi (A5 bunu kullanır). Bayrak kapalıyken, maliyet okunamazken
 * ya da tavanın altındayken `true`.
 */
export async function canIssuePrefetch(service: SupabaseClient, userId: string, now = new Date()): Promise<boolean> {
  if ((await creditTariff(service, userId)) !== "v2") return true;
  const period = await periodFor(service, userId, now);
  const spent = await userPeriodCostTl(service, userId, period.sinceIso).catch(() => null);
  if (spent === null) return true;
  return spent < monthlyCapFor(period.planSlug, period.trial);
}
