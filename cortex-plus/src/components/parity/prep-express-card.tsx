"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  availableReviewBudgets, lastDaySteps, REVIEW_BUDGETS, type LastDayReview, type ReviewBudget,
} from "@/lib/learning/last-day-review";
import { useRouter } from "next/navigation";
import { Zap } from "lucide-react";
import { EXPRESS_COPY, expressBadge, type ExpressWindow } from "@/lib/learning/express-mode";
import "@/styles/prep-express.css";

export type PrepExpressCardProps = ExpressWindow & {
  /** Öğrenci ekspres modu daha önce açtı (`learning_preferences.expressMode`). */
  active: boolean;
  review?: LastDayReview;
};

type ExpressReply = { ok?: boolean; href?: unknown; error?: unknown };

/**
 * K5 Ekspres mod kartı (18 Aralık 2026, bayrak `express_mode`): sınavdan önceki son 24 saatte hazırlık sayfasının
 * Çalışma Yolu sekmesinin başında. Ana eylemde uç sıradaki ekspres adımı seçer (kısa ders, soru seti ya da Sınav Sabahı
 * Kağıdı) ve sayfa oraya gider. Düğme cam: hazırlık sayfasının tek marka düğmesi "Devam et" kartında (ekranda tek
 * marka); kart kenarlıksız `bg-1`, köşe 24, dokunma ≥ 44 px.
 */
export function PrepExpressCard({ prepId, days, examDay, active, review }: PrepExpressCardProps & { prepId: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const storageKey = `cp:last-review:${prepId}:${review?.examDate}`;
  const [choice, setChoice] = useState<ReviewBudget | "off" | null>(null);
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    if (!review) return;
    const start = Date.now();
    try {
      const stored = localStorage.getItem(storageKey);
      setChoice(stored === "off" ? "off" : REVIEW_BUDGETS.find(m => String(m) === stored) ?? null);
    } catch { /* Özel tarayıcıda bu oturumla sınırlı. */ }
    if (!review.startsAt) return;
    const timer = window.setInterval(() => setElapsed(Date.now() - start), 1000);
    return () => window.clearInterval(timer);
  }, [storageKey, review]);
  const select = (minutes: ReviewBudget | "off" | null) => {
    setChoice(minutes);
    try {
      if (minutes) localStorage.setItem(storageKey, String(minutes));
      else localStorage.removeItem(storageKey);
    } catch { /* Seçim yine geçerli. */ }
  };
  const budgets = review ? availableReviewBudgets(review, review.checkedAt + elapsed) : [];
  const selected = choice && choice !== "off" && budgets.includes(choice) ? choice : null;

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

  if (review?.startsAt != null && review.startsAt <= review.checkedAt + elapsed) return null;
  if (review && choice === "off") {
    return <button type="button" className="cp-prep-express-go cx-glass" onClick={() => select(null)}>Son gün planını göster</button>;
  }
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
      {review && budgets.length > 0 ? (
        <>
          <div role="group" aria-label="Son gün tekrar süresi" className="flex flex-wrap gap-2">
            {budgets.map(minutes => (
              <button key={minutes} type="button" aria-pressed={selected === minutes}
                className="cp-prep-express-go cx-glass" onClick={() => select(minutes)}>
                {minutes} dk
              </button>
            ))}
          </div>
          {selected ? (
            <div className="cp-prep-express-note" aria-live="polite">
              <p>{selected} dakikalık tekrar · Süreler yaklaşık. Podcast için konu seçip onaylaman gerekir.</p>
              <ol>
                {lastDaySteps(prepId, review, selected).map(step => (
                  <li key={step.label}>
                    {step.href ? (
                      <Link prefetch={false} className="inline-flex items-center min-h-11 underline" href={step.href}>
                        {step.minutes} dk · {step.label}
                      </Link>
                    ) : (
                      <button className="min-h-11 underline" type="button" disabled={busy} onClick={() => void go()}>
                        {step.minutes} dk · {step.label}
                      </button>
                    )}
                  </li>
                ))}
              </ol>
            </div>
          ) : null}
          <button type="button" className="cp-prep-express-note min-h-11" onClick={() => select("off")}>
            Bu sınav için öneriyi gizle
          </button>
        </>
      ) : null}
      {error ? (
        <p className="cp-prep-express-error" role="alert">
          {error}
        </p>
      ) : null}
    </section>
  );
}
