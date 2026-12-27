"use client";

import { useEffect, useId } from "react";
import Link from "next/link";
import { CreditSheet } from "@/components/credits/credit-sheet";
import { CreditUsageBody } from "@/components/credits/credit-usage-body";
import { useReturnPath } from "@/components/credits/use-return-path";
import { refreshCredits, useCreditWallet } from "@/lib/credits/wallet-store";

/** Üst çubuktaki göstergenin açtığı "Kredi & Kullanım" penceresi: son işlemler açılınca okunur. */
export function CreditUsageDialog({ onClose }: { onClose: () => void }) {
  const titleId = useId();
  const returnTo = useReturnPath();
  const credits = useCreditWallet();
  useEffect(() => {
    void refreshCredits({ withLedger: true });
  }, []);
  return (
    <CreditSheet studioId={129} titleId={titleId} title="Kredi & Kullanım" onClose={onClose} testId="credit-usage-dialog">
      <CreditUsageBody
        summary={credits.summary}
        forecast={credits.forecast}
        ledger={credits.ledger}
        ledgerStatus={credits.ledgerStatus}
        returnTo={returnTo}
      />
      <Link href="/krediler" className="cx-credit-more" onClick={onClose}>
        Tüm ayrıntılar
      </Link>
    </CreditSheet>
  );
}
