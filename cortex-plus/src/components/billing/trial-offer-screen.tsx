"use client";

import { studioScreen } from "@/lib/studio-screen";
import { useEffect, useId, useRef, type KeyboardEvent } from "react";
import Link from "next/link";
import { X } from "lucide-react";
import {
  TRIAL_CTA,
  TRIAL_OFFER_TITLE,
  continueWithCreditsLabel,
  trialPriceCard,
  trialTimeline,
} from "@/lib/billing/store-trial";
import { STORE_TRIAL_DAYS } from "@/lib/credits/config";
import "@/styles/trial-offer.css";

/**
 * Deneme teklifi ekranı (11 Aralık 2026, L-2; onaylı tasarım). Yalnız çizer: satın alma, geri yükleme ve kapatma
 * çağıranın (`TrialOfferHost`, fikstür). Sayılar ve fiyat sabitlerden / `plans` satırından gelir; geri sayım, sahte
 * aciliyet ya da önceden seçili kutu yok. Esc ve kapat düğmesi kapatır; odak içeride döner.
 */
export function TrialOfferScreen({
  priceKurus,
  storePrice,
  start,
  days = STORE_TRIAL_DAYS,
  balance,
  busy = false,
  pending,
  restoring = false,
  onStart,
  onContinue,
  onRestore,
  onClose,
}: {
  priceKurus: number;
  storePrice?: string;
  /** Zaman çizgisinin "bugün"ü (gerçek tarihler bundan). */
  start: Date;
  days?: number;
  /** Öğrencinin bugünkü kredisi (ikinci düğmenin yazısı); bilinmiyorsa null. */
  balance: number | null;
  busy?: boolean;
  pending?: "retry" | "unknown";
  restoring?: boolean;
  onStart: () => void;
  onContinue: () => void;
  onRestore: () => void;
  onClose: () => void;
}) {
  const titleId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const stops = trialTimeline(start, priceKurus, days, storePrice);
  const card = trialPriceCard(priceKurus, storePrice);

  useEffect(() => {
    closeRef.current?.focus({ preventScroll: true });
  }, []);

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === "Escape") {
      event.preventDefault();
      onClose();
      return;
    }
    if (event.key !== "Tab") return;
    const items = [...(rootRef.current?.querySelectorAll<HTMLElement>("button:not([disabled]), a[href]") ?? [])];
    if (!items.length) return;
    const first = items[0]!;
    const last = items[items.length - 1]!;
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  return (
    <div
      ref={rootRef}
      {...studioScreen(135)} className="cx-trial"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      data-testid="trial-offer"
      onKeyDown={onKeyDown}
    >
      <div className="cx-trial-inner">
        <button ref={closeRef} type="button" className="cx-trial-close" aria-label="Kapat" onClick={onClose}>
          <X aria-hidden />
        </button>
        <h1 id={titleId} className="cx-trial-title">
          {TRIAL_OFFER_TITLE.lead} <em>{TRIAL_OFFER_TITLE.accent}</em>
        </h1>
        <ol className="cx-trial-steps">
          {stops.map((stop) => (
            <li key={stop.key} className="cx-trial-stop" data-stop={stop.key}>
              <span className="cx-trial-dot" aria-hidden />
              <p className="cx-trial-when">
                {stop.label} · <span>{stop.date.toLocaleUpperCase("tr")}</span>
              </p>
              <p className="cx-trial-stop-title">{stop.title}</p>
              <p className="cx-trial-stop-body">{stop.body}</p>
            </li>
          ))}
        </ol>
        <div className="cx-trial-card">
          <p className="cx-trial-card-title">{card.title}</p>
          <p className="cx-trial-card-body">{card.body}</p>
        </div>
        <button type="button" className="cx-trial-start" onClick={onStart} disabled={busy || restoring || pending === "unknown"} aria-busy={busy || undefined}>
          {pending === "unknown" ? "Satın alma doğrulanamadı" : pending === "retry"
            ? busy ? "Kontrol ediliyor…" : "Tekrar kontrol et"
            : busy ? "Mağaza açılıyor…" : TRIAL_CTA}
        </button>
        <button type="button" className="cx-trial-continue" onClick={onContinue}>
          {continueWithCreditsLabel(balance)}
        </button>
        <nav className="cx-trial-links" aria-label="Satın alma ve hukuki metinler">
          {pending ? <Link href="/destek?konu=odeme" prefetch={false} onClick={onClose}>Ödeme desteği al</Link> : null}
          <button type="button" onClick={onRestore} disabled={restoring || busy}>
            {restoring ? "Kontrol ediliyor…" : "Satın alımları geri yükle"}
          </button>
          <Link href="/kullanim-kosullari" onClick={onClose}>
            Kullanım Şartları
          </Link>
          <Link href="/gizlilik" onClick={onClose}>
            Gizlilik
          </Link>
        </nav>
      </div>
    </div>
  );
}
