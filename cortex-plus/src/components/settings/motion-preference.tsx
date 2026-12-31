"use client";

import { useSyncExternalStore } from "react";

const enabled = process.env.NEXT_PUBLIC_ADAPTIVE_MOTION === "on";
const storageKey = "cp.motion.v1";
const refreshEvent = "cp:motion";
const modes = { auto: "Otomatik", light: "Hafif", full: "Standart" };
type Mode = keyof typeof modes;
type Hints = { memory?: number; processors?: number; saveData?: boolean; reduce?: boolean };
type Connection = EventTarget & { saveData?: boolean };
export function reduceEffects(method: Mode, hints: Hints) {
  if (hints.reduce || method === "light") return true;
  if (method === "full") return false;
  const low = (n?: number) => typeof n === "number" && n > 0 && n <= 2;
  return Boolean(hints.saveData || low(hints.memory) || low(hints.processors));
}
function readMode(): Mode {
  if (typeof window === "undefined") return "auto";
  try {
    const value = window.localStorage.getItem(storageKey);
    if (value === "light" || value === "full") return value;
  } catch { /* Tarayıcı depolamayı engelliyorsa donanım tercihiyle devam et. */ }
  return "auto";
}
function watch(notify: () => void) {
  if (!enabled) return () => {};
  const network = (navigator as Navigator & {connection?: Connection}).connection;
  const media = window.matchMedia?.("(prefers-reduced-motion: reduce)");
  media?.addEventListener?.("change", notify);
  network?.addEventListener?.("change", notify);
  window.addEventListener("storage", notify);
  window.addEventListener(refreshEvent, notify);
  return () => {
    media?.removeEventListener?.("change", notify);
    network?.removeEventListener?.("change", notify);
    window.removeEventListener("storage", notify);
    window.removeEventListener(refreshEvent, notify);
  };
}
function reduced() {
  if (!enabled) return false;
  const n = navigator as Navigator & { deviceMemory?: number; connection?: Connection };
  return reduceEffects(readMode(), {
    memory: n.deviceMemory, processors: n.hardwareConcurrency, saveData: n.connection?.saveData,
    reduce: window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches,
  });
}
export function useReducedEffects() {
  return useSyncExternalStore(watch, reduced, () => false);
}
export function MotionPreference() {
  const value = useSyncExternalStore(watch, readMode, () => "auto" as Mode);
  if (!enabled) return null;
  return <label className="cp-pp-appearance">
    <span className="cp-pp-appearance-label">Hareket ve efektler</span>
    <select className="rounded-xl bg-[var(--cp-surface-2)] px-3 min-h-11" value={value}
      onChange={event => {
        try {
          window.localStorage.setItem(storageKey, event.target.value);
          window.dispatchEvent(new Event(refreshEvent));
        } catch { /* İşletim sisteminin hareket tercihi geçerliliğini korur. */ }
      }}>
      {Object.entries(modes).map(([key,label]) => <option value={key} key={key}>{label}</option>)}
    </select>
  </label>;
}
