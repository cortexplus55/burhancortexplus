"use client";

import { studioScreen } from "@/lib/studio-screen";
import { useEffect, useId, useState } from "react";
import { toast } from "sonner";
import "@/styles/testimonial-consent.css";

export const TESTIMONIAL_CONSENT_COPY = {
  title: "Yorum iznim",
  on: "Açık: yorumun incelendikten sonra sitede ve mağaza sayfasında gösterilebilir.",
  off: "Kapalı: yorumun hiçbir yerde gösterilmiyor.",
  withdrawn: "İznin kaldırıldı; yorumun gösterimden çıktı.",
  granted: "İznin kaydedildi.",
  failed: "İznin kaydedilemedi. Yeniden dene.",
} as const;

/**
 * Ayarlar → "Gizlilik ve yasal" → "Yorum iznim" (11 Aralık 2026, L-4). Yalnız yorumu olan öğrenciye görünür (sayfa
 * açılışında sorgu yok; kart kendisi sorar, okunamazsa hiç çizilmez). Kapatınca yorum ana sayfadan hemen kalkar.
 */
export function TestimonialConsentCard() {
  const [state, setState] = useState<{ consent: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const hintId = useId();

  useEffect(() => {
    let alive = true;
    fetch("/api/student/testimonial-consent", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((payload: { hasTestimonial?: boolean; consent?: boolean } | null) => {
        if (alive && payload?.hasTestimonial) setState({ consent: payload.consent === true });
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);

  if (!state) return null;

  const toggle = async () => {
    if (busy) return;
    const next = !state.consent;
    setBusy(true);
    try {
      const res = await fetch("/api/student/testimonial-consent", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ consent: next }),
      });
      if (!res.ok) throw new Error("save");
      setState({ consent: next });
      toast.success(next ? TESTIMONIAL_CONSENT_COPY.granted : TESTIMONIAL_CONSENT_COPY.withdrawn);
    } catch {
      toast.error(TESTIMONIAL_CONSENT_COPY.failed);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div {...studioScreen(125)} className="cp-set-tm" data-testid="testimonial-consent">
      <span className="cp-set-tm-text">
        <strong>{TESTIMONIAL_CONSENT_COPY.title}</strong>
        <span id={hintId}>
          {state.consent ? TESTIMONIAL_CONSENT_COPY.on : TESTIMONIAL_CONSENT_COPY.off}
        </span>
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={state.consent}
        aria-label={TESTIMONIAL_CONSENT_COPY.title}
        aria-describedby={hintId}
        className="cp-set-tm-switch"
        disabled={busy}
        onClick={() => void toggle()}
      >
        <span aria-hidden />
      </button>
    </div>
  );
}
