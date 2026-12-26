"use client";

import { studioScreen } from "@/lib/studio-screen";
import { useState } from "react";
import { X } from "lucide-react";
import { useGrowthPrompt } from "@/lib/growth/use-growth-prompt";
import { INVITE_STRIP_TEXT_NEUTRAL, INVITE_STRIP_TEXT_V2 } from "@/lib/billing/free-tier-copy";

/**
 * Ana ekran davet şeridi (Faz 11C yerleşim 7, `ui.v2.buyume`). İlk ders tamamlanınca, günde en çok bir öneri kuralıyla;
 * kapatılabilir (30 gün çıkmaz). Ödül cümlesi davet hediyesinin bugünkü sayısından (`INVITE_STRIP_TEXT`, Merkezi Kredi:
 * iki tarafa 25 Ek Kredi; mekanizma `grant_referral_gift`). Hiçbir şey kendiliğinden gönderilmez: yalnız "Bağlantıyı kopyala".
 */
export function InviteStrip({ url, plan, v2 = false }: { url: string; plan: string; /** Yeni davet ödülü açık mı (referral_v2). */ v2?: boolean }) {
  const { visible, dismiss } = useGrowthPrompt("home_invite", plan);
  const [copied, setCopied] = useState(false);
  if (!visible) return null;

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  return (
    <section {...studioScreen(148)} className="cx-growth" role="region" aria-label="Arkadaşını getir">
      <p className="cx-t-label-13 cx-growth-text">{v2 ? INVITE_STRIP_TEXT_V2 : INVITE_STRIP_TEXT_NEUTRAL}</p>
      <button type="button" className="cx-glass cx-growth-action" onClick={() => void copy()}>
        {copied ? "Kopyalandı" : "Bağlantıyı kopyala"}
      </button>
      <span className="sr-only" aria-live="polite">
        {copied ? "Davet bağlantısı kopyalandı" : ""}
      </span>
      <button type="button" className="cx-growth-close" aria-label="Öneriyi kapat" onClick={dismiss}>
        <X aria-hidden />
      </button>
    </section>
  );
}
