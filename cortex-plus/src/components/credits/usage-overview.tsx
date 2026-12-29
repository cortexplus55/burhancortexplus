import { CreditProjection } from "@/components/credits/credit-forecast";
import { studioScreen } from "@/lib/studio-screen";
import Link from "next/link";
import { Gift } from "lucide-react";
import { CreditCostTable, CreditLedgerList, CreditPurchaseActions } from "@/components/credits/credit-usage-body";
import { REFERRAL_EARN_LINE, SPENDING_ORDER_NOTE, type LedgerEntryView, type WalletSummary } from "@/lib/credits/wallet-view";
import { creditLabel } from "@/lib/credits/config";
import {
  PARENT_LINK_HREF,
  PARENT_LINK_LABEL,
  earnedRowLine,
  outOfCreditsLine,
  usageBar,
  type UsageBar,
  type UsageRow,
} from "@/lib/credits/usage-view";
import "@/styles/credits.css";

/*
  K2 (17 Aralık 2026, bayrak `ui.v2.kullanim`): "Kredi ve Kullanım" sayfasının üstü. İlk bakışta tek sayı ve tek çubuk
  ("%38 kullanıldı"), altında dönemde neye kaç kredi gittiği; hoş geldin ve davet kredileri ayrı satırda. Kanca yok:
  sunucu sayfası çizer.
*/

export function UsageOverview({
  bar,
  rows,
  earned,
  emptyLine,
  totalCredits,
  unlimited,
  breakdownStatus,
}: {
  bar: UsageBar | null;
  rows: readonly UsageRow[];
  earned: readonly UsageRow[];
  emptyLine: string | null;
  totalCredits: number | null;
  unlimited: boolean;
  breakdownStatus: "ready" | "error";
}) {
  return (
    <section {...studioScreen(129)} className="cx-usage" aria-labelledby="cx-usage-title" data-testid="usage-overview">
      <h2 id="cx-usage-title" className="sr-only">
        Bu dönemki kullanım
      </h2>
      {unlimited ? (
        <div className="cx-usage-head">
          <strong className="cx-usage-headline">Sınırsız</strong>
          <span className="cx-usage-detail">Kurucu hesabı: işlemler krediden düşmez.</span>
        </div>
      ) : bar ? (
        <div className="cx-usage-head">
          <strong className="cx-usage-headline">{bar.headline}</strong>
          <div
            className="cx-usage-track"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={bar.percent}
            aria-label="Dönemin kredisi"
          >
            <span className="cx-usage-fill" style={{ width: `${bar.percent}%` }} />
          </div>
          <span className="cx-usage-detail">{bar.detail}</span>
        </div>
      ) : (
        <div className="cx-usage-head">
          <strong className="cx-usage-headline">{totalCredits === null ? "–" : creditLabel(totalCredits)}</strong>
          <span className="cx-usage-detail">Ek Kredi süresizdir; paket alınca dönemin kredisi burada çubukla görünür.</span>
        </div>
      )}
      {emptyLine ? (
        <p className="cx-usage-empty" data-testid="usage-empty-line">
          {emptyLine}
        </p>
      ) : null}

      <h3 className="cx-credit-section-title">Neye harcadın</h3>
      {rows.length ? (
        <ul className="cx-usage-rows" data-testid="usage-breakdown">
          {rows.map((row) => (
            <li key={row.label} className="cx-usage-row">
              <span className="cx-usage-label">{row.label}</span>
              <span className="cx-usage-count">{row.count.toLocaleString("tr-TR")} kez</span>
              <span className="cx-usage-credits">{creditLabel(row.credits)}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="cx-credit-empty">
          {breakdownStatus === "error" ? "Kullanım dökümü şu an okunamadı." : "Bu dönemde henüz kredi harcamadın."}
        </p>
      )}

      {earned.length ? (
        <>
          <h3 className="cx-credit-section-title">Kazandığın krediler</h3>
          <ul className="cx-usage-rows" data-testid="usage-earned">
            {earned.map((row) => (
              <li key={row.label} className="cx-usage-row cx-usage-row--earned">
                <span className="cx-usage-label">{earnedRowLine(row)}</span>
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </section>
  );
}

/** K2 eki: ek kredi paketlerinin altında veli ödeme bağlantısı (uygulamada gizli; var olan `/pay` paneli). */
export function ParentPayLink() {
  return (
    <Link href={PARENT_LINK_HREF} className="cx-credit-btn cx-weak" data-web-only data-testid="usage-parent-link">
      {PARENT_LINK_LABEL}
    </Link>
  );
}

/**
 * K2 sayfa gövdesi: `/krediler` (bayrak açıkken) ve örnek ekran aynı bileşeni çizer. Paketler en altta, tarife ve son
 * işlemler bir dokunuş uzakta (`<details>`).
 */
export function UsagePageBody({
  forecast,
  summary,
  unlimited,
  rows,
  earned,
  status,
  ledger,
}: {
  forecast?: import("@/lib/credits/forecast").CreditForecast | null;
  summary: WalletSummary | null;
  unlimited: boolean;
  rows: readonly UsageRow[];
  earned: readonly UsageRow[];
  status: "ready" | "error";
  ledger: readonly LedgerEntryView[] | null;
}) {
  return (
    <div className="cx-credit-page">
      <UsageOverview
        bar={usageBar(summary)}
        rows={rows}
        earned={earned}
        emptyLine={outOfCreditsLine(summary)}
        totalCredits={summary?.totalCredits ?? null}
        unlimited={unlimited}
        breakdownStatus={status}
      />
      <CreditProjection summary={summary} forecast={forecast} />
      {unlimited ? null : (
        <section className="cx-credit-section" aria-labelledby="cx-usage-packs-title">
          <h2 id="cx-usage-packs-title" className="cx-credit-section-title">
            Ek kredi
          </h2>
          <p className="cx-credit-rule">{SPENDING_ORDER_NOTE}</p>
          <CreditPurchaseActions />
          <ParentPayLink />
        </section>
      )}
      <details className="cx-usage-more">
        <summary>Hangi özellik kaç kredi ve son işlemler</summary>
        <div className="cx-credit-body">
          <CreditCostTable headingLevel="h3" tariff={forecast?.tariff ?? summary?.tariff} />
          <CreditLedgerList entries={ledger} status={ledger ? "ready" : "error"} headingLevel="h3" />
        </div>
      </details>
      {unlimited ? null : (
        <Link href="/davet" className="cx-credit-invite">
          <Gift aria-hidden />
          <span>{REFERRAL_EARN_LINE}</span>
        </Link>
      )}
    </div>
  );
}
