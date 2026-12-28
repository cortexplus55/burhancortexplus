"use client";

import { useState } from "react";
import { useReducedEffects } from "@/components/settings/motion-preference";

// Only the presentation changes. All numbers, predictions, prompts and
// saved observations come from the same calculation in both views.
export function useLightLab() {
  const reduced = useReducedEffects();
  const [manual, setManual] = useState<boolean | null>(null);
  const light = manual ?? reduced;
  return {
    light,
    toggle: <button type="button" className="cx-call-chip min-h-11" aria-pressed={light}
      onClick={() => setManual(!light)}>Hafif görünüm</button>,
  };
}
