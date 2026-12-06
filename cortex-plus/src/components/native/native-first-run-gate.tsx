"use client";

import { useEffect, useState, type ComponentType } from "react";
import { usePathname } from "next/navigation";
import { FIRST_RUN_PATHS } from "@/lib/platform/first-run";
import { firstRunSeen } from "@/lib/platform/first-run-storage";
import { isNativeApp } from "@/lib/platform/native";

/**
 * İlk açılış akışının kapısı (6 Aralık 2026). Yalnız uygulamada, oturumsuz kayıt ve giriş sayfasının üstünde, cihaz
 * başına bir kez. Akışın kendisi (ekranlar, stil, iki yazı tipi) ancak gerekince yüklenir: web'de ve akışı görmüş
 * cihazda hiçbir şey inmez. Eski üç ekranlı karşılamanın (`native-guest-intro.tsx`, 4 Aralık 2026) yerini aldı.
 */
export function NativeFirstRunGate() {
  const pathname = usePathname() ?? "/";
  const [Flow, setFlow] = useState<ComponentType<{ onClose: () => void }> | null>(null);
  const [closed, setClosed] = useState(false);

  useEffect(() => {
    if (closed || Flow) return;
    if (!isNativeApp() || !(FIRST_RUN_PATHS as readonly string[]).includes(pathname) || firstRunSeen()) return;
    let active = true;
    void import("@/components/native/first-run/native-first-run")
      .then((module) => {
        if (active) setFlow(() => module.NativeFirstRun);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [pathname, closed, Flow]);

  if (!Flow || closed) return null;
  return <Flow onClose={() => setClosed(true)} />;
}
