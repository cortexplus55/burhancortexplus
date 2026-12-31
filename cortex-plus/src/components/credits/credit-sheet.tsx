"use client";

import { studioScreen } from "@/lib/studio-screen";
import { useEffect, useRef, type ReactNode } from "react";
import { X } from "lucide-react";
import { useDismiss } from "@/lib/ui/use-dismiss";
import "@/styles/credits.css";

const FOCUSABLE = 'summary, a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Kredi pencerelerinin kabı (3 Aralık 2026): masaüstünde ortada 480 px, telefonda alttan tam genişlik (güvenli alan,
 * hedefler ≥ 44 px). Esc ve dışarı dokunuş kapatır; odak tuzağı; kapanınca odak açan öğeye döner (`useDismiss`).
 * Pencere sayfanın üstünde durur: altındaki çalışma (yazılan metin, açık ders) yerinde kalır.
 */
export function CreditSheet({
  studioId,
  titleId,
  title,
  onClose,
  children,
  testId,
}: {
  studioId: 129 | 130;
  titleId: string;
  title: ReactNode;
  onClose: () => void;
  children: ReactNode;
  testId?: string;
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  useDismiss(true, onClose, { initialFocus: closeRef });

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Tab" || !panelRef.current) return;
      const items = [...panelRef.current.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
        item => item.tagName === "SUMMARY" || !item.closest("details:not([open])"),
      );
      if (!items.length) return;
      const first = items[0]!;
      const last = items[items.length - 1]!;
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div className="cx-credit-scrim" onClick={onClose}>
      <div
        ref={panelRef}
        {...studioScreen(studioId)}
        className="cx-credit-sheet cx-surface-1"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        data-testid={testId}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="cx-credit-sheet-head">
          <h2 id={titleId} className="cx-credit-sheet-title">
            {title}
          </h2>
          <button ref={closeRef} type="button" className="cx-credit-close cx-glass" aria-label="Kapat" onClick={onClose}>
            <X aria-hidden />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
