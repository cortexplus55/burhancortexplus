"use client";

import { useMemo, useRef } from "react";
import Link from "next/link";
import { NotebookPen, RotateCcw, X } from "lucide-react";
import { RichBody } from "@/components/parity/lesson-rich-text";
import { LiveWords } from "@/components/parity/live-notebook/live-words";
import { LIVE_COPY, LivePen } from "@/components/parity/live-notebook/live-controls";
import { useLiveWriting } from "@/components/parity/live-notebook/use-live-writing";
import { BOARD_COPY } from "@/lib/board/copy";
import "@/styles/live-notebook.css";
import "@/styles/board.css";
import { BOARD_FONT_CLASS } from "@/components/board/board-fonts";

/**
 * Tahta çizimi hazırlanamadığında düz anlatım (11 Aralık 2026): aynı anlatım Canlı Defter kalemiyle kelime kelime yazılır
 * (formül tek parça). Tahtanın üst çubuğu ve kapatma düğmesi aynı; altta takip sorusu bugünkü tahtayla aynı yoldan.
 */
export function BoardNotebook({
  title,
  text,
  teacherName,
  closeHref,
  onOpenNotebook,
  children,
}: {
  title: string;
  text: string;
  teacherName: string;
  closeHref: string;
  onOpenNotebook?: () => void;
  children?: React.ReactNode;
}) {
  const scopeRef = useRef<HTMLDivElement | null>(null);
  const penRef = useRef<HTMLSpanElement | null>(null);
  const reduced = typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const paragraphs = useMemo(() => text.split(/\n{2,}/).map((part) => part.trim()).filter(Boolean), [text]);
  const writing = useLiveWriting(scopeRef, penRef, {
    enabled: true,
    stepKey: `board-notebook:${title}`,
    typeable: true,
    autoplay: true,
    speed: 1,
    reducedMotion: reduced,
    follow: "nearest",
  });

  return (
    <div className={`cx-board ${BOARD_FONT_CLASS}`} data-status="notebook">
      <header className="cx-board-top">
        <Link href={closeHref} className="cx-board-icon" aria-label={BOARD_COPY.close}>
          <X aria-hidden />
        </Link>
        <div className="cx-board-heading">
          <p className="cx-board-title">{BOARD_COPY.title}</p>
          <span className="cx-board-badge">{BOARD_COPY.fallbackKicker}</span>
        </div>
        {onOpenNotebook && (
          <button type="button" className="cx-board-icon" aria-label="Matematik defteri" aria-haspopup="dialog" onClick={onOpenNotebook}>
            <NotebookPen aria-hidden />
          </button>
        )}
        {writing.phase === "done" ? (
          <button type="button" className="cx-board-icon" aria-label={LIVE_COPY.replay} title={LIVE_COPY.replay} onClick={writing.replay}>
            <RotateCcw aria-hidden />
          </button>
        ) : writing.phase === "playing" ? (
          <button type="button" className="cx-board-icon cx-board-icon--text" onClick={writing.showAll}>
            {LIVE_COPY.showAll}
          </button>
        ) : (
          <span className="cx-board-spacer" aria-hidden />
        )}
      </header>
      <p className="cx-board-notice">{BOARD_COPY.fallbackNote}</p>
      <div className="cx-board-notebook">
        <div ref={scopeRef} className="cx-board-notebook-inner" aria-label={`${teacherName} · ${title}`}>
          <h1 className="cx-board-notebook-title">{title}</h1>
          <LiveWords>
            {paragraphs.map((paragraph, index) => (
              <div key={index} className="cx-board-notebook-p">
                <RichBody text={paragraph} />
              </div>
            ))}
          </LiveWords>
          <LivePen ref={penRef} />
        </div>
      </div>
      {children ? <div className="cx-board-dock">{children}</div> : null}
    </div>
  );
}
