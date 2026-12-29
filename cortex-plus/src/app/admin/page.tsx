import { DailyOverview } from "@/components/admin/daily-overview";
import { readDailyBalance, readDailyEvents } from "@/lib/admin/daily-operations";
import { loadLatestSnapshot } from "@/lib/founder-cockpit/health-run";
import { istanbulDay } from "@/lib/istanbul-day";
import Link from "next/link";
import { AlertTriangle, ArrowRight, CheckCircle2 } from "lucide-react";
import { AdminShell } from "@/components/admin/admin-shell";
import { QuestionVoidReview } from "@/components/admin/question-void-review";
import { CockpitQuarantine } from "@/components/admin/cockpit-quarantine";
import { CockpitSuperseded } from "@/components/admin/cockpit-superseded";
import { FreePreviewToggle } from "@/components/admin/free-preview-toggle";
import { FxRateForm } from "@/components/admin/fx-rate-form";
import { GrowthFunnelCard } from "@/components/admin/growth-funnel-card";
import { SpendCapForm } from "@/components/admin/spend-cap-form";
import { VoiceTutorCard } from "@/components/admin/voice-tutor-card";
import { StoreTrialCard } from "@/components/admin/store-trial-card";
import { AdminBadge, AdminCard, AdminEmpty, AdminTableFrame } from "@/components/admin/admin-ui";
import { requireAdminPage } from "@/lib/auth/admin-guard";
import { createServiceClient } from "@/lib/supabase/server";
import { countPendingApplications } from "@/lib/admin/pending";
import { loadCockpit } from "@/lib/admin/cockpit";
import { loadGrowthFunnel } from "@/lib/admin/funnel";
import { loadVoiceCockpit } from "@/lib/admin/voice-cockpit";
import { loadStoreTrialCockpit } from "@/lib/admin/store-trial-cockpit";
import { completeSpendUsd, formatUsd } from "@/lib/admin/finance-math";
import { WINDOW_KEYS, WINDOW_LABEL, type WindowCounts } from "@/lib/admin/cockpit-math";
import { formatDate, formatNumber, formatTry } from "@/lib/format";
import { reportReasonLabel, type ReportReason } from "@/lib/learning/question-report/copy";
import { statusLabel as rawStatusLabel } from "@/lib/admin/status-labels";

export const metadata = { title: "Yönetim · Ana Kokpit" };
/** "Reddet ve yeniden ürettir" bir model çağrısı yapar (~20 sn); Hobby planının tavanı. */
export const maxDuration = 60;

function CountRow({ label, counts, format = formatNumber }: { label: string; counts: WindowCounts | undefined; format?: (value: number) => string }) {
  return (
    <tr>
      <td>{label}</td>
      {WINDOW_KEYS.map((key) => (
        <td key={key} className="adm-num">
          {counts ? format(counts[key]) : "—"}
        </td>
      ))}
    </tr>
  );
}

export default async function AdminPage() {
  const { user, role } = await requireAdminPage();
  const isFounder = role === "founder";
  const service = createServiceClient();

  const now = new Date();
  const [cockpit, funnel, voice, storeTrial, pending, recentPayments, preview, events, snapshot] = await Promise.all([
    loadCockpit(service),
    loadGrowthFunnel(service),
    loadVoiceCockpit(service),
    loadStoreTrialCockpit(service),
    countPendingApplications(service),
    service
      .from("payments")
      .select("id, amount_try, status, created_at, profiles!payments_user_id_fkey(full_name)")
      .order("created_at", { ascending: false })
      .limit(5),
    service.from("admin_free_preview").select("user_id").eq("user_id", user.id).maybeSingle(),
    readDailyEvents(service, now),
    isFounder ? loadLatestSnapshot(service).catch(() => null) : null,
  ]);

  const { growth, conversions, economics, reports, quarantine, superseded, breaker, failed } = cockpit;
  const { collection, spendToday, spendMonth } = economics;
  const balance = isFounder ? await readDailyBalance(service, now, collection?.netKurus.today ?? null) : null;
  const todayUsd = completeSpendUsd(spendToday);
  const monthUsd = completeSpendUsd(spendMonth);

  const stats = [
    { label: "Bugün yeni kayıt", value: failed.includes("kayıtlar") ? "—" : formatNumber(growth.signups.today), hint: `Toplam ${formatNumber(growth.totalUsers)} kullanıcı · son 7 günde ${formatNumber(growth.signups.week)}` },
    { label: "Bugün aktif öğrenci", value: failed.includes("aktif öğrenci") ? "—" : formatNumber(growth.activeStudents.today), hint: `Son 30 günde ${formatNumber(growth.activeStudents.month)} farklı öğrenci etkinlik açtı` },
    {
      label: "Son 30 gün net tahsilat",
      value: collection ? formatTry(collection.netKurus.month) : "—",
      hint: collection ? `Bugün ${formatTry(collection.netKurus.today)} · iadeler düşüldü` : "Tahsilat veya iade verisi eksik",
    },
    {
      label: "Bugün OpenAI gideri",
      value: todayUsd == null ? "—" : formatUsd(todayUsd),
      hint: monthUsd == null ? "Son 30 günün gider verisi eksik" : `Son 30 gün ${formatUsd(monthUsd)} · ${formatNumber(spendMonth?.calls ?? 0)} çağrı`,
    },
  ];

  const statusTone = { paid: "ok", pending: "warn", failed: "bad", refunded: "mute" } as const;
  const statusLabel = { paid: "Ödendi", pending: "Bekliyor", failed: "Başarısız", refunded: "İade edildi" } as const;
  const pendingReports = reports.filter((row) => row.verdict === "pending").length;

  return (
    <AdminShell href="/admin" pendingApplications={pending}>
      <DailyOverview events={events} snapshot={snapshot} balance={balance} day={istanbulDay(now)} calls={spendToday?.calls ?? null} />
      <div className="adm-stats">
        {stats.map((stat) => (
          <div key={stat.label} className="adm-stat">
            <span className="adm-stat-label">{stat.label}</span>
            <span className="adm-stat-value">{stat.value}</span>
            <span className="adm-stat-hint">{stat.hint}</span>
          </div>
        ))}
      </div>

      {failed.length ? (
        <div className="adm-note adm-note--warn">
          <AlertTriangle className="h-4 w-4" aria-hidden />
          <div>Şu kaynaklar okunamadı, kutuları eksik olabilir: {failed.join(", ")}.</div>
        </div>
      ) : null}

      <AdminCard title="Büyüme ve dönüşüm" desc="Dönüşümde yalnızca Ödendi durumundaki işlemler sayılır. Net tahsilatta iadeler kaydedildikleri gün düşülür. Günler Türkiye saatine göredir." bodyless>
        <AdminTableFrame columns={["Ölçü", ...WINDOW_KEYS.map((key) => WINDOW_LABEL[key])]}>
          <CountRow label="Yeni kayıt" counts={growth.signups} />
          <CountRow label="Aktif öğrenci (etkinlik açan)" counts={growth.activeStudents} />
          <CountRow label="Başarılı ödeme" counts={conversions?.paid} />
          <CountRow label="İlk kez ödeyen (ücretsiz → ücretli)" counts={failed.includes("önceki ödemeler") ? undefined : conversions?.firstTime} />
          {conversions?.byPlan.map((plan) => (
            <CountRow key={plan.slug} label={`· ${plan.label}`} counts={plan.counts} />
          ))}
          <CountRow label="Veli ödemesi (velime ödeme bağlantısı ya da veli hesabı)" counts={failed.includes("veli ödemesi kaydı") ? undefined : conversions?.parentLink} />
          <CountRow label="Net tahsilat" counts={collection?.netKurus} format={formatTry} />
        </AdminTableFrame>
      </AdminCard>

      <GrowthFunnelCard funnel={funnel} />

      <VoiceTutorCard voice={voice} isFounder={isFounder} />

      <StoreTrialCard trial={storeTrial} />

      <AdminCard
        title="Tahsilat ve OpenAI gideri"
        desc="Net tahsilat, alınan ödemelerden iadeler düşülerek hesaplanır. OpenAI gideri kullanım kayıtlarına göre tahmin edilir."
        actions={isFounder ? <FxRateForm current={economics.usdTry.rate} isDefault={economics.usdTry.source === "default"} /> : undefined}
        bodyless
      >
        <div className="space-y-2 px-5 py-3 text-xs text-[var(--adm-muted)]">
          <Link href="/admin/maliyetler" className="adm-btn">
            Tahsilat, iade ve gider dökümü
            <ArrowRight className="h-3.5 w-3.5" aria-hidden />
          </Link>
          {economics.usdTry.source === "default" ? (
            <p>Güncel kur girilmedi. Dolar giderleri için 1 USD = {economics.usdTry.rate} TL kullanılıyor.</p>
          ) : null}
          {spendMonth?.unpricedCalls || spendToday?.unpricedCalls ? (
            <p>Fiyatı bilinmeyen çağrıların bulunduğu dönemlerin toplam OpenAI gideri gösterilmiyor.</p>
          ) : null}
        </div>
        <div className="border-t border-[var(--adm-line)] px-5 py-4 space-y-3">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="font-medium">Günlük harcama sigortası</span>
            {breaker ? (
              <AdminBadge tone={!breaker.enabled ? "mute" : breaker.tripped ? "bad" : "ok"}>
                {!breaker.enabled ? "Kapalı (yerel)" : breaker.tripped ? "Devreye girdi · ücretsiz üretim durdu" : "Açık"}
              </AdminBadge>
            ) : (
              <AdminBadge tone="mute">okunamadı</AdminBadge>
            )}
            {breaker ? (
              <span className="text-xs text-[var(--adm-muted)]">
                Bugün {breaker.spentUsd == null || spendToday?.unpricedCalls ? "—" : formatUsd(breaker.spentUsd)} / tavan {formatUsd(breaker.cap.capUsd)} · tavan aşılınca ücretsiz hesapların model çağrısı durur, hazır müfredat ve Plus sürer
              </span>
            ) : null}
          </div>
          {isFounder ? (
            <SpendCapForm current={breaker?.cap.capUsd ?? 25} source={breaker?.cap.source ?? "default"} />
          ) : (
            <p className="text-xs text-[var(--adm-muted)]">Kur ve harcama tavanını yalnız kurucu değiştirir.</p>
          )}
        </div>
      </AdminCard>

      <AdminCard
        id="karantina"
        title="Canlı kalite · Karantina kuyruğu"
        desc="Saatlik denetim; doğru oranı düşük, çok bildirilen ya da güçlü öğrencilerin aynı yanlışı seçtiği havuz sorusunu karantinaya alır. Burada okur, karar verirsin."
      >
        <CockpitQuarantine rows={quarantine} />
      </AdminCard>

      <AdminCard
        title="Eski sürüm soruları"
        desc="Ünite yeniden yazılınca (kayıt defteri değişti ya da ders yeniden kuyruğa alındı) eski içeriğin soruları kenarda bekler (Yenilenecek); öğrenciye sunulmaz. Yeni sürüm doğrulandıysa tek tıkla arşivlenir; satır silinmez."
      >
        <CockpitSuperseded rows={superseded} />
      </AdminCard>

      <AdminCard
        title="🚩 Soruda hata bildirimleri"
        desc={`Görünen ${reports.length} bildirimden ${pendingReports} tanesi inceleme bekliyor. Belirsiz sorular uzman incelemesine ayrılır. Karar verilene kadar puan değişmez.`}
        bodyless
      >
        {reports.length ? (
          <AdminTableFrame columns={["Tarih", "Kaynak", "Sebep", "Karar", "Soru"]}>
            {reports.map((row) => (
              <tr key={row.id}>
                <td className="adm-num">{formatDate(row.createdAt)}</td>
                <td>{row.source === "mock" ? "Yazılı deneme" : row.source === "demo" ? "Tanıtım turu" : "Yol testi"}</td>
                <td>
                  {reportReasonLabel(row.reason as ReportReason)}
                  {!row.independentReview && row.note ? <span className="block text-xs text-[var(--adm-muted)]">{row.note}</span> : null}
                </td>
                <td>
                  <AdminBadge tone={row.verdict === "valid" ? "warn" : row.verdict === "invalid" ? "ok" : row.verdict === "error" ? "bad" : "mute"}>{row.independentReview ? "Bağımsız inceleme" : row.verdictLabel}</AdminBadge>
                  {!row.independentReview && row.explanation ? <span className="block text-xs text-[var(--adm-muted)]">{row.explanation}</span> : null}
                </td>
                <td className="max-w-md">
                  {row.question ? (
                    <details>
                      <summary className="cursor-pointer text-xs">{row.question.text.slice(0, 90)}{row.question.text.length > 90 ? "…" : ""}</summary>
                      <p className="mt-1 whitespace-pre-line text-xs">{row.question.text}</p>
                      <ul className="mt-1 space-y-0.5 text-xs">
                        {row.question.options.map((option, index) => (
                          <li key={`${row.id}-${index}`} className={row.question?.correct.includes(option) ? "font-semibold text-[var(--adm-ok)]" : ""}>
                            {option}
                            {row.question?.correct.includes(option) ? " ✓" : ""}
                          </li>
                        ))}
                      </ul>
                      {row.independentReview && <QuestionVoidReview reportId={row.id} />}
                    </details>
                  ) : (
                    <span className="text-xs text-[var(--adm-muted)]">Soru metni kayıtta yok</span>
                  )}
                </td>
              </tr>
            ))}
          </AdminTableFrame>
        ) : (
          <AdminEmpty title="Henüz bildirim yok">Öğrenci &quot;🚩 Soruda hata bildir&quot; dediğinde burada görünür.</AdminEmpty>
        )}
      </AdminCard>

      <AdminCard
        title="Ücretsiz gibi gör"
        desc="Kendi hesabında ücretsiz öğrencinin sınırlarını dene."
        actions={<FreePreviewToggle on={Boolean(preview.data)} className="adm-btn adm-btn--primary" />}
      >
        <p className="text-sm text-[var(--adm-muted)]">
          Açıkken yalnız ilk hazırlığın ilk dersi açık (Stüdyo üretimleri ve &quot;Farklı anlat&quot; Plus kapısına gider), günde 3 mesaj ve ayda 7 fotoğraf, 1 sınav hazırlığı ve toplam 25 sayfa belge geçerli; yükseltme
          kapıları ücretsiz hesaptaki gibi çıkar. Kredin düşmez, eski belge ve hazırlıkların sayılmaz. Kapatmak için öğrenci ekranlarının üstündeki şeridi kullan.
        </p>
      </AdminCard>

      {pending > 0 ? (
        <AdminCard
          title="Seni bekleyen iş var"
          desc={`${pending} öğretmen başvurusu cevap bekliyor.`}
          actions={
            <Link href="/admin/ogretmen-basvurulari" className="adm-btn adm-btn--primary">
              Başvurulara git
              <ArrowRight className="h-3.5 w-3.5" aria-hidden />
            </Link>
          }
        >
          <p className="text-sm text-[var(--adm-muted)]">Başvuran kişi onay gelene kadar öğretmen özelliklerini kullanamıyor.</p>
        </AdminCard>
      ) : (
        <div className="adm-note adm-note--info">
          <CheckCircle2 className="h-4 w-4" aria-hidden />
          <div>Bekleyen başvuru yok. Başvuru geldiğinde burada ve soldaki menüde görünür.</div>
        </div>
      )}

      <AdminCard
        title="Son ödemeler"
        desc="En yeni beş işlem."
        bodyless
        actions={
          <Link href="/admin/odemeler" className="adm-btn">
            Hepsini gör
          </Link>
        }
      >
        {recentPayments.data?.length ? (
          <AdminTableFrame columns={["Kişi", "Tutar", "Durum", "Tarih"]}>
            {recentPayments.data.map((payment) => {
              const person = payment.profiles as { full_name?: string } | null;
              const status = payment.status as keyof typeof statusLabel;
              return (
                <tr key={payment.id}>
                  <td>{person?.full_name || "İsimsiz kullanıcı"}</td>
                  <td className="adm-num">{formatTry(payment.amount_try ?? 0)}</td>
                  <td>
                    <AdminBadge tone={statusTone[status] ?? "mute"}>{statusLabel[status] ?? rawStatusLabel(status)}</AdminBadge>
                  </td>
                  <td className="adm-num">{formatDate(payment.created_at)}</td>
                </tr>
              );
            })}
          </AdminTableFrame>
        ) : (
          <AdminEmpty title="Henüz ödeme yok">İlk satış gerçekleştiğinde işlemler burada listelenir.</AdminEmpty>
        )}
      </AdminCard>

      <AdminCard
        title="Ders üretim hataları"
        desc="Kaynak, kalite kapısı ve sağlayıcı düşüşleri."
        actions={
          <Link href="/admin/ders-hatalari" className="adm-btn">
            Hatalara bak
            <ArrowRight className="h-3.5 w-3.5" aria-hidden />
          </Link>
        }
      >
        <p className="text-sm text-[var(--adm-muted)]">Her başarısız ders üretimi sebep kodu ve kaynak çözücü iziyle kayda geçer. Zamanlar Türkiye saatiyle.</p>
      </AdminCard>
    </AdminShell>
  );
}
