import { PageShell } from "@/components/parity/page-shell";
import { ParitySorShell } from "@/components/parity/sor-shell";
import { CreditUsageBody } from "@/components/credits/credit-usage-body";
import { requireStudentArea } from "@/lib/auth/session";
import Link from "next/link";
import { Gift } from "lucide-react";
import { loadParityShellProps } from "@/lib/student/parity-shell-props";
import { createServiceClient } from "@/lib/supabase/server";
import { readCreditWallet } from "@/lib/credits/service";
import { freePreview } from "@/lib/billing/free-preview";
import { grantWelcomeWithNotice } from "@/lib/credits/welcome";
import {
  LEDGER_ENTRY_TYPES,
  REFERRAL_EARN_LINE,
  ledgerEntriesFromRows,
  type LedgerRow,
  type WalletSummary,
} from "@/lib/credits/wallet-view";
import "@/styles/credits.css";

export const metadata = { title: "Kredi & Kullanım" };

/**
 * Kredi & Kullanım (3 Aralık 2026, Merkezi Kredi): üst çubuktaki göstergenin penceresiyle aynı içerik, tam sayfa. İki
 * havuz (Paket Kredisi · Ek Kredi), "Ek Kredi Al" ve "Paketleri İncele", tek kaynaktan "Hangi özellik kaç kredi?"
 * tablosu ve son 20 işlem. Eski "Kullanım limitleri" sayaçları (haftalık ders, günlük mesaj, fotoğraf) kalktı: paket
 * bazlı kilit ve ücretsiz sayaç yok.
 *
 * Cüzdan okunamazsa sayfa düşmez: havuzlar "–" ve son işlemler "okunamadı" der.
 */
export default async function KredilerPage() {
  const { supabase, user } = await requireStudentArea();
  const shell = await loadParityShellProps(supabase, user.id, user.email);
  const service = createServiceClient();

  let wallet = await readCreditWallet(service, user.id).catch(() => null);
  // Tembel hoş geldin hediyesi (cüzdan ucuyla aynı): doğrulanmış ve hediyesi verilmemiş hesap (SQL sınar).
  if (wallet && !wallet.welcomeGranted && !shell.account?.isAdmin) {
    const result = await grantWelcomeWithNotice(service, user.id);
    if (result.granted > 0) wallet = (await readCreditWallet(service, user.id).catch(() => null)) ?? wallet;
  }
  const unlimited = Boolean(shell.account?.isAdmin) && !(await freePreview(service, user.id).catch(() => null));

  const ledgerRead = await service
    .from("credit_ledger")
    .select("id, created_at, entry_type, delta, amount, feature_key, action_code, idempotency_key, metadata")
    .eq("user_id", user.id)
    .in("entry_type", [...LEDGER_ENTRY_TYPES])
    .order("created_at", { ascending: false })
    .limit(20);

  const summary: WalletSummary | null = wallet
    ? {
        periodCredits: wallet.periodCredits,
        periodCreditsTotal: wallet.periodCreditsTotal,
        periodExpiresAt: wallet.periodExpiresAt,
        bonusTopupCredits: wallet.bonusTopupCredits,
        totalCredits: wallet.totalCredits,
        unlimited,
      }
    : unlimited
      ? { periodCredits: 0, periodCreditsTotal: 0, periodExpiresAt: null, bonusTopupCredits: 0, totalCredits: 0, unlimited }
      : null;
  const ledger = ledgerRead.error ? null : ledgerEntriesFromRows((ledgerRead.data ?? []) as LedgerRow[]);

  return (
    <ParitySorShell {...shell} account={shell.account ? { ...shell.account, credits: summary ?? shell.account.credits } : shell.account}>
      <PageShell
        width="read"
        title="Kredi & Kullanım"
        lead="Her özellik krediyle açılır; paket bazlı kilit yok. Kredini ve son işlemlerini burada görürsün."
      >
        <div className="cx-credit-page">
          <CreditUsageBody summary={summary} ledger={ledger} ledgerStatus={ledger ? "ready" : "error"} headingLevel="h2" />
          {/* Davet: iki tarafa Ek Kredi (kredi kazanmanın yolu). */}
          {unlimited ? null : (
            <Link href="/davet" className="cx-credit-invite">
              <Gift aria-hidden />
              <span>{REFERRAL_EARN_LINE}</span>
            </Link>
          )}
        </div>
      </PageShell>
    </ParitySorShell>
  );
}
