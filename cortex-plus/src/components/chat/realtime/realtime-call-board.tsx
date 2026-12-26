"use client";

import { useId, useLayoutEffect, useRef, useState, type ReactNode, type Ref } from "react";
import { ArrowDown, Maximize2, MessageCircle, Minimize2, Pencil, Presentation } from "lucide-react";
import { BoardFigure } from "@/components/chat/realtime/board-figure";
import { RichBody } from "@/components/parity/lesson-rich-text";
import { UnicodeFormulaText } from "@/components/parity/unicode-formula";
import { splitTurkishSentences } from "@/lib/text/turkish-sentences";
import { boardItems, boardKicker } from "@/lib/tutor/realtime/call-screen";
import type { LessonBoard } from "@/lib/tutor/realtime/live-board";

type BoardProps = {
  board: LessonBoard;
  status?: ReactNode;
  open: boolean;
  waiting: boolean;
  toggleRef: Ref<HTMLButtonElement>;
  onToggle: () => void;
};

/** Kavram kartında zaten var olan kısa akışları sırayla yaz. Cümlelerden yeni bir ilişki türetme. */
function Concept({ text }: { text: string }) {
  const steps = text.split(/\s+→\s+/u).map(part => part.trim());
  if (steps.length >= 2 && steps.length <= 4 && steps.every(part => /^[\p{L}\p{N} ,’'-]{1,42}$/u.test(part))) {
    return (
      <ol className="cx-call-flow" aria-label="Akış">
        {steps.map((step, index) => (
          <li key={index}>{index > 0 && <ArrowDown size={23} aria-hidden="true" />}{step}</li>
        ))}
      </ol>
    );
  }
  return <p className="cx-call-board-body"><RichBody text={text} inline /></p>;
}

/** Aynı soru boyunca tek defter. Kullanıcının okuduğu satırı yeni bir ses parçasıyla kaydırma. */
export function RealtimeCallBoard({ board, open, waiting, toggleRef, onToggle, status }: BoardProps) {
  const { card, question, spoken } = board;
  const title = card?.title ?? question;
  const match = card?.match;
  const matchId = useId();
  const panelId = useId();
  const [expanded, setExpanded] = useState(false);
  const panel = useRef<HTMLElement>(null);
  const follow = useRef(true);
  const scroll = useRef(0);
  const lines = card ? (card.kind === "summary" ? boardItems(card) : []) : splitTurkishSentences(spoken);

  useLayoutEffect(() => {
    if (open && panel.current) panel.current.scrollTop = scroll.current;
  }, [open]);

  useLayoutEffect(() => {
    follow.current = true;
    scroll.current = 0;
  }, [card?.id]);

  useLayoutEffect(() => {
    const node = panel.current;
    if (node && !card && spoken && follow.current) node.scrollTop = node.scrollHeight;
  }, [spoken, card, open, expanded]);

  return (
    <div className="cx-call-topic" data-open={open} data-expanded={open && expanded}>
      <div className="cx-call-board-tools">
        {status}
        {open && (
          <button
            type="button"
            className="cx-call-board-zoom"
            aria-label={expanded ? "Tahtayı küçült" : "Tahtayı büyüt"}
            aria-controls={panelId}
            onClick={() => setExpanded(!expanded)}
          >
            {expanded ? <Minimize2 size={18} aria-hidden="true" /> : <Maximize2 size={18} aria-hidden="true" />}
          </button>
        )}
        <button
          type="button"
          ref={toggleRef}
          className="cx-call-toggle"
          aria-expanded={open}
          aria-label={open ? "Sohbet · Tahtayı kapat" : undefined}
          title={open ? "Sohbeti göster" : "Tahtaya dön"}
          aria-controls={open ? panelId : undefined}
          aria-describedby={open && match ? matchId : undefined}
          onClick={onToggle}
        >
          {open ? (
            <><MessageCircle size={18} aria-hidden="true" /> Sohbet</>
          ) : (
            <>
              <Presentation size={18} aria-hidden="true" />
              <span>{match ? "Kaynağı ve tahtayı gör" : "Tahtayı aç"}</span>
              <small className="cx-call-sr">{match ? match.name + (match.page ? " · s. " + match.page : "") : title}</small>
            </>
          )}
        </button>
      </div>
      {open && (
        <aside
          key={card?.id ?? "spoken"}
          id={panelId}
          ref={panel}
          className="cx-call-board"
          tabIndex={0}
          data-kind={card?.kind ?? "spoken"}
          aria-label="Ders tahtası"
          onScroll={({ currentTarget: node }) => {
            scroll.current = node.scrollTop;
            follow.current = node.scrollHeight - node.scrollTop - node.clientHeight < 12;
          }}
        >
          <span className="cx-call-board-kicker cx-call-sr">{card ? boardKicker(card.kind) : "TAHTA · ADIMLAR"}</span>
          {card && question && title.trim() !== question && (
            <p className="cx-call-question"><RichBody text={question} inline /></p>
          )}
          <h3 className="cx-call-board-title"><span><RichBody text={title} inline /></span></h3>
          <BoardFigure board={board} />
          {card?.kind === "formula" ? (
            <div className="cx-call-board-formula"><UnicodeFormulaText text={card.body} /></div>
          ) : card?.kind === "concept" ? (
            <Concept text={card.body} />
          ) : lines.length ? (
            <ol className="cx-call-board-list">
              {lines.map((line, index) => {
                const writing = !card && waiting && index === lines.length - 1;
                return (
                  <li key={index} aria-current={writing ? "step" : undefined}>
                    <span className="cx-call-board-number" aria-hidden="true">{index + 1}</span>
                    <div className={/^\$[^$]+\$$/u.test(line) ? "cx-call-board-formula" : undefined}>
                      <UnicodeFormulaText text={line} />
                      {writing && <Pencil className="cx-call-board-pencil" size={14} aria-hidden="true" />}
                    </div>
                  </li>
                );
              })}
            </ol>
          ) : waiting ? <p className="cx-call-board-body" role="status">Açıklama hazırlanıyor…</p> : null}
          {match && (
            <p className="cx-call-match" id={matchId} title={match.name}>
              <span>Eşleşen belge · {match.name}</span>{match.page ? " · s. " + match.page : ""}
            </p>
          )}
        </aside>
      )}
    </div>
  );
}
