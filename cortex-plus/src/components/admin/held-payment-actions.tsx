"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { approveHeldPayment, recheckPaytrPayment } from "@/app/admin/odeme-inceleme-actions";

/** İncelemedeki bir ödeme: PayTR'de yeniden sorgula (yönetici) ve onayla (kurucu). */
export function HeldPaymentActions({ merchantOid, canApprove }: { merchantOid: string; canApprove: boolean }) {
  const [pending, start] = useTransition();
  const [confirming, setConfirming] = useState(false);
  const run = (fn: () => Promise<{ ok: true; message: string } | { ok: false; error: string }>) =>
    start(async () => {
      const result = await fn();
      if (result.ok) toast.success(result.message);
      else toast.error(result.error);
    });
  return (
    <div className="flex flex-wrap justify-end gap-2">
      <button type="button" className="adm-btn" disabled={pending} onClick={() => run(() => recheckPaytrPayment({ merchantOid }))}>
        PayTR&apos;de yeniden sorgula
      </button>
      {canApprove ? (
        confirming ? (
          <>
            <button type="button" className="adm-btn adm-btn--primary" disabled={pending} onClick={() => run(() => approveHeldPayment({ merchantOid }))}>
              Evet, onayla (hak tanımlanır)
            </button>
            <button type="button" className="adm-btn" onClick={() => setConfirming(false)}>
              Vazgeç
            </button>
          </>
        ) : (
          <button type="button" className="adm-btn" disabled={pending} onClick={() => setConfirming(true)}>
            Onayla
          </button>
        )
      ) : null}
    </div>
  );
}
