"use client";

import { useEffect, useState } from "react";
import "@/styles/testimonial-consent.css";

export const DATA_EXPORT_COPY = {
  title: "Verilerimi indir",
  hint: "Profilin, kredi hareketlerin, derslerin ve çalışma kayıtların tek JSON dosyasında.",
  action: "JSON olarak indir",
} as const;

/**
 * Ayarlar → Gizlilik ve yasal → "Verilerimi indir" (G7, 17 Aralık 2026). Sayfa açılışında sorgu yok: kart ucu yoklar,
 * bayrak `privacy_v2` kapalıysa ya da okunamazsa hiç çizilmez. İndirme doğrudan uçtan (dosya adı ve biçim sunucuda).
 */
export function DataExportCard() {
  const [available, setAvailable] = useState(false);

  useEffect(() => {
    let alive = true;
    fetch("/api/privacy/export?yokla=1", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((payload: { available?: boolean } | null) => {
        if (alive && payload?.available) setAvailable(true);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);

  if (!available) return null;
  return (
    <div className="cp-set-tm" data-testid="data-export">
      <span className="cp-set-tm-text">
        <strong>{DATA_EXPORT_COPY.title}</strong>
        <span>{DATA_EXPORT_COPY.hint}</span>
      </span>
      <a className="cp-set-inline-btn" href="/api/privacy/export" download>
        {DATA_EXPORT_COPY.action}
      </a>
    </div>
  );
}
