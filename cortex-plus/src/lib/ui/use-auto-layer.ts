"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import {
  abandonAutoLayer,
  noteRouteView,
  releaseAutoLayer,
  requestAutoLayer,
  snoozeAutoLayer,
  type AutoLayerId,
} from "@/lib/ui/auto-layer";
import { setNativeBackHandler } from "@/lib/platform/native-back-intercept";

/**
 * Kendiliğinden açılan katmanın kancası (P1, 12 Aralık 2026). `wanted` doğru olunca sıradan yer ister; ilk ekrandaysa
 * sonraki sayfa geçişinde yeniden sorar. Açıkken Android geri tuşu katmanı kapatır (`onClose`).
 */
export function useAutoLayer(id: AutoLayerId, wanted: boolean, onClose: () => void) {
  const pathname = usePathname();
  const [granted, setGranted] = useState(false);
  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!wanted || granted) return;
    noteRouteView(pathname ?? "");
    let cancelled = false;
    void requestAutoLayer(id).then((ok) => {
      if (!ok) return;
      if (cancelled) abandonAutoLayer(id);
      else setGranted(true);
    });
    return () => {
      cancelled = true;
    };
  }, [id, wanted, granted, pathname]);

  useEffect(() => {
    if (!granted) return;
    const back = () => {
      closeRef.current();
      return true;
    };
    setNativeBackHandler(back);
    return () => setNativeBackHandler(null);
  }, [granted]);

  const release = useCallback(() => {
    releaseAutoLayer(id);
    setGranted(false);
  }, [id]);

  const snooze = useCallback(() => {
    snoozeAutoLayer(id);
    releaseAutoLayer(id);
    setGranted(false);
  }, [id]);

  return { granted, release, snooze };
}
