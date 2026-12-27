import { notFound } from "next/navigation";
import { e2eFixturesEnabled } from "@/lib/e2e-fixture";
import { PageShell } from "@/components/parity/page-shell";
import { MarketingPage } from "@/components/layout/marketing-page";
import { EmailPreferencesCard } from "@/components/profile/email-preferences-card";
import { EmailChangeCard } from "@/components/profile/email-change-card";
import { AppearanceRow } from "@/components/parity/appearance-row";
import { SettingsOverview } from "@/components/settings/settings-overview";
import { DeletionConfirmation } from "@/components/privacy/deletion-confirmation";
import { SupportRequest } from "@/components/support/support-request";
import { PaymentEntry } from "@/components/billing/payment-entry";
import { GroupEntry } from "@/components/student/group-entry";
import { InviteShare } from "@/components/parity/invite-share";
import { qrDataUri } from "@/lib/qr";
import { AccountFixtureShell } from "./fixture-shell";
import "@/styles/account-deletion.css";

export const dynamic = "force-dynamic";

/** Only account data is synthetic. Use the same shell, stateful forms and cards as the student routes. */
export default async function MobileAccountPage({ searchParams }: { searchParams: Promise<{ ekran?: string }> }) {
  if (!e2eFixturesEnabled()) notFound();
  const { ekran } = await searchParams;
  if (ekran === "127") {
    return (
      <MarketingPage title="Hesap silme onayı" variant="legal">
        <DeletionConfirmation maskedEmail="d***@example.invalid" token="gecersiz" />
      </MarketingPage>
    );
  }
  if (!ekran || !["122", "128", "139", "140", "148"].includes(ekran)) notFound();
  const url = "https://example.invalid/davet/A1B2C3";
  return (
    <AccountFixtureShell>
      {ekran === "122" ? (
        <PageShell studioId={122} title="Ayarların" width="read">
          <div className="cp-set-page">
            <SettingsOverview avatar="D" name="Deniz" subtitle="12. sınıf" admin={false} premium={false} planLabel="Ücretsiz" />
            <section className="cp-set-group">
              <h2 className="cp-set-group-title">Görünüm</h2>
              <div className="cp-set-group-body"><AppearanceRow /></div>
            </section>
            <section className="cp-set-group" id="bildirimler">
              <h2 className="cp-set-group-title">Bildirim ve E-Posta Tercihleri</h2>
              <div className="cp-set-group-body"><EmailPreferencesCard initial={{ marketing: false }} /></div>
            </section>
            <section className="cp-set-group" id="hesap">
              <h2 className="cp-set-group-title">Giriş ve güvenlik</h2>
              <div className="cp-set-group-body">
                <EmailChangeCard email="deniz@example.invalid" pendingEmail={null} hasPasswordLogin />
              </div>
            </section>
          </div>
        </PageShell>
      ) : null}
      {ekran === "128" ? (
        <PageShell studioId={128} title="Nasıl yardımcı olalım?" lead="Bir konu seçip yaşadığın sorunu yaz. Destek ücretsizdir." width="read">
          <div className="space-y-6"><SupportRequest defaultCategory="genel" /></div>
        </PageShell>
      ) : null}
      {ekran === "139" ? (
        <PageShell studioId={139} title="Ödeme geçmişi">
          <ul className="cortex-premium-inset-list divide-y">
            <PaymentEntry name="Sınav haftası" amount="₺349" date="12 Aralık" status="Tamamlandı" order="CP-1212" contractHref="/odemeler/sozlesme/CP-1212" />
          </ul>
        </PageShell>
      ) : null}
      {ekran === "140" ? (
        <PageShell studioId={140} width="read" title="Grubuna katıl" lead="Arkadaşının paylaştığı grup kodunu gir.">
          <GroupEntry initialCode="" empty />
        </PageShell>
      ) : null}
      {ekran === "148" ? (
        <PageShell width="read">
          <InviteShare url={url} code="A1B2C3" qr={await qrDataUri(url, 200)} />
        </PageShell>
      ) : null}
    </AccountFixtureShell>
  );
}
