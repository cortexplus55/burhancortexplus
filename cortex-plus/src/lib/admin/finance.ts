import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { readAiSpend, type AiSpend } from "@/lib/admin/ops-gauges";
import { cockpitWindows, effectiveUsdTry, FX_FLAG, WINDOW_KEYS, type UsdTry, type WindowKey, type Windows } from "@/lib/admin/cockpit-math";
import { loadUsdTryRate } from "@/lib/founder-cockpit/settings";
import {
  completeSpendUsd,
  modelSpendRows,
  profitLoss,
  type Collection,
  type ModelSpendRow,
  type ProfitLoss,
} from "@/lib/admin/finance-math";
import { spendBreakerState, type BreakerState } from "@/lib/billing/spend-breaker";
import { missingRelation } from "@/lib/learning/missing-column";
import { readRollingCollection } from "@/lib/admin/finance-rows";

/*
  Birim ekonomisi sayfası (`/admin/maliyetler`, 6 Kasım 2026): üç pencerede PayTR tahsilatı, iadeler, OpenAI gideri
  (model dökümüyle), bu giderden sonra kalan tutar ve oran; harcama sigortasının durumu. Gider kokpit ve günlük özetle aynı hesaptan
  (`readAiSpend`), kur aynı bayraktan (`effectiveUsdTry`), sigorta aynı durumdan (`spendBreakerState`). Bir kaynak
  düşerse o kutu "okunamadı" der, sayfa düşmez.
*/

export type FinanceReport = {
  windows: Windows;
  usdTry: UsdTry;
  collection: Collection | null;
  spend: Record<WindowKey, AiSpend | null>;
  pnl: Record<WindowKey, ProfitLoss>;
  models: ModelSpendRow[];
  breaker: BreakerState | null;
  failed: string[];
};

type Row = Record<string, unknown>;

async function settle<T>(
  label: string,
  failed: string[],
  run: () => PromiseLike<{ data: T | null; error: { message?: string; code?: string } | null }>,
  fallback: T,
): Promise<T> {
  try {
    const { data, error } = await run();
    if (!error) return data ?? fallback;
    if (!missingRelation(error)) {
      console.warn("admin_finance_source_failed", { label, cause: String(error.message ?? "").slice(0, 160) });
      failed.push(label);
    }
    return fallback;
  } catch (error) {
    console.warn("admin_finance_source_failed", { label, cause: error instanceof Error ? error.message.slice(0, 160) : "unknown" });
    failed.push(label);
    return fallback;
  }
}

export async function loadFinanceReport(service: SupabaseClient, now: Date = new Date()): Promise<FinanceReport> {
  const windows = cockpitWindows(now);
  const failed: string[] = [];

  const [{ collection }, fx, spendToday, spendWeek, spendMonth] = await Promise.all([
    readRollingCollection(service, windows, failed),
    settle<Row | null>("kur", failed, () => service.from("feature_flags").select("metadata").eq("key", FX_FLAG).maybeSingle(), null),
    readAiSpend(service, windows.today).catch(() => null),
    readAiSpend(service, windows.week).catch(() => null),
    readAiSpend(service, windows.month).catch(() => null),
  ]);
  if (!spendToday || !spendWeek || !spendMonth) failed.push("OpenAI gideri");

  // Kur tek kaynak: Kurucu Kokpiti ayarı (26 Kasım 2026); yoksa eski bayrak.
  const usdTry = effectiveUsdTry(fx?.metadata, await loadUsdTryRate(service));
  const spend: Record<WindowKey, AiSpend | null> = { today: spendToday, week: spendWeek, month: spendMonth };
  const pnl = Object.fromEntries(
    WINDOW_KEYS.map((key) => [key, profitLoss({ netKurus: collection?.netKurus[key] ?? null, spendUsd: completeSpendUsd(spend[key]), usdTry: usdTry.rate })]),
  ) as Record<WindowKey, ProfitLoss>;

  const breaker = await spendBreakerState(service, now, { fresh: true }).catch((error: unknown) => {
    console.warn("admin_finance_source_failed", { label: "sigorta", cause: error instanceof Error ? error.message.slice(0, 160) : "unknown" });
    failed.push("harcama sigortası");
    return null;
  });

  return { windows, usdTry, collection, spend, pnl, models: modelSpendRows(spend), breaker, failed };
}
