"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, type ReactNode, type UIEvent } from "react";
import { ArrowRight, MessageCircle, Sparkles } from "lucide-react";
import { KIND_ICON } from "@/components/parity/continue-line";
import { askBarText, HOME_CHIPS, homeChipHref, prepDayBadge, prepTabLabel, type HomePrep } from "@/lib/mobile/home";
import { HOME_START_EVENT } from "@/lib/ui/home-events";
import "@/styles/mobile.css";

/**
 * Mobil ana ekran (10 Aralık 2026, PR-4; `/ogretmen` boş durumu, telefonda). Sırayla: üst satır (çağıran verir:
 * "Merhaba {Ad}", seri, kredi, çan), hızlı eylem çipleri (yatay; kart değil), hazırlık kartı (birden çok hazırlıkta
 * yatay kaydırma ve sayfa noktaları, son çalışılan önce), hazırlığı olmayana ilk adım başlatıcısı, altta "Öğretmenine
 * sor" çubuğu. Ekranda tek birincil düğme: ilk kartın "Devam et"i. Satış kartı, paket çağrısı, uydurma gösterge yok.
 */
export function MobileHome({
  top,
  preps,
  lastPrepId,
  resumeTopic,
  emptyState,
}: {
  top?: ReactNode;
  preps: HomePrep[];
  lastPrepId: string | null;
  resumeTopic: string | null;
  /** Hazırlığı olmayan öğrenciye (bugünkü ilk adım başlatıcısı). */
  emptyState?: ReactNode;
}) {
  const [page, setPage] = useState(0);
  const track = useRef<HTMLDivElement | null>(null);
  const router = useRouter();
  /** "Öğretmenine sor": sayfada öğretmen sohbeti varsa ilk sözünü orada açar; yoksa ana ekrana gider ve orada açar. */
  const ask = () => {
    const event = new Event(HOME_START_EVENT, { cancelable: true });
    window.dispatchEvent(event);
    if (!event.defaultPrevented) router.push("/ogretmen?basla=1");
  };

  const onScroll = (event: UIEvent<HTMLDivElement>) => {
    const node = event.currentTarget;
    const width = node.clientWidth || 1;
    setPage(Math.max(0, Math.min(preps.length - 1, Math.round(node.scrollLeft / width))));
  };

  return (
    <div className="cxm-home" data-mobile-home>
      {top}
      <nav className="cxm-chips" aria-label="Hızlı eylemler">
        {HOME_CHIPS.map((chip) => (
          <Link key={chip.id} href={homeChipHref(chip.id, lastPrepId, { flow: true })} className="cxm-chip" data-chip={chip.id}>
            {chip.title}
          </Link>
        ))}
      </nav>

      {preps.length ? (
        <section className="cxm-preps" aria-label="Hazırlıkların">
          <div ref={track} className="cxm-prep-track" onScroll={onScroll} data-prep-track>
            {preps.map((prep, index) => (
              <PrepCard key={prep.prepId} prep={prep} primary={index === 0} />
            ))}
          </div>
          {preps.length > 1 ? (
            <div className="cxm-dots" role="tablist" aria-label="Hazırlık kartları">
              {preps.map((prep, index) => (
                <button
                  key={prep.prepId}
                  type="button"
                  role="tab"
                  aria-selected={index === page}
                  aria-label={`${index + 1}. hazırlık: ${prep.title}`}
                  className="cxm-dot"
                  onClick={() => {
                    const node = track.current;
                    if (node && typeof node.scrollTo === "function") node.scrollTo({ left: index * node.clientWidth, behavior: "smooth" });
                    setPage(index);
                  }}
                />
              ))}
            </div>
          ) : null}
        </section>
      ) : (
        emptyState ?? null
      )}

      <button type="button" className="cxm-ask" data-ask-bar onClick={ask}>
        <MessageCircle aria-hidden />
        <span>{askBarText(resumeTopic)}</span>
        <ArrowRight className="cxm-ask-go" aria-hidden />
      </button>
    </div>
  );
}

function PrepCard({ prep, primary }: { prep: HomePrep; primary: boolean }) {
  const badge = prepDayBadge(prep.daysLeft);
  const [first] = prep.steps;
  const target = first?.href ?? prep.href;
  return (
    <article className="cxm-prep" data-prep={prep.prepId} aria-label={prep.title}>
      <span className="cxm-prep-tab">{prepTabLabel(prep)}</span>
      <div className="cxm-prep-body">
        <h2 className="cxm-prep-title">{prep.title}</h2>
        {badge || prep.status ? (
          <div className="cxm-badges">
            {badge ? <span className="cxm-badge" data-today={prep.daysLeft === 0 || undefined}>{badge}</span> : null}
            {prep.status ? (
              <span className="cxm-badge" data-tone={prep.status.tone}>
                {prep.status.label}
              </span>
            ) : null}
          </div>
        ) : null}
        <div className="cxm-progress" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={prep.progressPct} aria-label="Tamamlama">
          <span style={{ width: `${prep.progressPct}%` }} />
        </div>
        {prep.steps.length ? (
          <ol className="cxm-steps" aria-label="Sıradaki adımlar">
            {prep.steps.slice(0, 2).map((step, index) => {
              const Icon = KIND_ICON[step.kind] ?? Sparkles;
              return (
                <li key={`${index}-${step.href}`} className="cxm-step" data-next={index === 0 || undefined}>
                  <span className="cxm-step-icon" aria-hidden>
                    <Icon />
                  </span>
                  <span className="cxm-step-text">
                    <span className="cxm-step-kind">
                      {index === 0 ? "Sıradaki" : "Sonra"} · {step.kindLabel}
                      {step.minutes ? ` · ${step.minutes} dk` : ""}
                    </span>
                    <strong>{step.heading}</strong>
                  </span>
                </li>
              );
            })}
          </ol>
        ) : null}
        {target ? (
          <Link href={target} className={primary ? "cxm-continue" : "cxm-continue cxm-continue--quiet"}>
            {first ? "Devam et" : "Hazırlığa git"}
            <ArrowRight aria-hidden />
          </Link>
        ) : null}
      </div>
    </article>
  );
}

/**
 * Ana ekranın iskeleti (PR-4): gerçek içerikle aynı blok ölçüleri (çipler, hazırlık kartı; selam üst çubukta);
 * içerik gelince düzen kaymaz. Veri ve oturum okumaz.
 */
export function MobileHomeSkeleton({ className }: { className?: string } = {}) {
  return (
    <div className={className ? `cxm-home cxm-skel ${className}` : "cxm-home cxm-skel"} aria-hidden data-mobile-home-skeleton>
      <div className="cxm-chips" aria-hidden>
        {[92, 104, 76, 118].map((width) => (
          <span key={width} className="cxm-skel-line" style={{ width, height: 44, borderRadius: 999, flex: "none" }} />
        ))}
      </div>
      <div className="cxm-prep" aria-hidden>
        <span className="cxm-prep-tab cxm-skel-tab" />
        <div className="cxm-prep-body">
          <span className="cxm-skel-line" style={{ width: "70%", height: 26 }} />
          <span className="cxm-skel-line" style={{ width: 96, height: 24, borderRadius: 999 }} />
          <span className="cxm-skel-line" style={{ width: "100%", height: 6 }} />
          <span className="cxm-skel-line" style={{ width: "100%", height: 52, borderRadius: 18 }} />
          <span className="cxm-skel-line" style={{ width: "100%", height: 52, borderRadius: 18 }} />
          <span className="cxm-skel-line" style={{ width: "100%", height: 52, borderRadius: 999 }} />
        </div>
      </div>
    </div>
  );
}
