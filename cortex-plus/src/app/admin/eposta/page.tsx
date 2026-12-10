import { AdminShell } from "@/components/admin/admin-shell";
import { AdminBadge, AdminCard, AdminEmpty, AdminNote, AdminTableFrame } from "@/components/admin/admin-ui";
import { CampaignRowControls, EmailComposer } from "@/components/admin/email-composer";
import { ReferralCapForm } from "@/components/admin/referral-cap-form";
import { isFeatureEnabled, MARKETING_EMAIL_FLAG } from "@/lib/admin/feature-flags";
import { requireFounderPage } from "@/lib/auth/admin-guard";
import { listCampaigns, type CampaignRow } from "@/lib/email/campaign";
import { resendConfigured } from "@/lib/email/mailer";
import { describeResendStatus, readResendStatus } from "@/lib/email/resend-status";
import { ResendProbeButton, SmtpProbeButton } from "@/components/admin/resend-status-card";
import { LifecycleMailsCard } from "@/components/admin/lifecycle-mails-card";
import { LIFECYCLE_MAILS } from "@/lib/email/lifecycle-templates";
import { formatDate, formatNumber } from "@/lib/format";
import { createServiceClient } from "@/lib/supabase/server";
import { REWARD_CREDITS } from "@/lib/credits/config";

export const metadata = { title: "Yönetim · E-posta ve Davet" };
export const dynamic = "force-dynamic";
// Gönderim turları sunucu eylemleriyle yürür (her tur ~45 sn); işlev süresi bunu karşılamalı.
export const maxDuration = 120;

const KIND_LABEL: Record<CampaignRow["kind"], string> = {
  single: "Tek kişi",
  service: "Hizmet duyurusu",
  marketing: "Kampanya",
};

type ReferralStats = { invited: number; gifted: number; gifts_today: number; daily_cap: number; enabled: boolean };
type Inviter = { inviter_id: string; full_name: string | null; invited: number; gifted: number };

/** "✉️ E-posta ve Davet" (yalnız kurucu): tek kişiye ya da toplu e-posta, son gönderimler, davet programının durumu. */
export default async function AdminEpostaPage() {
  await requireFounderPage();
  const service = createServiceClient();

  const [campaigns, campaignsOpen, serviceCount, marketingCount, optIns, referral, inviters] = await Promise.all([
    listCampaigns(service, 15),
    isFeatureEnabled(service, MARKETING_EMAIL_FLAG).catch(() => false),
    service.rpc("email_audience_count", { p_kind: "service", p_plan: "all", p_signup_days: null, p_exam_days: null }),
    service.rpc("email_audience_count", { p_kind: "marketing", p_plan: "all", p_signup_days: null, p_exam_days: null }),
    service.from("email_preferences").select("user_id", { count: "exact", head: true }).eq("marketing", true),
    service.rpc("referral_admin_stats"),
    service.rpc("referral_top_inviters", { p_limit: 5 }),
  ]);

  // Otomatik e-postaların gönderim sayıları (Faz 6: gönderim kaydı `email_dispatch_log`; tablo yoksa eski "once:" olayları).
  // Ödeme e-postası paket türüne göre ayrılmaz: dört ödeme satırı ortak sayıyı göstermez (null).
  // Göç eski "bir kez" kayıtlarını kendi adlarıyla kopyaladı (welcome, purchase); sayıya onlar da girer.
  const LEGACY_TEMPLATE_KEYS: Record<string, string[]> = { welcome_onboarding: ["welcome"], payment_confirmed: ["purchase"] };
  const templateKeys = [...new Set(LIFECYCLE_MAILS.map((mail) => mail.templateKey as string))];
  const logged = await Promise.all(
    templateKeys.map(async (key) => {
      const { count, error } = await service
        .from("email_dispatch_log")
        .select("id", { count: "exact", head: true })
        .in("template_key", [key, ...(LEGACY_TEMPLATE_KEYS[key] ?? [])]);
      return [key, error ? null : (count ?? 0)] as const;
    }),
  );
  const sentByKey = new Map<string, number | null>(logged);
  if (logged.every(([, value]) => value === null)) {
    const legacy = async (pattern: string, like = false) => {
      const query = service.from("email_events").select("id", { count: "exact", head: true }).eq("status", "sent");
      const { count } = await (like ? query.like("template_key", pattern) : query.eq("template_key", pattern));
      return count ?? 0;
    };
    sentByKey.set("welcome_onboarding", await legacy("once:welcome"));
    sentByKey.set("payment_confirmed", await legacy("once:purchase:%", true));
    sentByKey.set("trial", await legacy("once:trial"));
  }
  const purchaseSent = sentByKey.get("payment_confirmed") ?? 0;
  const lifecycleRows = LIFECYCLE_MAILS.map((mail) => ({
    id: mail.id as string,
    name: mail.name as string,
    when: mail.when as string,
    sent: mail.templateKey === "payment_confirmed" ? null : (sentByKey.get(mail.templateKey) ?? null),
  }));
  const resendReady = resendConfigured();
  const resendStatus = describeResendStatus(await readResendStatus());
  const stats = ((Array.isArray(referral.data) ? referral.data[0] : referral.data) ?? null) as ReferralStats | null;
  const top = (inviters.data ?? []) as Inviter[];

  return (
    <AdminShell href="/admin/eposta">
      <AdminNote tone="info">
        Burada yazdığın mesaj şablona konur, öğrencinin adı ve sınavına kalan günle kişiselleşir ve Resend ile gönderilir.
        <strong> Hizmet duyurusu</strong> hesabı doğrulanmış herkese gider ve yalnız hesapla ilgili bilgi içindir;
        <strong> kampanya</strong> yalnız duyuru e-postası almayı kabul edenlere gider. Her gönderim İşlem Kayıtları&apos;na yazılır.
      </AdminNote>

      <AdminCard title="Durum" desc="Gönderimden önce bakılacak dört şey.">
        <div className="flex flex-wrap gap-2">
          <AdminBadge tone={resendReady ? "ok" : "bad"}>{resendReady ? "E-posta altyapısı hazır" : "E-posta altyapısı yapılandırılmamış"}</AdminBadge>
          <AdminBadge tone={campaignsOpen ? "ok" : "warn"}>{campaignsOpen ? "Kampanya e-postası açık" : "Kampanya e-postası kapalı"}</AdminBadge>
          <AdminBadge tone="mute">Hizmet duyurusu alabilecek: {formatNumber(Number(serviceCount.data ?? 0))}</AdminBadge>
          <AdminBadge tone="mute">
            Kampanya izni verenler: {formatNumber(optIns.count ?? 0)} (doğrulanmış: {formatNumber(Number(marketingCount.data ?? 0))})
          </AdminBadge>
        </div>
        <p className="mt-3 text-sm text-[var(--adm-muted)]">
          Ücretsiz Resend planında günde 100, ayda 3.000 e-posta gönderilebilir; kota dolarsa gönderim durur ve kimse kaybolmaz, ertesi gün «Devam et» ile sürer.
          Öğrenci sayısı arttıkça Resend planını yükselt (Resend → Ayarlar → Faturalama).
        </p>
      </AdminCard>

      <AdminCard
        title="Gönderim yolu"
        desc="Bütün e-postalar (kayıt doğrulaması, şifre sıfırlama, hatırlatma, toplu mesaj) Resend üzerinden gider. Resend düşerse yalnız yedek SMTP devreye girer ve sebebi işlev günlüğüne yazılır."
      >
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <AdminBadge tone={resendStatus.tone}>{resendStatus.title}</AdminBadge>
        </div>
        <p className="mb-3 text-sm text-[var(--adm-muted)]">{resendStatus.action}</p>
        <div className="flex flex-wrap items-start gap-4">
          <ResendProbeButton />
          <SmtpProbeButton />
        </div>
      </AdminCard>

      <AdminCard
        title="Otomatik e-postalar"
        desc="Öğrenciye kendiliğinden giden karşılama e-postaları. Hepsi Resend'den, hesapla ilgili bilgilendirme olarak gider ve her biri bir kez gönderilir. Önizle ya da kendi adresine gönder."
      >
        <LifecycleMailsCard rows={lifecycleRows} purchaseSent={purchaseSent} />
      </AdminCard>

      <AdminCard title="Mesaj yaz" desc="Önce «Kendime deneme gönder» ile nasıl göründüğüne bak.">
        <EmailComposer campaignsOpen={campaignsOpen} resendReady={resendReady} />
      </AdminCard>

      <AdminCard title="Son gönderimler" desc="Yarıda kalan gönderim buradan sürdürülür." bodyless>
        {campaigns.length ? (
          <AdminTableFrame columns={["Tarih", "Tür", "Konu", "Gönderildi", "Atlanan / başarısız", "Durum"]} stack>
            {campaigns.map((row) => (
              <tr key={row.id}>
                <td data-label="Tarih">{formatDate(row.created_at)}</td>
                <td data-label="Tür">{KIND_LABEL[row.kind]}</td>
                <td data-label="Konu">{row.subject}</td>
                <td data-label="Gönderildi">
                  {formatNumber(row.sent)} / {formatNumber(row.total)}
                </td>
                <td data-label="Atlanan / başarısız">
                  {formatNumber(row.skipped)} / {formatNumber(row.failed)}
                </td>
                <td data-label="Durum">
                  <CampaignRowControls
                    campaignId={row.id}
                    initial={{
                      id: row.id,
                      status: row.status,
                      total: row.total,
                      sent: row.sent,
                      failed: row.failed,
                      skipped: row.skipped,
                      remaining: Math.max(0, row.total - row.sent - row.failed - row.skipped),
                      stopReason: row.stop_reason,
                    }}
                  />
                </td>
              </tr>
            ))}
          </AdminTableFrame>
        ) : (
          <AdminEmpty title="Henüz gönderim yok">İlk mesajını yukarıdan yazabilirsin.</AdminEmpty>
        )}
      </AdminCard>

      <AdminCard
        title="Davet programı"
        desc={`Arkadaşını davet eden ve davetli ilk çalışmasını yapınca iki tarafa ${REWARD_CREDITS.referral} Ek Kredi yazılır; davet eden en çok 3 hediye alır.`}
      >
        {stats ? (
          <div className="grid gap-4">
            <div className="flex flex-wrap gap-2">
              <AdminBadge tone={stats.enabled ? "ok" : "bad"}>{stats.enabled ? "Hediye açık" : "Hediye kapalı"}</AdminBadge>
              <AdminBadge tone="mute">Davetle gelen: {formatNumber(Number(stats.invited))}</AdminBadge>
              <AdminBadge tone="mute">Hediyesi yazılan: {formatNumber(Number(stats.gifted))}</AdminBadge>
              <AdminBadge tone={stats.gifts_today >= stats.daily_cap ? "warn" : "mute"}>
                Bugün: {formatNumber(Number(stats.gifts_today))} / {formatNumber(Number(stats.daily_cap))}
              </AdminBadge>
            </div>
            <p className="text-sm text-[var(--adm-muted)]">
              Günlük tavan, sahte hesap sürüsünün en kötü günlük bedelini sınırlar. Tavan dolunca ya da hediye kapatılınca yeni hediye yazılmaz;
              davetli sonraki çalışmasında yeniden denenir, kimse hakkını kaybetmez. Anahtarı Özellik Anahtarları sayfasından kapatıp açabilirsin;
              tavanı aşağıdan değiştir.
            </p>
            <ReferralCapForm current={Number(stats.daily_cap)} />
            {top.length ? (
              <AdminTableFrame columns={["Davet eden", "Davetle gelen", "Hediyesi yazılan"]} stack>
                {top.map((row) => (
                  <tr key={row.inviter_id}>
                    <td data-label="Davet eden">{row.full_name ?? "İsimsiz"}</td>
                    <td data-label="Davetle gelen">{formatNumber(Number(row.invited))}</td>
                    <td data-label="Hediyesi yazılan">{formatNumber(Number(row.gifted))}</td>
                  </tr>
                ))}
              </AdminTableFrame>
            ) : (
              <p className="text-sm text-[var(--adm-muted)]">Henüz davetle gelen yok.</p>
            )}
          </div>
        ) : (
          <AdminEmpty title="Davet özeti okunamadı">Veritabanı değişikliği henüz uygulanmamış olabilir.</AdminEmpty>
        )}
      </AdminCard>
    </AdminShell>
  );
}
