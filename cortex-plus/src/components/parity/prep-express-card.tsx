"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Zap } from "lucide-react";
import { EXPRESS_COPY, expressBadge, type ExpressWindow } from "@/lib/learning/express-mode";
import "@/styles/prep-express.css";

export type PrepExpressCardProps = ExpressWindow & {
  /** Öğrenci ekspres modu daha önce açtı (`learning_preferences.expressMode`). */
  active: boolean;
};

type ExpressReply = { ok?: boolean; href?: unknown; error?: unknown };

/**
 * K5 Ekspres mod kartı (18 Aralık 2026, bayrak `express_mode`): sınava 2 gün ya da daha az kalınca hazırlık sayfasının
 * Çalışma Yolu sekmesinin başında. Tek eylem: uç sıradaki ekspres adımı seçer (kısa ders, soru seti ya da Sınav Sabahı
 * Kağıdı) ve sayfa oraya gider. Düğme cam: hazırlık sayfasının tek marka düğmesi "Devam et" kartında (ekranda tek
 * marka); kart kenarlıksız `bg-1`, köşe 24, dokunma ≥ 44 px.
 */
export function PrepExpressCard({ prepId, days, examDay, active }: PrepExpressCardProps & { prepId: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const go = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/learning/exam-prep/express", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ prepId }),
      });
      const body = (await response.json().catch(() => null)) as ExpressReply | null;
      if (response.ok && body?.ok && typeof body.href === "string" && body.href.startsWith("/")) {
        router.push(body.href);
        return;
      }
      setError(typeof body?.error === "string" && response.status === 409 ? body.error : EXPRESS_COPY.failed);
    } catch {
      setError(EXPRESS_COPY.failed);
    }
    setBusy(false);
  };

  return (
    <section className="cp-prep-express" aria-label={EXPRESS_COPY.label} data-testid="prep-express-card">
      <div className="cp-prep-badges">
        <span className="cp-prep-badge">{expressBadge({ days, examDay })}</span>
      </div>
      <h2 className="cp-prep-express-title">
        <Zap aria-hidden className="cp-prep-express-icon" />
        {EXPRESS_COPY.label}
      </h2>
      <p className="cp-prep-express-note">{active ? EXPRESS_COPY.activeNote : EXPRESS_COPY.note}</p>
      <button
        type="button"
        className="cp-prep-express-go cx-glass"
        onClick={() => void go()}
        disabled={busy}
        aria-busy={busy || undefined}
      >
        {busy ? EXPRESS_COPY.busy : active ? EXPRESS_COPY.next : EXPRESS_COPY.open}
      </button>
      {error ? (
        <p className="cp-prep-express-error" role="alert">
          {error}
        </p>
      ) : null}
    </section>
  );
}
