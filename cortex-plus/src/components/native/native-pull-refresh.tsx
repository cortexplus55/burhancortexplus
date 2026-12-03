"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { isNativeApp, triggerHaptic } from "@/lib/platform/native";

/**
 * Çekerek yenileme (4 Aralık 2026, mobil uygulama). Yalnız uygulamada ve ana listelerde (Sınavlar, hazırlık sayfası,
 * Kütüphane listeleri, Stüdyo, İlerleme): sayfa en üstteyken aşağı çekip bırakınca sunucu verisi yenilenir
 * (`router.refresh()`). Ders, test, sohbet ve pencerelerde çalışmaz (içleri kendi kaydırma alanıdır). Hareket
 * azaltma açıkken gösterge döner değil, yalnız belirir.
 */

export const PULL_REFRESH_THRESHOLD = 64;
const PULL_MAX = 96;

const EXACT = ["/deneme-sinavlari", "/araclar", "/ilerleme", "/dokumanlar", "/yanlislarim", "/siniflar", "/sohbetler", "/krediler"];

/** Çekerek yenilemenin açık olduğu yollar: listeler ve hazırlık sayfası (dersin, testin içi değil). */
export function pullRefreshAllowed(path: string): boolean {
  if (EXACT.includes(path)) return true;
  return /^\/deneme-sinavlari\/[^/]+$/.test(path);
}

function blockedTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  if (target.closest("[role=dialog], [data-no-pull], input, textarea, select")) return true;
  // Kendi kaydırma alanı yukarı kaymışsa çekiş o alanındır.
  for (let node: Element | null = target; node && node !== document.body; node = node.parentElement) {
    if (node.scrollTop > 0) return true;
  }
  return false;
}

export function NativePullRefresh() {
  const router = useRouter();
  const pathname = usePathname() ?? "/";
  const [pull, setPull] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const start = useRef<number | null>(null);
  const pullRef = useRef(0);

  useEffect(() => {
    if (!isNativeApp() || !pullRefreshAllowed(pathname)) return;

    const onStart = (event: TouchEvent) => {
      if (refreshing || window.scrollY > 0 || event.touches.length !== 1 || blockedTarget(event.target)) {
        start.current = null;
        return;
      }
      start.current = event.touches[0].clientY;
    };
    const onMove = (event: TouchEvent) => {
      if (start.current === null) return;
      const dy = event.touches[0].clientY - start.current;
      if (dy <= 0 || window.scrollY > 0) {
        pullRef.current = 0;
        setPull(0);
        return;
      }
      pullRef.current = Math.min(dy * 0.5, PULL_MAX);
      setPull(pullRef.current);
    };
    const onEnd = () => {
      if (start.current === null) return;
      start.current = null;
      const reached = pullRef.current >= PULL_REFRESH_THRESHOLD;
      pullRef.current = 0;
      setPull(0);
      if (!reached) return;
      setRefreshing(true);
      void triggerHaptic("light");
      router.refresh();
      window.setTimeout(() => setRefreshing(false), 900);
    };

    window.addEventListener("touchstart", onStart, { passive: true });
    window.addEventListener("touchmove", onMove, { passive: true });
    window.addEventListener("touchend", onEnd);
    window.addEventListener("touchcancel", onEnd);
    return () => {
      window.removeEventListener("touchstart", onStart);
      window.removeEventListener("touchmove", onMove);
      window.removeEventListener("touchend", onEnd);
      window.removeEventListener("touchcancel", onEnd);
    };
  }, [pathname, refreshing, router]);

  if (!pull && !refreshing) return null;
  const offset = refreshing ? PULL_REFRESH_THRESHOLD : pull;
  return (
    <div
      className="cx-pull-refresh"
      data-ready={pull >= PULL_REFRESH_THRESHOLD || refreshing || undefined}
      data-refreshing={refreshing || undefined}
      style={{ transform: `translate(-50%, ${offset - 40}px)` }}
      role="status"
      aria-live="polite"
    >
      <span className="cx-pull-refresh-icon" aria-hidden />
      <span className="sr-only">{refreshing ? "Yenileniyor" : pull >= PULL_REFRESH_THRESHOLD ? "Bırakınca yenilenir" : ""}</span>
    </div>
  );
}
