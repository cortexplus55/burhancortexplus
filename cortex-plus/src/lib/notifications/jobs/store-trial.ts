import { verifiedUserIds } from "@/lib/email/daily-mails";
import { renderStoreTrialEnding } from "@/lib/email/templates/store-trial-ending";
import { trialEndNotice, TRIAL_END_WINDOW_HOURS } from "@/lib/billing/store-trial";
import { STORE_TRIAL_PLAN_SLUG } from "@/lib/credits/config";
import { runWithBudget } from "@/lib/learning/reminder-facts";
import { isTrialPeriod } from "@/lib/payments/subscription";
import { dedupeKeys } from "@/lib/notifications/dispatch-guard";
import { notifyInApp } from "@/lib/notifications/in-app";
import { sendGuardedMail } from "@/lib/notifications/send";
import type { JobContext, JobReport } from "@/lib/notifications/jobs/lifecycle";

/**
 * Mağaza denemesinin bitiş hatırlatması (11 Aralık 2026, L-2). Her gündüz turunda (08:00–21:30, 30 dakikada bir; gece
 * cron hiç iş koşmaz) bitişine 18–30 saat kalan, ücretliye geçmemiş ve iptal edilmemiş denemeler: uygulama içi bildirim
 * (telefona da gider) ve hizmet e-postası. Pencere 12 saat, gece 10 saat: her bitiş saatine en az bir gündüz turu düşer.
 * Tekillik `trial_end_24h:<abonelik>` (bildirim ve e-posta ayrı kayıtlarda). Okuma düşerse iş o turda boş döner.
 */

type TrialRow = { order_id: string; user_id: string; ends_at: string };
type SubRow = { id: string; user_id: string; current_period_end: string | null; trial_until: string | null };

const PAGE = 300;
const CONCURRENCY = 4;

function emptyReport(): JobReport {
  return { candidates: 0, sent: 0, outcomes: {} };
}

/** Saf: denemeyle aynı anda biten deneme aboneliği (kodla açılan Plus değil, bu mağaza denemesi). */
export function trialSubscriptionFor(trial: TrialRow, subs: readonly SubRow[]): SubRow | null {
  const end = Date.parse(trial.ends_at);
  return (
    subs.find(
      (sub) =>
        sub.user_id === trial.user_id &&
        isTrialPeriod(sub) &&
        Number.isFinite(end) &&
        Math.abs(Date.parse(sub.current_period_end ?? "") - end) < 60_000,
    ) ?? null
  );
}

export async function runTrialEndReminders(context: JobContext): Promise<JobReport> {
  const { service, now } = context;
  const from = new Date(now.getTime() + TRIAL_END_WINDOW_HOURS.from * 3_600_000).toISOString();
  const to = new Date(now.getTime() + TRIAL_END_WINDOW_HOURS.to * 3_600_000).toISOString();
  const { data, error } = await service
    .from("store_trials")
    .select("order_id, user_id, ends_at")
    .is("converted_at", null)
    .is("cancelled_at", null)
    .gte("ends_at", from)
    .lte("ends_at", to)
    .limit(PAGE);
  // Tablo yoksa (göç uygulanmadı) ya da okuma düştüyse bu tur boş.
  if (error || !data?.length) return emptyReport();
  const trials = data as TrialRow[];
  const userIds = [...new Set(trials.map((trial) => trial.user_id))];
  const [subs, plan, verified] = await Promise.all([
    service.from("subscriptions").select("id, user_id, current_period_end, trial_until").in("user_id", userIds).eq("status", "active"),
    service.from("plans").select("price_try").eq("slug", STORE_TRIAL_PLAN_SLUG).maybeSingle(),
    verifiedUserIds(service, userIds),
  ]);
  if (subs.error) return emptyReport();
  const price = typeof (plan.data as { price_try?: number } | null)?.price_try === "number" ? (plan.data as { price_try: number }).price_try : null;
  const items = trials
    .map((trial) => ({ trial, sub: trialSubscriptionFor(trial, (subs.data ?? []) as SubRow[]) }))
    .filter((item): item is { trial: TrialRow; sub: SubRow } => item.sub !== null);

  const report = emptyReport();
  report.candidates = items.length;
  await runWithBudget(
    items,
    async ({ trial, sub }) => {
      const notice = trialEndNotice(trial.ends_at, price);
      const key = dedupeKeys.trialEnd(sub.id);
      // Hesap bildirimi (kapatılamaz): mağaza ücret alacak, öğrenci kaçırmasın.
      await notifyInApp(service, { userId: trial.user_id, kind: "plan_notice", title: notice.title, body: notice.body, actionUrl: "/pay", dedupeKey: key });
      if (!verified?.has(trial.user_id)) {
        report.outcomes.no_address = (report.outcomes.no_address ?? 0) + 1;
        return false;
      }
      const outcome = await sendGuardedMail(service, {
        userId: trial.user_id,
        templateKey: "store_trial_ending",
        dedupeKey: key,
        category: "transactional",
        unsubscribe: null,
        now,
        render: ({ origin, firstName }) => renderStoreTrialEnding({ firstName, endsAt: trial.ends_at, priceKurus: price, origin }),
      });
      report.outcomes[outcome] = (report.outcomes[outcome] ?? 0) + 1;
      if (outcome === "sent") report.sent += 1;
      return outcome === "sent";
    },
    { concurrency: CONCURRENCY, deadline: context.deadline },
  );
  return report;
}
