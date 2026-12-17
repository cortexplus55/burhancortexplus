import type { Action } from "@/lib/entitlements/types";

/*
  K2 (17 Aralık 2026): sunucu bir işi ücretsiz planın kilidiyle (K4, ret kodu `plus_required`) reddedince istek gözlemcisi
  bu olayı yollar; kabuğun pencere sahibi yalnız `ui.v2.kullanim` açıkken dinler ve sade yükseltme penceresini açar.
  Bayrak kapalıyken dinleyen yok: bugünkü davranış.
*/

export const PLAN_REQUIRED_EVENT = "cp:plan-required";

export type PlanRequiredDetail = { path?: string | null };

/** 402 gövdesi paket kilidi mi (`code` ya da eski istemcilerin `error` alanı). */
export function isPlanRequiredBody(body: unknown): boolean {
  if (!body || typeof body !== "object") return false;
  const row = body as { code?: unknown; error?: unknown };
  return row.code === "plus_required" || row.error === "plus_required";
}

/** Reddeden adresten işin adı (pencerenin başlığı için); tanınmayan adreste genel başlık. */
export function planActionForPath(path: string | null | undefined): Action {
  const value = path ?? "";
  if (/\/podcast/.test(value)) return "podcast.create";
  if (/\/video/.test(value)) return "video.create";
  if (/\/oral/.test(value)) return "oral.start";
  if (/\/cram-sheet/.test(value)) return "cram.export";
  if (/\/mock-exam|\/exam\/generate|\/twin/.test(value)) return "written.start";
  return "lesson.create";
}

export function notifyPlanRequired(path: string | null): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent<PlanRequiredDetail>(PLAN_REQUIRED_EVENT, { detail: { path } }));
}
