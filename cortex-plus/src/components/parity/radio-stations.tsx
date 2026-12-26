"use client";

import { studioScreen } from "@/lib/studio-screen";
import Link from "next/link";
import { useRef, useState } from "react";
import { ChevronRight, Pause, Play, Radio } from "lucide-react";
import { PrepRadioBar } from "@/components/parity/prep-radio";
import { radioEntrySub, type RadioItem } from "@/lib/learning/prep-radio";
import { cn } from "@/lib/utils";
import "@/styles/sinav-radyosu.css";

/** Sayfadaki hazırlık (sunucu `loadRadioStations`'tan). */
export type RadioStationView = { prepId: string; title: string; items: RadioItem[] };

export const RADIO_PAGE_EMPTY_TITLE = "Dinlenecek hazır bölüm yok";
export const RADIO_PAGE_EMPTY_TEXT =
  "Sınav Radyosu, hazırlıklarında daha önce hazırlanan podcast'leri sırayla çalar; yeni ses üretmez, 0 kredi. Bir hazırlığının yolundaki podcast adımını dinleyince bölüm buraya gelir.";
export const RADIO_PAGE_MISSING =
  "Bu hazırlıkta sesi hazır bölüm yok. Hazırlığının yolundaki bir podcast'i dinleyince burada sırayla çalar.";

/** Bir hazırlığın ilk birkaç bölümü: ne çalacağı listede görünsün. */
function EpisodePreview({ items }: { items: readonly RadioItem[] }) {
  const names = [...new Set(items.map((item) => item.topicLabel || item.title).filter(Boolean))];
  return (
    <p className="cx-radio-station-topics">
      {names.slice(0, 3).map((title, index) => (
        <span key={title} className="st-program-line">
          {index ? <span className="st-program-dot" aria-hidden> · </span> : null}
          <span className="st-station-number" aria-hidden>{String(index + 1).padStart(2, "0")}</span>
          {title}{index === 2 && names.length > 3 ? " …" : null}
        </span>
      ))}
    </p>
  );
}

/**
 * Sınav Radyosu sayfasının listesi (30 Kasım 2026). Her hazırlıkta "Dinle": hazırlığın radyo çubuğu (`PrepRadioBar`)
 * ekranın altında açılır; aynı anda tek radyo (başka hazırlık seçilince önceki çubuk kapanır ve sesi durur).
 * `?hazirlik=<kimlik>` o hazırlığı seçili açar.
 */
export function RadioStations({
  stations,
  initialPrepId = null,
}: {
  stations: RadioStationView[];
  initialPrepId?: string | null;
}) {
  const known = initialPrepId ? stations.some((station) => station.prepId === initialPrepId) : false;
  const [active, setActive] = useState<string | null>(known ? initialPrepId : null);
  const buttons = useRef(new Map<string, HTMLButtonElement>());
  const current = stations.find((station) => station.prepId === active) ?? null;

  if (!stations.length) {
    return (
      <div {...studioScreen(92)} className="cx-radio-page">
        {initialPrepId ? <p className="cx-radio-note" role="status">{RADIO_PAGE_MISSING}</p> : null}
        <div className="cp-empty cx-radio-empty" data-testid="sinav-radyosu-empty">
          <span className="cp-empty-icon">
            <Radio className="h-6 w-6" aria-hidden />
          </span>
          <p className="cp-empty-title">{RADIO_PAGE_EMPTY_TITLE}</p>
          <p className="cp-empty-desc">{RADIO_PAGE_EMPTY_TEXT}</p>
          <Link href="/deneme-sinavlari" className="cp-empty-action">
            Sınav hazırlıklarına git
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div {...studioScreen(92)} className="cx-radio-page">
      {initialPrepId && !known ? (
        <p className="cx-radio-note" role="status">
          {RADIO_PAGE_MISSING}
        </p>
      ) : null}
      <ul className="cx-radio-list" aria-label="Hazırlıkların">
        {stations.map((station, index) => {
          const on = station.prepId === active;
          // Ekranda tek marka düğme: hiçbir radyo açık değilken yalnız ilk hazırlığın "Dinle"si.
          const brand = !active && index === 0;
          return (
            <li key={station.prepId} className={cn("cx-radio-station", on && "is-on")} data-prep-id={station.prepId}>
              <div className="cx-radio-station-text">
                <p className="cx-radio-station-title">{station.title}</p>
                <p className="cx-radio-station-sub">{radioEntrySub(station.items.length)}</p>
                <EpisodePreview items={station.items} />
                {on ? <p className="cx-radio-station-live">Çalıyor · denetimler ekranın altında</p> : null}
              </div>
              <div className="cx-radio-station-actions">
                <button
                  ref={(node) => {
                    if (node) buttons.current.set(station.prepId, node);
                    else buttons.current.delete(station.prepId);
                  }}
                  type="button"
                  className={cn("cx-radio-play", brand ? "cx-brand" : "cx-glass")}
                  aria-pressed={on}
                  onClick={() => setActive(on ? null : station.prepId)}
                >
                  {on ? <Pause aria-hidden /> : <Play aria-hidden />}
                  Dinle
                  <span className="sr-only">: {station.title}</span>
                </button>
                <Link href={`/deneme-sinavlari/${station.prepId}`} className="cx-radio-go">
                  Hazırlığa git
                  <ChevronRight aria-hidden />
                </Link>
              </div>
            </li>
          );
        })}
      </ul>
      {current ? (
        <PrepRadioBar
          key={current.prepId}
          prepId={current.prepId}
          prepTitle={current.title}
          items={current.items}
          onClose={() => {
            const id = current.prepId;
            setActive(null);
            buttons.current.get(id)?.focus();
          }}
        />
      ) : null}
    </div>
  );
}
