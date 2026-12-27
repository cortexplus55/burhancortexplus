import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { istanbulDayStartIso } from "./cockpit-math";
import { readRollingCollection } from "./finance-rows";
import { SOFT_FAILURE_REASONS } from "./failure-labels";
import { istanbulDay } from "@/lib/istanbul-day";

export const COST_EVENT = "founder.daily_costs_confirmed";
export function dailyBalance(revenue: number | null, expenses: unknown) {
  const cost = typeof expenses === "number" && Number.isSafeInteger(expenses) && expenses >= 0 ? expenses : null;
  const profit = revenue != null && cost != null ? revenue - cost : null;
  const margin = revenue != null && revenue > 0 && profit != null ? 100 * profit / revenue : null;
  return { revenue, cost, profit, margin, low: margin != null && margin < 25 };
}
export type DailyBalance = ReturnType<typeof dailyBalance>;

export async function netToday(service: SupabaseClient, now: Date) {
  const start = istanbulDayStartIso(now);
  const { collection } = await readRollingCollection(service, { today: start, week: start, month: start }, []);
  return collection?.netKurus.today ?? null;
}

// Only a founder-confirmed all-in total is evidence of complete costs.
// A change in collections invalidates it until the founder confirms again.
export async function readDailyBalance(service: SupabaseClient, now: Date, revenue?: number | null): Promise<DailyBalance> {
  try {
    const [net, { data, error }] = await Promise.all([
      revenue === undefined ? netToday(service, now) : revenue,
      service.from("audit_logs").select("metadata").eq("action", COST_EVENT)
        .eq("entity_type", "day").eq("entity_id", istanbulDay(now))
        .order("created_at", { ascending: false }).limit(1).maybeSingle(),
    ]);
    return dailyBalance(net, !error && data?.metadata?.net === net ? data.metadata.cost : null);
  } catch {
    return dailyBalance(revenue ?? null, null);
  }
}

export async function readDailyEvents(service: SupabaseClient, now: Date) {
  const start = istanbulDayStartIso(now);
  const until = now.toISOString();
  const count = async (table: string, filter: (q: ReturnType<typeof query>) => ReturnType<typeof query>) => {
    try {
      const result = await filter(query(table));
      return result.error ? null : result.count;
    } catch {
      return null;
    }
  };
  function query(table: string) {
    return service.from(table).select("id", { count: "exact", head: true })
      .gte("created_at", start).lte("created_at", until);
  }
  const [subscriptions, cancellations, support, payments, lessons] = await Promise.all([
    count("subscriptions", q => q),
    count("audit_logs", q => q.in("action", ["subscription.cancelled", "subscription.store_cancelled", "subscription.cancelled_by_admin"])),
    count("support_requests", q => q),
    count("payments", q => q.eq("status", "failed")),
    count("lesson_generation_failures", q => q.not("reason", "in", "(" + [...SOFT_FAILURE_REASONS].join(",") + ")")),
  ]);
  return { subscriptions, cancellations, support, payments, lessons };
}
export type DailyEvents = Awaited<ReturnType<typeof readDailyEvents>>;
