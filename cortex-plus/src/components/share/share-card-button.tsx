"use client";

import { useCallback, useMemo, useRef, useState, type ComponentType, type ReactNode } from "react";
import { Share2 } from "lucide-react";
import { shareCardFor, type ShareCard, type ShareCardInput } from "@/lib/share/share-card";
import type { ShareProfile } from "@/components/share/share-card-dialog";
import { cn } from "@/lib/utils";
import "@/styles/share-card.css";

/*
  Paylaşım kartının girişleri (11 Aralık 2026, L-3): seri penceresi, seviye kutlaması, etkinlik sonucu ("Diğer
  seçenekler"), sınav sonrası kartı, profil. Kart verisi yoksa (`shareCardFor` null) düğme hiç çizilmez.

  Önizleme penceresi (tuval, QR kodlayıcı) ilk tıklamada düz `import()` ile yüklenir; Suspense yok.
*/

type DialogProps = { card: ShareCard; profile?: ShareProfile | null; onClose: () => void };

let dialogModule: Promise<ComponentType<DialogProps>> | null = null;
function loadDialog(): Promise<ComponentType<DialogProps>> {
  if (!dialogModule) {
    dialogModule = import("@/components/share/share-card-dialog").then((mod) => mod.ShareCardDialog);
    dialogModule.catch(() => {
      dialogModule = null;
    });
  }
  return dialogModule;
}

/**
 * Kartı açan kanca: `openShare(model)` önizlemeyi açar; `dialog` çağıranın ağacında durur (kendiliğinden kapanan
 * kutlama kartı gibi geçici yerlerde düğme kalksa da pencere açık kalsın diye).
 */
export function useShareCard(options: { profile?: ShareProfile | null } = {}): {
  openShare: (card: ShareCard, returnFocus?: HTMLElement | null) => void;
  dialog: ReactNode;
} {
  const [state, setState] = useState<{ card: ShareCard; Dialog: ComponentType<DialogProps> } | null>(null);
  const focusRef = useRef<HTMLElement | null>(null);
  const openShare = useCallback((card: ShareCard, returnFocus: HTMLElement | null = null) => {
    focusRef.current = returnFocus;
    void loadDialog().then(
      (Dialog) => setState({ card, Dialog }),
      () => undefined,
    );
  }, []);
  const close = useCallback(() => {
    setState(null);
    const target = focusRef.current;
    if (target && target.isConnected) target.focus({ preventScroll: true });
  }, []);
  const dialog = state ? <state.Dialog card={state.card} profile={options.profile ?? null} onClose={close} /> : null;
  return { openShare, dialog };
}

export function ShareCardButton({
  card,
  label = "Paylaş",
  className,
  profile = null,
}: {
  card: ShareCardInput;
  label?: string;
  className?: string;
  /** Fikstür ve testler için hazır profil (sunucuya gitmez). */
  profile?: ShareProfile | null;
}) {
  const { openShare, dialog } = useShareCard({ profile });
  // İçerik anahtarıyla: aynı veri aynı model (çağıran her çizimde yeni nesne verse de önizleme yeniden çizilmez).
  const key = JSON.stringify(card);
  const model = useMemo(() => shareCardFor(JSON.parse(key) as ShareCardInput), [key]);
  if (!model) return null;
  return (
    <>
      <button
        type="button"
        className={cn("cx-share-btn", className ?? "cx-share-btn--plain")}
        data-share-kind={model.kind}
        onClick={(event) => openShare(model, event.currentTarget)}
      >
        <Share2 aria-hidden />
        {label}
      </button>
      {dialog}
    </>
  );
}
