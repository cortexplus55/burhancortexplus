"use client";

import { useSyncExternalStore } from "react";
import { creditLabel } from "@/lib/credits/config";
import { getCreditState, subscribeCredits } from "@/lib/credits/wallet-store";
import { useStudentShellAccount } from "@/lib/student/student-shell-context";

/** Tek işlem için sunucunun teklifini veya kabuktaki son bakiyeyi gösterir. Kredi isteği başlatmaz. */
export function OperationCost({ price, balance }: { price: number; balance?: number }) {
  const account = useStudentShellAccount();
  const current = useSyncExternalStore(subscribeCredits, getCreditState, () => null);
  const wallet = current?.summary ?? account?.credits;
  if (wallet?.unlimited) return <p>Bu hesaptan kredi düşmez.</p>;
  const total = balance ?? wallet?.totalCredits;
  const after = total == null ? "Bakiye bilgisi yok."
    : "Bakiye " + creditLabel(total) + " · " +
      (total < price ? creditLabel(price - total) + " eksik" : "İşlem sonrası " + creditLabel(total - price));
  return <p aria-live="polite">En fazla {creditLabel(price)} · {after}</p>;
}
