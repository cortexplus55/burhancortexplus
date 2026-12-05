"use client";

import { useEffect, useState } from "react";
import { Star } from "lucide-react";
import "@/styles/celebration.css";

/** Sayma süresi; hareket beklemeye dönüşmez (sayı zaten ekranda, yalnız yükselir). */
export const STARS_COUNT_MS = 600;

function reducedMotion(): boolean {
  try {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch {
    return false;
  }
}

/**
 * Sonuç ekranındaki "+N yıldız" (5 Aralık 2026, oyunlaştırma): sayı 0,6 sn'de yükselir, bitince bir kez hafifçe büyür.
 * Ekran okuyucu yalnız son değeri duyar. Hareket azaltmada ve sunucu çiziminde doğrudan son değer.
 */
export function StarsCountUp({ value }: { value: number }) {
  const target = Math.max(0, Math.round(value));
  const [shown, setShown] = useState(target);
  const [done, setDone] = useState(true);

  useEffect(() => {
    if (target <= 0 || reducedMotion()) {
      setShown(target);
      setDone(true);
      return;
    }
    let frame = 0;
    const start = performance.now();
    setShown(0);
    setDone(false);
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / STARS_COUNT_MS);
      const eased = 1 - (1 - t) ** 3;
      setShown(Math.round(target * eased));
      if (t < 1) frame = requestAnimationFrame(tick);
      else setDone(true);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target]);

  return (
    <p className="cp-stars-earned" role="status" data-counting={!done} data-done={done && target > 0}>
      <Star className="h-4 w-4" aria-hidden />
      <span aria-hidden>+{shown} yıldız</span>
      <span className="sr-only">+{target} yıldız</span>
    </p>
  );
}
