"use client";

import { useEffect, useId, useState } from "react";
import { toast } from "sonner";
import { SAFETY_CONSENT_COPY, type SafetyConsentState } from "@/lib/legal/safety-consent-copy";
import "@/styles/testimonial-consent.css";

/**
 * Ayarlar → "Gizlilik ve yasal" → "Güvenlik kaydı için açık rıza" (17 Aralık 2026). Kart kendisi sorar (sayfa açılışında
 * sorgu yok); okunamazsa çizilmez. Geri alınınca var olan işaret kayıtları sunucuda hemen silinir.
 */
export function SafetyConsentCard() {
  const [state, setState] = useState<SafetyConsentState | null>(null);
  const [busy, setBusy] = useState(false);
  const hintId = useId();

  useEffect(() => {
    let alive = true;
    fetch("/api/consent/safety", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((payload: { state?: SafetyConsentState } | null) => {
        if (alive && payload?.state) setState(payload.state);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);

  if (!state) return null;
  const granted = state === "granted";

  const toggle = async () => {
    if (busy) return;
    const next = !granted;
    setBusy(true);
    try {
      const res = await fetch("/api/consent/safety", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ granted: next }),
      });
      if (!res.ok) throw new Error("save");
      setState(next ? "granted" : "refused");
      toast.success(next ? SAFETY_CONSENT_COPY.granted : SAFETY_CONSENT_COPY.withdrawn);
    } catch {
      toast.error(SAFETY_CONSENT_COPY.failed);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="cp-set-tm" data-testid="safety-consent">
      <span className="cp-set-tm-text">
        <strong>{SAFETY_CONSENT_COPY.title}</strong>
        <span id={hintId}>{granted ? SAFETY_CONSENT_COPY.on : SAFETY_CONSENT_COPY.off}</span>
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={granted}
        aria-label={SAFETY_CONSENT_COPY.title}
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
