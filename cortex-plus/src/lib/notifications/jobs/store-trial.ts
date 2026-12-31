import { verifiedUserIds } from "@/lib/email/daily-mails";
import { renderStoreTrialEnding } from "@/lib/email/templates/store-trial-ending";
import { trialEndNotice, TRIAL_END_WINDOW_HOURS } from "@/lib/billing/store-trial";
import { runWithBudget } from "@/lib/learning/reminder-facts";
import { isTrialPeriod } from "@/lib/payments/subscription";
import { dedupeKeys } from "@/lib/notifications/dispatch-guard";
import { notifyInApp } from "@/lib/notifications/in-app";
import { sendGuardedMail } from "@/lib/notifications/send";
import type { JobContext, JobReport } from "@/lib/notifications/jobs/lifecycle";

/**
 * Mağaza denemesinin bitiş hatırlatması (11 Aralık 2026, L-2). Her gündüz turunda (08:00–21:30, 30 dakikada bir; gece
 * cron hiç iş koşmaz) bitişine 18–37 saat kalan, ücretliye geçmemiş ve iptal edilmemiş denemeler: uygulama içi bildirim
 * (telefona da gider) ve hizmet e-postası. Geciken işler de aynı tekillik anahtarını kullanır.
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

/** Tam saatte yeni girenleri, buçukta pencere dışına çıkmak üzere olanları önce oku.
 * Tek sayfa dolsa bile aynı sıra sürekli gecikenleri dışarıda bırakmasın. */
export function trialReminderWindow(now: Date) {
  return {
    from: now.getTime() + TRIAL_END_WINDOW_HOURS.from * 3_600_000,
    to: now.getTime() + TRIAL_END_WINDOW_HOURS.to * 3_600_000,
    ascending: now.getUTCMinutes() >= 30,
  };
}

export async function runTrialEndReminders(context: JobContext): Promise<JobReport> {
  const { service, now } = context;
  const { from, to, ascending } = trialReminderWindow(now);
  const { data, error } = await service
    .from("store_trials")
    .select("order_id, user_id, ends_at")
    .is("converted_at", null)
    .is("cancelled_at", null)
    .gte("ends_at", new Date(from).toISOString())
    .lte("ends_at", new Date(to).toISOString())
    .order("ends_at", { ascending })
    .order("order_id", { ascending })
    .limit(PAGE);
  // Tablo yoksa (göç uygulanmadı) ya da okuma düştüyse bu tur boş.
  if (error || !data?.length) return emptyReport();
  const trials = data as TrialRow[];
  // Tur başına aday sayısını artırmadan kapasite riskini görünür tut.
  if (trials.length === PAGE) console.warn("store_trial_reminder_page_full", { limit: PAGE });
  const userIds = [...new Set(trials.map((trial) => trial.user_id))];
  const [subs, verified] = await Promise.all([
    service.from("subscriptions").select("id, user_id, current_period_end, trial_until").in("user_id", userIds).eq("status", "active"),
    verifiedUserIds(service, userIds),
  ]);
  if (subs.error) return emptyReport();
  const items = trials
    .map((trial) => ({ trial, sub: trialSubscriptionFor(trial, (subs.data ?? []) as SubRow[]) }))
    .filter((item): item is { trial: TrialRow; sub: SubRow } => item.sub !== null);

  const report = emptyReport();
  report.candidates = items.length;
  await runWithBudget(
    items,
    async ({ trial, sub }) => {
      const notice = trialEndNotice(trial.ends_at);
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
        render: ({ origin, firstName }) => renderStoreTrialEnding({ firstName, endsAt: trial.ends_at, origin }),
      });
      report.outcomes[outcome] = (report.outcomes[outcome] ?? 0) + 1;
      if (outcome === "sent") report.sent += 1;
      return outcome === "sent";
    },
    { concurrency: CONCURRENCY, deadline: context.deadline },
  );
  return report;
}
