"use client";

import { useCallback, useSyncExternalStore } from "react";
import type { TutorStyle } from "@/lib/learning/tutor-style";

/**
 * Soru Çöz'ün görünüm seçimi (30 Kasım 2026, stres testi): "Adım Adım Çözüm" ya da "Kendim Deneyeyim (İpucu Modu)".
 * Seçim gönderim formunda da yapılır ve bu tarayıcıda kalır (sunucuya gitmez); öğrenci bir kez seçince sonraki
 * sorularda aynı görünümle açılır. Seçim yoksa profilin anlatım tarzı (ipucu önce → ipucu modu). Depolama kapalıysa
 * (gizli pencere) seçim sekme açıkken bellekte kalır. Sunucu çiziminde profil değeri döner, istemci hidrasyondan sonra
 * kayıtlı değeri okur (uyuşmazlık uyarısı yok).
 */
export type SolveView = "full" | "socratic";

export const SOLVE_MODE_KEY = "cp:soru-coz:mod";

let memory: string | null = null;
const listeners = new Set<() => void>();

export function parseSolveView(value: unknown): SolveView | null {
  return value === "full" || value === "socratic" ? value : null;
}

export function solveViewFromTutorStyle(style: TutorStyle | undefined): SolveView {
  return style === "hints_first" ? "socratic" : "full";
}

export function tutorStyleForView(view: SolveView): TutorStyle {
  return view === "socratic" ? "hints_first" : "direct_solve";
}

function read(): string | null {
  try {
    return window.localStorage.getItem(SOLVE_MODE_KEY);
  } catch {
    return memory;
  }
}

export function writeSolveView(view: SolveView) {
  memory = view;
  try {
    window.localStorage.setItem(SOLVE_MODE_KEY, view);
  } catch {
    // Depolama kapalı: bellekteki değer yeter.
  }
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  const onStorage = (event: StorageEvent) => {
    if (event.key === SOLVE_MODE_KEY) listener();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

/** Kayıtlı görünüm; yoksa profilden gelen varsayılan. */
export function useSolveView(fallback: SolveView): [SolveView, (view: SolveView) => void] {
  const stored = useSyncExternalStore(subscribe, read, () => null);
  const setView = useCallback((view: SolveView) => writeSolveView(view), []);
  return [parseSolveView(stored) ?? fallback, setView];
}
