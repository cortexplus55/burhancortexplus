"use client";

import { useEffect, useRef } from "react";
import { InsufficientCreditsDialog, gateReason } from "@/components/credits/insufficient-credits-dialog";
import { useIsFounder } from "@/lib/student/student-shell-context";
import { insufficientHostMounted, openInsufficientCredits } from "@/lib/credits/wallet-store";
import type { CreditShortfall } from "@/lib/credits/credit-events";
import type { FreeMeter } from "@/lib/billing/free-meters";
import type { ActionCode } from "@/lib/env";

/**
 * Bileşenlerin kredi kapısı (3 Aralık 2026, Merkezi Kredi): artık tek pencereye ("Yetersiz Kredi") bağlıdır. Kabukta
 * pencere varsa (`InsufficientCreditsHost`) kapı onu açar ve kendi durumunu hemen sıfırlar (sunucunun 402'sini
 * gözlemci zaten yakaladıysa ikinci pencere açılmaz, bilgi birleşir); kabuk yoksa pencereyi kendisi çizer.
 *
 * Paket kilidi yok: "Plus'ta açık" cümlesi, yenilenme saati ve geri sayım kalktı. Eski özellikler (sayaç, iş kodu,
 * başlık, kazanımlar) çağıranlar bozulmasın diye kabul edilir ama pencereye yazılmaz. Mesaj yalnız paket ya da hak
 * dili taşımıyorsa (ör. günlük güvenlik sınırı) pencerenin cümlesi olur (`gateReason`).
 */
export function CreditGate({
  open,
  onOpenChange,
  message,
  returnPath,
  shortfall = null,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  message?: string;
  returnPath?: string;
  isPremium?: boolean;
  beyondFreeDaily?: boolean;
  action?: ActionCode;
  actionLabel?: string;
  meter?: FreeMeter;
  headline?: string;
  wins?: string[];
  /** 402 gövdesindeki ayrıntı (bileşen biliyorsa). */
  shortfall?: CreditShortfall | null;
}) {
  const founder = useIsFounder();
  const delegated = useRef(false);
  const reason = gateReason(message);

  useEffect(() => {
    if (!open || founder) {
      delegated.current = false;
      return;
    }
    if (!insufficientHostMounted()) return;
    delegated.current = true;
    openInsufficientCredits({ ...(shortfall ?? {}), message: reason, returnPath: returnPath ?? null });
    onOpenChange(false);
  }, [open, founder, shortfall, reason, returnPath, onOpenChange]);

  if (!open || founder || delegated.current || insufficientHostMounted()) return null;
  return (
    <InsufficientCreditsDialog
      shortfall={shortfall}
      message={reason}
      returnPath={returnPath ?? null}
      onClose={() => onOpenChange(false)}
    />
  );
}
