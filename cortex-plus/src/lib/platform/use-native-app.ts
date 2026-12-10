"use client";

import { useSyncExternalStore } from "react";
import { isNativeApp } from "@/lib/platform/native";

const noSubscribe = () => () => undefined;

/**
 * Bileşen mobil uygulamada mı (10 Aralık 2026)? Sunucu ve hidrasyon çizimi `false` (web) verir, tarayıcı hemen
 * ardından gerçek değeri okur: hidrasyon uyuşmazlığı olmaz.
 */
export function useNativeApp(): boolean {
  return useSyncExternalStore(noSubscribe, isNativeApp, () => false);
}
