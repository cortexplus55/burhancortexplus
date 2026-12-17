import type { ActionCode } from "@/lib/env";
import type { Action } from "@/lib/entitlements/types";

/*
  Ücretsiz planda kapalı işler (K4, 17 Aralık 2026; bayrak `free_daily_credits`). Tek kaynak: sunucu kapısı
  (`credits/free-plan.ts` → `freePlanLocks`) kredi kodlarını, arayüz kapısı (`entitlements/gate.ts`) eylem adlarını okur.
  Saf (sunucuda ve tarayıcıda).
*/

/** Sunucunun kredi kodları: ücretsiz planda kredisi olsa bile kapalı (ret kodu `plus_required`). */
export const FREE_PLAN_LOCKED_ACTIONS: readonly ActionCode[] = [
  "PODCAST_GENERATE",
  "SKETCH_VIDEO_GENERATE",
  "VIDEO_GENERATE",
  "ORAL_EXAM_GENERATE",
  "PRACTICE_EXAM_GENERATE",
  "CRAM_SHEET_GENERATE",
];

/** Arayüzün eylem adları (aynı işler): kartlarda baştan kilit rozeti (K2). */
export const FREE_PLAN_LOCKED_GATE_ACTIONS: readonly Action[] = [
  "podcast.create",
  "video.create",
  "oral.start",
  "written.start",
  "cram.export",
];

export function freePlanLockedAction(action: Action): boolean {
  return FREE_PLAN_LOCKED_GATE_ACTIONS.includes(action);
}
