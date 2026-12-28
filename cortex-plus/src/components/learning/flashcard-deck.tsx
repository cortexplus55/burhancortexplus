"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { finalRetries, spacedRetry } from "@/lib/learning/flashcard-round";
import { Listen } from "@/components/parity/lesson-listen";
import { StudyPrint } from "@/components/learning/study-print";
import { OfflineSave } from "@/components/native/offline-study";
import { Button } from "@/components/ui/button";
import { RichBody } from "@/components/parity/lesson-rich-text";
import { CtaArrow } from "@/components/ui/cta-arrow";
import { cn } from "@/lib/utils";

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
 * Oturum sayacı yeter; kartların defteri yanlışlar defteri değil.
 */
export function FlashcardDeck({ title, cards }: { title: string; cards: Card[] }) {
  const [index, setIndex] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [answers, setAnswers] = useState<Record<string, boolean>>({});
  const [retries, setRetries] = useState<number[]>([]);
  const touch = useRef<{ x: number; y: number } | null>(null);
  const swipeAt = useRef(0);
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
    [answers, count, finished, index, retries, revealed],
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
          touch.current = revealed && e.touches.length === 1 ? {x: start.clientX, y: start.clientY} : null;
        }}
        onTouchCancel={() => { touch.current = null; }}
        onTouchEnd={e => {
          const start = touch.current;
          touch.current = null;
          const end = e.changedTouches[0];
          if (!start || !end || e.touches.length) return;
          const distance = end.clientX - start.x;
          if (Math.abs(distance) < 48 || Math.abs(distance) < 1.5 * Math.abs(end.clientY - start.y)) return;
          swipeAt.current = Date.now();
          mark(distance < 0 ? "hard" : "good");
        }}
        onClick={e => {
          if (e.detail && Date.now() - swipeAt.current < 350) return;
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
          <div className="cs-flashcard-face cs-flashcard-face--front">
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
          <div className="cs-flashcard-face cs-flashcard-face--back">
            <span className="block text-xs font-medium uppercase tracking-wide text-[var(--cs-muted)]">
              Cevap
            </span>
            <span className="mt-2 block break-words text-sm text-[var(--cs-text)] [overflow-wrap:anywhere]">
              <RichBody text={card.back} inline />
            </span>
          </div>
        </div>
      </button>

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

export type FlashcardDeckSummary = { id: string; title: string; cards: Card[] };

/** Desteler alt alta açılmaz; biri seçilince o deste çalışılır. */
export function FlashcardLibrary({ decks }: { decks: FlashcardDeckSummary[] }) {
  const [openId, setOpenId] = useState<string | null>(decks.length === 1 ? decks[0]?.id ?? null : null);
  const open = decks.find((deck) => deck.id === openId) ?? null;
  if (open) {
    return (
      <div className="space-y-3">
        {decks.length > 1 ? (
          <button
            type="button"
            className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-[var(--cs-muted)]"
            onClick={() => setOpenId(null)}
          >
            <CtaArrow direction="back" />
            Destelere dön
          </button>
        ) : null}
        <FlashcardDeck title={open.title} cards={open.cards} />
        <StudyPrint key={open.id} title={open.title} items={open.cards.map((item, i) => ({
          id: item.id, title: "Kart " + (i + 1), text: item.front, answer: item.back,
        }))} />
        <OfflineSave entry={{ kind: "cards", title: open.title, cards: open.cards }} />
      </div>
    );
  }
  return (
    <ul className="grid grid-cols-1 gap-3 min-[480px]:grid-cols-2">
      {decks.map((deck) => (
        <li key={deck.id} className="min-w-0">
          <button
            type="button"
            className="flex min-h-16 w-full min-w-0 flex-col items-start gap-1 rounded-2xl border border-[var(--cs-border)] bg-[var(--cs-surface,transparent)] p-4 text-left"
            onClick={() => setOpenId(deck.id)}
          >
            <span className="w-full truncate font-semibold text-[var(--cs-text)]">{deck.title}</span>
            <span className="text-sm text-[var(--cs-muted)]">{deck.cards.length} kart</span>
          </button>
        </li>
      ))}
    </ul>
  );
}
