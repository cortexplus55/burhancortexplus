"use client";

import { useId, useLayoutEffect, useRef, useState, type Ref } from "react";
import { BookOpen, ChevronRight, Maximize2, Minimize2, NotebookPen, Pencil, X } from "lucide-react";
import { RichBody } from "@/components/parity/lesson-rich-text";
import { UnicodeFormulaText } from "@/components/parity/unicode-formula";
import { splitTurkishSentences } from "@/lib/text/turkish-sentences";
import { boardItems, boardKicker } from "@/lib/tutor/realtime/call-screen";
import type { LessonBoard } from "@/lib/tutor/realtime/live-board";

type BoardProps = {
  board: LessonBoard;
  open: boolean;
  waiting: boolean;
  toggleRef: Ref<HTMLButtonElement>;
  onToggle: () => void;
};

/** Aynı soru boyunca tek defter. Kullanıcının okuduğu satırı yeni bir ses parçasıyla kaydırma. */
export function RealtimeCallBoard({ board, open, waiting, toggleRef, onToggle }: BoardProps) {
  const { card, question, spoken } = board;
  const title = card?.title ?? question;
  const match = card?.match;
  const matchId = useId();
  const panelId = useId();
  const [expanded, setExpanded] = useState(false);
  const panel = useRef<HTMLElement>(null);
  const follow = useRef(true);
  const lines = card ? (card.kind === "summary" ? boardItems(card) : []) : splitTurkishSentences(spoken);

  useLayoutEffect(() => {
    follow.current = true;
  }, [open, card?.id]);

  useLayoutEffect(() => {
    const node = panel.current;
    if (node && !card && spoken && follow.current) node.scrollTop = node.scrollHeight;
  }, [spoken, card, open, expanded]);

  return (
    <div className="cx-call-topic" data-open={open} data-expanded={open && expanded}>
      <div className="cx-call-board-tools">
        {open && (
          <>
            <div className="cx-call-board-heading">
              <NotebookPen size={16} aria-hidden="true" />
              <span className="cx-call-board-kicker">{card ? boardKicker(card.kind) : "TAHTA · ADIMLAR"}</span>
            </div>
            <button
              type="button"
              className="cx-call-board-zoom"
              aria-label={expanded ? "Tahtayı küçült" : "Tahtayı büyüt"}
              aria-controls={panelId}
              onClick={() => setExpanded(!expanded)}
            >
              {expanded ? <Minimize2 size={17} aria-hidden="true" /> : <Maximize2 size={17} aria-hidden="true" />}
            </button>
          </>
        )}
        <button
          type="button"
          ref={toggleRef}
          className="cx-call-toggle"
          aria-expanded={open}
          aria-label={open ? "Tahtayı kapat" : undefined}
          aria-controls={open ? panelId : undefined}
          aria-describedby={open && match ? matchId : undefined}
          onClick={onToggle}
        >
          {open ? <X size={20} aria-hidden="true" /> : (
            <>
              <BookOpen size={18} aria-hidden="true" />
              <span>
                <strong>{match ? "Kaynağı ve tahtayı gör" : "Tahtayı aç"}</strong>
                <small>{match ? match.name + (match.page ? " · s. " + match.page : "") : title}</small>
              </span>
              <ChevronRight size={18} aria-hidden="true" />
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
            follow.current = node.scrollHeight - node.scrollTop - node.clientHeight < 12;
          }}
        >
          <h3 className="cx-call-board-title"><span><RichBody text={title} inline /></span></h3>
          {card?.kind === "formula" ? (
            <div className="cx-call-board-formula"><UnicodeFormulaText text={card.body} /></div>
          ) : card?.kind === "concept" ? (
            <p className="cx-call-board-body"><RichBody text={card.body} inline /></p>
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
