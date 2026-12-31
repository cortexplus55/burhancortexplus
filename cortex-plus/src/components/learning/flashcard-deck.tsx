"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { addDays, istanbulDay } from "@/lib/istanbul-day";
import type { DeckPlan, LibraryRating } from "@/lib/learning/library-card-reviews";
import { finalRetries, spacedRetry } from "@/lib/learning/flashcard-round";
import { Listen } from "@/components/parity/lesson-listen";
import { StudyPrint } from "@/components/learning/study-print";
import { OfflineSave } from "@/components/native/offline-study";
import { Button } from "@/components/ui/button";
import { RichBody } from "@/components/parity/lesson-rich-text";
import { CtaArrow } from "@/components/ui/cta-arrow";
import { cn } from "@/lib/utils";
import "@/styles/flashcard-deck.css";

type Card = { id: string; front: string; back: string };

type Grade = "hard" | "good";

const GRADE_LABEL: Record<Grade, string> = {
  hard: "Tekrar",
  good: "Hatırladım",
};

/**
 * Kütüphanedeki hazır deste.
 *
 * Kayıtlı kartlar ücretsiz. Tekrar turu ilk yanıtı değiştirmez.
 * Yalnız ilk turdaki yanıt takvime gider. Kısa tekrar ikinci değerlendirme değildir.
 */
export function FlashcardDeck({ title, cards, onGrade, dates }: {
  title: string; cards: Card[]; onGrade?: (id: string, knew: boolean) => void; dates?: Record<string,string>;
}) {
  const [index, setIndex] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [answers, setAnswers] = useState<Record<string, boolean>>({});
  const [retries, setRetries] = useState<number[]>([]);
  const touch = useRef<{ x: number; y: number } | null>(null);
  const handledTouchAt = useRef(0);
  const [finished, setFinished] = useState(false);

  const count = cards.length;
  const safeIndex = retries[0] ?? (count ? Math.min(index, count - 1) : 0);
  const card = count ? cards[safeIndex] : null;

  const restart = useCallback(() => {
    setIndex(0);
    setRevealed(false);
    setAnswers({});
    setRetries([]);
    setFinished(false);
  }, []);

  const mark = useCallback(
    (grade: Grade) => {
      if (!count || finished || !revealed) return;
      setRevealed(false);
      if (retries.length) {
        setRetries(retries.slice(1));
        if (retries.length === 1 && index >= count) setFinished(true);
        return;
      }
      onGrade?.(cards[index].id, grade === "good");
      const next = { ...answers, [index]: grade === "good" };
      setAnswers(next);
      setIndex(index + 1);
      if (index + 1 === count) {
        const tail = finalRetries(next, count);
        if (tail.length) setRetries(tail);
        else setFinished(true);
      } else {
        const due = spacedRetry(next, index, count);
        if (due !== null) setRetries([due]);
      }
    },
    [answers, cards, count, finished, index, onGrade, retries, revealed],
  );

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (!count || finished || event.repeat || event.altKey || event.metaKey || event.ctrlKey) return;
      const target = event.target as HTMLElement | null;
      if (target?.isContentEditable || target?.closest("input,textarea,select,[role=textbox]")) return;
      if (event.key === "Enter" || event.key === " ") {
        if (target?.closest("button,a")) return;
        event.preventDefault();
        setRevealed((prev) => !prev);
      }
      if (event.key === "ArrowLeft" || event.key === "1") mark("hard");
      if (event.key === "ArrowRight" || event.key === "2") mark("good");
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [count, finished, mark]);

  if (!card) return null;

  if (finished) {
    return (
      <section className="cs-pay-card p-4">
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-semibold text-[var(--cs-text)]">{title}</h3>
          <span className="text-xs text-[var(--cs-muted)]">
            {count} / {count}
          </span>
        </div>
        <p className="mt-3 text-sm text-[var(--cs-text)]" role="status">
          Deste kapandı.
        </p>
        <p className="mt-1 text-sm text-[var(--cs-muted)]">
          İlk tur · Tekrar: {Object.values(answers).filter(value => !value).length} · Hatırladım: {Object.values(answers).filter(Boolean).length}
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={restart}
            onTouchStart={e => { touch.current = e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null; }}
            onTouchCancel={() => { touch.current = null; }}
            onTouchEnd={e => {
              // Sağa kaydırmayı izleyen ilk dokunuş Chromium’da click üretmeyebilir.
              const start = touch.current;
              touch.current = null;
              const end = e.changedTouches[0];
              if (!start || !end || e.touches.length || Math.hypot(end.clientX - start.x, end.clientY - start.y) > 8) return;
              e.preventDefault();
              restart();
            }}
            className="cs-btn-primary h-9 rounded-full px-5 text-sm font-semibold"
          >
            Bir tur daha
          </button>
        </div>
      </section>
    );
  }

  return (
    <section className="cs-pay-card p-4">
      <div className="flex items-center justify-between gap-2">
        <h3 className="min-w-0 truncate font-semibold text-[var(--cs-text)]">{title}</h3>
        <span className="shrink-0 text-xs text-[var(--cs-muted)]">
          {retries.length ? "Tekrar · " : ""}{safeIndex + 1} / {count}
        </span>
      </div>

      <div className="mt-3 flex justify-center gap-1 overflow-hidden" aria-hidden>
        {cards.map((c, i) => (
          <span
            key={c.id}
            className={cn(
              "h-1.5 rounded-full transition-all duration-200",
              i === safeIndex ? "w-4 bg-[var(--ls-accent,#5b6cff)]" : i < safeIndex ? "w-1.5 bg-[var(--ls-accent,#5b6cff)]/40" : "w-1.5 bg-white/15",
            )}
          />
        ))}
      </div>

      <button
        type="button"
        style={{ touchAction: "pan-y pinch-zoom" }}
        onTouchStart={e => {
          const start = e.touches[0];
          touch.current = e.touches.length === 1 ? {x: start.clientX, y: start.clientY} : null;
        }}
        onTouchCancel={() => { touch.current = null; }}
        onTouchEnd={e => {
          const start = touch.current;
          touch.current = null;
          const end = e.changedTouches[0];
          if (!start || !end || e.touches.length) return;
          const distance = end.clientX - start.x;
          const vertical = end.clientY - start.y;
          // Chromium may omit the click immediately after a swipe. Handle
          // the tap once and ignore only its synthetic compatibility click.
          if (Math.hypot(distance, vertical) <= 8) {
            handledTouchAt.current = Date.now();
            setRevealed(prev => !prev);
            return;
          }
          if (!revealed || Math.abs(distance) < 48 || Math.abs(distance) < 1.5 * Math.abs(vertical)) return;
          handledTouchAt.current = Date.now();
          mark(distance < 0 ? "hard" : "good");
        }}
        onClick={e => {
          if (e.detail && Date.now() - handledTouchAt.current < 350) return;
          setRevealed(prev => !prev);
        }}
        aria-expanded={revealed}
        aria-label={revealed ? "Kartı soruya çevir" : "Kartı cevaba çevir"}
        className="cs-flashcard-scene mt-3 w-full text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--cs-primary)]"
      >
        <div
          className={cn(
            "cs-flashcard-inner",
            revealed && "cs-flashcard-inner--revealed",
          )}
        >
          <div aria-hidden={revealed} className="cs-flashcard-face cs-flashcard-face--front">
            <span className="block text-xs font-medium uppercase tracking-wide text-[var(--cs-muted)]">
              Soru
            </span>
            <span className="mt-2 block break-words text-sm font-medium text-[var(--cs-text)] [overflow-wrap:anywhere]">
              <RichBody text={card.front} inline />
            </span>
            <span className="mt-3 block text-xs text-[var(--cs-muted)]">
              Cevabı görmek için dokun
            </span>
          </div>
          <div aria-hidden={!revealed} className="cs-flashcard-face cs-flashcard-face--back">
            <span className="block text-xs font-medium uppercase tracking-wide text-[var(--cs-muted)]">
              Cevap
            </span>
            <span className="mt-2 block break-words text-sm text-[var(--cs-text)] [overflow-wrap:anywhere]">
              <RichBody text={card.back} inline />
            </span>
          </div>
        </div>
      </button>

      {dates?.[card.id] && <p className="mt-2 text-center text-sm">Bu kartın tekrarı · <Day value={dates[card.id]} /></p>}
      <Listen key={card.id + String(revealed)} className="mt-1 min-h-11 w-full text-sm" text={revealed ? card.back : card.front} />
      <div className="mt-1 grid grid-cols-2 gap-2">
        {(Object.keys(GRADE_LABEL) as Grade[]).map((grade) => (
          <Button
            key={grade}
            type="button"
            variant={grade === "good" ? "default" : "outline"}
            size="sm"
            disabled={!revealed}
            onClick={() => mark(grade)}
            className={cn(
              "min-h-11 w-full",
              grade === "good"
                ? ""
                : "border-[var(--cs-border)] bg-transparent text-[var(--cs-text)] hover:bg-white/5",
            )}
          >
            {GRADE_LABEL[grade]}
          </Button>
        ))}
      </div>
      <p className="mt-2 text-center text-xs text-[var(--cs-muted)]">
        Önce çevir. Sola kaydır veya 1 ile tekrar et. Sağa kaydır veya 2 ile hatırladığını belirt.
      </p>
    </section>
  );
}

export type FlashcardDeckSummary = { id: string; title: string; cards: Card[]; plan?: DeckPlan };
type GradeState = { day: string; input: LibraryRating; status:"saving" | "failed" | "saved" | "stale"; due?:string };
const trDay = (value:string) => new Date(value + "T12:00:00+03:00")
  .toLocaleDateString("tr-TR",{day:"numeric",month:"long",year:"numeric",timeZone:"Europe/Istanbul"});
const Day = ({value}:{value:string}) => <time dateTime={value}>{trDay(value)}</time>;

function schedule(deck: FlashcardDeckSummary, changes: Record<string, GradeState>) {
  const dates = {...deck.plan?.dates};
  for (const card of deck.cards) {
    const change = changes[deck.id + ":" + card.id];
    if (change?.input.setId === deck.id && change.due) dates[card.id] = change.due;
  }
  const days = Array.from(new Set(Object.values(dates))).sort();
  return {dates, days};
}

/** Desteler alt alta açılmaz; biri seçilince o deste çalışılır. */
export function FlashcardLibrary({ decks, today: initialDay = istanbulDay(), onExamReviewSaved }: {
  decks: FlashcardDeckSummary[];
  today?: string;
  /** Soru incelemesi tek kayıtlı kartı açar ve yalnız sunucunun doğruladığı tarihi saklar. */
  onExamReviewSaved?: (cardId: string, due: string) => void;
}) {
  const reviewOnly = Boolean(onExamReviewSaved);
  const [today, setToday] = useState(initialDay);
  useEffect(() => {
    // The OS can suspend the midnight timer. Recheck on foreground and
    // back/forward cache restore without restarting an in-progress round.
    let timer: number;
    function scheduleMidnight() {
      window.clearTimeout(timer);
      const midnight = Date.parse(addDays(istanbulDay(), 1) + "T00:00:00+03:00");
      timer = window.setTimeout(refresh, Math.max(1, midnight - Date.now()));
    }
    function refresh() {
      setToday(istanbulDay());
      scheduleMidnight();
    }
    scheduleMidnight();
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("pageshow", refresh);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("pageshow", refresh);
    };
  }, []);
  // Freeze the selection at the start of the round. Saving a grade changes its
  // date, which must not remove a card mid-swipe or skip the next one.
  function round(deck: FlashcardDeckSummary, changes: Record<string, GradeState>) {
    const { dates } = schedule(deck, changes);
    const due = deck.cards.filter(card => dates[card.id] && dates[card.id] <= today)
      .sort((a,b) => dates[a.id].localeCompare(dates[b.id])).map(card => card.id);
    return { id: deck.id, day: today, due, all: !due.length };
  }
  const [selection, setSelection] = useState(() => decks.length === 1 ? round(decks[0], {}) : null);
  const [selections, setSelections] = useState<Record<string,string>>({});
  const [grades, setGrades] = useState<Record<string, GradeState>>({});
  async function persist(input: LibraryRating, day = today) {
    const change = (status:GradeState["status"], due?:string) => setGrades(previous => ({
      ...previous, [input.setId + ":" + input.cardId]: {input, status, due, day},
    }));
    change("saving");
    try {
      const res = await fetch("/api/learning/flashcards/review", {
        method:"POST", headers:{"Content-Type":"application/json", "X-Card-Review-Day":day}, body:JSON.stringify(input),
      });
      if (res.status === 409 || res.status === 428) return change("stale");
      if (!res.ok) throw new Error();
      const result = await res.json();
      if (!/^\d{4}-\d{2}-\d{2}$/.test(result?.dueOn)) throw new Error();
      change("saved",result.dueOn);
      onExamReviewSaved?.(input.cardId, result.dueOn);
    } catch {
      change("failed");
    }
  }
  const open = decks.find((deck) => deck.id === selection?.id) ?? null;
  if (open && selection) {
    const byId = new Map(open.cards.map(card => [card.id,card]));
    const dueCards = selection.due.flatMap(id => byId.get(id) ?? []);
    const scheduled = !selection.all && dueCards.length > 0;
    const plan = open.plan;
    const exams = plan?.exams.filter(exam => exam.date > today) ?? [];
    const selectedExam = selections[open.id] ?? plan?.suggested ?? "";
    const examId = exams.some(exam => exam.id === selectedExam) ? selectedExam : "";
    const nextRound = selection.day !== today ? round(open, grades) : null;
    const {dates,days} = schedule(open,grades);
    const current = Object.values(grades).filter(row => row.input.setId === open.id && (row.status !== "saved" || row.day === today));
    const failed = current.filter(row=>row.status === "failed");
    return (
      <div className="space-y-3">
        {decks.length > 1 ? (
          <button
            type="button"
            className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-[var(--cs-muted)]"
            onClick={() => setSelection(null)}
          >
            <CtaArrow direction="back" />
            Destelere dön
          </button>
        ) : null}
        {plan && <div className="grid gap-1 text-sm text-[var(--cs-text)]">
          {reviewOnly && examId && <p>{exams[0].label} · {trDay(exams[0].date)}</p>}
          {!reviewOnly && exams.length > 0 && <label className="grid gap-1">Tekrarı sınavdan önce planla
            <select className="min-h-11 min-w-0 max-w-full rounded-xl border border-[var(--cs-border)] bg-[var(--cs-surface)] px-2 text-base"
              disabled={current.length > 0} value={examId}
              onChange={event=>setSelections({...selections,[open.id]:event.currentTarget.value})}>
              <option value="">Sınava bağlama</option>
              {exams.map(exam=><option key={exam.id} value={exam.id}>{exam.label} · {trDay(exam.date)}</option>)}
            </select>
          </label>}
          <p className="text-xs text-[var(--cs-muted)]">Her kartın günlük ilk yanıtı takvime işlenir. Tekrar ücretsizdir.</p>
          {plan.incomplete && <p role="status">Önceki takvimin bir kısmı yüklenemedi.</p>}
        </div>}
        {nextRound && nextRound.due.length > 0 && (
          <button type="button" className="min-h-11 text-sm font-semibold"
            onClick={() => setSelection(nextRound)}>
            Bugünkü tekrarı aç · {nextRound.due.length} kart
          </button>
        )}
        {dueCards.length > 0 && <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
          <strong>{scheduled ? (nextRound ? "Önceki tur" : "Bugünkü tekrar") : "Tüm deste"} · {scheduled ? dueCards.length : open.cards.length} kart</strong>
          {dueCards.length !== open.cards.length && <button type="button" className="min-h-11 font-semibold"
            onClick={() => setSelection({...selection, all: !selection.all})}>
            {scheduled ? "Tüm desteyi aç" : (nextRound ? "Önceki tura dön" : "Bugünkü tekrara dön")}
          </button>}
        </div>}
        <FlashcardDeck key={open.id + selection.day + String(scheduled)} title={open.title} cards={scheduled ? dueCards : open.cards} dates={dates}
          onGrade={plan ? (cardId,knew) => {
            const previous = grades[open.id + ":" + cardId];
            if (!previous || ((previous.status === "saved" || previous.status === "stale") && previous.day !== today)) {
              void persist({setId:open.id, cardId, knew, examId:examId || null});
            }
          } : undefined} />
        {plan && <div className="grid gap-2 text-sm text-[var(--cs-text)]">
          {current.some(row=>row.status === "saving") && <p role="status">Tekrar tarihi kaydediliyor…</p>}
          {current.some(row=>row.status === "stale") && <div role="alert">
            <p>Tekrar tarihi doğrulanamadı. Önceki yanıt yeni bir tekrar olarak kaydedilmedi.</p>
            <button type="button" className="min-h-11 font-semibold" onClick={() => window.location.reload()}>Takvimi yenile</button>
          </div>}
          {failed.length > 0 && <div role="alert">
            <p>{failed.length} kartın tekrar tarihi kaydedilemedi.</p>
            <button type="button" className="min-h-11 font-semibold" onClick={()=>{
              for (const row of failed) void persist(row.input, row.day);
            }}>Kaydı yeniden dene</button>
          </div>}
          {days.length > 0 && (!reviewOnly || days[0] >= today) && <details>
            <summary className="min-h-11 cursor-pointer py-2 font-semibold">Sonraki tekrar · <Day value={days[0]} /></summary>
            {days.map(day=><p key={day}><Day value={day} /> · Kart {open.cards.flatMap((card,i)=>dates[card.id] === day ? [i+1] : []).join(", ")}</p>)}
          </details>}
        </div>}
        {!reviewOnly && <StudyPrint key={open.id} title={open.title} items={open.cards.map((item, i) => ({
          id: item.id, title: "Kart " + (i + 1), text: item.front, answer: item.back,
        }))} />}
        {!reviewOnly && <OfflineSave entry={{ kind: "cards", title: open.title, cards: open.cards }} />}
      </div>
    );
  }
  return (
    <ul className="grid grid-cols-1 gap-3 min-[480px]:grid-cols-2">
      {decks.map(deck => ({ deck, start: round(deck, grades), days: schedule(deck, grades).days }))
        .sort((a,b) => (a.start.due.length ? a.days[0] : "z").localeCompare(b.start.due.length ? b.days[0] : "z"))
        .map(({deck, start, days}) => (
        <li key={deck.id} className="min-w-0">
          <button
            type="button"
            className="flex min-h-16 w-full min-w-0 flex-col items-start gap-1 rounded-2xl border border-[var(--cs-border)] bg-[var(--cs-surface,transparent)] p-4 text-left"
            onClick={() => setSelection(start)}
          >
            <span className="w-full truncate font-semibold text-[var(--cs-text)]">{deck.title}</span>
            <span className="text-sm text-[var(--cs-muted)]">{deck.cards.length} kart</span>
            {start.due.length > 0 ? <span className="text-sm">Bugünkü tekrar · {start.due.length} kart</span> : days.slice(0,1).map(day=><span className="text-sm" key={day}>Sonraki tekrar · <Day value={day} /></span>)}
          </button>
        </li>
      ))}
    </ul>
  );
}
