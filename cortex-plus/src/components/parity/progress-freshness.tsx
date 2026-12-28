"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { refreshOnce } from "@/lib/ui/route-freshness";
import { takeProgressStale } from "@/lib/learning/progress-freshness";

/**
 * İlerleme önbellek senkronizasyonu, kanca (1 Aralık 2026). Hazırlık sayfası, hazırlık listesi ve /ilerleme: açılışta,
 * yerel tamamlama işaretini bir kez oku. Askıdan dönünce ve ağ geri gelince diğer cihazdaki
 * değişiklikleri de al. Yenileme sunucudan yeni çizim gelince tekrarlanmaz.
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
    // Başka cihazdaki tamamlama bu tarayıcının deposuna işaret bırakamaz.
    // Askıdan, geri/ileri önbelleğinden veya çevrimdışı çalışmadan dönünce
    // ekrandaki ilerlemeyi arka planda sunucudan bir kez oku.
    const resume = () => {
      if (document.visibilityState !== "visible" || !navigator.onLine) return;
      if (refreshOnce(router)) takeProgressStale(scope, renderedAt);
    };
    const onShow = (event: PageTransitionEvent) => {
      if (event.persisted) resume();
      else check();
    };
    window.addEventListener("online", resume);
    window.addEventListener("pageshow", onShow);
    document.addEventListener("visibilitychange", resume);
    return () => {
      window.removeEventListener("pageshow", onShow);
      window.removeEventListener("online", resume);
      document.removeEventListener("visibilitychange", resume);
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
