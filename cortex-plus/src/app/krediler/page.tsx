import { studentLedger } from "@/lib/credits/ledger-status";
import { creditTariff } from "@/lib/credits/tariff";
import { loadCreditForecast } from "@/lib/credits/forecast-server";
import { PageShell } from "@/components/parity/page-shell";
import { ParitySorShell } from "@/components/parity/sor-shell";
import { CreditUsageBody } from "@/components/credits/credit-usage-body";
import { UsagePageBody } from "@/components/credits/usage-overview";
import { earnedRows, usageBreakdown, usagePeriodStart, type UsageRow } from "@/lib/credits/usage-view";
import type { SupabaseClient } from "@supabase/supabase-js";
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
/**
 * K2: dönemin dökümü. Son Paket Kredisi yüklemesi dönemin başıdır (günlük ücretsiz kredide bugünün başı); defterde
 * `user_id, created_at` dizini var (`credit_ledger_user_created_idx`), yeni dizin gerekmez. Okuma düşerse döküm
 * "okunamadı" der, sayfa düşmez.
 */
async function loadUsageView(
  service: SupabaseClient,
  userId: string,
  summary: WalletSummary | null,
): Promise<{ summary: WalletSummary | null; rows: UsageRow[]; earned: UsageRow[]; status: "ready" | "error" }> {
  const [lastGrant, earnedRead] = await Promise.all([
    service
      .from("credit_ledger")
      .select("created_at, metadata")
      .eq("user_id", userId)
      .eq("entry_type", "period_grant")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
    service
      .from("credit_ledger")
      .select("id, created_at, entry_type, delta, idempotency_key")
      .eq("user_id", userId)
      .in("entry_type", ["welcome_grant", "topup_grant"])
      .order("created_at", { ascending: false })
      .limit(100),
  ]);
  const grant = (lastGrant.data ?? null) as { created_at?: string; metadata?: { source?: unknown } | null } | null;
  const freeDaily = grant?.metadata?.source === "free_daily";
  const withDaily = summary && freeDaily ? { ...summary, freeDaily: true } : summary;
  const start = usagePeriodStart(withDaily, grant?.created_at ?? null);
  const spent = await service
    .from("credit_ledger")
    .select("id, created_at, entry_type, delta, amount, feature_key, action_code, idempotency_key, metadata")
    .eq("user_id", userId)
    .in("entry_type", ["debit", "refund"])
    .gte("created_at", start)
    .order("created_at", { ascending: false })
    .limit(2000);
  return {
    summary: withDaily,
    rows: spent.error ? [] : usageBreakdown((spent.data ?? []) as LedgerRow[]),
    earned: earnedRead.error ? [] : earnedRows((earnedRead.data ?? []) as LedgerRow[]),
    status: spent.error ? "error" : "ready",
  };
}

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

  const forecast = unlimited ? null : await loadCreditForecast(service, user.id);
  const ledgerRead = await service
    .from("credit_ledger")
    .select("id, created_at, entry_type, delta, amount, feature_key, action_code, idempotency_key, reference_id, metadata")
    .eq("user_id", user.id)
    .in("entry_type", [...LEDGER_ENTRY_TYPES])
    .order("created_at", { ascending: false })
    .limit(20);

  const summary: WalletSummary | null = wallet
    ? {
        tariff: forecast?.tariff ?? await creditTariff(service, user.id),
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
  const ledger = ledgerRead.error ? null : await studentLedger(service, user.id, (ledgerRead.data ?? []) as LedgerRow[]);

  const billing = (
    <nav className="cx-credit-actions" aria-label="Ödeme ve abonelik">
      <Link className="cx-credit-btn cx-glass" href="/odemeler">Makbuzlar ve web aboneliği</Link>
      {shell.account?.isPremium && !shell.account?.isAdmin ? (
        <Link className="cx-credit-btn cx-glass" href="/ayarlar#kullanim">Mağaza aboneliğini yönet</Link>
      ) : null}
    </nav>
  );

  // K2 (bayrak ui.v2.kullanim; kabuk okudu): tek çubuk, dönemin dökümü, kazanılan krediler; paketler en altta.
  if (shell.usage) {
    const usage = await loadUsageView(service, user.id, summary);
    return (
      <ParitySorShell {...shell} account={shell.account ? { ...shell.account, credits: usage.summary ?? shell.account.credits } : shell.account}>
        <PageShell studioId={129} width="read" title="Kredi & Kullanım" lead="Kredini nereye harcadığını ve ne kadar kaldığını burada görürsün.">
          {billing}
          <UsagePageBody
            forecast={forecast}
            summary={usage.summary}
            unlimited={unlimited}
            rows={usage.rows}
            earned={usage.earned}
            status={usage.status}
            ledger={ledger}
          />
        </PageShell>
      </ParitySorShell>
    );
  }

  return (
    <ParitySorShell {...shell} account={shell.account ? { ...shell.account, credits: summary ?? shell.account.credits } : shell.account}>
      <PageShell studioId={129}
        width="read"
        title="Kredi & Kullanım"
        lead="Kalan kredini, işlem ücretlerini ve son harcamalarını burada görebilirsin."
      >
        <div className="cx-credit-page">
          {billing}
          <CreditUsageBody summary={summary} forecast={forecast} ledger={ledger} ledgerStatus={ledger ? "ready" : "error"} headingLevel="h2" />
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
