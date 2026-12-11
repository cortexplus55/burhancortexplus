import type { SupabaseClient } from "@supabase/supabase-js";
import { cockpitWindows, countByWindow, type WindowCounts, type Windows } from "@/lib/admin/cockpit-math";

/*
  Kokpitin "Mağaza denemesi" kartı (11 Aralık 2026, L-2). Yalnız okur; `store_trials` son 30 gün (en çok ROW_LIMIT).
  Tanımlar (Türkiye günü pencereleri, kokpitinkiler):
  - Deneme başlatan: denemesi pencerede başlayan hesap (mağazanın `INITIAL_PURCHASE` + `TRIAL` bildirimi).
  - Ücretliye geçen: denemeden ücretli döneme geçişi (`RENEWAL`, `is_trial_conversion`) pencerede olan hesap.
  - İptal eden: denemedeyken yenilemeyi kapatması pencerede olan hesap (ücretliye geçmemiş deneme).
  Tablo yoksa (göç uygulanmadı) ya da okuma düşerse sayılar "okunamadı".
*/

export const STORE_TRIAL_ROW_LIMIT = 20_000;

type TrialRow = { started_at: string | null; converted_at: string | null; cancelled_at: string | null };

export type StoreTrialCockpit = {
  windows: Windows;
  started: WindowCounts | null;
  converted: WindowCounts | null;
  cancelled: WindowCounts | null;
  truncated: boolean;
};

/** Saf: satırlardan pencere sayıları. */
export function storeTrialCounts(rows: readonly TrialRow[], windows: Windows) {
  return {
    started: countByWindow(rows.map((row) => row.started_at), windows),
    converted: countByWindow(rows.map((row) => row.converted_at), windows),
    cancelled: countByWindow(rows.map((row) => row.cancelled_at), windows),
  };
}

export async function loadStoreTrialCockpit(service: SupabaseClient, now: Date = new Date()): Promise<StoreTrialCockpit> {
  const windows = cockpitWindows(now);
  const since = windows.month;
  try {
    const { data, error } = await service
      .from("store_trials")
      .select("started_at, converted_at, cancelled_at")
      .or(`started_at.gte.${since},converted_at.gte.${since},cancelled_at.gte.${since}`)
      .limit(STORE_TRIAL_ROW_LIMIT);
    if (error) return { windows, started: null, converted: null, cancelled: null, truncated: false };
    const rows = (data ?? []) as TrialRow[];
    return { windows, ...storeTrialCounts(rows, windows), truncated: rows.length >= STORE_TRIAL_ROW_LIMIT };
  } catch {
    return { windows, started: null, converted: null, cancelled: null, truncated: false };
  }
}
