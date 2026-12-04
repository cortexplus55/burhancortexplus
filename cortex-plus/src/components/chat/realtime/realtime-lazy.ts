"use client";

import { useSyncExternalStore } from "react";

/**
 * Sesli öğretmen parçalarının tembel yüklemesi (4 Aralık 2026, ilk açılış ağırlığı). Ölçüm: ana ekran ilk açılışta
 * sesli dersin motorunu, çubuğunu ve tahta kartının getirdiği ders stillerini de indiriyordu; öğrenci "Konuş"a
 * basmadıkça hiçbiri gerekmiyor. Parçalar sayfa açıldıktan sonra boşta (`preloadRealtimeParts`) ya da "Konuş"a
 * basılınca istenir; yüklendikten sonra eşzamanlı okunur (`useRealtimeParts`), ikinci kez istenmez.
 *
 * Suspense ve `next/dynamic` yok (bu projede sayfayı boşaltıyor): düz `import()` ve paylaşılan durum.
 */
type RealtimeParts = typeof import("@/components/chat/realtime/realtime-parts");

let loaded: RealtimeParts | null = null;
let pending: Promise<RealtimeParts> | null = null;
const listeners = new Set<() => void>();

export function loadRealtimeParts(): Promise<RealtimeParts> {
  if (loaded) return Promise.resolve(loaded);
  pending ??= import("@/components/chat/realtime/realtime-parts").then(
    (parts) => {
      loaded = parts;
      for (const listener of listeners) listener();
      return parts;
    },
    (error: unknown) => {
      // Ağ düştüyse bir sonraki istek yeniden denesin.
      pending = null;
      throw error;
    },
  );
  return pending;
}

/** Sayfa boşa çıkınca arka planda ister; "Konuş"a basıldığında parçalar hazır olur. */
export function preloadRealtimeParts(): () => void {
  if (loaded || typeof window === "undefined") return () => undefined;
  const run = () => void loadRealtimeParts().catch(() => undefined);
  const idle = (window as Window & { requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number }).requestIdleCallback;
  if (idle) {
    const handle = idle(run, { timeout: 4000 });
    return () => (window as Window & { cancelIdleCallback?: (id: number) => void }).cancelIdleCallback?.(handle);
  }
  const timer = window.setTimeout(run, 1500);
  return () => window.clearTimeout(timer);
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Yüklendiyse parçalar, yoksa null (sunucuda ve hidrasyonda her zaman null). */
export function useRealtimeParts(): RealtimeParts | null {
  return useSyncExternalStore(subscribe, () => loaded, () => null);
}
