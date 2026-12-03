"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CREDIT_COSTS, creditLabel, estimateLabel } from "@/lib/credits/config";
import { CRAM_SHEET_TITLE } from "@/lib/learning/cram-sheet";
import "@/styles/cram-sheet.css";

/**
 * Sınav Sabahı Kağıdı'nın ilk açılışı (Merkezi Kredi, 3 Aralık 2026): hazırlık başına bir kez "Aç (3 Kredi)", sonra 0.
 * Ücret sunucuda (`/api/learning/exam-prep/cram-sheet`); kredi yetmezse 402 `INSUFFICIENT_CREDITS` gövdesi
 * `cp:insufficient-credits` olayıyla yayınlanır (yetersiz kredi penceresi onu dinler) ve kartta kısa not gösterilir.
 */
export const INSUFFICIENT_CREDITS_EVENT = "cp:insufficient-credits";

export function CramSheetUnlock({ prepId, prepTitle, homeHref }: { prepId: string; prepTitle: string; homeHref: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const price = creditLabel(CREDIT_COSTS.cram_sheet);
  const estimate = estimateLabel("cram_sheet");

  async function open() {
    if (busy) return;
    setBusy(true);
    setMessage(null);
    try {
      const response = await fetch("/api/learning/exam-prep/cram-sheet", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prepId }),
      });
      const body = (await response.json().catch(() => null)) as Record<string, unknown> | null;
      if (response.ok && body?.ok === true) {
        router.refresh();
        return;
      }
      if (response.status === 402) {
        window.dispatchEvent(new CustomEvent(INSUFFICIENT_CREDITS_EVENT, { detail: { ...(body ?? {}), feature: "cram_sheet" } }));
      }
      setMessage(typeof body?.error === "string" ? body.error : "Kâğıt şu an açılamadı. Biraz sonra yeniden dene.");
    } catch {
      setMessage("Kâğıt şu an açılamadı. Bağlantını kontrol edip yeniden dene.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <article className="cp-cram" data-testid="cram-sheet-unlock">
      <header className="cp-cram-head">
        <p className="cp-cram-kicker">{prepTitle}</p>
        <h1 className="cp-cram-title">{CRAM_SHEET_TITLE}</h1>
        <p className="cp-cram-lead">
          Hazırlığının formülleri, sınav ipuçları, tuzakları ve en çok yanıldığın noktalar tek sayfada. Bu hazırlık için bir
          kez açarsın; sonraki açılışlar 0 Kredi ve kâğıt sen çalıştıkça genişler.
        </p>
      </header>
      <div className="cp-cram-actions">
        <button type="button" className="cp-cram-go" onClick={open} disabled={busy} aria-busy={busy}>
          {busy ? "Açılıyor…" : `Aç (${price})`}
        </button>
        <Link href={homeHref} className="cp-cram-go">
          Hazırlığa dön
        </Link>
      </div>
      {estimate ? <p className="cp-cram-coverage">{estimate}</p> : null}
      {message ? (
        <p className="cp-cram-coverage" role="status">
          {message}
        </p>
      ) : null}
    </article>
  );
}
