"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { takeProgressStale } from "@/lib/learning/progress-freshness";

/**
 * İlerleme önbellek senkronizasyonu, kanca (1 Aralık 2026). Hazırlık sayfası, hazırlık listesi ve /ilerleme: açılışta,
 * önbellekten dönüşte (`pageshow`) ve sekme yeniden görünür olunca (başka sekmede bitirilen etkinlik) işaret okunur;
 * çizim işaretten eskiyse sayfa sunucudan yenilenir. İşaret bir kez okunur, döngü olmaz.
 */
export function useProgressFreshness(
  scope: string | null | undefined,
  renderedAt: number | null | undefined,
  router: { refresh: () => void },
): void {
  useEffect(() => {
    if (!scope) return;
    const check = () => {
      if (takeProgressStale(scope, renderedAt)) router.refresh();
    };
    check();
    const onVisible = () => {
      if (document.visibilityState === "visible") check();
    };
    window.addEventListener("pageshow", check);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.removeEventListener("pageshow", check);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [scope, renderedAt, router]);
}

/**
 * Sunucuda çizilen ilerleme sayfalarına (/ilerleme, hazırlık listesi) eklenir; bu çizimden sonra bir etkinlik
 * bittiyse sayfa açılırken sunucudan yenilenir. Ekrana bir şey çizmez.
 */
export function ProgressFreshness({ scope, renderedAt }: { scope: string; renderedAt: number }) {
  const router = useRouter();
  useProgressFreshness(scope, renderedAt, router);
  return null;
}
