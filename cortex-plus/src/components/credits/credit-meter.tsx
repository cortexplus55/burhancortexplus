"use client";

import { useState } from "react";
import { Zap } from "lucide-react";
import { CreditUsageDialog } from "@/components/credits/credit-usage-dialog";
import { useCreditWallet } from "@/lib/credits/wallet-store";
import { meterAriaLabel, meterValue, type WalletSummary } from "@/lib/credits/wallet-view";
import { cn } from "@/lib/utils";

/**
 * Üst çubuktaki kredi göstergesi (3 Aralık 2026, Merkezi Kredi): giriş yapmış her kullanıcıda, masaüstü ve telefonda.
 * `⚡ {toplam} Kredi`; ilk değer sunucudan (kabuğun hesap bağlamı), sonra kredi düşüren isteklerden sonra, odakta ve
 * `cp:credits-changed` olayında yenilenir. Dokununca "Kredi & Kullanım" penceresi açılır. Eski "Plus'a geç" hapının
 * yerinde durur: satın alma pencereden ("Ek Kredi Al", "Paketleri İncele").
 */
export function CreditMeter({ initial = null }: { initial?: WalletSummary | null }) {
  const credits = useCreditWallet(initial);
  const [open, setOpen] = useState(false);
  const summary = credits.summary;
  return (
    <>
      <button
        type="button"
        className={cn("cx-home-credits cx-glass", summary?.unlimited && "is-unlimited")}
        aria-label={meterAriaLabel(summary)}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-busy={summary ? undefined : true}
        data-testid="credit-meter"
        onClick={() => setOpen(true)}
      >
        <Zap aria-hidden />
        <span className="cx-home-credits-num">{meterValue(summary)}</span>
        {summary?.unlimited ? null : <span className="cx-home-credits-word">Kredi</span>}
      </button>
      {open ? <CreditUsageDialog onClose={() => setOpen(false)} /> : null}
    </>
  );
}
