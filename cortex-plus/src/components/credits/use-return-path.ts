"use client";

import { useEffect, useState } from "react";

/** Kredi sayfaları ve ödeme sayfası dönüş adresi olmaz (döngü kurmasın); dış adres de olmaz. */
function usableReturnPath(path: string | null | undefined): string | null {
  if (!path || !path.startsWith("/") || path.startsWith("//") || path.startsWith("/\\")) return null;
  if (path.startsWith("/pay") || path.startsWith("/odeme") || path.startsWith("/krediler")) return null;
  return path;
}

/**
 * Ödeme dönüşünün adresi: çağıranın verdiği sayfa (ör. kapısı açılan sayfa), yoksa öğrencinin şu an çalıştığı sayfa
 * (yol + sorgu). `useSearchParams` kullanılmaz (bu projede Suspense sınırı istemiyoruz); adres pencere açılınca
 * tarayıcıdan okunur (pencereler istek üzerine açılır).
 */
export function useReturnPath(preferred?: string | null): string | null {
  const [path, setPath] = useState<string | null>(null);
  useEffect(() => {
    setPath(`${window.location.pathname}${window.location.search}`);
  }, []);
  return usableReturnPath(preferred) ?? usableReturnPath(path);
}
