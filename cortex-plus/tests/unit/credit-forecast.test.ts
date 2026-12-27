import { describe, expect, it } from "vitest";
import { usageForecast, estimatedDays, recommendPlan, activityEstimates, todayStart } from "@/lib/credits/forecast";
import { PLAN_CREDIT_GRANTS } from "@/lib/credits/config";

const now = Date.parse("2026-12-28T12:00:00+03:00");
const DAY = 86_400_000;
const wallet = {
  periodCredits: 0, periodCreditsTotal: 0, periodExpiresAt: null, bonusTopupCredits: 300, totalCredits: 300, unlimited: false,
};
const offers = PLAN_CREDIT_GRANTS.map(({ slug, priceTry }) => ({ slug, priceKurus: priceTry * 100 }));
const sample = (amount: number, count = 14) => usageForecast(Array.from({ length: count }, (_, i) => ({
  created_at: new Date(now - (i + 1) * DAY).toISOString(), amount,
})), "v2", now);

describe("Kişisel kullanım tahminleri", () => {
  it("İstanbul gece yarısında kapanır, eksik günü örnekleme katmaz", () => {
    const midnight = todayStart(now);
    expect(new Date(midnight).toISOString()).toBe("2026-12-27T21:00:00.000Z");
    const result = usageForecast([midnight, midnight - 1, midnight - 28 * DAY, midnight - 29 * DAY]
      .map(stamp => ({ created_at: new Date(stamp).toISOString(), amount: 7 })), "v2", now);
    expect(result.weekly).toEqual([7, 0, 0, 7]);
    expect(result.daily.at(-1)).toBe(7);
    expect(result.dailyMean).toBe(0.5);
  });
  it("yeni hesapta veya tek etkin günde süre ve öneri uydurmaz", () => {
    for (const count of [0, 1, 6]) {
      expect(estimatedDays(wallet, sample(10, count), now)).toBeNull();
      expect(recommendPlan(sample(10, count), offers, 7)).toBeNull();
    }
  });
  it("aynı bakiye farklı hızlarda farklı süre yeter, süre dolunca dönem kredisi kullanılmaz", () => {
    expect(estimatedDays(wallet, sample(10), now)).toBe(30);
    expect(estimatedDays(wallet, sample(30), now)).toBe(10);
    expect(estimatedDays({ ...wallet, periodCredits: 200, bonusTopupCredits: 100,
      periodExpiresAt: new Date(now + 2 * DAY).toISOString() }, sample(10), now)).toBe(12);
    expect(activityEstimates(60, "v2")).toBe("10 ders, 2 podcast veya 5 deneme");
    expect(activityEstimates(60, "v1")).toBe("12 ders, 4 podcast veya 5 deneme");
  });
  it("seçilen süreyi ve kullanımı karşılayan en düşük fiyatı önerir, yetersizse paket dayatmaz", () => {
    expect(recommendPlan(sample(10), offers, 7)?.slug).toBe("plus-haftalik");
    expect(recommendPlan(sample(10), offers, 30)?.slug).toBe("plus-aylik");
    expect(recommendPlan(sample(55), offers, 7)?.slug).toBe("plus-aylik");
    expect(recommendPlan(sample(55), offers, 30)?.slug).toBe("sigma-aylik");
    expect(recommendPlan(sample(90), offers, 30)).toBeNull();
  });
});
