"use client";

import { useEffect, useRef } from "react";

/**
 * "Anında eskisi, arkada tazele" (4 Aralık 2026, ürün sahibinin kararı).
 *
 * Next'in istemci önbelleği (`next.config.ts` → `staleTimes.dynamic`) daha önce açılmış bir ekranı sunucuya gitmeden
 * anında gösterir. Gösterilen çizim eskiyse öğrenci bir an eski veriyi görür; bu kanca onu fark edip sayfayı arkada
 * sunucudan yeniler (`router.refresh()` ekranı boşaltmaz, yeni veri gelince yerine koyar).
 *
 * Nasıl anlaşılır: her sunucu çizimi benzersiz bir kimlik taşır (`renderId`). Bu sekmede daha önce görülmüş bir kimlik
 * yeniden takılıyorsa çizim önbellekten gelmiştir. Saat karşılaştırması yok (sunucu ve cihaz saati farklı olabilir).
 * Aynı anda iki kanca (kabuk ve sayfa) aynı geçişte yenileme isterse tek yenileme yapılır.
 */
const shownRenders = new Set<string>();
const SHOWN_LIMIT = 500;
let lastRefreshAt = 0;
const REFRESH_DEDUPE_MS = 800;

/** Bu kimlik daha önce gösterildi mi? İlk görülüşte kaydeder ve `false` döner. */
export function seenBefore(renderId: string): boolean {
  if (shownRenders.has(renderId)) return true;
  shownRenders.add(renderId);
  if (shownRenders.size > SHOWN_LIMIT) {
    const oldest = shownRenders.values().next().value;
    if (oldest !== undefined) shownRenders.delete(oldest);
  }
  return false;
}

/** Arka plan yenilemesi; aynı geçişte ikinci istek açılmaz. */
export function refreshOnce(router: { refresh: () => void }, now: number = Date.now()): boolean {
  if (now - lastRefreshAt < REFRESH_DEDUPE_MS) return false;
  lastRefreshAt = now;
  router.refresh();
  return true;
}

/** Önbellekten gelen çizimi arkada sunucudan yeniler. */
export function useRefreshCachedRender(renderId: string | undefined, router: { refresh: () => void }) {
  const handled = useRef<string | null>(null);
  useEffect(() => {
    if (!renderId || handled.current === renderId) return;
    handled.current = renderId;
    if (seenBefore(renderId)) refreshOnce(router);
  }, [renderId, router]);
}

/** Yalnız testler. */
export function resetRouteFreshnessForTests() {
  shownRenders.clear();
  lastRefreshAt = 0;
}
