"use client";

import { useState, useTransition } from "react";
import { recheckPaytrPayment } from "@/app/admin/odeme-inceleme-actions";

export function HeldPaymentActions({ merchantOid }: { merchantOid: string }) {
  const [pending, start] = useTransition();
  const [result, setResult] = useState<Awaited<ReturnType<typeof recheckPaytrPayment>> | null>(null);

  function recheck() {
    start(async () => {
      try {
        setResult(await recheckPaytrPayment({ merchantOid }));
      } catch {
        setResult({ ok: false, error: "PayTR sorgusu tamamlanamadı. Yeniden deneyin." });
      }
    });
  }

  return (
    <div className="flex flex-col items-end gap-2">
      <button type="button" className="adm-btn" disabled={pending} onClick={recheck}>
        {pending ? "Sorgulanıyor…" : "PayTR’de yeniden sorgula"}
      </button>
      {!pending && result ? (
        <p role="status" className={`max-w-xs whitespace-normal text-xs ${result.ok ? "text-[var(--adm-muted)]" : "text-[var(--adm-bad)]"}`}>
          {result.ok ? result.message : result.error}
        </p>
      ) : null}
    </div>
  );
}
