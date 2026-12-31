"use client";

import { studioScreen } from "@/lib/studio-screen";
import Link from "next/link";
import { useContext, useEffect, useId, useMemo, useState, type ReactNode } from "react";
import { istanbulDay } from "@/lib/istanbul-day";
import { readDayChoice, studyDay, type DayChoice } from "@/lib/mobile/study-day";
import { ArrowRight, Plus } from "lucide-react";
import { triggerHaptic } from "@/lib/platform/native";
import { AskBar } from "@/components/mobile/ask-bar";
import { HomeSelectionContext } from "@/components/parity/home-selection";
import {
  EMPTY_RING_LINE,
  NEW_PREP_HREF,
  NEW_PREP_LABEL,
  examStripItems,
  homeFacts,
  homeStepMeta,
  initialHomePrepId,
  ringPercent,
  shortPrepLabel,
  twoToneTitle,
  type HomePrep,
  type StripItem,
} from "@/lib/mobile/home";
import { setFocusPrepCookieClient } from "@/lib/learning/focus-prep";
import { stepCreditCost } from "@/lib/learning/path-step-access";
import "@/styles/mobile.css";

/**
 * Mobil ana ekran (10 Aralık 2026, T-1; onaylı tasarım). Hazırlığı olan öğrencide yukarıdan aşağı: sınav şeridi,
 * ortada Genel Hazırlık halkası, hazırlık etiketi, iki tonlu başlık, üç sabit satır (sınav tarihi, hedef puan,
 * tamamlanan ders), sıradaki adımın satırı, tek birincil "Devam et". Hızlı çipler 12 Aralık 2026'da (P4) kalktı:
 * aynı seçenekler "+" sayfasında. "Merhaba {Ad}", seri, kredi ve çan kabuğun üst satırında. Altta soru çubuğu (öğretmen halkası,
 * "{Karakter}'{ek} sor ya da konuş", mikrofon; aşağı kaydırınca yuvarlağa iner: `ask-bar.tsx`). "Bugün" kartı,
 * günlük görev ve haftalık nokta dizisi bu ekranda yok. Seçim ana ekranın hazırlık seçimini değiştirir ve
 * hatırlanır (`cp_focus_prep` çerezi).
 */

export function MobileHome({
  preps,
  lastPrepId,
  rememberedPrepId = null,
  dayScope,
  characterName,
  emptyState,
}: {
  preps: HomePrep[];
  lastPrepId: string | null;
  /** Hatırlanan seçim (sunucu çerezden okur). */
  rememberedPrepId?: string | null;
  dayScope?: string;
  /** Öğrencinin seçtiği öğretmen karakterinin adı (soru çubuğu). */
  characterName: string;
  /** Hazırlığı olmayan öğrenciye ilk ekran. */
  emptyState?: ReactNode;
}) {
  const selection = useContext(HomeSelectionContext);
  const items = useMemo(() => examStripItems(preps).map((item) => {
    if (item.dateLabel || item.shortLabel) return item;
    const source = preps.find(row => row.prepId === item.prepId);
    return { ...item, shortLabel: shortPrepLabel(source?.subject, source?.title) };
  }), [preps]);
  const [selectedId, setSelectedId] = useState<string | null>(() =>
    initialHomePrepId(items, preps, rememberedPrepId, lastPrepId),
  );
  const prep = preps.find((row) => row.prepId === selectedId) ?? preps[0] ?? null;

  const [switched, setSwitched] = useState(false);
  const select = (prepId: string) => {
    if (prepId !== prep?.prepId) {
      setSwitched(true);
      void triggerHaptic("selection");
    }
    setSelectedId(prepId);
    setFocusPrepCookieClient(prepId);
    const index = selection?.preps.findIndex((row) => row.id === prepId) ?? -1;
    if (selection && index >= 0) selection.selectPrep(index);
  };

  return (
    <>
      <div {...studioScreen(prep ? (preps.length > 1 ? 3 : 1) : 2)} className="cxm-home" data-mobile-home data-state={prep ? "prep" : "first"}>
        {prep ? (
          <>
            {preps.length > 1 && <ExamStrip items={items} selectedId={prep.prepId} onSelect={select} />}
            {dayScope && preps.some(p => p.dayProgress) ?
              <DayHome key={dayScope} scope={dayScope} preps={preps} selected={prep} switched={switched} /> :
              <PrepFocus prep={prep} switched={switched} single={preps.length === 1} />}
          </>
        ) : (
          (emptyState ?? null)
        )}
      </div>
      <AskBar characterName={characterName} />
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

function ReadinessRing({ percent, daily = false }: { percent: number; daily?: boolean }) {
  const gradientId = useId();
  const radius = (RING_SIZE - RING_STROKE) / 2;
  const length = 2 * Math.PI * radius;
  const offset = length * (1 - percent / 100);
  return (
    <div className="cxm-ring" role="img" aria-label={`${daily ? "Bugünkü plan" : "Hazırlık"} yüzde ${percent}`}>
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
        <span className="cxm-ring-label">{daily ? "BUGÜN" : "HAZIRLIK"}</span>
      </span>
    </div>
  );
}

function DayHome({ scope, preps, selected, switched }: {
  scope: string; preps: HomePrep[]; selected: HomePrep; switched: boolean;
}) {
  const key = "cp.study-day.1." + scope;
  const [choice, setChoice] = useState<DayChoice | null>(null);
  const [open, setOpen] = useState(false);
  const [editedFor, setEditedFor] = useState<string | null>(null);
  useEffect(() => {
    function refresh() {
      const day = istanbulDay();
      let raw: string | null = null;
      try { raw = localStorage.getItem(key); } catch { /* Private browsing. */ }
      setChoice(previous => previous?.day === day ? previous : readDayChoice(raw, day));
    }
    refresh();
    const timer = window.setInterval(refresh, 60_000);
    document.addEventListener("visibilitychange", refresh);
    return () => { window.clearInterval(timer); document.removeEventListener("visibilitychange", refresh); };
  }, [key]);
  const day = useMemo(() => choice ? studyDay(preps, choice,
    switched && selected.prepId !== editedFor ? selected.prepId : undefined) : null,
    [preps, choice, switched, selected.prepId, editedFor]);
  useEffect(() => {
    if (!choice || !day) return;
    try { localStorage.setItem(key, JSON.stringify({...choice, order:day.order})); } catch { /* Session only. */ }
  }, [choice, day, key]);
  if (!choice || !day) return <PrepFocus prep={selected} switched={switched} single={preps.length === 1} />;
  const next = day.active[0];
  const minutes = choice.minutes;
  function moveUp(index: number) {
    if (!choice || !day || index <= 0) return;
    const order = [...day.order];
    const at = index + day.done.length;
    [order[at-1], order[at]] = [order[at]!, order[at-1]!];
    setEditedFor(selected.prepId);
    setChoice({...choice, order});
  }
  if (!open && next) {
    return <PrepFocus prep={{...next.prep,steps:[next.step]}} switched={switched} single={preps.length === 1}
      openDay={() => setOpen(true)} />;
  }
  return <section className="cxm-focus" aria-label="Bugünkü planım">
    <ReadinessRing percent={day.progress} daily />
    <h2 className="cxm-focus-title">Bugünkü planım</h2>
    <label className="cxm-focus-hint">Bugün ayıracağım süre · {minutes} dk
      <input type="range" min={5} max={180} step={5} value={minutes} aria-label="Bugünkü süre"
        className="block min-h-11 w-full" onChange={event =>
          setChoice({...choice, order:day.order, minutes:Number(event.target.value)})} />
    </label>
    <p className="cxm-focus-hint">{day.used} dk · {day.done.length} / {day.order.length} tamamlandı</p>
    {day.done.length > 0 && <details><summary className="min-h-11">Tamamlananlar ({day.done.length})</summary>
      {day.done.map((step, index) => <p key={step.href}>{index + 1}. çalışma · {step.minutes} dk</p>)}
    </details>}
    <ol className="w-full">
      {day.active.map(({step, minutes: duration, prep}, index) => <li key={step.href} className="flex items-center gap-2">
        <Link prefetch={false} href={step.href} className="flex min-h-11 min-w-0 flex-1 flex-col justify-center text-left">
          <strong>{step.heading}</strong>
          <span className="cxm-focus-hint">{prep.subject || prep.title} · {duration} dk · {stepCreditCost(step.kind)} Kredi</span>
        </Link>
        {index > 0 && <button type="button" className="min-h-11 min-w-11" aria-label={step.heading + " öne al"}
          onClick={() => moveUp(index)}>↑</button>}
      </li>)}
    </ol>
    {next ? <>
      <Link prefetch={false} href={next.step.href} className="cxm-continue">Çalışmaya başla<ArrowRight aria-hidden /></Link>
      <button type="button" className="v2-other min-h-11" onClick={() => setOpen(false)}>Ana ekrana dön</button>
    </> : <>
      <p className="cxm-focus-hint">{day.done.length ? "Bugünkü görevlerini tamamladın." : "Bu süreye sığan hazır bir görev yok."}</p>
      <Link href={selected.href ?? `/deneme-sinavlari/${selected.prepId}`} className="cxm-continue">Hazırlığa git</Link>
    </>}
  </section>;
}

function PrepFocus({ prep, switched, single, openDay }: { prep: HomePrep; switched: boolean; single: boolean; openDay?: () => void }) {
  const [first] = prep.steps;
  const target = first?.href ?? prep.href ?? `/deneme-sinavlari/${prep.prepId}`;
  const meta = first ? homeStepMeta(first.minutes, first.kind ? stepCreditCost(first.kind) : 0) : "";
  const title = twoToneTitle((single && first?.heading.trim()) || prep.title);
  const readiness = ringPercent(prep.readinessPct);
  const percent = single ? ringPercent(prep.progressPct) : readiness;
  const examSummary = single && Boolean(prep.examDate || prep.targetScore != null);
  const subject = [prep.subject, prep.title, first?.heading].join(" ").toLocaleLowerCase("tr");
  const art = /biyoloji|hücre|mitoz|mayoz/.test(subject) ? 1
    : /genetik|dna|anatomi/.test(subject) ? 5
    : /bitki|fotosentez|ekoloji/.test(subject) ? 13
    : /matematik|geometri|türev|integral/.test(subject) ? 3 : 2;
  return (
    <section className="cxm-focus" data-cp-active-prep={prep.prepId} data-switched={switched || undefined} aria-label={prep.title}>
      <div aria-hidden="true" className="v2-focus-art">
        <span className={`v2-gem v2-gem-${art}`} />
      </div>
      {!single && <ReadinessRing percent={percent} />}
      {single ? (
        <p className="cxm-focus-label">{[prep.subject, percent ? "Kaldığın yer" : "İlk adım"].filter(Boolean).join(" · ")}</p>
      ) : percent === 0 ? (
        <p className="cxm-focus-hint">{EMPTY_RING_LINE}</p>
      ) : prep.subject ? (
        <p className="cxm-focus-label">{prep.subject}</p>
      ) : null}
      <h2 key={prep.prepId} className="cxm-focus-title" aria-live="polite" aria-atomic="true">
        {title.muted ? <><span className="cxm-focus-muted">{title.muted}</span>{" "}</> : null}
        {title.rest}
      </h2>
      {single && first && first.heading.trim() !== prep.title.trim() && (
        <p className="v2-lesson-name">{prep.title}</p>
      )}
      {single ? (
        <Link className="v2-path" href={prep.href ?? `/deneme-sinavlari/${prep.prepId}`}>
          <span>Ders yolun</span><strong>%{percent}</strong>
          <span className="cxm-ring-meter" aria-hidden><i style={{ width: `${percent}%` }} /></span>
        </Link>
      ) : null}
      {(!single || examSummary) && (
        <dl className="cxm-facts" data-exam-summary={examSummary || undefined}>
          {examSummary && (
            <div className="cxm-fact">
              <dt>Hazırlık</dt>
              <dd role="img" aria-label={`Hazırlık yüzde ${readiness}`}>%{readiness}</dd>
            </div>
          )}
          {homeFacts(prep).map((fact) => (
            <div key={fact.id} className="cxm-fact" data-fact={fact.id}>
              <dt>{fact.label}</dt>
              <dd>{fact.value}</dd>
            </div>
          ))}
        </dl>
      )}
      {examSummary && readiness === 0 && <p className="cxm-focus-hint">{EMPTY_RING_LINE}</p>}
      {first ? (
        <p className="cxm-focus-step">
          {!single && first.heading.trim() !== prep.title.trim() ? <strong>{first.heading}</strong> : null}
          <span>{single ? meta.replace(/^ · /, "") : meta}</span>
        </p>
      ) : null}
      <Link href={target} className="cxm-continue">
        {openDay ? "Çalışmaya başla" : first ? (single ? "Derse devam et" : "Devam et") : "Hazırlığa git"}
        <ArrowRight aria-hidden />
      </Link>
      {openDay && <button type="button" className="v2-other min-h-11" onClick={openDay}>Bugünkü planımı gör</button>}
      {single && <Link className="v2-other" href={NEW_PREP_HREF}>{NEW_PREP_LABEL}</Link>}
    </section>
  );
}

/**
 * Ana ekranın iskeleti (T-1): gerçek içerikle aynı bloklar (şerit, halka, başlık, sabit satırlar, düğme); içerik gelince
 * düzen kaymaz. Veri ve oturum okumaz.
 */
export function MobileHomeSkeleton({ className }: { className?: string } = {}) {
  return (
    <div {...studioScreen(6)} className={className ? `cxm-home cxm-skel ${className}` : "cxm-home cxm-skel"} aria-hidden data-mobile-home-skeleton>
      <div className="cxm-strip" aria-hidden>
        {[0, 1, 2].map((index) => (
          <span key={index} className="cxm-skel-line cxm-strip-box" />
        ))}
      </div>
      <div className="cxm-focus" aria-hidden>
        <span className="v2-gem v2-gem-3" aria-hidden />
        <div className="cxm-skel-status">
          <strong>Kaldığın yer açılıyor.</strong>
          <span>Son dersin ve notların yükleniyor.</span>
          <i />
        </div>
        <span className="cxm-skel-line cxm-ring" style={{ borderRadius: "50%" }} />
        <span className="cxm-skel-line" style={{ width: 96, height: 14 }} />
        <span className="cxm-skel-line" style={{ width: "72%", height: 30 }} />
        <span className="cxm-skel-line" style={{ width: "100%", height: 66 }} />
        <span className="cxm-skel-line" style={{ width: "60%", height: 16 }} />
        <span className="cxm-skel-line" style={{ width: "100%", height: 54, borderRadius: 999 }} />
      </div>
    </div>
  );
}
