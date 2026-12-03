import type { ReactNode } from "react";
import { Check, X } from "lucide-react";
import { SHOWCASE_COMPARE_LABELS, splitShowcaseTitle, type ShowcaseCompare } from "@/lib/marketing/fark-vitrini";

/*
  Fark vitrini kartlarının ortak parçaları (20 Kasım 2026). Durum ve istek yok: sunucu kartı (sınıfla paylaş) ve
  istemci kartları (radyo, kırmızı kalem) aynı başlığı ve aynı karşılaştırma bloğunu kullanır.

  Faz 9 (20 Kasım 2026): ana sayfada kartlar "Aynı not, iki ayrı sonuç" akordeonunun sahnesi oldu. Orada başlık ve fark
  satırı akordeonun kendi başlığında; kart yalnız rozetlerini (`ShowcaseChips`) ve canlı içeriğini çizer.
*/

/** Rozet satırı: çağıranın rozetleri ve gerekiyorsa işin kredisi (Merkezi Kredi: kilit rozeti yok). */
export function ShowcaseChips({ credit, children }: { credit?: string; children?: ReactNode }) {
  if (!children && !credit) return null;
  return (
    <div className="fv-chips">
      {children}
      {credit ? <span className="fv-credit">{credit}</span> : null}
    </div>
  );
}

/** Kart başlığı: simge süs (ekran okuyucu simgesiz okur); altında rozetler. */
export function ShowcaseHead({ id, title, credit, children }: { id: string; title: string; credit?: string; children?: ReactNode }) {
  const { emoji, text } = splitShowcaseTitle(title);
  return (
    // `<div>`, `<header>` değil: pazarlama kabuğunun `.cs-marketing header` kuralı her başlık öğesini boyuyor.
    <div className="fv-head">
      <h3 id={id} className="fv-title">
        {emoji ? (
          <span className="fv-title-emoji" aria-hidden>
            {emoji}
          </span>
        ) : null}{" "}
        {text}
      </h3>
      <ShowcaseChips credit={credit}>{children}</ShowcaseChips>
    </div>
  );
}

/** İki satırlık karşılaştırma: Cortex Plus ışıkta, genel botlar sönük ve kesik çizgili. */
export function ShowcaseCompareBlock({ compare }: { compare: ShowcaseCompare }) {
  return (
    <dl className="fv-compare">
      <div className="fv-compare-row fv-compare-row--us">
        <dt>
          <Check className="fv-compare-icon" strokeWidth={3} aria-hidden />
          {SHOWCASE_COMPARE_LABELS.us}
        </dt>
        <dd>{compare.cortex}</dd>
      </div>
      <div className="fv-compare-row fv-compare-row--them">
        <dt>
          <X className="fv-compare-icon" strokeWidth={3} aria-hidden />
          {SHOWCASE_COMPARE_LABELS.them}
        </dt>
        <dd>{compare.others}</dd>
      </div>
    </dl>
  );
}
