import { creditCostsFor, PLAN_CREDIT_GRANTS, type CreditTariff } from "@/lib/credits/config";
import type { WalletSummary } from "@/lib/credits/wallet-view";

const DAY = 86_400_000;
const ISTANBUL = 3 * 3_600_000;
export function todayStart(time: number) {
  return Math.floor((time + ISTANBUL) / DAY) * DAY - ISTANBUL;
}

export type UsageSample = { created_at: string; amount: number };
export type CreditForecast = {
  daily: number[];
  weekly: number[];
  dailyMean: number | null;
  activeDays: number;
  observedDays: number;
  tariff: CreditTariff;
  through: number;
  freePlan?: boolean;
};

/** The last 28 complete Istanbul days, including idle days. Settled
 * reservations and direct minutes net of refunds are samples. Don't extrapolate from a single session. */
export function usageForecast(rows: UsageSample[], tariff: CreditTariff, time = Date.now()): CreditForecast {
  const through = todayStart(time);
  const days = Array<number>(28).fill(0);
  for (const row of rows) {
    const day = Math.floor((Date.parse(row.created_at) - through) / DAY) + days.length;
    if (!Number.isInteger(day) || day < 0 || day >= days.length || !Number.isSafeInteger(row.amount) || row.amount <= 0) continue;
    days[day] += row.amount;
  }
  const activeDays = days.filter(Boolean).length;
  const observedDays = activeDays ? 28 - days.findIndex(Boolean) : 0;
  const total = days.reduce((a, b) => a + b, 0);
  const weekly = [0, 7, 14, 21].map((start) => days.slice(start, start + 7).reduce((a, b) => a + b, 0));
  return {
    daily: days.slice(-7), weekly, through, activeDays, observedDays, tariff,
    dailyMean: observedDays >= 7 && activeDays >= 2 ? total / observedDays : null,
  };
}

/** Assume no future purchase or grant. Period credits are spent first
 * and must not extend the estimate beyond their own expiration. */
export function estimatedDays(summary: WalletSummary, forecast: CreditForecast, now = Date.now()) {
  const rate = forecast.dailyMean;
  if (!rate || summary.unlimited || summary.freeDaily || forecast.freePlan) return null;
  const expires = Date.parse(summary.periodExpiresAt ?? "");
  const usable = summary.periodCredits > 0 && Number.isFinite(expires)
    ? Math.min(summary.periodCredits, Math.max(0, (expires - now) / DAY) * rate)
    : 0;
  return Math.floor(Math.min(summary.totalCredits, usable + summary.bonusTopupCredits) / rate);
}

export function activityEstimates(balance: number, tariff: CreditTariff, freePlan = false) {
  const costs = creditCostsFor(tariff);
  const items: [number, string][] = freePlan
    ? [[costs.lesson, "ders"], [costs.flashcards, "kart destesi"], [costs.question_solve, "soru çözümü"]]
    : [[costs.lesson, "ders"], [costs.podcast, "podcast"], [costs.written_exam, "deneme"]];
  const choices = items.filter(([cost]) => cost > 0 && balance >= cost)
    .map(([cost, label]) => Math.floor(balance / cost) + " " + label);
  if (choices.length <= 1) return choices[0] ?? "";
  return choices.slice(0, -1).join(", ") + " veya " + choices.at(-1);
}

/** Compare one purchase per package. A week pass cannot cover a month. */
export function recommendPlan(forecast: CreditForecast | null, offers: { slug: string; priceKurus: number }[], horizon: 7 | 30) {
  if (!forecast?.dailyMean) return null;
  const need = Math.ceil(forecast.dailyMean * horizon);
  const fit = offers.flatMap(({ slug, priceKurus }) => {
    const grant = PLAN_CREDIT_GRANTS.find((entry) => entry.slug === slug);
    return grant && grant.days >= horizon && grant.credits >= need && Number.isSafeInteger(priceKurus) && priceKurus > 0
      ? [{ grant, priceKurus }] : [];
  }).sort((a, b) => a.priceKurus - b.priceKurus || a.grant.credits - b.grant.credits)[0];
  return fit ? { slug: fit.grant.slug, need } : null;
}
