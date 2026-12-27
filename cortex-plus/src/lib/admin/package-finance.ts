import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { istanbulDay } from "@/lib/istanbul-day";
import { cockpitWindows, type WindowKey } from "./cockpit-math";
import { collectionByWindow } from "./finance-math";
import { readFinanceRows, readRefundRows } from "./finance-rows";
import { dailyBalance } from "./daily-operations";
import { aiSpendFrom } from "./ops-gauges";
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
      .select("id,amount_try,status,plan_id,created_at", {count:"exact"}).in("status", ["paid", "refunded"])
      .gte("created_at",start).order("id").range(a,b)),
    readRefundRows(service, failed, start),
  ]);
  if (failed.length) return null;
  const links = new Map(payments.map(item => [String(item.id), String(item.plan_id)]));
  // A refund can belong to a sale from before this reporting window.
  const missing = [...new Set(refunds.map(r => r.payment_id).filter(id => !links.has(id)))];
  for (let i = 0; i < missing.length; i += 100) {
    const rows = await readFinanceRows("önceki ödemeler", failed, (a,b) => service.from("payments")
      .select("id,plan_id", { count:"exact" }).in("id", missing.slice(i, i + 100)).order("id").range(a,b));
    for (const row of rows) links.set(String(row.id),String(row.plan_id));
  }
  if (failed.length || missing.some(id => !links.has(id))) return null;
  const names = new Map(plans.map(item => [String(item.id), String(item.name)]));
  return [...new Set(links.values())].map(id => {
    const related = payments.filter(row => String(row.plan_id) === id).map(row => ({
      id: String(row.id), amount_try: Number(row.amount_try), status: String(row.status), created_at: String(row.created_at),
    }));
    const collection = collectionByWindow(related, refunds.filter(row => links.get(row.payment_id) === id),
      {today:start, week:start, month:start});
    return {id, name:names.get(id) ?? "Paketi belirlenemeyen işlemler", net:collection.netKurus.today, known:names.has(id)};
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
    const current = data && data.net === plan.net && data.day === istanbulDay(now);
    return { ...plan, ...packageSummary(plan.net, current ? data.costs : null, data?.estimated === true) };
  });
}

export async function featureReport(service: SupabaseClient, key: WindowKey, now: Date) {
  const failed: string[] = [];
  const [rows, rates] = await Promise.all([
    readFinanceRows("özellik kullanımı",failed, (a,b) => {
      if (a >= 10000) throw new Error("feature_usage_limit");
      return service.from("ai_usage_events").select("action_code,model,tokens_in,tokens_out", {count:"exact"})
        .gte("created_at",cockpitWindows(now)[key]).order("created_at").order("id").range(a,b);
    }),
    readFinanceRows("model fiyatları",failed, (a,b) => service.from("ai_model_prices")
      .select("model,input_per_1k,output_per_1k", { count:"exact" }).order("model").range(a,b)),
  ]);
  if (failed.length) return null;
  const prices = new Map(rates.map(p => [String(p.model), {input:Number(p.input_per_1k), output:Number(p.output_per_1k)}]));
  const byFeature = new Map<string, { usd:number; calls:number; unknown:boolean }>();
  for (const row of rows) {
    const name = usageActionLabel(String(row.action_code));
    const feature = byFeature.get(name) ?? { usd:0, calls:0, unknown:false };
    const usage = aiSpendFrom([{ model:String(row.model), calls:1, tokens_in:Number(row.tokens_in), tokens_out:Number(row.tokens_out) }], prices);
    feature.calls++;
    feature.unknown ||= usage.unpricedCalls > 0 || !Number.isFinite(usage.usd);
    feature.usd += usage.usd;
    byFeature.set(name,feature);
  }
  return [...byFeature.entries()].sort((a,b) => b[1].usd - a[1].usd);
}
