import { NextResponse } from "next/server";
import { cronAuthorized } from "@/lib/notifications/cron-auth";
import { cronDenied } from "@/lib/security/security-event";
import { createServiceClient } from "@/lib/supabase/server";
import {
  RENEWAL_REMINDER_DAYS,
  daysUntil,
  hasExpired,
  isTrialPeriod,
  needsRenewalReminder,
  periodLabel,
  trialNotice,
  type BillingPeriod,
} from "@/lib/payments/subscription";
import { finalizeCompletedDeletions, processPendingDeletionRequests } from "@/lib/privacy/account-deletion";
import { processPendingDocumentDeletions } from "@/lib/privacy/document-deletion";
import { logOpsEvent } from "@/lib/observability/ops-log";
import { cleanupExpiredUploads } from "@/lib/documents/upload-cleanup";
import { cleanupFirstLessonPrefetch } from "@/lib/learning/first-lesson-prefetch";
import { evictColdEmbeddings, type EvictionReport } from "@/lib/documents/vector-lifecycle";
import { refundStalePendingReservations, refundAbandonedDocumentReservations } from "@/lib/credits/service";
import { sendDailyDigest } from "@/lib/admin/daily-digest";
import { sampleLessonQuality } from "@/lib/learning/lesson-quality-judge";
import { pumpDueGenerationJobs } from "@/lib/learning/mock-exam-durable";
import { sweepAbandonedMockBuilds } from "@/lib/learning/mock-exam/fallback-exam";
import { sendPlanNoticeMails, type PlanNoticeMail } from "@/lib/email/plan-notice-mails";
import { notifyInAppMany } from "@/lib/notifications/in-app";
import { runFounderTaxReminders, type TaxRunSummary } from "@/lib/founder-cockpit/tax-run";
import { runAppleDailyTasks, type AppleDailySummary } from "@/lib/auth/apple-daily";
import { runRetentionSweep, type RetentionSummary } from "@/lib/privacy/retention";
import { sweepSensitiveRecords } from "@/lib/legal/safety-consent";
import { loadStoreTrialMarks } from "@/lib/billing/store-trial-server";
import { loadStoreManagedUsers, STORE_RENEWAL_GRACE_MS } from "@/lib/billing/store-subscription";
import { reportTopicStateShadow } from "@/lib/learning/topic-state-store";
import { reportDecisionShadow } from "@/lib/learning/decide-next-store";
import { STORE_TRIAL_RENEWAL_GRACE_MS, storeTrialEndedNotice } from "@/lib/billing/store-trial";

export const dynamic = "force-dynamic";
// Günlük kalite örneği (üç model çağrısı) özetten sonra çalışır; tur 300 sn'ye sığar.
export const maxDuration = 300;

/**
 * Yenileme hatırlatması ve dönem kapanışı.
 *
 * PayTR'da otomatik tahsilat bugün mümkün değil. Engeller tek yerde yazılı:
 * `src/lib/payments/paytr-capability.ts` → `RECURRING_BLOCKERS`. Kısaca kart
 * saklama yalnızca Direkt API'de var, biz iFrame API kullanıyoruz; üstelik
 * Direkt API kart numarasını bizim sunucumuzdan geçiriyor (PCI kapsamı).
 *
 * O yüzden abonelik kendiliğinden yenilenmiyor; bu iş bitişten üç gün önce
 * haber veriyor ve süresi dolanı kapatıyor. Engeller aşıldığında burası
 * `auto_renew = true` olan satırlar için tahsilata döner.
 *
 * Vercel Cron `Authorization: Bearer $CRON_SECRET` gönderir.
 */

type SubRow = {
  id: string;
  user_id: string;
  status: string | null;
  billing_period: string | null;
  current_period_start: string | null;
  current_period_end: string | null;
  renewal_reminder_sent_at: string | null;
  expired_notified_at: string | null;
  cancel_at_period_end: boolean | null;
  trial_until?: string | null;
  plans: { name: string | null; billing_period: string | null } | null;
};

export async function GET(request: Request) {
  if (!cronAuthorized(request)) return cronDenied(request, "cron-subscription-renewal");

  const service = createServiceClient();
  const now = new Date();
  // Bitişi üç günden uzaksa bu turda yapılacak bir şey yok.
  const horizon = new Date(
    now.getTime() + (RENEWAL_REMINDER_DAYS + 1) * 24 * 60 * 60 * 1000,
  );

  const { data, error } = await service
    .from("subscriptions")
    .select(
      `id, user_id, status, billing_period, current_period_start, current_period_end,
       renewal_reminder_sent_at, expired_notified_at, cancel_at_period_end, trial_until,
       plans(name, billing_period)`,
    )
    .eq("status", "active")
    .not("current_period_end", "is", null)
    .lte("current_period_end", horizon.toISOString())
    .limit(500);

  if (error) {
    return NextResponse.json({ error: "query_failed" }, { status: 500 });
  }

  const rows = (data ?? []) as unknown as SubRow[];
  // Mağaza denemesi (L-2): mağaza deneme bitince ücret alır; "ücretsize dönersin" denmez. Hatırlatmayı yaşam döngüsü işi
  // verir (`trial_end_24h`); ücretliye geçiş bildirimi dönemi uzatır. Okuma düşerse boş: eski davranış.
  const storeTrials = await loadStoreTrialMarks(service, rows);
  // M1 (17 Aralık 2026): mağazadan alınmış abonelik web'den yenilenmez. Ona "yenile" hatırlatması ve /pay e-postası
  // gitmez; dönemi mağaza olayları uzatır ya da kapatır. Bildirim gecikirse diye dönem sonundan sonra bir gün kapatılmaz.
  const storeManaged = await loadStoreManagedUsers(service, rows.map((row) => row.user_id));
  let storeSkipped = 0;
  const notices: { user_id: string; title: string; body: string }[] = [];
  // 8 Kasım 2026: plan bildirimleri e-postayla da gider (otomatik yenileme yok; bitişi kaçırmasın).
  const mails: PlanNoticeMail[] = [];
  const pushNotice = (sub: SubRow, kind: PlanNoticeMail["kind"], notice: { title: string; body: string }) => {
    notices.push({ user_id: sub.user_id, ...notice });
    mails.push({ userId: sub.user_id, subscriptionId: sub.id, kind, ...notice });
  };
  const reminded: string[] = [];
  const expired: string[] = [];
  // Deneme (kodla açılan Plus) e-postaları burada kalır: "ücretsize dönersin" der, yenileme önermez.
  const trialSubscriptions = new Set<string>();

  for (const sub of rows) {
    const planName = sub.plans?.name ?? "Aboneliğin";
    const period = (sub.billing_period ??
      sub.plans?.billing_period ??
      "monthly") as BillingPeriod;

    if (storeManaged.has(sub.user_id) && !storeTrials.has(sub.id)) {
      storeSkipped += 1;
      if (hasExpired(sub, now)) {
        const end = Date.parse(sub.current_period_end ?? "");
        if (now.getTime() - end >= STORE_RENEWAL_GRACE_MS) expired.push(sub.id);
      }
      continue;
    }

    const storeTrial = storeTrials.get(sub.id);
    if (storeTrial) {
      if (hasExpired(sub, now)) {
        // İptal edilmemiş deneme: mağaza ücretli döneme geçirebilir (bildirim birkaç dakika gecikebilir); bu sürede erişim
        // kesilmez ve "ücret alınmadı" denmez.
        const end = Date.parse(sub.current_period_end ?? "");
        if (!storeTrial.cancelled && now.getTime() - end < STORE_TRIAL_RENEWAL_GRACE_MS) continue;
        expired.push(sub.id);
        if (!sub.expired_notified_at) pushNotice(sub, "expired", storeTrialEndedNotice(storeTrial.cancelled));
      }
      continue;
    }

    // Kodla açılan Plus denemesi (kapalı beta): "yenile" değil, "ücretsize dönersin" denir.
    const trial = isTrialPeriod(sub);
    if (trial) trialSubscriptions.add(sub.id);

    if (hasExpired(sub, now)) {
      expired.push(sub.id);
      if (!sub.expired_notified_at && trial) {
        pushNotice(sub, "expired", trialNotice("expired"));
      } else if (!sub.expired_notified_at) {
        pushNotice(sub, "expired", {
          title: `${planName} aboneliğin sona erdi`,
          body: sub.cancel_at_period_end
            ? `${planName} aboneliğin bugün kapandı. İstediğin an geri dönebilirsin — çalışman ve defterin yerinde duruyor.`
            : `${planName} aboneliğin bugün sona erdi. Yenilersen kaldığın yerden devam edersin; çalışman ve defterin yerinde duruyor.`,
        });
      }
      continue;
    }

    if (needsRenewalReminder(sub, now)) {
      const left = daysUntil(sub.current_period_end, now) ?? 0;
      const whenText =
        left <= 0 ? "bugün" : left === 1 ? "yarın" : `${left} gün sonra`;
      reminded.push(sub.id);
      if (trial) {
        pushNotice(sub, "reminder", trialNotice("reminder", whenText));
        continue;
      }
      pushNotice(sub, "reminder", {
        title: `${planName} aboneliğin ${whenText} bitiyor`,
        body: `${periodLabel(period)} dönemin ${whenText} doluyor. Tek dokunuşla yenileyebilirsin; erken yenilersen kalan günlerin yanmaz, üstüne eklenir.`,
      });
    }
  }

  const stamp = now.toISOString();

  // Faz 6 (20 Kasım 2026): uygulama içi bildirim yeni depoda (hesap bildirimi: öğrencinin anahtarından bağımsız).
  if (notices.length) {
    await notifyInAppMany(
      service,
      notices.map((notice) => ({ userId: notice.user_id, kind: "plan_notice" as const, title: notice.title, body: notice.body, actionUrl: "/pay" })),
    );
  }

  if (reminded.length) {
    await service
      .from("subscriptions")
      .update({ renewal_reminder_sent_at: stamp, updated_at: stamp })
      .in("id", reminded);
  }

  if (expired.length) {
    await service
      .from("subscriptions")
      .update({
        status: "inactive",
        expired_notified_at: stamp,
        updated_at: stamp,
      })
      .in("id", expired);
  }

  // Bildirim yazıldıktan sonra e-posta; düşen gönderim turu durdurmaz (bildirim uygulamada duruyor).
  let planMails = { sent: 0, failed: 0, skipped: 0 };
  try {
    // Faz 6: "3 gün kala" e-postası yaşam döngüsü motoruna taşındı (18:30, 3 gün ve 24 saat kala, gönderim kilidiyle;
    // lib/notifications/jobs). Burada bitiş günü ve deneme e-postaları kalır.
    planMails = await sendPlanNoticeMails(
      service,
      mails.filter((mail) => mail.kind === "expired" || trialSubscriptions.has(mail.subscriptionId)),
      now,
    );
  } catch {
    logOpsEvent("subscription_sync_failed", { stage: "plan_notice_mail", count: mails.length });
  }

  /*
    Veri silme kuyruğu da bu günlük işte akar.

    Vercel Hobby planı en fazla İKİ cron'a ve her birinde günde bir çalışmaya
    izin veriyor. 23 Eylül 2026'da üçüncü, saatlik bir `data-deletion` cron'u
    eklendi ve o andan itibaren HER production deploy sessizce reddedildi
    (GitHub statüsü "Deployment failed", Vercel'de kayıt yok). Kuyruk yedek
    bir tarayıcıdır — self-serve silme zaten anında purge deniyor — o yüzden
    günde bir tur yeterli. `/api/cron/data-deletion` elle tetikleme için duruyor.
  */
  let deletion: { processed: number; documents: number; finalized: number } | null = null;
  try {
    const documents = await processPendingDocumentDeletions(service);
    const processed = await processPendingDeletionRequests(service);
    const finalized = await finalizeCompletedDeletions(service);
    deletion = { processed, documents, finalized };
  } catch {
    logOpsEvent("subscription_sync_failed", { stage: "deletion_queue" });
  }

  let expiredUploads = 0;
  try {
    expiredUploads = await cleanupExpiredUploads(service);
  } catch {
    logOpsEvent("document_upload_failed", { stage: "expired_cleanup" });
  }

  // İlk dersin önden yazımı (10 Aralık 2026, T-2): 14 gün açılmayan hazır ders silinir (model maliyeti bizdeydi).
  const firstLessonPrefetchCleaned = await cleanupFirstLessonPrefetch(service).catch(() => 0);

  let staleReservations = 0;
  try {
    // Vercel 300 sn hard-kill sonrası pending kalan tek-istek rezervasyonlar.
    // force: kullanıcı cooldown'ı yok; DOCUMENT_PAGE_PROCESS allowlist dışı.
    staleReservations = await refundStalePendingReservations(service, {
      olderThanMs: 10 * 60_000,
      limit: 80,
      force: true,
    });
    staleReservations += await refundAbandonedDocumentReservations(service, {
      olderThanMs: 24 * 60 * 60_000,
      limit: 40,
    });
  } catch {
    logOpsEvent("credit_transaction_failed", { stage: "stale_reservations" });
  }

  /*
    Günlük özet e-postası da bu turun sonunda gider (plan 4.8): yeni kayıt, ödeme,
    üretim hatası, takılı üretim — kurucuya, operasyon adresine. Hobby'de üçüncü
    cron açılamadığı için ayrı iş değil; iade ve temizlik bittikten sonra sayılır
    ki özet o sabahki gerçek durumu anlatsın. Aynı gün ikinci kez gitmez.
  */
  let digest: { ok: boolean; reason?: string } = { ok: false, reason: "not_run" };
  try {
    const result = await sendDailyDigest(service, { now });
    digest = result.ok ? { ok: true } : { ok: false, reason: result.reason };
  } catch {
    logOpsEvent("subscription_sync_failed", { stage: "daily_digest" });
  }

  /*
    Günlük ders kalitesi örneği (23 Ekim 2026, ürün sahibinin kararı): önceki 24 saatin derslerinden üçü bağımsız
    bir yargıca puanlatılır (günde birkaç sent). Hobby'de yeni cron açılamadığı için bu turun içinde; özet
    e-postası gittikten sonra, ki yargıç gecikirse özet etkilenmesin.
  */
  let quality: { sampled: number; skipped: string | null } = { sampled: 0, skipped: "not_run" };
  try {
    quality = await sampleLessonQuality(service, { now, count: 3 });
  } catch {
    logOpsEvent("subscription_sync_failed", { stage: "lesson_quality_sample" });
  }

  let generationJobs = 0;
  try {
    generationJobs = await pumpDueGenerationJobs(service);
  } catch {
    logOpsEvent("subscription_sync_failed", { stage: "generation_jobs" });
  }

  let abandonedBuilds = 0;
  try {
    abandonedBuilds = await sweepAbandonedMockBuilds(service);
  } catch {
    logOpsEvent("subscription_sync_failed", { stage: "abandoned_mock_builds" });
  }

  /*
    Soğuk bellek (5 Kasım 2026, lansman zırhı): sınavı 45+ gün önce geçmiş ve 30 gündür açılmamış hazırlıkların
    belgelerinin yalnız gömme satırları silinir (sayfa, parça, ders kalır); öğrenci hazırlığı açınca yeniden
    indekslenir. Hobby'de yeni cron açılamaz; bu turun sonunda, en çok 60 sn ve 20 belge.
  */
  let vectorLifecycle: EvictionReport | null = null;
  try {
    vectorLifecycle = await evictColdEmbeddings(service, { now, limit: 20, budgetMs: 60_000 });
  } catch {
    logOpsEvent("subscription_sync_failed", { stage: "vector_eviction" });
  }

  /*
    Kurucu vergi hatırlatması (Faz 13, 26 Kasım 2026): son güne 5 gün ve 1 gün kala alarm adresine e-posta (her son gün ve
    eşik bir kez) ve 30 günden eski sağlık kayıtlarının temizliği. Ayrı cron açılmaz; günlük turun sonunda. Aynı iş elle
    ya da dış izlemeden `/api/cron/founder-tax-reminders` (CRON_SECRET) ile de çalışır; kilit tekrarı önler.
  */
  let founderTax: TaxRunSummary | null = null;
  try {
    founderTax = await runFounderTaxReminders(service, now);
  } catch {
    logOpsEvent("subscription_sync_failed", { stage: "founder_tax_reminders" });
  }

  // Apple ile giriş (G-3, 10 Aralık 2026): bekleyen belirteç iptalinin ikinci denemesi ve gizli anahtar hatırlatması.
  let apple: AppleDailySummary | null = null;
  try {
    apple = await runAppleDailyTasks(service, now);
  } catch {
    logOpsEvent("subscription_sync_failed", { stage: "apple_daily" });
  }

  // 17 Aralık 2026: güvenlik işareti kayıtları 24 saat, hesapla bağı kalmamış cihaz özetleri 2 yıl (bayraktan bağımsız).
  const sensitive = await sweepSensitiveRecords(service, now).catch(() => null);
  // G7 (17 Aralık 2026): saklama süresi dolan kayıtlar (bayrak `privacy_v2` açıkken).
  let retention: RetentionSummary | null = null;
  try {
    retention = await runRetentionSweep(service, now);
  } catch {
    logOpsEvent("subscription_sync_failed", { stage: "retention" });
  }
  // Tek hazırlık puanı (Hazırlık Motoru Aşama 6, gölge mod): son 24 saatte yazılan ünite puanlarının ekrandaki eski
  // ölçüyle farkı günlüğe (`prep_topic_state_shadow_report`). Yalnız okur; tablo yoksa susar.
  const topicStateShadow = await reportTopicStateShadow(service, now).catch(() => null);
  // Sıradaki adım kararı (Aşama 7, gölge mod): kural dağılımı ve bugünkü yolla uyuşma (`prep_decisions_shadow_report`).
  const decisionShadow = await reportDecisionShadow(service, now).catch(() => null);

  return NextResponse.json({
    scanned: rows.length,
    reminded: reminded.length,
    expired: expired.length,
    storeSkipped,
    notified: notices.length,
    planMails,
    deletion,
    expiredUploads,
    retention,
    sensitive,
    firstLessonPrefetchCleaned,
    staleReservations,
    quality,
    digest,
    generationJobs,
    abandonedBuilds,
    vectorLifecycle,
    founderTax,
    apple,
    topicStateShadow,
    decisionShadow,
  });
}
