import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { ZERO_CREDIT_NOTE, creditCostTable } from "@/lib/credits/config";
import { TOPUP_OFFER_LINE } from "@/lib/billing/free-tier-copy";

/** Tablonun başlığı (ana sayfa ve fiyat sayfası aynı adı kullanır). */
export const CREDIT_TABLE_TITLE = "Hangi özellik kaç kredi?";

/** Tablonun tek yeri (P14): Fiyatlandırma sayfasındaki başlığın kimliği. */
export const CREDIT_TABLE_HREF = "/fiyatlandirma#fiyat-kredi-tablosu";

/**
 * P14 (`ui.v2.tanitim`): tablo yalnız Fiyatlandırma'da çizilir; öbür tanıtım sayfaları aynı başlıkla oraya bağlanır.
 * Düğme ikincil (ghost): ekranın tek ana düğmesi sayfanın kayıt düğmesi kalır.
 */
export function CreditTableLink() {
  return (
    <p className="lp-credit-link" data-testid="credit-table-link">
      <Link href={CREDIT_TABLE_HREF} className="lp-btn lp-btn--ghost">
        {CREDIT_TABLE_TITLE}
        <ArrowRight className="h-4 w-4" aria-hidden />
      </Link>
    </p>
  );
}

/**
 * Şeffaf tarife (Merkezi Kredi, 3 Aralık 2026): her özelliğin kredisi TEK KAYNAKtan (`config.ts` `creditCostTable`),
 * belge kademeleri dahil; altında 0 Kredi notu ve isteğe bağlı Ek Kredi paketleri satırı. Sunucu bileşeni, istemci kodu
 * yok. `.lp` kökünün içinde çizilir (renk değişkenleri oradan).
 */
export function CreditCostTable({
  id,
  headingLevel = "h3",
  showTopup = false,
}: {
  id: string;
  headingLevel?: "h2" | "h3";
  /** Ek Kredi paketleri satırı tablonun altında da yazılsın mı (paket kartları yoksa). */
  showTopup?: boolean;
}) {
  const Heading = headingLevel;
  const rows = creditCostTable();
  return (
    <section className="lp-credit-table" aria-labelledby={id} data-testid="credit-cost-table">
      <Heading id={id} className="lp-credit-title">
        {CREDIT_TABLE_TITLE}
      </Heading>
      <table className="lp-credit-grid">
        <thead>
          <tr>
            <th scope="col">Özellik</th>
            <th scope="col">Kredi</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.key}>
              <th scope="row">{row.label}</th>
              <td>{row.credits}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="lp-credit-note">{ZERO_CREDIT_NOTE}.</p>
      {showTopup ? <p className="lp-credit-note lp-credit-topup">{TOPUP_OFFER_LINE}</p> : null}
    </section>
  );
}
