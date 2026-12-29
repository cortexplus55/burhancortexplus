import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { priceForModel, usageCostUsd, type ModelPrice } from "@/lib/billing/model-price";
import { isStoreOrder } from "@/lib/billing/store-subscription";
import { istanbulDay } from "@/lib/istanbul-day";
import { cockpitWindows, type WindowKey } from "./cockpit-math";
import { collectionByWindow } from "./finance-math";
import { readFinanceRows, readRefundRows } from "./finance-rows";
import { dailyBalance } from "./daily-operations";
import { usageActionLabel } from "./labels";
import { COST_CATEGORIES } from "./package-input";

export const PACKAGE_EVENT = "founder.package_costs_confirmed";
export function packageSummary(net: number, costs: unknown, estimated: boolean) {
  const valid = Array.isArray(costs) && costs.length === COST_CATEGORIES.length &&
    costs.every(v => typeof v === "number" && Number.isSafeInteger(v) && v >= 0 && v < 100_000_000_000);
  const total = valid ? costs.reduce((sum, value) => sum + value, 0) : null;
  const main = valid && total ? COST_CATEGORIES[costs.indexOf(Math.max(...costs))] : null;
  const balance = dailyBalance(net, total);
  return { ...balance, main, estimated: valid && estimated };
}

export async function packageSales(service: SupabaseClient, key: WindowKey, now: Date) {
  const start = cockpitWindows(now)[key];
  const failed: string[] = [];
  const [plans, payments, refunds] = await Promise.all([
    readFinanceRows("paketler", failed, (a,b) => service.from("plans").select("id,name", {count:"exact"}).order("id").range(a,b)),
    readFinanceRows("ödemeler", failed, (a,b) => service.from("payments")
      .select("id,amount_try,status,plan_id,created_at,merchant_oid", {count:"exact"}).in("status", ["paid", "refunded"])
      .gte("created_at",start).order("id").range(a,b)),
    readRefundRows(service, failed, start),
  ]);
  if (failed.length) return null;
  // Mağazada amount_try katalog fiyatıdır. Komisyon ve vergi giderlere ayrıca girilir.
  const links = new Map<string, string>();
  const storeOrders = new Set<string>();
  function linkPayment(row: Record<string, unknown>) {
    const id = String(row.id);
    links.set(id, String(row.plan_id));
    if (isStoreOrder(String(row.merchant_oid))) storeOrders.add(id);
  }
  payments.forEach(linkPayment);
  // A refund can belong to a sale from before this reporting window.
  const missing = [...new Set(refunds.map(r => r.payment_id).filter(id => !links.has(id)))];
  for (let i = 0; i < missing.length; i += 100) {
    const rows = await readFinanceRows("önceki ödemeler", failed, (a,b) => service.from("payments")
      .select("id,plan_id,merchant_oid", { count:"exact" }).in("id", missing.slice(i, i + 100)).order("id").range(a,b));
    rows.forEach(linkPayment);
  }
  if (failed.length || missing.some(id => !links.has(id))) return null;
  const names = new Map(plans.map(item => [String(item.id), String(item.name)]));
  return [...new Set(links.values())].map(id => {
    const related = payments.filter(row => String(row.plan_id) === id).map(row => ({
      id: String(row.id), amount_try: Number(row.amount_try), status: String(row.status), created_at: String(row.created_at),
    }));
    const planRefunds = refunds.filter(row => links.get(row.payment_id) === id);
    const collection = collectionByWindow(related, planRefunds, {today:start, week:start, month:start});
    const estimatedRevenue = related.some(row => storeOrders.has(row.id)) ||
      planRefunds.some(row => row.settled && storeOrders.has(row.payment_id));
    return {id, name:names.get(id) ?? "Paketi belirlenemeyen işlemler", net:collection.netKurus.today, known:names.has(id), estimatedRevenue};
  });
}

export async function packageReport(service: SupabaseClient, key: WindowKey, now: Date) {
  const failed: string[] = [];
  const [plans, entries] = await Promise.all([
    packageSales(service, key, now),
    readFinanceRows("paket giderleri", failed, (a,b) => service.from("audit_logs")
      .select("entity_id,metadata", { count:"exact" }).eq("action", PACKAGE_EVENT).eq("entity_type","plan")
      .gte("created_at",cockpitWindows(now).today).order("created_at",{ ascending:false }).order("id").range(a,b)),
  ]);
  if (!plans || failed.length) return null;
  return plans.map(plan => {
    const row = entries.find(entry => entry.entity_id === plan.id &&
      (entry.metadata as { period?: string } | null)?.period === key);
    const data = row?.metadata as { net: number; day: string; costs: unknown; estimated: boolean } | undefined;
    const current = data && data.net === plan.net && data.day === istanbulDay(now) && typeof data.estimated === "boolean";
    return { ...plan, ...packageSummary(plan.net, current ? data.costs : null, data?.estimated === true) };
  });
}

function nonnegative(value: unknown): number | null {
  const number = typeof value === "string" && /^\d+(?:\.\d+)?$/.test(value.trim()) ? Number(value) : value;
  return typeof number === "number" && Number.isFinite(number) && number >= 0 ? number : null;
}

export async function featureReport(service: SupabaseClient, key: WindowKey, now: Date) {
  const failed: string[] = [];
  const rows = await readFinanceRows("özellik kullanımı",failed, (a,b) => {
    if (a >= 10000) throw new Error("feature_usage_limit");
    return service.from("ai_usage_events").select("action_code,model,tokens_in,tokens_out,cost_usd_estimate", {count:"exact"})
      .gte("created_at",cockpitWindows(now)[key]).order("created_at").order("id").range(a,b);
  });
  if (failed.length) return null;
  // Kayıttaki sıfır da geçerli bir maliyettir. Güncel fiyat yalnız eksik kayıtlara uygulanır.
  const prices = new Map<string, ModelPrice>();
  if (rows.some(row => nonnegative(row.cost_usd_estimate) === null)) {
    const rates = await readFinanceRows("model fiyatları", failed, (a,b) => service.from("ai_model_prices")
      .select("model,input_per_1k,output_per_1k", { count:"exact" }).order("model").range(a,b));
    for (const rate of rates) {
      const input = nonnegative(rate.input_per_1k);
      const output = nonnegative(rate.output_per_1k);
      if (input !== null && output !== null) prices.set(String(rate.model), { input, output });
    }
  }
  const byFeature = new Map<string, { usd:number; calls:number; unknown:boolean }>();
  for (const row of rows) {
    const name = usageActionLabel(String(row.action_code));
    const feature = byFeature.get(name) ?? { usd:0, calls:0, unknown:false };
    let cost = nonnegative(row.cost_usd_estimate);
    if (cost === null) {
      const input = nonnegative(row.tokens_in);
      const output = nonnegative(row.tokens_out);
      if (input !== null && output !== null && (input > 0 || output > 0)) {
        cost = nonnegative(usageCostUsd(priceForModel(String(row.model), prices), input, output));
      }
    }
    feature.calls++;
    if (cost === null) feature.unknown = true;
    else feature.usd += cost;
    byFeature.set(name,feature);
  }
  return [...byFeature.entries()].sort((a,b) => b[1].usd - a[1].usd);
}
