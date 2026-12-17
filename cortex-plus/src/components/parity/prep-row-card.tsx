"use client";

import { useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import Link from "next/link";
import { MoreHorizontal, Trash2 } from "lucide-react";
import { PrepDeleteButton, PREP_DELETE_COPY } from "@/components/parity/prep-delete-button";
import { useDismiss } from "@/lib/ui/use-dismiss";
import { clampPercent, trPercent } from "@/lib/format/percent";
import type { ExamPrepCard } from "@/components/parity/exam-prep";
import "@/styles/prep-rows.css";

/*
  Sınavlar listesinin satır kartı (P6, 17 Aralık 2026, denetim planı; bayrak `ui.v2.sinavlar`). Tek yüzey: kartın içinde
  ikinci yüzey ve alt bant yok. Solda mono ders adı ve başlık, altında gün, konu ve sıradaki adım; sağda büyük yüzde ve
  küçük alt etiket; en altta 6 px hedef çubuğu (tutamak yok, hedef ince bir çentik). Bütün kart hazırlığa gider.
  Silme "…" menüsünde ve telefonda sola kaydırınca; ikisi de aynı onay penceresini açar (yanlışlıkla silinmez).
*/

/** Sola kaydırmanın açtığı eşik (px) ve geri kapatan sağa kaydırma. */
const SWIPE_OPEN_PX = 48;
const SWIPE_CLOSE_PX = 24;

export const PREP_ROW_PROGRESS_LABEL = "Tamamlama";
export const PREP_ROW_DONE_LABEL = "Bitti";

function validTarget(target: number | null): number | null {
  return target != null && target > 0 && target <= 100 ? clampPercent(target) : null;
}

export function PrepRowCard({ card }: { card: ExamPrepCard }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [swiped, setSwiped] = useState(false);
  const moreRef = useRef<HTMLButtonElement | null>(null);
  const drag = useRef<{ x: number; y: number; moved: boolean } | null>(null);
  const suppressClick = useRef(false);
  useDismiss(menuOpen, () => setMenuOpen(false));

  const finished = card.topicsTotal > 0 && card.topicsDone === card.topicsTotal;
  const href = card.next && !finished ? card.next.href : card.continueHref;
  const pct = clampPercent(card.progressPct);
  const target = validTarget(card.targetScore);

  function onPointerDown(event: ReactPointerEvent) {
    if (event.pointerType !== "touch") {
      // Fare ve kalem kartı kaydırmaz; yarım kalan dokunma sürüklemesi de unutulur.
      drag.current = null;
      return;
    }
    drag.current = { x: event.clientX, y: event.clientY, moved: false };
  }
  function onPointerMove(event: ReactPointerEvent) {
    const start = drag.current;
    if (!start) return;
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    // Dikey kaydırma sayfanındır; yalnız belirgin yatay hareket kartı kaydırır.
    if (Math.abs(dx) < 12 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
    start.moved = true;
    if (dx <= -SWIPE_OPEN_PX) setSwiped(true);
    else if (dx >= SWIPE_CLOSE_PX) setSwiped(false);
  }
  function onPointerEnd() {
    if (drag.current?.moved) suppressClick.current = true;
    drag.current = null;
  }
  function openConfirm() {
    setMenuOpen(false);
    setConfirmOpen(true);
  }

  return (
    <article className="cx-prep-row" data-swiped={swiped || undefined} data-menu={menuOpen || undefined}>
      <div
        className="cx-prep-row-track"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerEnd}
        onPointerCancel={onPointerEnd}
      >
        <Link
          href={href}
          className="cx-prep-row-main"
          onClick={(event) => {
            // Kaydırma hareketinin sonundaki dokunuş kartı açmasın.
            if (suppressClick.current || swiped) {
              event.preventDefault();
              suppressClick.current = false;
              if (swiped) setSwiped(false);
            }
          }}
        >
          <span className="cx-prep-row-text">
            {card.examType ? <span className="cx-prep-row-subject">{card.examType}</span> : null}
            <span className="cx-prep-row-title">{card.title}</span>
            <span className="cx-prep-row-meta">
              {card.daysLabel ? (
                <>
                  {card.daysLabel}
                  <span aria-hidden> · </span>
                </>
              ) : null}
              {card.topicsDone} / {card.topicsTotal} konu
            </span>
            {card.next && !finished ? (
              <span className="cx-prep-row-next" data-kind={card.next.kind}>
                Sıradaki: {card.next.kindLabel} · {card.next.heading}
              </span>
            ) : null}
          </span>
          <span className="cx-prep-row-score">
            <strong>{trPercent(pct)}</strong>
            <small>{finished ? PREP_ROW_DONE_LABEL : PREP_ROW_PROGRESS_LABEL}</small>
          </span>
          <span className="cx-prep-row-bar" aria-hidden>
            <i style={{ width: `${pct}%` }} />
            {target != null ? <b style={{ left: `${target}%` }} /> : null}
          </span>
          {target != null ? <span className="sr-only">Hedef puan {trPercent(target)}</span> : null}
        </Link>
      </div>
      <button
        ref={moreRef}
        type="button"
        className="cx-prep-row-more"
        aria-label={`Seçenekler: ${card.title}`}
        aria-haspopup="menu"
        aria-expanded={menuOpen}
        onClick={() => setMenuOpen((open) => !open)}
      >
        <MoreHorizontal aria-hidden />
      </button>
      {menuOpen ? (
        <div className="cx-prep-row-menu" role="menu" aria-label={`Seçenekler: ${card.title}`}>
          <button type="button" role="menuitem" className="cx-prep-row-menu-item" data-danger="true" onClick={openConfirm}>
            <Trash2 aria-hidden />
            {PREP_DELETE_COPY.trigger}
          </button>
        </div>
      ) : null}
      {swiped ? (
        <button type="button" className="cx-prep-row-swipe-delete" aria-label={`${PREP_DELETE_COPY.trigger}: ${card.title}`} onClick={openConfirm}>
          <Trash2 aria-hidden />
          Sil
        </button>
      ) : null}
      <PrepDeleteButton
        prepId={card.id}
        title={card.title}
        variant="icon"
        open={confirmOpen}
        onOpenChange={(open) => {
          setConfirmOpen(open);
          if (!open) setSwiped(false);
        }}
        returnFocusRef={moreRef}
      />
    </article>
  );
}
