import "server-only";
import * as Sentry from "@sentry/nextjs";
import { retiredEnvSettings, retiredModel } from "@/lib/ai/model-retirement";

/*
  Emekli model eşlemesi devreye girince uyarı (G6, 17 Aralık 2026).

  Eşleme (`model-retirement.ts`) istekleri kapanmış modele göndermez; ama devreye girmesi bir yerde eski ad kaldı demek:
  ya Vercel'deki bir model ayarı (`OPENAI_*_MODEL`) ya da koda gömülü bir ad. Her ad için süreç başına bir kez Sentry'ye
  uyarı düşer (etiketler: kaynak, eski ad, yerine geçen, kapanış günü) ve günlüğe yazılır. Uyarı isteği asla durdurmaz.
*/

const reported = new Set<string>();

export type RetiredMappingSource = "env" | "code";

export function reportRetiredModelMapping(model: string, source: RetiredMappingSource, key?: string): void {
  const row = retiredModel(model);
  if (!row) return;
  const id = `${source}:${key ?? ""}:${model.trim().toLowerCase()}`;
  if (reported.has(id)) return;
  reported.add(id);
  const detail = { source, from: model, to: row.replacement, shutdown: row.shutdown, ...(key ? { key } : {}) };
  console.warn("openai_retired_model_mapped", detail);
  try {
    Sentry.captureMessage("openai_retired_model_mapped", {
      level: "warning",
      tags: { area: "ai", source, from: row.model, to: row.replacement, shutdown: row.shutdown, ...(key ? { key } : {}) },
      extra: detail,
    });
  } catch {
    /* uyarı isteği durdurmaz */
  }
}

let envChecked = false;

/** Ortamdaki emekli model ayarları: süreç başına bir kez taranır. */
export function reportRetiredEnvSettings(source: Record<string, string | undefined> = process.env): void {
  if (envChecked) return;
  envChecked = true;
  for (const setting of retiredEnvSettings(source)) reportRetiredModelMapping(setting.value, "env", setting.key);
}

/** Yalnız testler: süreç belleğini sıfırlar. */
export function resetRetiredModelAlertsForTest(): void {
  reported.clear();
  envChecked = false;
}
