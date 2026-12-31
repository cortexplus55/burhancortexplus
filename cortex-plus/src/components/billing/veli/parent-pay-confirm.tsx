"use client";

import { useEffect } from "react";
import { useParentPaymentStatus } from "@/components/billing/use-parent-payment-status";
import { ParentPaymentUnverified } from "@/components/billing/veli/parent-pay-shell";
import { CheckCircle2, Loader2 } from "lucide-react";
import { PARENT_PAY_COPY, parentPaidLine } from "@/lib/payments/parent-pay-copy";

/** Yoklama: geri çağrı genelde 5-15 sn; 2 dk sonra sakin "onay biraz uzadı" satırı (ödeme asla "başarısız" denmez). */
const POLL_MS = 2000;
const WINDOW_MS = 120_000;

/**
 * Velinin onay ekranı (Faz 5 §2). PayTR dönüş sayfası iFrame'in içinde açılırsa üst pencereye taşınır. Bağlantının
 * ödemesi geri çağrıyla "paid" olunca "Ödemeniz onaylandı" der; aynı anda öğrenciye bildirim düşer.
 */
export function ParentPayConfirm({ token, orderId, studentFirst, planName }: {
  token: string | null;
  orderId: string | null;
  studentFirst: string;
  planName: string | null;
}) {
  const state = useParentPaymentStatus(
    token && orderId ? { scope: "order", token, siparis: orderId } : null,
    POLL_MS,
    WINDOW_MS,
  );

  useEffect(() => {
    try {
      if (window.top && window.top !== window.self) window.top.location.href = window.location.href;
    } catch {
      /* farklı köken: üst pencereye erişilemez, ekran yine çalışır */
    }
  }, []);

  if (state === "unverified") return <ParentPaymentUnverified />;

  if (state === "failed") {
    return <p role="status" className="vo-card">Ödeme tamamlanmadı. Yeniden denemeden önce banka hareketlerinizi kontrol edin.</p>;
  }

  if (state === "paid") {
    return (
      <section className="vo-card vo-notice vo-notice--ok" role="status" data-testid="veli-paid">
        <CheckCircle2 className="vo-confirm-icon" aria-hidden />
        <h1 className="vo-notice-title">{PARENT_PAY_COPY.paidTitle}</h1>
        <p className="vo-notice-body">{planName ? parentPaidLine(studentFirst, planName) : "Paket öğrencinin hesabına tanımlandı."}</p>
        <p className="vo-muted">{PARENT_PAY_COPY.assurance}.</p>
      </section>
    );
  }

  return (
    <section className="vo-card vo-notice" role="status" data-testid="veli-waiting">
      <Loader2 className="vo-confirm-icon vo-spin" aria-hidden />
      <h1 className="vo-notice-title">{state === "slow" ? "Banka onayı biraz uzadı" : "Ödemeniz doğrulanıyor…"}</h1>
      <p className="vo-notice-body">
        {state === "slow"
          ? "Bankanızın onayı birkaç dakika sürebilir. Onay gelince paket öğrencinin hesabına kendiliğinden tanımlanır ve makbuz e-postanıza gelir; bu sayfayı kapatabilirsiniz."
          : "Bankanızdan gelen onayı bekliyoruz; bu birkaç saniye sürer."}
      </p>
    </section>
  );
}
