import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { retryPendingAppleRevokes, type RetrySummary } from "@/lib/auth/apple-server";
import { appleSecretReminderCandidates } from "@/lib/auth/apple-secret-expiry";
import { dispatchFounderAlerts, type DispatchSummary } from "@/lib/founder-cockpit/alert-dispatch";
import { loadCockpitSettings } from "@/lib/founder-cockpit/settings";
import { istanbulDay } from "@/lib/istanbul-day";

/**
 * Apple ile girişin günlük işi (10 Aralık 2026, G-3): bekleyen belirteç iptallerini bir kez daha dener ve gizli
 * anahtarın bitişine 30 / 7 gün kala (ve süresi geçince) kurucuya bir kez e-posta gönderir. Ayrı cron açılmaz; günlük
 * turun (`subscription-renewal`) sonunda. Hiçbir adım öbürünü durdurmaz.
 */
export type AppleDailySummary = { revokes: RetrySummary | null; reminders: DispatchSummary | null };

export async function runAppleDailyTasks(
  service: SupabaseClient,
  now: Date = new Date(),
  env: Record<string, string | undefined> = process.env,
): Promise<AppleDailySummary> {
  const summary: AppleDailySummary = { revokes: null, reminders: null };
  try {
    summary.revokes = await retryPendingAppleRevokes(service, { env });
  } catch {
    console.warn("apple_revoke_retry_failed");
  }
  try {
    const candidates = appleSecretReminderCandidates(env, istanbulDay(now));
    if (candidates.length) {
      const { settings } = await loadCockpitSettings(service);
      summary.reminders = await dispatchFounderAlerts(service, candidates, settings.alertEmail, now);
    }
  } catch {
    console.warn("apple_secret_reminder_failed");
  }
  return summary;
}
