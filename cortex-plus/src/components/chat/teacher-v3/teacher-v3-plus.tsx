"use client";

import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from "react";
import { ArrowLeft, Atom, Brush, Camera, Check, ChevronRight, Mic, PenLine, Plus, Presentation, Search, Upload } from "lucide-react";
import { MORE_COMMANDS } from "@/lib/teacher/more-commands";
import { TEACH_MODE_V2_OPTIONS, type TeachModeV2 } from "@/lib/learning/tutor-style";

/** Menüdeki dosya ekleme satırının adı (yükleme penceresinin başlığıyla aynı). */
export const PLUS_UPLOAD_LABEL = "Fotoğraf, PDF veya ders notu yükle";

export type PlusMenuActions = {
  onUpload: () => void;
  onCamera: () => void;
  onDictate: () => void;
  onTable: () => void;
  onMath: () => void;
  onSketch: () => void;
  /** "Tahtada anlat" (11 Aralık 2026): yazılı soru tahta sayfasına taşınır; verilmezse satır yok. */
  onBoard?: () => void;
  /** "Öğretmenin bildikleri" (öğretmenin okuduğu kayıtlar); verilmezse satır yok. */
  onDossier?: () => void;
  /** Anlatım tarzı; verilmezse bölüm çizilmez. */
  style?: { value: TeachModeV2; onChange: (next: TeachModeV2) => void };
  onCommand: (prompt: string) => void;
};

function menuItems(menu: HTMLElement | null): HTMLElement[] {
  return [...(menu?.querySelectorAll<HTMLElement>('[role^="menuitem"]') ?? [])].filter((item) => !item.hasAttribute("disabled"));
}

/**
 * Yazma kapsülünün tek "+" menüsü (30 Kasım 2026, sadeleştirme: ürün sahibinin istemi). Önce kapsülde "Daha fazla",
 * "+", kamera ve mikrofon ayrı duruyordu; ana ekranda ayrıca ruh hali ve yanıt modu simgeleri vardı. Şimdi hepsi tek
 * menüde: ekle (dosya, fotoğraf çek, sesle yaz), araçlar (periyodik tablo, matematik klavyesi, çizim), anlatım tarzı ve
 * "Hızlı komutlar" (ikinci sayfa). Esc ve dışarı dokunuş kapatır, odak "+"ya döner; ok tuşları, Home ve End ile gezilir.
 */
export function TeacherV3PlusMenu({ disabled, actions }: { disabled?: boolean; actions: PlusMenuActions }) {
  const [open, setOpen] = useState(false);
  const [page, setPage] = useState<"main" | "commands">("main");
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const menuId = useId();

  const close = useCallback((refocus = true) => {
    setOpen(false);
    setPage("main");
    if (refocus) requestAnimationFrame(() => triggerRef.current?.focus());
  }, []);

  useEffect(() => {
    if (!open) return;
    requestAnimationFrame(() => menuItems(menuRef.current)[0]?.focus());
  }, [open, page]);

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      const target = event.target as Node;
      if (menuRef.current?.contains(target) || triggerRef.current?.contains(target)) return;
      close(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      // Menünün kapattığı Esc, açık geniş kutuyu ya da sohbeti kapatmasın.
      event.preventDefault();
      event.stopPropagation();
      close();
    };
    document.addEventListener("pointerdown", onPointer);
    window.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      window.removeEventListener("keydown", onKey, true);
    };
  }, [open, close]);

  function onMenuKey(event: ReactKeyboardEvent<HTMLDivElement>) {
    if (event.key === "Tab") {
      close(false);
      return;
    }
    const list = menuItems(menuRef.current);
    if (!list.length) return;
    const at = list.indexOf(document.activeElement as HTMLElement);
    let next = -1;
    if (event.key === "ArrowDown") next = (at + 1) % list.length;
    else if (event.key === "ArrowUp") next = (at - 1 + list.length) % list.length;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = list.length - 1;
    if (next < 0) return;
    event.preventDefault();
    list[next]?.focus();
  }

  const run = (fn: () => void) => () => {
    close(false);
    fn();
  };

  const item = (key: string, icon: ReactNode, label: string, onClick: () => void) => (
    <button key={key} type="button" role="menuitem" tabIndex={-1} className="cx-v3-menu-item" onClick={onClick}>
      <span className="cx-v3-menu-icon" aria-hidden>
        {icon}
      </span>
      <span className="cx-v3-menu-label">{label}</span>
    </button>
  );

  return (
    <div className="cx-v3-plus-wrap">
      <button
        ref={triggerRef}
        type="button"
        className="cx-v3-plus"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-label="Ekle ve araçlar"
        title="Ekle ve araçlar"
        disabled={disabled}
        onClick={() => {
          setPage("main");
          setOpen((value) => !value);
        }}
      >
        <Plus aria-hidden />
      </button>
      {open ? (
        <div ref={menuRef} id={menuId} className="cx-v3-menu cx-v3-plus-menu" role="menu" aria-label="Ekle ve araçlar" onKeyDown={onMenuKey}>
          {page === "main" ? (
            <>
              <div role="group" aria-label="Ekle" className="cx-v3-menu-group">
                {item("upload", <Upload />, PLUS_UPLOAD_LABEL, run(actions.onUpload))}
                {item("camera", <Camera />, "Fotoğraf çek", run(actions.onCamera))}
                {item("dictate", <Mic />, "Sesle yaz", run(actions.onDictate))}
              </div>
              <div role="group" aria-label="Araçlar" className="cx-v3-menu-group">
                {item("table", <Atom />, "Periyodik tablo", run(actions.onTable))}
                {item("math", <PenLine />, "Matematik klavyesi", run(actions.onMath))}
                {item("sketch", <Brush />, "Çizim tahtası", run(actions.onSketch))}
                {actions.onBoard ? item("board", <Presentation />, "Tahtada anlat", run(actions.onBoard)) : null}
                {actions.onDossier ? item("dossier", <Search />, "Öğretmenin bildikleri", run(actions.onDossier)) : null}
              </div>
              {actions.style ? (
                <div role="group" aria-label="Anlatım tarzı" className="cx-v3-menu-group">
                  <p className="cx-v3-menu-heading" aria-hidden>
                    Anlatım tarzı
                  </p>
                  {TEACH_MODE_V2_OPTIONS.map((option) => {
                    const on = actions.style!.value === option.id;
                    return (
                      <button
                        key={option.id}
                        type="button"
                        role="menuitemradio"
                        aria-checked={on}
                        tabIndex={-1}
                        className="cx-v3-menu-item"
                        data-on={on || undefined}
                        onClick={run(() => actions.style!.onChange(option.id))}
                      >
                        <span className="cx-v3-menu-icon" aria-hidden>
                          {option.emoji}
                        </span>
                        <span className="cx-v3-menu-label">{option.label}</span>
                        {on ? <Check className="cx-v3-menu-check" aria-hidden /> : null}
                      </button>
                    );
                  })}
                </div>
              ) : null}
              <div className="cx-v3-menu-group">
                <button
                  type="button"
                  role="menuitem"
                  tabIndex={-1}
                  className="cx-v3-menu-item"
                  aria-haspopup="menu"
                  onClick={() => setPage("commands")}
                >
                  <span className="cx-v3-menu-label">Hızlı komutlar</span>
                  <ChevronRight className="cx-v3-menu-go" aria-hidden />
                </button>
              </div>
            </>
          ) : (
            <>
              <button type="button" role="menuitem" tabIndex={-1} className="cx-v3-menu-item cx-v3-menu-back" onClick={() => setPage("main")}>
                <ArrowLeft className="cx-v3-menu-go" aria-hidden />
                <span className="cx-v3-menu-label">Hızlı komutlar</span>
              </button>
              {MORE_COMMANDS.map((command) => (
                <button
                  key={command.id}
                  type="button"
                  role="menuitem"
                  tabIndex={-1}
                  className="cx-v3-menu-item"
                  onClick={run(() => actions.onCommand(command.prompt))}
                >
                  <span className="cx-v3-menu-label">{command.label}</span>
                </button>
              ))}
            </>
          )}
        </div>
      ) : null}
    </div>
  );
}
