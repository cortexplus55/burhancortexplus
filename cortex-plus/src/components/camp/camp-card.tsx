import { studioScreen } from "@/lib/studio-screen";
import Link from "next/link";
import type { CampOffer } from "@/lib/camp/offer";
import { formatTryWhole } from "@/lib/format";

/** Sınav yaklaşınca öğrencinin kendi programını öne çıkar. */
export function CampCard({ offer }: { offer: CampOffer }) {
  return (
    <section {...studioScreen(55)} className="lc-box camp-card" aria-label="Kamp modu" data-testid="camp-card">
      <span aria-hidden="true" className="v2-gem v2-gem-8 exam-orbit" />
      <p className="lc-kicker">Kamp haftası</p>
      <h2 className="lc-q">{offer.daysLeft === 0 ? "Sınavın bugün" : `Sınavına ${offer.daysLeft} gün kaldı`}</h2>
      <p className="lc-status">{offer.daysLeft === 0 ? "Kısa bir tekrar yeter." : "Bugün zorlandığın bir konuyu yeniden çalış."}</p>
      <ol className="exam-stage-track" aria-label="Önerilen çalışma sırası">
        <li>Tekrar</li><li>Deneme</li><li>Özet</li>
      </ol>
      <a href="#cp-prep-panel" className="lc-skip">Planına dön</a>
      <Link href={offer.href} className="exam-camp-week" data-testid="camp-link">
        Plus Haftalık{offer.weeklyKurus ? ` (${formatTryWhole(offer.weeklyKurus)} / 7 gün)` : ""}
      </Link>
    </section>
  );
}
