import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { creditTariff } from "@/lib/credits/tariff";
import { usageForecast, todayStart, type CreditForecast } from "@/lib/credits/forecast";

export async function loadCreditForecast(service: SupabaseClient, userId: string): Promise<CreditForecast | null> {
  try {
    const through = todayStart(Date.now());
    const [result, tariff] = await Promise.all([
      service.from("credit_reservations").select("created_at,amount", { count: "exact" })
        .eq("user_id", userId).eq("status", "committed")
        .gte("created_at", new Date(through - 28 * 86_400_000).toISOString())
        .lt("created_at", new Date(through).toISOString()).limit(1000),
      creditTariff(service, userId),
    ]);
    // An incomplete page would underestimate consumption.
    if (result.error || !result.data || result.count !== result.data.length) return null;
    return usageForecast(result.data, tariff, through);
  } catch {
    return null;
  }
}
