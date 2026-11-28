"use client";

import { useEffect, useId, useRef, useSyncExternalStore, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { GraduationCap, X } from "lucide-react";
import "@/styles/coach-drawer.css";

/*
  "Eğitmene Sor" (29 Kasım 2026, ürün sahibinin isteği): test, doğru/yanlış, kart ve sözlü ekranının altındaki sabit
  eğitmen kartı kalktı. Eğitmen, "İşlem Tahtası"nın yanındaki düğmeyle açılan çekmecede: telefonda (ve tablette)
  alttan açılan sayfa, masaüstünde sağda yan panel. Sohbet soruya bağlı ve oturum boyunca durur (kapatıp açınca da),
  sonraki soruya geçince o sorunun konuşması görünür. İçerik, istekler ve ipucu sayımı `ExamNodeCoach`ta aynen.
*/

export const COACH_ASK_LABEL = "Eğitmene Sor";
export const COACH_DRAWER_ID = "cp-coach-drawer";
/** Bu genişliğin altında alttan açılan sayfa (modal), üstünde sağda yan panel (soru açık kalır). */
export const COACH_SHEET_QUERY = "(max-width: 1023px)";

function subscribeMedia(onChange: () => void) {
  if (typeof window === "undefined" || !window.matchMedia) return () => {};
  const query = window.matchMedia(COACH_SHEET_QUERY);
  query.addEventListener?.("change", onChange);
  return () => query.removeEventListener?.("change", onChange);
}

/** Telefonda ve tablette alttan sayfa. Tarayıcı ölçemiyorsa (test ortamı) sayfa sayılır. */
function useSheetLayout(): boolean {
  return useSyncExternalStore(
    subscribeMedia,
    () => (typeof window !== "undefined" && window.matchMedia ? window.matchMedia(COACH_SHEET_QUERY).matches : true),
    () => true,
  );
}

const noop = () => () => {};
function useMounted(): boolean {
  return useSyncExternalStore(
    noop,
    () => true,
    () => false,
  );
}

export function CoachAskButton({
  expanded,
  active,
  onClick,
}: {
  expanded: boolean;
  /** Bu soruda eğitmenle konuşma var: düğmede küçük nokta. */
  active: boolean;
  onClick: () => void;
}) {
  const noteId = useId();
  // Açıklama düğmenin dışında: düğmenin adı her zaman "Eğitmene Sor" kalır, sohbet bilgisi açıklama olarak okunur.
  return (
    <>
      <button
        type="button"
        className="cp-coach-ask"
        aria-haspopup="dialog"
        aria-expanded={expanded}
        aria-controls={COACH_DRAWER_ID}
        aria-describedby={active ? noteId : undefined}
        data-active={active ? "true" : undefined}
        data-testid="coach-ask"
        onClick={onClick}
      >
        <GraduationCap aria-hidden className="cp-coach-ask-icon" />
        {COACH_ASK_LABEL}
        {active ? <span className="cp-coach-ask-dot" aria-hidden /> : null}
      </button>
      {active ? (
        <span id={noteId} className="sr-only">
          Bu soruda eğitmenle sohbetin var.
        </span>
      ) : null}
    </>
  );
}

const FOCUSABLE = 'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Çekmece. Kapalıyken de DOM'da kalır (`hidden`): yazılan mesaj, bekleyen cevap ve sohbet kaybolmaz.
 * Sayfa (telefon/tablet): arka plan karartılır, dışarı dokunuş ve Escape kapatır, odak içeride döner, sayfa kaymaz,
 * yazma alanı klavyenin üstünde kalır. Yan panel (masaüstü): soru açık ve tıklanabilir kalır; Escape kapatır.
 * Kapanınca odak açan düğmeye döner.
 */
export function CoachDrawer({
  open,
  onClose,
  title,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
}) {
  const titleId = useId();
  const layerRef = useRef<HTMLDivElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const returnRef = useRef<HTMLElement | null>(null);
  const closeRef = useRef(onClose);
  const sheet = useSheetLayout();
  const mounted = useMounted();

  useEffect(() => {
    closeRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!open) return;
    const active = document.activeElement;
    returnRef.current =
      active instanceof HTMLElement && active !== document.body
        ? active
        : document.querySelector<HTMLElement>(".cp-coach-ask");
    const frame = requestAnimationFrame(() => {
      const panel = panelRef.current;
      panel?.focus({ preventScroll: true });
      // Kapalıyken gelen cevap da görünsün: konuşma son mesajda açılır.
      const log = panel?.querySelector<HTMLElement>(".cp-exam-coach-log");
      if (log) log.scrollTop = log.scrollHeight;
    });
    const root = document.documentElement;
    const mode = sheet ? "cx-coach-sheet-open" : "cx-coach-side-open";
    root.classList.add(mode);

    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        closeRef.current();
        return;
      }
      if (event.key !== "Tab" || !sheet) return;
      const panel = panelRef.current;
      if (!panel) return;
      const items = Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((node) => node.offsetParent !== null || node === document.activeElement);
      if (!items.length) return;
      const first = items[0]!;
      const last = items[items.length - 1]!;
      if (event.shiftKey && (document.activeElement === first || document.activeElement === panel)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }
    document.addEventListener("keydown", onKey);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener("keydown", onKey);
      root.classList.remove(mode);
      const back = returnRef.current;
      if (back && document.contains(back)) back.focus({ preventScroll: true });
    };
  }, [open, sheet]);

  // Klavye açılınca (iOS görünür alanı küçülür) yazma alanı klavyenin üstünde kalsın.
  useEffect(() => {
    const layer = layerRef.current;
    const viewport = typeof window !== "undefined" ? window.visualViewport : null;
    if (!open || !sheet || !layer || !viewport) return;
    const update = () => {
      const inset = Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop);
      layer.style.setProperty("--cp-coach-kb", `${Math.round(inset)}px`);
      layer.style.setProperty("--cp-coach-vh", `${Math.round(viewport.height)}px`);
    };
    update();
    viewport.addEventListener("resize", update);
    viewport.addEventListener("scroll", update);
    return () => {
      viewport.removeEventListener("resize", update);
      viewport.removeEventListener("scroll", update);
      layer.style.removeProperty("--cp-coach-kb");
      layer.style.removeProperty("--cp-coach-vh");
    };
  }, [open, sheet]);

  if (!mounted) return null;
  return createPortal(
    <div ref={layerRef} className="cp-coach-layer" data-layout={sheet ? "sheet" : "side"} hidden={!open} data-testid="coach-drawer">
      {sheet ? <div className="cp-coach-scrim" aria-hidden onClick={() => closeRef.current()} data-testid="coach-scrim" /> : null}
      <div
        ref={panelRef}
        id={COACH_DRAWER_ID}
        className="cp-coach-panel"
        role="dialog"
        aria-modal={sheet ? "true" : "false"}
        aria-labelledby={titleId}
        tabIndex={-1}
      >
        {sheet ? <span className="cp-coach-handle" aria-hidden /> : null}
        <header className="cp-coach-panel-head">
          <span className="cp-coach-panel-mark" aria-hidden>
            <GraduationCap />
          </span>
          <h2 id={titleId} className="cp-coach-panel-title">
            {title}
          </h2>
          <button type="button" className="cp-coach-close" aria-label="Eğitmeni kapat" onClick={() => closeRef.current()}>
            <X aria-hidden />
          </button>
        </header>
        <div className="cp-coach-panel-body">{children}</div>
      </div>
    </div>,
    document.body,
  );
}
