"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useContext, useId, useMemo, useState, type ReactNode } from "react";
import { ArrowRight, Camera, Layers, ListChecks, Mic, Plus, Presentation, SquareCheckBig } from "lucide-react";
import { HomeSelectionContext } from "@/components/parity/home-selection";
import {
  ASK_BAR_VOICE_LABEL,
  MOBILE_HOME_CHIPS,
  NEW_PREP_HREF,
  NEW_PREP_LABEL,
  askBarParts,
  examStripItems,
  homeChipHref,
  homeStepMeta,
  initialHomePrepId,
  ringPercent,
  twoToneTitle,
  type HomePrep,
  type StripItem,
} from "@/lib/mobile/home";
import { setFocusPrepCookieClient } from "@/lib/learning/focus-prep";
import { stepCreditCost } from "@/lib/learning/path-step-access";
import { HOME_START_EVENT, HOME_VOICE_EVENT } from "@/lib/ui/home-events";
import { BOARD_COPY, boardHref } from "@/lib/board/copy";
import { primeBoardAudio } from "@/lib/board/audio-loader";
import "@/styles/mobile.css";

/**
 * Mobil ana ekran (10 Aralık 2026, T-1; onaylı tasarım). Hazırlığı olan öğrencide yukarıdan aşağı: sınav şeridi,
 * ortada Genel Hazırlık halkası, hazırlık etiketi, iki tonlu başlık, sıradaki adımın satırı, tek birincil "Devam et",
 * dört hızlı çip. "Merhaba {Ad}", seri, kredi ve çan kabuğun üst satırında. Altta soru çubuğu (öğretmen halkası,
 * "{Karakter}'{ek} sor ya da konuş", mikrofon). "Bugün" kartı, günlük görev ve haftalık nokta dizisi bu ekranda yok.
 * Seçim ana ekranın hazırlık seçimini değiştirir ve hatırlanır (`cp_focus_prep` çerezi).
 */

const CHIP_ICON: Record<string, typeof Camera> = {
  "soru-coz": Camera,
  quiz: ListChecks,
  flashcard: Layers,
  "dogru-yanlis": SquareCheckBig,
};

export function MobileHome({
  preps,
  lastPrepId,
  rememberedPrepId = null,
  characterName,
  emptyState,
}: {
  preps: HomePrep[];
  lastPrepId: string | null;
  /** Hatırlanan seçim (sunucu çerezden okur). */
  rememberedPrepId?: string | null;
  /** Öğrencinin seçtiği öğretmen karakterinin adı (soru çubuğu). */
  characterName: string;
  /** Hazırlığı olmayan öğrenciye ilk ekran. */
  emptyState?: ReactNode;
}) {
  const selection = useContext(HomeSelectionContext);
  const items = useMemo(() => examStripItems(preps), [preps]);
  const [selectedId, setSelectedId] = useState<string | null>(() =>
    initialHomePrepId(items, preps, rememberedPrepId, lastPrepId),
  );
  const prep = preps.find((row) => row.prepId === selectedId) ?? preps[0] ?? null;

  const select = (prepId: string) => {
    setSelectedId(prepId);
    setFocusPrepCookieClient(prepId);
    const index = selection?.preps.findIndex((row) => row.id === prepId) ?? -1;
    if (selection && index >= 0) selection.selectPrep(index);
  };

  return (
    <>
      <div className="cxm-home" data-mobile-home data-state={prep ? "prep" : "first"}>
        {prep ? (
          <>
            <ExamStrip items={items} selectedId={prep.prepId} onSelect={select} />
            <PrepFocus prep={prep} />
            <nav className="cxm-chips" aria-label="Hızlı eylemler">
              {MOBILE_HOME_CHIPS.map((chip) => {
                const Icon = CHIP_ICON[chip.id] ?? ListChecks;
                return (
                  <Link key={chip.id} href={homeChipHref(chip.id, lastPrepId, { flow: true })} className="cxm-chip" data-chip={chip.id}>
                    <Icon aria-hidden />
                    {chip.title}
                  </Link>
                );
              })}
            </nav>
          </>
        ) : (
          (emptyState ?? null)
        )}
      </div>
      <AskBar characterName={characterName} prepId={prep?.prepId ?? null} />
    </>
  );
}

function ExamStrip({ items, selectedId, onSelect }: { items: StripItem[]; selectedId: string; onSelect: (id: string) => void }) {
  return (
    <nav className="cxm-strip" aria-label="Sınavların">
      {items.map((item) => {
        const on = item.prepId === selectedId;
        const label = item.dateLabel
          ? `${item.dateLabel}, ${item.daysLeft === 0 ? "bugün" : `${item.daysLeft} gün`}`
          : (item.shortLabel ?? "Hazırlık");
        return (
          <button
            key={item.prepId}
            type="button"
            className="cxm-strip-box"
            data-on={on || undefined}
            aria-pressed={on}
            aria-label={label}
            onClick={() => onSelect(item.prepId)}
          >
            {item.dateLabel ? (
              <>
                <span className="cxm-strip-date">{item.dateLabel}</span>
                <strong className="cxm-strip-days">{item.daysLeft}</strong>
                <span className="cxm-strip-unit">gün</span>
              </>
            ) : (
              <strong className="cxm-strip-short">{item.shortLabel}</strong>
            )}
          </button>
        );
      })}
      <Link href={NEW_PREP_HREF} className="cxm-strip-box cxm-strip-new" aria-label={NEW_PREP_LABEL}>
        <Plus aria-hidden />
      </Link>
    </nav>
  );
}

const RING_SIZE = 212;
const RING_STROKE = 13;

function ReadinessRing({ percent }: { percent: number }) {
  const gradientId = useId();
  const radius = (RING_SIZE - RING_STROKE) / 2;
  const length = 2 * Math.PI * radius;
  const offset = length * (1 - percent / 100);
  return (
    <div className="cxm-ring" role="img" aria-label={`Hazırlık yüzde ${percent}`}>
      <svg viewBox={`0 0 ${RING_SIZE} ${RING_SIZE}`} aria-hidden>
        <defs>
          <linearGradient id={gradientId} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#ffa45c" />
            <stop offset="38%" stopColor="#f0508a" />
            <stop offset="66%" stopColor="#8b5cf6" />
            <stop offset="100%" stopColor="#3b82f6" />
          </linearGradient>
        </defs>
        <circle className="cxm-ring-track" cx={RING_SIZE / 2} cy={RING_SIZE / 2} r={radius} strokeWidth={RING_STROKE} fill="none" />
        {percent > 0 ? (
          <circle
            className="cxm-ring-fill"
            cx={RING_SIZE / 2}
            cy={RING_SIZE / 2}
            r={radius}
            strokeWidth={RING_STROKE}
            fill="none"
            stroke={`url(#${gradientId})`}
            strokeLinecap="round"
            strokeDasharray={length}
            strokeDashoffset={offset}
            transform={`rotate(-90 ${RING_SIZE / 2} ${RING_SIZE / 2})`}
            style={{ ["--cxm-ring-len" as string]: `${length}` }}
          />
        ) : null}
      </svg>
      <span className="cxm-ring-center" aria-hidden>
        <strong className="cxm-ring-pct">%{percent}</strong>
        <span className="cxm-ring-label">HAZIRLIK</span>
      </span>
    </div>
  );
}

function PrepFocus({ prep }: { prep: HomePrep }) {
  const title = twoToneTitle(prep.title);
  const [first] = prep.steps;
  const target = first?.href ?? prep.href ?? `/deneme-sinavlari/${prep.prepId}`;
  return (
    <section className="cxm-focus" aria-label={prep.title}>
      <ReadinessRing percent={ringPercent(prep.readinessPct)} />
      {prep.subject ? <p className="cxm-focus-label">{prep.subject}</p> : null}
      <h2 className="cxm-focus-title">
        {title.muted ? <span className="cxm-focus-muted">{title.muted} </span> : null}
        {title.rest}
      </h2>
      {first ? (
        <p className="cxm-focus-step">
          <strong>{first.heading}</strong>
          <span>{homeStepMeta(first.minutes, first.kind ? stepCreditCost(first.kind) : 0)}</span>
        </p>
      ) : null}
      <Link href={target} className="cxm-continue">
        {first ? "Devam et" : "Hazırlığa git"}
        <ArrowRight aria-hidden />
      </Link>
    </section>
  );
}

/**
 * Soru çubuğu (T-1): alt çubuğun 12 px üstünde, cam tepsi. Çubuğa dokunmak yazılı sohbeti, mikrofon sesli görüşmeyi
 * açar (öğretmen sohbeti bu sayfada dinler; kimse dinlemiyorsa ana ekrana gidilir ve ilk söz orada açılır).
 */
function AskBar({ characterName, prepId = null }: { characterName: string; prepId?: string | null }) {
  const router = useRouter();
  // "Tahtada anlat" (11 Aralık 2026): seçili hazırlıkla tahta sayfası (soru orada yazılır).
  const board = () => {
    primeBoardAudio();
    router.push(boardHref({ prepId }));
  };
  const parts = askBarParts(characterName);
  const ask = () => {
    const event = new Event(HOME_START_EVENT, { cancelable: true });
    window.dispatchEvent(event);
    if (!event.defaultPrevented) router.push("/ogretmen?basla=1");
  };
  const talk = () => {
    const event = new Event(HOME_VOICE_EVENT, { cancelable: true });
    window.dispatchEvent(event);
    if (!event.defaultPrevented) ask();
  };
  return (
    <div className="cxm-askbar" data-ask-bar>
      <button type="button" className="cxm-askbar-main" onClick={ask}>
        <span className="cxm-askbar-ring" aria-hidden />
        <span className="cxm-askbar-text">
          <strong>{parts.name}</strong>
          {parts.rest}
        </span>
      </button>
      <button type="button" className="cxm-askbar-board" aria-label={BOARD_COPY.title} title={BOARD_COPY.title} onClick={board} data-ask-board>
        <Presentation aria-hidden />
      </button>
      <button type="button" className="cxm-askbar-mic" aria-label={ASK_BAR_VOICE_LABEL} onClick={talk}>
        <Mic aria-hidden />
      </button>
    </div>
  );
}

/**
 * Ana ekranın iskeleti (T-1): gerçek içerikle aynı bloklar (şerit, halka, başlık, düğme, çipler); içerik gelince
 * düzen kaymaz. Veri ve oturum okumaz.
 */
export function MobileHomeSkeleton({ className }: { className?: string } = {}) {
  return (
    <div className={className ? `cxm-home cxm-skel ${className}` : "cxm-home cxm-skel"} aria-hidden data-mobile-home-skeleton>
      <div className="cxm-strip" aria-hidden>
        {[0, 1, 2].map((index) => (
          <span key={index} className="cxm-skel-line cxm-strip-box" />
        ))}
      </div>
      <div className="cxm-focus" aria-hidden>
        <span className="cxm-skel-line cxm-ring" style={{ borderRadius: "50%" }} />
        <span className="cxm-skel-line" style={{ width: 96, height: 14 }} />
        <span className="cxm-skel-line" style={{ width: "72%", height: 30 }} />
        <span className="cxm-skel-line" style={{ width: "60%", height: 16 }} />
        <span className="cxm-skel-line" style={{ width: "100%", height: 54, borderRadius: 999 }} />
      </div>
      <div className="cxm-chips" aria-hidden>
        {[96, 110, 84, 118].map((width) => (
          <span key={width} className="cxm-skel-line" style={{ width, height: 44, borderRadius: 999, flex: "none" }} />
        ))}
      </div>
    </div>
  );
}
