import { activityEstimates, estimatedDays, type CreditForecast } from "@/lib/credits/forecast";
import type { WalletSummary } from "@/lib/credits/wallet-view";

const day = new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "short", timeZone: "Europe/Istanbul" });
function Trend({ values, through, days }: { values: number[]; through: number; days: 1 | 7 }) {
  const max = Math.max(...values, 1);
  const title = days === 1 ? "Son 7 gün" : "Son 4 hafta";
  return (
    <figure className="cx-credit-trend">
      <figcaption>{title} · Kredi</figcaption>
      <ol>
        {values.map((count, i) => {
          const date = day.format(through - (values.length - i) * days * 86_400_000);
          return (
            <li key={date} aria-label={`${date}${days === 7 ? " haftası" : ""}, ${count} Kredi`}>
              <span>{count}</span>
              <i aria-hidden style={{ height: `${count / max * 42}px` }} />
              <span>{date}</span>
            </li>
          );
        })}
      </ol>
    </figure>
  );
}
export function CreditProjection({ forecast, summary }: { forecast?: CreditForecast | null; summary: WalletSummary | null }) {
  if (!forecast || !summary || summary.unlimited) return null;
  const days = estimatedDays(summary, forecast);
  const restricted = summary.freeDaily || forecast.freePlan;
  const choices = activityEstimates(summary.totalCredits, forecast.tariff, restricted);
  const empty = summary.totalCredits <= 0;
  return (
    <details className="cx-usage-more cx-credit-forecast">
      <summary>{empty ? "Kredin bitti" : days === null ? "Kullanım tahminleri" : days === 0 ? "Bir günden az kaldı" : `Yaklaşık ${days} günlük kredi kaldı`}</summary>
      <p className="cx-credit-rule">
        {forecast.dailyMean && !restricted
          ? `Son ${forecast.observedDays} günün günlük ortalaması ${forecast.dailyMean.toLocaleString("tr-TR", { maximumFractionDigits: 1 })} kredi. Yeni yüklemeler hesaba katılmadı.`
          : summary.freeDaily ? "Günlük kredin yarın yenilenir." : forecast.freePlan ? "Yalnızca planında açık olan etkinlikler gösterilir." : "Kalan süreyi hesaplamak için en az bir haftalık kullanım geçmişi gerekiyor."}
      </p>
      {choices && <p>Kredinin tamamını tek etkinliğe ayırırsan yaklaşık {choices} yapabilirsin.</p>}
      {forecast.activeDays > 0 ? (
        <>
          <Trend values={forecast.daily} through={forecast.through} days={1} />
          <Trend values={forecast.weekly} through={forecast.through} days={7} />
        </>
      ) : null}
    </details>
  );
}
