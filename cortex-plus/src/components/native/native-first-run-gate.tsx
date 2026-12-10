"use client";

import { useEffect, useState, type ComponentType } from "react";
import { usePathname } from "next/navigation";
import { FIRST_RUN_PATHS } from "@/lib/platform/first-run";
import { firstRunSeen } from "@/lib/platform/first-run-storage";
import { isNativeApp } from "@/lib/platform/native";
import { afterPaint, holdSplash, releaseSplash } from "@/lib/platform/native-splash";

const SPLASH_KEY = "first-run";

/**
 * İlk açılış akışının kapısı (6 Aralık 2026). Yalnız uygulamada, oturumsuz kayıt ve giriş sayfasının üstünde, cihaz
 * başına bir kez. Akışın kendisi (ekranlar, stil, iki yazı tipi) ancak gerekince yüklenir: web'de ve akışı görmüş
 * cihazda hiçbir şey inmez. Eski üç ekranlı karşılamanın (`native-guest-intro.tsx`, 4 Aralık 2026) yerini aldı.
 *
 * Açılış ekranı (10 Aralık 2026): akış açılacaksa yerel açılış ekranı akışın ilk karesi boyanana kadar kalkmaz; arada
 * altta kalan sayfa ya da siyah zemin görünmez. Parça inmezse ekran hemen bırakılır (üst sınır yine 4 sn).
 */
export function NativeFirstRunGate() {
  const pathname = usePathname() ?? "/";
  const [Flow, setFlow] = useState<ComponentType<{ onClose: () => void }> | null>(null);
  const [closed, setClosed] = useState(false);

  useEffect(() => {
    if (closed || Flow) return;
    if (!isNativeApp() || !(FIRST_RUN_PATHS as readonly string[]).includes(pathname) || firstRunSeen()) {
      releaseSplash(SPLASH_KEY);
      return;
    }
    let active = true;
    holdSplash(SPLASH_KEY);
    void import("@/components/native/first-run/native-first-run")
      .then((module) => {
        // Etki yeniden koştuysa (geliştirmede iki kez) tutma yeni koşunundur; bırakmayı ilk kare yapar.
        if (active) setFlow(() => module.NativeFirstRun);
      })
      .catch(() => releaseSplash(SPLASH_KEY));
    return () => {
      active = false;
    };
  }, [pathname, closed, Flow]);

  // Akışın ilk karesi boyandı: açılış ekranı kalkabilir.
  useEffect(() => {
    if (Flow) afterPaint(() => releaseSplash(SPLASH_KEY));
  }, [Flow]);

  if (!Flow || closed) return null;
  return <Flow onClose={() => setClosed(true)} />;
}
