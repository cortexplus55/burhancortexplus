import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { freePlanLocks } from "@/lib/credits/free-plan";
import { creditTariff } from "@/lib/credits/tariff";
import { usageForecast, todayStart, type CreditForecast } from "@/lib/credits/forecast";

type VoiceEntry = {
  id: string; created_at: string; amount: number; entry_type: string; reference_id: string | null;
};

// Direct minutes bypass reservations. Apply refunds to the original usage day,
// even if the refund arrived today. Settled reservations are already counted.
function directVoiceUsage(entries: VoiceEntry[]) {
  const refunds = new Map<string, number>();
  const debits = new Map<string, VoiceEntry>();
  for (const row of entries) {
    if (!row.id || !Number.isFinite(Date.parse(row.created_at)) ||
        !Number.isSafeInteger(row.amount) || row.amount < 0) return null;
    if (row.entry_type === "refund") {
      if (!row.reference_id) return null;
      refunds.set(row.reference_id, (refunds.get(row.reference_id) ?? 0) + row.amount);
    } else if (row.entry_type === "debit" && row.reference_id === null) {
      if (debits.has(row.id)) return null;
      debits.set(row.id, row);
    }
  }
  const samples = [];
  for (const [id, row] of debits) {
    const amount = row.amount - (refunds.get(id) ?? 0);
    if (amount < 0) return null;
    if (amount > 0) samples.push({created_at:row.created_at, amount});
  }
  return samples;
}

export async function loadCreditForecast(service: SupabaseClient, userId: string): Promise<CreditForecast | null> {
  try {
    const through = todayStart(Date.now());
    const since = new Date(through - 28 * 86_400_000).toISOString();
    const [result, voice, tariff, freePlan] = await Promise.all([
      service.from("credit_reservations").select("created_at,amount", { count: "exact" })
        .eq("user_id", userId).eq("status", "committed")
        .gte("created_at", since)
        .lt("created_at", new Date(through).toISOString()).limit(1000),
      service.from("credit_ledger").select("id,created_at,amount,entry_type,reference_id", { count: "exact" })
        .eq("user_id", userId).eq("feature_key", "live_voice_minute").eq("action_code", "REALTIME_VOICE_MINUTE")
        .gte("created_at", since).limit(1000),
      creditTariff(service, userId),
      freePlanLocks(service, userId, "PODCAST_GENERATE"),
    ]);
    // An incomplete page would underestimate consumption.
    if (result.error || !result.data || result.count !== result.data.length) return null;
    if (voice.error || !voice.data || voice.count !== voice.data.length) return null;
    const minutes = directVoiceUsage(voice.data);
    if (!minutes) return null;
    return { ...usageForecast([...result.data, ...minutes], tariff, through), freePlan };
  } catch {
    return null;
  }
}
