import { CreditProjection } from "@/components/credits/credit-forecast";
import { studioScreen } from "@/lib/studio-screen";
import Link from "next/link";
import { TOPUP_PACKS, ZERO_CREDIT_NOTE, creditCostTable } from "@/lib/credits/config";
import {
  SPENDING_ORDER_NOTE,
  bonusPoolLine,
  ledgerDeltaLabel,
  ledgerTimeLabel,
  packagesHref,
  periodPoolLine,
  topupButtonLabel,
  topupPurchaseHref,
  type LedgerEntryView,
  type WalletSummary,
} from "@/lib/credits/wallet-view";
import { cn } from "@/lib/utils";
import "@/styles/credits.css";

/*
  "Kredi & Kullanım" (3 Aralık 2026, Merkezi Kredi): üst çubuktaki göstergenin penceresi ve `/krediler` sayfası aynı
  içeriği çizer. Kanca yok, ağ yok: sunucu sayfası da tarayıcı penceresi de aynı bileşeni kullanır. Tarife tek
  kaynaktan (`creditCostTable`, `ZERO_CREDIT_NOTE`); paketler `TOPUP_PACKS`.
*/

export function CreditPools({ summary }: { summary: WalletSummary | null }) {
  if (summary?.unlimited) {
    return (
      <div className="cx-credit-pools" data-testid="credit-pools">
        <div className="cx-credit-pool cx-credit-pool--wide">
          <span className="cx-credit-pool-label">Kurucu hesabı</span>
          <strong className="cx-credit-pool-value">Sınırsız</strong>
          <span className="cx-credit-pool-note">İşlemler krediden düşmez.</span>
        </div>
      </div>
    );
  }
  const period = summary ? periodPoolLine(summary) : null;
  const bonus = summary ? bonusPoolLine(summary) : null;
  return (
    <div className="cx-credit-pools" data-testid="credit-pools" aria-busy={summary ? undefined : true}>
      <div className="cx-credit-pool">
        <span className="cx-credit-pool-label">{summary?.freeDaily ? "Bugünkü kredi" : "Paket Kredisi"}</span>
        <strong className="cx-credit-pool-value">{period?.value ?? "–"}</strong>
        <span className="cx-credit-pool-note">{period?.note ?? "Okunuyor…"}</span>
      </div>
      <div className="cx-credit-pool">
        <span className="cx-credit-pool-label">Ek Kredi</span>
        <strong className="cx-credit-pool-value">{bonus?.value ?? "–"}</strong>
        <span className="cx-credit-pool-note">{bonus?.note ?? "Okunuyor…"}</span>
      </div>
    </div>
  );
}

export function CreditPurchaseActions({ returnTo, showPackages = true }: { returnTo?: string | null; showPackages?: boolean }) {
  return (
    <div className="cx-credit-actions" data-testid="credit-actions">
      {TOPUP_PACKS.map((pack, index) => (
        <Link
          key={pack.slug}
          href={topupPurchaseHref(pack, returnTo)}
          className={cn("cx-credit-btn", index === 0 ? "cx-brand" : "cx-weak")}
          data-pack={pack.slug}
        >
          {topupButtonLabel(pack)}
        </Link>
      ))}
      {showPackages ? (
        <Link href={packagesHref(returnTo)} className="cx-credit-btn cx-glass" data-testid="credit-packages">
          Paketleri İncele
        </Link>
      ) : null}
    </div>
  );
}

export function CreditCostTable({ headingLevel = "h3", tariff }: { headingLevel?: "h2" | "h3"; tariff?: import("@/lib/credits/config").CreditTariff }) {
  const Heading = headingLevel;
  const rows = creditCostTable(tariff);
  return (
    <section className="cx-credit-section" aria-labelledby="cx-credit-costs-title">
      <Heading id="cx-credit-costs-title" className="cx-credit-section-title">
        Hangi özellik kaç kredi?
      </Heading>
      <dl className="cx-credit-costs" data-testid="credit-cost-table">
        {rows.map((row) => (
          <div key={row.key} className="cx-credit-cost-row">
            <dt>{row.label}</dt>
            <dd>{row.credits}</dd>
          </div>
        ))}
      </dl>
      <p className="cx-credit-zero" data-testid="credit-zero-note">
        {ZERO_CREDIT_NOTE}
      </p>
    </section>
  );
}

export function CreditLedgerList({
  entries,
  status,
  headingLevel = "h3",
}: {
  entries: readonly LedgerEntryView[] | null;
  status: "idle" | "loading" | "ready" | "error";
  headingLevel?: "h2" | "h3";
}) {
  const Heading = headingLevel;
  return (
    <section className="cx-credit-section" aria-labelledby="cx-credit-ledger-title">
      <Heading id="cx-credit-ledger-title" className="cx-credit-section-title">
        Son işlemler
      </Heading>
      {entries && entries.length ? (
        <ul className="cx-credit-ledger" data-testid="credit-ledger">
          {entries.map((entry) => (
            <li key={entry.id} className="cx-credit-ledger-row" data-tone={entry.tone}>
              {entry.podcast ? (
                <Link className="cx-credit-ledger-label" prefetch={false}
                  href={`/studio/podcast?islem=${encodeURIComponent(entry.id)}`}
                  aria-label={`${entry.label}, ${ledgerTimeLabel(entry.at)}, ${ledgerDeltaLabel(entry.delta)}. İşlem durumunu aç`}>
                  {entry.label}
                </Link>
              ) : <span className="cx-credit-ledger-label">{entry.label}</span>}
              <span className="cx-credit-ledger-time">{ledgerTimeLabel(entry.at)}</span>
              <span className="cx-credit-ledger-delta">{ledgerDeltaLabel(entry.delta)}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="cx-credit-empty">
          {status === "loading" || status === "idle"
            ? "Son işlemler okunuyor…"
            : status === "error"
              ? "Son işlemler şu an okunamadı."
              : "Henüz kredi hareketi yok."}
        </p>
      )}
    </section>
  );
}

/** Pencerenin ve sayfanın gövdesi: havuzlar, satın alma, tarife, son işlemler. */
export function CreditUsageBody({
  forecast,
  summary,
  ledger,
  ledgerStatus,
  returnTo,
  headingLevel = "h3",
}: {
  forecast?: import("@/lib/credits/forecast").CreditForecast | null;
  summary: WalletSummary | null;
  ledger: readonly LedgerEntryView[] | null;
  ledgerStatus: "idle" | "loading" | "ready" | "error";
  returnTo?: string | null;
  headingLevel?: "h2" | "h3";
}) {
  // Eski tam cüzdan yanıtlarında tarife alanı yoktur ve v1 geçerlidir.
  // Yalnızca özet geldiyse ilk tam yanıtı bekle.
  const tariff = forecast?.tariff ?? summary?.tariff;
  const showCosts = tariff || ledgerStatus === "ready" || summary?.unlimited;
  return (
    <div {...studioScreen(129)} className="cx-credit-body">
      <CreditPools summary={summary} />
      <CreditProjection summary={summary} forecast={forecast} />
      {summary?.unlimited ? null : <p className="cx-credit-rule">{SPENDING_ORDER_NOTE}</p>}
      {summary?.unlimited ? null : <CreditPurchaseActions returnTo={returnTo} />}
      {showCosts ? <CreditCostTable headingLevel={headingLevel} tariff={tariff} /> : (
        <p role="status" className="cx-credit-empty">
          {ledgerStatus === "error" ? "Kredi tarifesi şu an okunamadı." : "Kredi tarifesi okunuyor…"}
        </p>
      )}
      <CreditLedgerList entries={ledger} status={ledgerStatus} headingLevel={headingLevel} />
    </div>
  );
}
