"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, Check, ShieldCheck, Sparkles } from "lucide-react";
import { Icon3D } from "@/components/ui/icon-3d";
import {
  PLAN_WORK,
  PLAN_WORK_BY_ID,
  PLUS_MONTH_CREDITS,
  TEMPO_PRESETS,
  mixCredits,
  mixShare,
  packageForMix,
  perDayKurus,
  tempoMix,
  type PlanWorkId,
  type Tempo,
} from "@/lib/billing/plan-value";
import {
  CREDIT_POOLS_SENTENCE,
  NO_FEATURE_LOCK_SENTENCE,
  REOPEN_AND_REFUND_SENTENCE,
  TOPUP_OFFER_LINE,
} from "@/lib/billing/free-tier-copy";
import { creditLabel } from "@/lib/credits/config";
import { formatTry } from "@/lib/format";
import { possessiveSuffix } from "@/lib/text/number-suffix";
import { cn } from "@/lib/utils";
import "@/styles/plus-month.css";

const fmt = (n: number) => new Intl.NumberFormat("tr-TR").format(n);

/** Kaydırıcıların ve enerji çubuğunun renkleri; altın yalnız Plus'ın kendisi için. */
const WORK_COLOR: Partial<Record<PlanWorkId, string>> = {
  lesson: "#6b78ff",
  quiz: "#22c55e",
  chat: "#38bdf8",
  podcast: "#ffb27a",
  written: "#c084fc",
  video: "#f472b6",
};

type Cta = { label: string; href: string };

export type PlusMonthProps = {
  /** "full": ödeme sayfası; "compact": kısa kart. */
  variant: "full" | "compact";
  /** Plus aylık fiyatı (kuruş); okunamazsa günlük fiyat satırı yazılmaz. */
  monthlyKurus: number | null;
  primary: Cta;
  secondary?: Cta;
  /** Ödeme sayfasında başlık seviyesi düşer (sayfanın h1'i planlar). */
  headingLevel?: "h2" | "h3";
  id?: string;
};

/**
 * "Plus ile bir ayda" (20 Ekim 2026; Merkezi Kredi ile yeniden yazıldı, 3 Aralık 2026). Plus'ın değeri adet vaadiyle
 * ("ayda ~N ders") değil kredisiyle anlatılır: paket ayda kaç kredi verir, her iş kaç kredi tutar (`config.ts`
 * tarifesi), öğrencinin kendi temposu ayda kaç kredi eder ve hangi paket ona uyar. Paket bazlı özellik kilidi yok.
 */
export function PlusMonth(props: PlusMonthProps) {
  return props.variant === "compact" ? <PlusMonthCompact {...props} /> : <PlusMonthFull {...props} />;
}

function PlusMonthFull({ monthlyKurus, primary, secondary, headingLevel = "h2", id = "plus-ay" }: PlusMonthProps) {
  const Heading = headingLevel;
  return (
    <section className="pm" id={id} aria-labelledby={`${id}-title`}>
      <div className="pm-bg" aria-hidden>
        <div className="pm-aurora" />
        <div className="pm-floor" />
        <div className="pm-scan" />
      </div>
      <div className="pm-wrap">
        <div className="pm-head">
          <p className="pm-kicker">
            <span className="pm-live" aria-hidden />
            Plus · bir ayda
          </p>
          <Heading id={`${id}-title`} className="pm-title">
            Her ay <span className="pm-gold">{creditLabel(PLUS_MONTH_CREDITS)}</span>.{" "}
            <span className="pm-dim">Neye harcayacağına sen karar verirsin.</span>
          </Heading>
          <p className="pm-lead">{NO_FEATURE_LOCK_SENTENCE}</p>
        </div>

        <ul className="pm-grid">
          {PLAN_WORK.map((item, index) => (
            <li key={item.id} className="pm-tile" style={{ ["--pm-i" as string]: index }}>
              <div className="pm-tile-top">
                <Icon3D name={item.icon} size={40} />
              </div>
              <p className="pm-count">
                <CountUp value={item.credits} />
              </p>
              <p className="pm-noun">Kredi · {item.noun}</p>
              <p className="pm-blurb">{item.blurb}</p>
            </li>
          ))}
        </ul>

        <ul className="pm-extras">
          <li>
            <Check className="h-4 w-4" aria-hidden />
            <span>{CREDIT_POOLS_SENTENCE}</span>
          </li>
          <li>
            <Check className="h-4 w-4" aria-hidden />
            <span>{REOPEN_AND_REFUND_SENTENCE}</span>
          </li>
          <li>
            <Check className="h-4 w-4" aria-hidden />
            <span>{TOPUP_OFFER_LINE}</span>
          </li>
        </ul>

        <TempoMixer />

        <div className="pm-cta">
          <div className="pm-cta-buttons">
            <Link href={primary.href} className="pm-btn pm-btn--plus">
              <Sparkles className="h-4 w-4" aria-hidden />
              {primary.label}
            </Link>
            {secondary ? (
              <Link href={secondary.href} className="pm-btn pm-btn--ghost">
                {secondary.label}
                <ArrowRight className="h-4 w-4" aria-hidden />
              </Link>
            ) : null}
          </div>
          <TrustLine monthlyKurus={monthlyKurus} />
          <p className="pm-fine">
            Krediler işin tarifesinden düşer; podcast {PODCAST_LABEL} sesiyle birlikte tek fiyat.
          </p>
        </div>
      </div>
    </section>
  );
}

const PODCAST_LABEL = `(${creditLabel(PLAN_WORK_BY_ID.podcast.credits)})`;

/** Kısa kart: dört işin kredisi ve tek düğme. */
function PlusMonthCompact({ monthlyKurus, primary, secondary }: PlusMonthProps) {
  const items: PlanWorkId[] = ["lesson", "quiz", "podcast", "video"];
  return (
    <section className="pm-card pm-card--plain" aria-labelledby="pm-card-title">
      <div className="pm-card-glow" aria-hidden />
      <div className="pm-card-body">
        <p className="pm-kicker">
          <span className="pm-live" aria-hidden />
          Plus ile bu ay
        </p>
        <h2 id="pm-card-title" className="pm-card-title">
          Her ay {creditLabel(PLUS_MONTH_CREDITS)}; bütün özellikler açık.
        </h2>
        <ul className="pm-card-counts">
          {items.map((id) => {
            const item = PLAN_WORK_BY_ID[id];
            return (
              <li key={id}>
                <b>
                  <CountUp value={item.credits} />
                </b>
                <span>Kredi · {item.noun}</span>
              </li>
            );
          })}
        </ul>
        <div className="pm-card-actions">
          <Link href={primary.href} className="pm-btn pm-btn--plus">
            <Sparkles className="h-4 w-4" aria-hidden />
            {primary.label}
          </Link>
          {secondary ? (
            <Link href={secondary.href} className="pm-card-link">
              {secondary.label}
              <ArrowRight className="h-3.5 w-3.5" aria-hidden />
            </Link>
          ) : null}
        </div>
        <TrustLine monthlyKurus={monthlyKurus} compact />
      </div>
    </section>
  );
}

/**
 * Fiyat ve güven: aylık fiyatın günlük karşılığı, sonra gerçekten tuttuğumuz iki söz — web aboneliği kendiliğinden
 * yenilenmez (`AUTO_RENEW_SUPPORTED = false`), kart bilgisi PayTR'de kalır.
 */
function TrustLine({
  monthlyKurus,
  compact = false,
}: {
  monthlyKurus: number | null;
  compact?: boolean;
}) {
  const monthlyDay = monthlyKurus ? perDayKurus(monthlyKurus) : null;
  return (
    <ul className={cn("pm-trust", compact && "pm-trust--compact")}>
      {monthlyDay ? (
        <li>
          <ShieldCheck className="h-4 w-4" aria-hidden />
          <span>Günde {formatTry(monthlyDay)}</span>
        </li>
      ) : null}
      <li>
        <Check className="h-4 w-4" aria-hidden />
        <span>Otomatik yenileme yok</span>
      </li>
      <li>
        <Check className="h-4 w-4" aria-hidden />
        <span>Kart bilgisi bize gelmez</span>
      </li>
    </ul>
  );
}

/** "Ayını kur": öğrenci temposunu seçer; ayda kaç kredi ettiğini, Plus'ın ne kadarını tuttuğunu ve uyan paketi görür. */
function TempoMixer() {
  const [tempo, setTempo] = useState<Tempo>(() => ({ ...(TEMPO_PRESETS[0] ?? TEMPO_PRESETS[1]!).tempo }));
  const mix = useMemo(() => tempoMix(tempo), [tempo]);
  const credits = mixCredits(mix);
  const share = mixShare(mix);
  const percent = Math.round(share * 100);
  const fit = packageForMix(mix);
  const sliders: { key: keyof Tempo; label: string; unit: string; max: number; work: PlanWorkId }[] = [
    { key: "lessonsPerDay", label: "Günde ders", unit: "ders", max: 10, work: "lesson" },
    { key: "quizzesPerDay", label: "Günde test", unit: "test", max: 15, work: "quiz" },
    { key: "questionsPerDay", label: "Günde öğretmene soru", unit: "soru", max: 40, work: "chat" },
    { key: "podcastsPerWeek", label: "Haftada podcast", unit: "podcast", max: 14, work: "podcast" },
    { key: "writtenPerWeek", label: "Haftada yazılı deneme", unit: "deneme", max: 7, work: "written" },
    { key: "videosPerMonth", label: "Ayda çizimli video", unit: "video", max: 25, work: "video" },
  ];
  const segments = sliders
    .map((slider) => {
      const item = PLAN_WORK_BY_ID[slider.work];
      const part = ((mix[slider.work] ?? 0) * item.credits) / PLUS_MONTH_CREDITS;
      return { id: slider.work, part, color: WORK_COLOR[slider.work] ?? "#8e98ff", title: item.title };
    })
    .filter((segment) => segment.part > 0);
  const over = share > 1;
  return (
    <div className="pm-mixer" role="group" aria-labelledby="pm-mixer-title">
      <div className="pm-mixer-head">
        <h3 id="pm-mixer-title" className="pm-h3">
          Kendi ayını kur
        </h3>
        <div className="pm-presets" role="group" aria-label="Hazır tempolar">
          {TEMPO_PRESETS.map((preset) => (
            <button key={preset.id} type="button" className="pm-preset" onClick={() => setTempo({ ...preset.tempo })}>
              {preset.label}
            </button>
          ))}
        </div>
      </div>
      <div className="pm-mixer-grid">
        <div className="pm-sliders">
          {sliders.map((slider) => (
            <label key={slider.key} className="pm-slider" style={{ ["--pm-c" as string]: WORK_COLOR[slider.work] }}>
              <span className="pm-slider-row">
                <span>{slider.label}</span>
                <b>{tempo[slider.key]}</b>
              </span>
              <input
                type="range"
                min={0}
                max={slider.max}
                step={1}
                value={tempo[slider.key]}
                onChange={(event) => setTempo((current) => ({ ...current, [slider.key]: Number(event.target.value) }))}
              />
              <span className="pm-slider-month">
                ayda {fmt(mix[slider.work] ?? 0)} {slider.unit}
              </span>
            </label>
          ))}
        </div>
        <div className="pm-meter-box">
          <p className="pm-meter-label">Bu tempo ayda</p>
          <p className={cn("pm-meter-value", over && "pm-meter-value--over")} aria-live="polite">
            {creditLabel(credits)}
          </p>
          <div className="pm-meter" aria-hidden>
            {segments.map((segment) => (
              <span
                key={segment.id}
                title={segment.title}
                style={{ width: `${Math.min(100, segment.part * 100)}%`, background: segment.color }}
              />
            ))}
          </div>
          <p className="pm-meter-note">
            {credits <= 0
              ? "Bir tempo seç; ayda kaç kredi ettiğini gör."
              : over
                ? `Plus'ın aylık kredisini (${creditLabel(PLUS_MONTH_CREDITS)}) aşıyor.`
                : `Plus kredisinin %${percent}${possessiveSuffix(percent)}.`}
          </p>
          <p className="pm-meter-free">
            {credits <= 0
              ? null
              : fit.extra > 0
                ? `Uyan paket: ${fit.name} (${creditLabel(fit.credits)}) ve ${creditLabel(fit.extra)} Ek Kredi.`
                : `Uyan paket: ${fit.name} (${creditLabel(fit.credits)}).`}
          </p>
        </div>
      </div>
    </div>
  );
}

/**
 * Ekrana girince sıfırdan sayar. Sunucu son sayıyı yazar (arama motoru, ekran görüntüsü, betiksiz
 * tarayıcı tam sayıyı görür); hareket azaltma açıksa sayı hiç oynamaz.
 */
function CountUp({ value }: { value: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [shown, setShown] = useState(value);
  useEffect(() => {
    const node = ref.current;
    if (!node || typeof IntersectionObserver === "undefined") return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    let frame = 0;
    const run = () => {
      const started = performance.now();
      const step = (now: number) => {
        const t = Math.min(1, (now - started) / 1400);
        const eased = 1 - Math.pow(1 - t, 3);
        setShown(Math.round(value * eased));
        if (t < 1) frame = requestAnimationFrame(step);
      };
      frame = requestAnimationFrame(step);
    };
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          observer.disconnect();
          run();
        }
      },
      { threshold: 0.4 },
    );
    observer.observe(node);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [value]);
  return (
    <span ref={ref} className="pm-num">
      {fmt(shown)}
    </span>
  );
}

/** Yükseltme kapısındaki kısa satır: Plus'ın aylık kredisi ve dört işin kredisi (`config.ts` tarifesi). */
export function PlusCountsInline() {
  const ids: PlanWorkId[] = ["lesson", "quiz", "podcast", "video"];
  return (
    <div className="pm-inline">
      <p className="pm-inline-label">Plus ile her ay {creditLabel(PLUS_MONTH_CREDITS)} · örnek tarifeler</p>
      <ul>
        {ids.map((id) => {
          const item = PLAN_WORK_BY_ID[id];
          return (
            <li key={id}>
              <b>{fmt(item.credits)}</b>
              <span>Kredi · {item.noun}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
