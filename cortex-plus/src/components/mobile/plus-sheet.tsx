"use client";

import { plusShortcuts, type plusContext } from "@/lib/mobile/plus-context";
import { studioScreen } from "@/lib/studio-screen";
import Link from "next/link";
import { useEffect, type MouseEvent, type RefObject } from "react";
import { Dialog } from "@base-ui/react/dialog";
import { Camera, ChevronRight, FileText, Images, PencilLine, Presentation, X } from "lucide-react";
import { ICON_3D_LINE } from "@/components/ui/line-icon-map";
import { BOARD_PLUS_ITEM_ID, PLUS_ALL_TOOLS, PLUS_CLOSE_LABEL, plusGroups, type PlusItem, type TeacherSendId } from "@/lib/mobile/home";
import { setNativeBackHandler } from "@/lib/platform/native-back-intercept";
import { triggerHaptic } from "@/lib/platform/native";
import { useNativeApp } from "@/lib/platform/use-native-app";
import "@/styles/mobile.css";

const SEND_ICON = { kamera: Camera, foto: Images, dosya: FileText, yaz: PencilLine } as const;

export const PLUS_SHEET_TITLE = "Ne yapmak istersin?";

/**
 * "+" eylem sayfası (10 Aralık 2026, PR-4): telefonda alttan sayfa, masaüstünde aynı liste ortada. Odak tuzağı; Esc,
 * dışarı dokunuş ve Android geri tuşu kapatır; odak açan düğmeye döner. Gruplar `plusGroups` (saf); her stüdyo satırında
 * kredi bedeli (`actionCreditCost`). Oyun, simülasyon ve "öğrenme uygulamaları" grubu yok.
 */
export function PlusSheet({
  open,
  onOpenChange,
  lastPrepId,
  returnFocusRef,
  onNavigate,
  onSend,
  general,
  context,
}: {
  context?: ReturnType<typeof plusContext>;
  general?: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  lastPrepId: string | null;
  returnFocusRef?: RefObject<HTMLElement | null>;
  onNavigate?: (href: string) => void;
  /** "Öğretmenine gönder" satırı: öğretmen sohbeti bu sayfadaysa olayı iptal edip aynı dokunuşta işi açar. */
  onSend?: (kind: TeacherSendId, event: MouseEvent<HTMLAnchorElement>) => void;
}) {
  useEffect(() => {
    if (!open) return;
    setNativeBackHandler(() => {
      onOpenChange(false);
      return true;
    });
    return () => setNativeBackHandler(null);
  }, [open, onOpenChange]);

  // Uygulamada (10 Aralık 2026, PR-6) üretim satırları önce "Ne hakkında olsun?" akışını açar.
  const native = useNativeApp();
  const quick = open && context ? plusShortcuts(context) : [];
  const groups = plusGroups(lastPrepId, { flow: native, general });
  const row = (item: PlusItem, featured: boolean, groupId: string) => {
    const SendIcon = groupId === "gonder" ? SEND_ICON[item.id as keyof typeof SEND_ICON] : null;
    const StudioIcon = item.icon ? ICON_3D_LINE[item.icon] : (item.id === BOARD_PLUS_ITEM_ID || item.id === "quick-board") ? Presentation : null;
    return (
      <Link
        key={item.id}
        href={item.href}
        prefetch={false}
        className="cxm-row"
        data-featured={featured || undefined}
        data-plus-item={item.id}
        onClick={() => {
          void triggerHaptic("light");
          onNavigate?.(item.href);
          onOpenChange(false);
        }}
      >
        <span className="cxm-row-icon" aria-hidden>
          {SendIcon ? <SendIcon /> : StudioIcon ? <StudioIcon /> : null}
        </span>
        <span className="cxm-row-text">
          <strong>{item.title}</strong>
          <span>{item.blurb}</span>
        </span>
        {item.cost ? <span className="cxm-row-cost">{item.cost}</span> : <ChevronRight className="cxm-row-chev" aria-hidden />}
      </Link>
    );
  };

  const allGroups = groups.map((group) => (
    <section key={group.id} className="cxm-group" aria-labelledby={`cxm-g-${group.id}`}>
      <h3 id={`cxm-g-${group.id}`} className="cxm-group-title">
        {group.title}
      </h3>
      <div className={group.id === "gonder" ? "cxm-send" : "cxm-rows"}>
        {group.id === "gonder"
          ? group.items.map((item) => {
              const SendIcon = SEND_ICON[item.id as keyof typeof SEND_ICON];
              return (
                <Link
                  key={item.id}
                  href={item.href}
                  className="cxm-send-btn"
                  data-plus-item={item.id}
                  onClick={(event) => {
                    void triggerHaptic("light");
                    onSend?.(item.id as TeacherSendId, event);
                    if (!event.defaultPrevented) onNavigate?.(item.href);
                    onOpenChange(false);
                  }}
                >
                  <span className="cxm-send-icon" aria-hidden>
                    <SendIcon />
                  </span>
                  <span>{item.title}</span>
                </Link>
              );
            })
          : group.items.map((item) => row(item, Boolean(group.featured), group.id))}
      </div>
    </section>
  ));

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Backdrop className="cxm-sheet-backdrop" />
        <Dialog.Popup {...studioScreen(69)} className="cxm-sheet" finalFocus={returnFocusRef} data-plus-sheet>
          <div className="cxm-sheet-grip" aria-hidden />
          <div className="cxm-sheet-head">
            <Dialog.Title render={<h2 />}>{PLUS_SHEET_TITLE}</Dialog.Title>
            <Dialog.Close className="cxm-sheet-close" aria-label={PLUS_CLOSE_LABEL}>
              <X aria-hidden />
            </Dialog.Close>
          </div>
          <div className="cxm-sheet-body">
            <div className="st-send" aria-hidden>
              <span className="v2-gem v2-gem-12" />
              <span>Yeni çalışma</span>
            </div>
            {quick.length ? <>
              <section className="cxm-group" aria-label="Hızlı işlemler">
                <h3 className="cxm-group-title">Hızlı işlemler</h3>
                <div className="cxm-rows">{quick.map(item => row(item, false, "quick"))}</div>
              </section>
              <details className="cxm-group" open>
                <summary className="cxm-group-title min-h-11 cursor-pointer py-3">Tüm işlemler</summary>
                {allGroups}
              </details>
            </> : allGroups}
            <Link
              href={PLUS_ALL_TOOLS.href}
              className="cxm-all"
              data-plus-item="tum-araclar"
              onClick={() => {
                onNavigate?.(PLUS_ALL_TOOLS.href);
                onOpenChange(false);
              }}
            >
              {PLUS_ALL_TOOLS.title}
              <ChevronRight aria-hidden />
            </Link>
          </div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
