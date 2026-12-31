"use client";

import { useState, useSyncExternalStore } from "react";
import { reduceEffects, useReducedEffects } from "@/components/settings/motion-preference";

function lowPower() {
  const device = navigator as Navigator & { deviceMemory?: number; connection?: {saveData?: boolean} };
  return reduceEffects("auto", { memory:device.deviceMemory, processors:device.hardwareConcurrency,
    saveData:device.connection?.saveData, reduce:window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches });
}
function watchMotion(refresh:()=>void) {
  const media = window.matchMedia?.("(prefers-reduced-motion: reduce)");
  media?.addEventListener?.("change",refresh);
  return ()=>media?.removeEventListener?.("change",refresh);
}

// Only the presentation changes. All numbers, predictions, prompts and
// saved observations come from the same calculation in both views.
export function useLightLab() {
  const reduced = useReducedEffects();
  const [manual, setManual] = useState<boolean | null>(null);
  const low = useSyncExternalStore(watchMotion, lowPower, ()=>true);
  const light = manual ?? (low || reduced);
  return {
    light,
    toggle: <button type="button" className="cx-call-chip min-h-11" aria-pressed={light}
      onClick={() => setManual(!light)}>Hafif görünüm</button>,
  };
}
