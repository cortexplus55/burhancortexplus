import { PageShell } from "@/components/parity/page-shell";
import { ParitySorShell } from "@/components/parity/sor-shell";
import { InviteShare } from "@/components/parity/invite-share";
import { ReferralRewardCard } from "@/components/parity/referral-reward-card";
import { requireStudentArea } from "@/lib/auth/session";
import { loadParityShellProps } from "@/lib/student/parity-shell-props";
import { loadInviteLink } from "@/lib/credits/invite-code";
import { loadReferralSummary } from "@/lib/credits/referral";
import { qrDataUri } from "@/lib/qr";
import { isFeatureEnabled } from "@/lib/admin/feature-flags";
import { REFERRAL_V2_FLAG } from "@/lib/abuse/reward-gate";
import { REFERRAL_V2_PITCH } from "@/lib/billing/free-tier-copy";
import { createServiceClient } from "@/lib/supabase/server";

export const metadata = { title: "Davet et" };

export default async function DavetPage() {
  const { supabase, user } = await requireStudentArea();
  const shell = await loadParityShellProps(supabase, user.id, user.email);

  const [{ code, url: inviteUrl }, referral] = await Promise.all([
    loadInviteLink(supabase, user.id),
    loadReferralSummary(supabase, user.id),
  ]);

  // QR sunucuda uretilir; davet kodu dis servise gitmez.
  const inviteQr = await qrDataUri(inviteUrl, 200);
  // K3: yeni davet ödülü bu kullanıcıda açık mı (bayrak referral_v2).
  const referralV2 = await isFeatureEnabled(createServiceClient(), REFERRAL_V2_FLAG, user.id).catch(() => false);

  return (
    <ParitySorShell {...shell}>
      <PageShell
        width="read"
        title="Arkadaşını davet et"
        lead={
          <>
            QR’ı paylaş veya bağlantıyı kopyala. Arkadaşın kayıt olurken senin
            kodun hesaba işlenir.
          </>
        }
      >
        {/* Eski hediye 3 Aralık'tan beri verilmiyor: kart yalnız yeni davet ödülü (referral_v2) açıkken (17 Aralık 2026). */}
        {referralV2 ? <ReferralRewardCard summary={referral} inviteUrl={inviteUrl} v2Pitch={REFERRAL_V2_PITCH} /> : null}

        <InviteShare url={inviteUrl} code={code ?? "—"} qr={inviteQr} />
      </PageShell>
    </ParitySorShell>
  );
}
