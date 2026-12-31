import { PLAN_DISPLAY_NAMES } from "@/lib/student/plan-identity";
import { PLAN_CREDIT_GRANTS } from "@/lib/credits/config";
import type { CreditForecast } from "@/lib/credits/forecast";

export const planDisplayName = (slug: string) =>
  slug === "plus-haftalik" ? PLAN_DISPLAY_NAMES.week : slug === "plus-aylik" ? PLAN_DISPLAY_NAMES.plus : PLAN_DISPLAY_NAMES.sigma;

export function PlanFit({ forecast, horizon, onHorizon, fit }: {
  forecast: CreditForecast | null;
  horizon: 7 | 30;
  onHorizon: (value: 7 | 30) => void;
  fit: { slug: string; need: number } | null;
}) {
  if (!forecast?.dailyMean) return null;
  const plan = PLAN_CREDIT_GRANTS.find(item => item.slug === fit?.slug);
  return (
    <div className="mx-auto grid max-w-md gap-2 text-sm">
      <label className="flex flex-wrap items-center justify-between gap-2">
        Çalışma süren
        <select className="min-h-11 rounded-xl border bg-transparent px-3" value={horizon}
          onChange={(event) => onHorizon(event.currentTarget.value === "7" ? 7 : 30)}>
          <option value="7">7 gün</option>
          <option value="30">30 gün</option>
        </select>
      </label>
      <p aria-live="polite">
        Son {forecast.observedDays} günlük kullanımına göre {horizon} günde yaklaşık {Math.ceil(forecast.dailyMean * horizon)} kredi gerekir.
        {plan ? ` Bu süre ve miktarı tek başına karşılayan en uygun paket ${planDisplayName(plan.slug)}.` :
          " Bu ihtiyacı karşılayan tek bir paket yok."}
      </p>
    </div>
  );
}
