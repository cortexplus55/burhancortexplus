import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { buildFunnel, funnelSinceDay, type FunnelStep } from "@/lib/admin/first-run-funnel";

export const FUNNEL_DAYS = 30;

/** Son 30 günün hunisi; tablo yoksa ya da okunamazsa null. */
export async function loadFirstRunFunnel(service: SupabaseClient, today: string): Promise<FunnelStep[] | null> {
  try {
    const { data, error } = await service
      .from("first_run_metric_daily")
      .select("day, platform, step, count")
      .gte("day", funnelSinceDay(today, FUNNEL_DAYS))
      .limit(2000);
    if (error) return null;
    return buildFunnel((data ?? []) as { day: string; platform: string; step: string; count: number }[]);
  } catch {
    return null;
  }
}
