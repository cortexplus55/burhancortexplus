import type { SupabaseClient } from "@supabase/supabase-js";
import { isTrialPeriod } from "@/lib/payments/subscription";

/**
 * Hangi deneme aboneliği mağaza denemesi (11 Aralık 2026, L-2)? Kodla açılan Plus denemesi ile mağaza denemesi aynı
 * biçimde durur (`trial_until = current_period_end`); ayrım `store_trials` kaydından. Kodla açılan denemeye giden
 * "ücretsize dönersin, ücret alınmaz" bildirimi mağaza denemesine gitmemeli: mağaza deneme bitince ücret alır.
 * Okuma düşerse (tablo yok) boş harita: davranış eskisi gibi.
 */
export type StoreTrialMark = { cancelled: boolean; converted: boolean };

type Sub = { id: string; user_id: string; current_period_end: string | null; trial_until?: string | null };
type TrialRow = { user_id: string; ends_at: string; cancelled_at: string | null; converted_at: string | null };

export function matchStoreTrials(subs: readonly Sub[], trials: readonly TrialRow[]): Map<string, StoreTrialMark> {
  const marks = new Map<string, StoreTrialMark>();
  for (const sub of subs) {
    if (!isTrialPeriod(sub)) continue;
    const end = Date.parse(sub.current_period_end ?? "");
    const trial = trials.find((row) => row.user_id === sub.user_id && Math.abs(Date.parse(row.ends_at) - end) < 60_000);
    if (trial) marks.set(sub.id, { cancelled: Boolean(trial.cancelled_at), converted: Boolean(trial.converted_at) });
  }
  return marks;
}

export async function loadStoreTrialMarks(service: SupabaseClient, subs: readonly Sub[]): Promise<Map<string, StoreTrialMark>> {
  const trialSubs = subs.filter((sub) => isTrialPeriod(sub));
  if (!trialSubs.length) return new Map();
  const userIds = [...new Set(trialSubs.map((sub) => sub.user_id))];
  const marks = new Map<string, StoreTrialMark>();
  for (let index = 0; index < userIds.length; index += 150) {
    const { data, error } = await service
      .from("store_trials")
      .select("user_id, ends_at, cancelled_at, converted_at")
      .in("user_id", userIds.slice(index, index + 150));
    if (error) return new Map();
    for (const [id, mark] of matchStoreTrials(trialSubs, (data ?? []) as TrialRow[])) marks.set(id, mark);
  }
  return marks;
}
