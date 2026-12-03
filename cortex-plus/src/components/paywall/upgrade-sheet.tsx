"use client";

import { InsufficientCreditsDialog } from "@/components/credits/insufficient-credits-dialog";
import { useIsFounder } from "@/lib/student/student-shell-context";

/**
 * Eski tam ekran yükseltme kapısı (3 Aralık 2026, Merkezi Kredi): artık tek pencereyi ("Yetersiz Kredi") çizer.
 * Paket kilidi yok; "Plus'a yükselt", geri sayım ve haftalık hak metinleri kalktı. Eski özellikler çağıranlar bozulmasın
 * diye kabul edilir, pencereye yazılmaz.
 */
export function UpgradeSheet({
  open,
  onOpenChange,
  returnPath,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  message?: string;
  returnPath?: string;
  resetHint?: string;
  resetsAt?: string;
  headline?: string;
  wins?: string[];
}) {
  const founder = useIsFounder();
  if (!open || founder) return null;
  return <InsufficientCreditsDialog shortfall={null} returnPath={returnPath ?? null} onClose={() => onOpenChange(false)} />;
}
