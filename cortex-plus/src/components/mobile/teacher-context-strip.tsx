"use client";

import { useEffect, useRef, useState } from "react";
import { Dialog } from "@base-ui/react/dialog";
import { Check, ChevronDown, X } from "lucide-react";
import { setNativeBackHandler } from "@/lib/platform/native-back-intercept";
import { triggerHaptic } from "@/lib/platform/native";
import {
  GENERAL_CONTEXT_LABEL,
  TEACHER_CONTEXT_TITLE,
  type TeacherContextOption,
} from "@/lib/mobile/teacher-context";
import "@/styles/mobile.css";

/**
 * Öğretmen ekranının bağlam şeridi (10 Aralık 2026, mobil PR-6; yalnız uygulamada, boş durumda): kapsülün üstünde
 * seçili hazırlık ya da "Genel". Dokununca seçici sayfası (hazırlıklar ve "Genel", işaretli seçim). Seçim yalnız
 * mesajın gittiği bağlamı (`contextPrepId`) değiştirir; konu kilidi yok, öğretmen her soruyu cevaplar.
 */
export function TeacherContextStrip({
  options,
  selectedId,
  onSelect,
}: {
  options: readonly TeacherContextOption[];
  /** Seçili hazırlığın kimliği; "Genel" için null. */
  selectedId: string | null;
  onSelect: (prepId: string | null) => void;
}) {
  const [open, setOpen] = useState(false);
  const stripRef = useRef<HTMLButtonElement>(null);
  const selected = options.find((option) => option.id === selectedId) ?? null;

  useEffect(() => {
    if (!open) return;
    setNativeBackHandler(() => {
      setOpen(false);
      return true;
    });
    return () => setNativeBackHandler(null);
  }, [open]);

  const choose = (id: string | null) => {
    void triggerHaptic("light");
    onSelect(id);
    setOpen(false);
  };

  const row = (id: string | null, title: string, detail: string | null) => {
    const on = id === (selected?.id ?? null);
    return (
      <li key={id ?? "genel"}>
        <button
          type="button"
          role="radio"
          aria-checked={on}
          className="cxm-ctx-row"
          data-on={on || undefined}
          onClick={() => choose(id)}
        >
          <span className="cxm-ctx-row-text">
            <strong>{title}</strong>
            {detail ? <span>{detail}</span> : null}
          </span>
          {on ? <Check aria-hidden className="cxm-ctx-check" /> : null}
        </button>
      </li>
    );
  };

  return (
    <>
      <button
        ref={stripRef}
        type="button"
        className="cxm-ctx-strip"
        aria-haspopup="dialog"
        aria-label={`Bağlam: ${selected ? selected.title : GENERAL_CONTEXT_LABEL}. Değiştir`}
        onClick={() => setOpen(true)}
        data-teacher-context
      >
        <span
          className="cxm-ctx-dot"
          data-general={selected ? undefined : true}
          aria-hidden
        />
        <span className="cxm-ctx-label">
          {selected ? selected.title : GENERAL_CONTEXT_LABEL}
        </span>
        <ChevronDown aria-hidden className="cxm-ctx-chev" />
      </button>
      <Dialog.Root open={open} onOpenChange={setOpen}>
        <Dialog.Portal>
          <Dialog.Backdrop className="cxm-sheet-backdrop" />
          <Dialog.Popup
            className="cxm-sheet"
            finalFocus={stripRef}
            data-context-sheet
          >
            <div className="cxm-sheet-grip" aria-hidden />
            <div className="cxm-sheet-head">
              <Dialog.Title render={<h2 />}>
                {TEACHER_CONTEXT_TITLE}
              </Dialog.Title>
              <Dialog.Close className="cxm-sheet-close" aria-label="Kapat">
                <X aria-hidden />
              </Dialog.Close>
            </div>
            <div className="cxm-sheet-body">
              <ul
                className="cxm-ctx-list"
                role="radiogroup"
                aria-label={TEACHER_CONTEXT_TITLE}
              >
                {row(null, GENERAL_CONTEXT_LABEL, "Her konudan sor")}
                {options.map((option) =>
                  row(option.id, option.title, option.detail),
                )}
              </ul>
            </div>
          </Dialog.Popup>
        </Dialog.Portal>
      </Dialog.Root>
    </>
  );
}
