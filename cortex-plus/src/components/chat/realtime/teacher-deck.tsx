"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { RichBody } from "@/components/parity/lesson-rich-text";
import type { DeckState } from "@/lib/tutor/deck-types";
import "@/styles/teacher-deck.css";

type Deck = Extract<DeckState, { status: "ready" }>["deck"];

function Practice({ deck }: { deck: Deck }) {
  const [index, setIndex] = useState(0);
  const [answer, setAnswer] = useState<boolean | null>(null);
  const [score, setScore] = useState(0);
  const question = useRef<HTMLDivElement>(null);
  const feedback = useRef<HTMLDivElement>(null);
  const interacted = useRef(false);
  const quiz = deck.kind === "true_false";
  const card = deck.cards[index];
  const revealed = answer !== null;
  const last = index === deck.cards.length - 1;

  // Kartlar sesli sohbet sürerken de gelebilir. Yalnız öğrencinin kendi
  // etkileşimi üzerine odak taşı ve sayfanın geri kalanını kaydırma.
  useLayoutEffect(() => {
    if (!interacted.current) return;
    const target = revealed ? feedback.current : question.current;
    if (!target) return;
    target.focus({ preventScroll: true });
    const panel = target.closest<HTMLElement>(".cx-teacher-deck");
    if (panel) {
      panel.scrollTop = 0;
      if (revealed && target.getBoundingClientRect().bottom > panel.getBoundingClientRect().bottom) {
        panel.scrollTop = target.getBoundingClientRect().top - panel.getBoundingClientRect().top - 10;
      }
    }
  }, [index, revealed]);

  if (!card || (quiz && typeof card.correct !== "boolean")) {
    return <p role="alert">Kart bilgisi eksik. Yeni bir set isteyebilirsin.</p>;
  }

  const choose = (choice: boolean) => {
    if (revealed) return;
    interacted.current = true;
    if (quiz && choice === card.correct) setScore(score + 1);
    setAnswer(choice);
  };
  const next = () => {
    if (!revealed) return;
    if (last) setScore(0);
    setAnswer(null);
    setIndex(last ? 0 : index + 1);
  };

  return (
    <div className="cx-deck-study" onKeyDown={(event) => {
      if (event.key !== "ArrowRight" || !revealed || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      event.preventDefault();
      if (!event.repeat) next();
    }}>
      <div ref={question} className="cx-deck-question" tabIndex={-1}>
        <span className="cx-deck-counter">Kart {index + 1} / {deck.cards.length}</span>
        <div className="cx-deck-face"><RichBody text={card.front} topicHint={deck.topic} /></div>
      </div>
      {revealed ? (
        <>
          <div ref={feedback} tabIndex={-1} className="cx-deck-answer" data-miss={quiz && answer !== card.correct}>
            <strong>{!quiz ? "Yanıt" : answer === card.correct ? "Doğru bildin" :
              card.correct ? "Bu ifade doğru" : "Bu ifade yanlış"}</strong>
            <div className="cx-deck-face"><RichBody text={card.back} topicHint={deck.topic} /></div>
            {quiz && last ? <p className="cx-deck-score">{deck.cards.length} kartta {score} doğru</p> : null}
          </div>
          <div className="cx-deck-controls">
            {!quiz ? <button type="button" onClick={() => setAnswer(null)}>Gizle</button> : null}
            <button type="button" className="cx-deck-primary" onClick={next}>{last ? "Baştan çalış" : "Sonraki kart"}</button>
          </div>
        </>
      ) : (
        <div className="cx-deck-controls">
          {quiz ? (
            <>
              <button type="button" onClick={() => choose(true)}>Doğru</button>
              <button type="button" onClick={() => choose(false)}>Yanlış</button>
            </>
          ) : <button type="button" className="cx-deck-primary" onClick={() => choose(true)}>Yanıtı göster</button>}
        </div>
      )}
    </div>
  );
}

export function TeacherDeck({ state, onDismiss }: { state: DeckState; onDismiss?: () => void }) {
  const kind = state.status === "error" ? null : state.status === "ready" ? state.deck.kind : state.kind;
  const label = !kind ? "Kart çalışması" : kind === "true_false" ? "Doğru / Yanlış" : "Bilgi kartları";
  return (
    <section className="cx-teacher-deck" data-status={state.status} aria-label={label} tabIndex={0}>
      <div className="cx-deck-top">
        <div className="cx-deck-meta">
          <span>{label}</span>
          {state.status === "ready" ? <span>{state.deck.credits.toLocaleString("tr-TR")} Kredi</span> : null}
        </div>
        {onDismiss ? (
          <button type="button" className="cx-deck-close" aria-label="Kartları kapat" onClick={onDismiss}>
            <X size={18} aria-hidden="true" />
          </button>
        ) : null}
      </div>
      {state.status === "loading" ? (
        <p role="status">{state.topic} için {state.count} kart hazırlanıyor…</p>
      ) : state.status === "error" ? (
        <p role="alert">{state.message || "Kartlar hazırlanamadı. Yeniden deneyebilirsin."}</p>
      ) : (
        <>
          <p className="cx-deck-topic">{state.deck.topic}</p>
          <Practice key={state.deck.setId} deck={state.deck} />
        </>
      )}
    </section>
  );
}
