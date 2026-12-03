import Link from "next/link";
import { SPENDING_ORDER_NOTE, bonusPoolLine, periodPoolLine, type WalletSummary } from "@/lib/credits/wallet-view";
import { creditLabel } from "@/lib/credits/config";

/**
 * /ayarlar "Kredin" kartı (Merkezi Kredi, 3 Aralık 2026). Faz 4'ün "Kalan Çalışma Kapasiten" kartı kalan kredinin adet
 * karşılığını ("N ders / N test / N sohbet") yazıyordu; adet vaadi yok kuralıyla iki havuz kredi olarak yazılır.
 * Kalanın neye yettiği "Hangi özellik kaç kredi?" tablosunda (`/krediler`).
 */
export const WORK_CAPACITY_COPY = {
  title: "Kredin",
  period: "Paket Kredisi",
  bonus: "Ek Kredi",
  table: "Hangi özellik kaç kredi?",
  restudy: "Açtığın içerikleri yeniden açmak 0 Kredi.",
} as const;

export function WorkCapacityCard({ credits }: { credits: WalletSummary }) {
  const period = periodPoolLine(credits);
  const bonus = bonusPoolLine(credits);
  const cells = [
    { key: "period", label: WORK_CAPACITY_COPY.period, value: period.value, note: period.note },
    { key: "bonus", label: WORK_CAPACITY_COPY.bonus, value: bonus.value, note: bonus.note },
  ] as const;
  return (
    <section className="cp-capacity" aria-label={WORK_CAPACITY_COPY.title} data-testid="work-capacity">
      <h3 className="cp-capacity-title">
        {WORK_CAPACITY_COPY.title}: {creditLabel(credits.totalCredits)}
      </h3>
      <ul className="cp-capacity-grid">
        {cells.map((cell) => (
          <li key={cell.key} className="cp-capacity-cell">
            <strong>{cell.value}</strong>
            <span>
              {cell.label} · {cell.note}
            </span>
          </li>
        ))}
      </ul>
      <p className="cp-capacity-note">
        {SPENDING_ORDER_NOTE} {WORK_CAPACITY_COPY.restudy} <Link href="/krediler">{WORK_CAPACITY_COPY.table}</Link>
      </p>
    </section>
  );
}
