import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { loadCockpit } from "@/lib/admin/cockpit";
import { loadFinanceReport } from "@/lib/admin/finance";
import { cockpitWindows } from "@/lib/admin/cockpit-math";
import { collectionByWindow, profitLoss } from "@/lib/admin/finance-math";
import { readFinanceRows } from "@/lib/admin/finance-rows";
import { loadMonthBundle } from "@/lib/founder-cockpit/finance-load";
import { DEFAULT_COCKPIT_SETTINGS } from "@/lib/founder-cockpit/settings";
import { estimateFor } from "@/lib/founder-cockpit/tax-run";
import { taxDeadlinesBetween } from "@/lib/founder-cockpit/tax-calendar";

const nov = "2026-11-30T20:59:59.999Z";
const dec = "2026-11-30T21:00:00.000Z"; // Türkiye'de 1 Aralık 00.00
const payment = { id: "p", status: "refunded", amount_try: 10_000, created_at: nov };
const reason = (state: string) => JSON.stringify({ kind: "payment_refund", ref: "r", state });
const refund = { payment_id: "p", amount_try: 10_000, created_at: dec, reason: reason("applied") };
const settings = DEFAULT_COCKPIT_SETTINGS;
type Row = Record<string, unknown>;

// Gerçek PostgREST sorgularını yalnız yerel satırlar üzerinde çalıştır.
function localService(
  tables: Record<string, Row[]>,
  { cap = 1000, fail }: { cap?: number; fail?: (table: string, query: URLSearchParams) => boolean } = {},
) {
  return createClient("https://local.invalid", "test", {
    auth: { persistSession: false },
    global: {
      fetch: async (url, init) => {
        const { pathname, searchParams: params } = new URL(String(url));
        const table = pathname.split("/").at(-1)!;
        if (fail?.(table, params)) return Response.json({ code: "42P01" }, { status: 404 });
        let rows = tables[table] ?? [];
        for (const [column, filter] of params) {
          if (filter.startsWith("gte.")) rows = rows.filter((row) => Date.parse(String(row[column])) >= Date.parse(filter.slice(4)));
          if (filter.startsWith("lt.")) rows = rows.filter((row) => Date.parse(String(row[column])) < Date.parse(filter.slice(3)));
          if (filter.startsWith("in.(")) rows = rows.filter((row) => filter.slice(4, -1).split(",").includes(String(row[column])));
        }
        const start = Number(params.get("offset"));
        const page = rows.slice(start, start + Math.min(cap, Number(params.get("limit") ?? cap)));
        const count = new Headers(init?.headers).get("prefer")?.includes("count=exact") ? rows.length : "*";
        return Response.json(page, { headers: { "content-range": `*/${count}` } });
      },
    },
  });
}

function monthReader(...args: Parameters<typeof localService>) {
  const service = localService(...args);
  return (month: string) => loadMonthBundle(service, month, settings, new Date("2027-01-01"));
}

describe("kurucu kokpiti iade dönemi", () => {
  it("100 TL satış kasımda, tek iade aralıkta: iki ayın net tahsilatı sıfır", async () => {
    const read = monthReader({ payments: [payment], refunds: [refund] });
    const november = await read("2026-11");
    const december = await read("2026-12");
    expect(november.finance).toMatchObject({ grossKurus: 10_000, refundKurus: 0, netCollectedKurus: 10_000 });
    expect(december.finance).toMatchObject({ grossKurus: 0, refundKurus: 10_000, netCollectedKurus: -10_000 });
    expect([...november.refunds, ...december.refunds]).toEqual([{ createdAt: dec, amountKurus: 10_000 }]);
  });

  it("sadece hiçbir kaydı olmayan eski iade satış tarihine yazılır", async () => {
    const read = monthReader({
      payments: [payment, { ...payment, id: "legacy" }],
      refunds: [refund],
    });
    expect((await read("2026-11")).refunds).toEqual([{ createdAt: nov, amountKurus: 10_000 }]);
  });

  it.each(["pending", "failed", "applying"])("%s satırını tam iadeye dönüştürmez", async (state) => {
    const read = monthReader({ payments: [payment], refunds: [{ ...refund, reason: reason(state), created_at: nov }] });
    expect((await read("2026-11")).refunds).toEqual([]);
  });

  it("aynı ayda ve sonraki ayda kısmi iadeleri ayrı sayar, eski metin ve boş nedeni kabul eder", async () => {
    const read = monthReader({
      payments: [payment],
      refunds: [
        { ...refund, amount_try: 1_000, created_at: nov, reason: null },
        { ...refund, amount_try: 3_000, created_at: nov, reason: "eski iade" },
        { ...refund, amount_try: 6_000 },
        { ...refund, amount_try: 6_000, reason: reason("failed") },
      ],
    }, { cap: 1 });
    expect((await read("2026-11")).finance?.refundKurus).toBe(4_000);
    expect((await read("2026-12")).finance?.refundKurus).toBe(6_000);
  });

  it("sunucu sayfayı kısaltsa da tüm satış ve iade geçmişini okur", async () => {
    const read = monthReader({
      payments: [payment, { ...payment, id: "q" }],
      refunds: [refund, { ...refund, payment_id: "q" }],
    }, { cap: 1 });
    expect((await read("2026-11")).finance).toMatchObject({ grossKurus: 20_000, refundKurus: 0 });
  });

  it("yapısal ama bozuk iade kaydını kesinleşmiş saymaz", async () => {
    const read = monthReader({ payments: [payment], refunds: [{ ...refund, reason: "{bozuk" }] });
    const month = await read("2026-12");
    expect(month.failed).toContain("iadeler");
    expect(month.finance).toBeNull();
    expect(month.refunds).toEqual([]);
  });

  it("iade sorgusunu yalnız ilgili ödeme kimlikleriyle ve küçük dilimlerle sınırlar", async () => {
    const payments = Array.from({ length: 101 }, (_, i) => ({ ...payment, id: String(i) }));
    const sizes: number[] = [];
    const read = monthReader({ payments, refunds: [{ ...refund, payment_id: "100" }] }, {
      fail: (_, params) => {
        const ids = params.get("payment_id");
        if (ids) sizes.push(ids.split(",").length);
        return false;
      },
    });
    expect((await read("2026-11")).refunds).toHaveLength(100);
    expect(sizes).toEqual([100, 1]);
  });

  it.each(["iadeler", "iade geçmişi", "ikinci sayfa"])("%s okunamazsa tutar ve vergi tahmini vermez", async (source) => {
    const read = monthReader({ payments: [payment, { ...payment, id: "q" }], refunds: [refund] }, {
      cap: 1,
      fail: (table, params) => source === "ikinci sayfa"
        ? table === "payments" && Number(params.get("offset")) > 0
        : table === "refunds" && params.has("payment_id") === (source === "iade geçmişi"),
    });
    const month = await read("2026-11");
    expect(month.failed.length).toBeGreaterThan(0);
    expect(month.refunds).toEqual([]);
    expect(month.finance).toBeNull();
    const bundles = new Map([[month.month, month]]);
    const deadlines = taxDeadlinesBetween("2026-12-01", "2027-02-28");
    for (const kind of ["kdv1", "kdv2", "gecici_vergi"]) {
      const item = deadlines.find((deadline) => deadline.kind === kind)!;
      expect(estimateFor(item, bundles, settings).amountText).toBeNull();
    }
  });
});

describe("finansal verinin bütünlüğü", () => {
  it("satır toplamı sayfalar arasında değişirse kısmi sonuç döndürmez", async () => {
    const failed: string[] = [];
    const rows = await readFinanceRows("iadeler", failed, async (offset) => ({
      data: [refund], error: null, count: offset === 0 ? 2 : 3,
    }));
    expect(rows).toEqual([]);
    expect(failed).toEqual(["iadeler"]);
  });

  it("30 günlük pencerede bekleyen kayda ikinci bir iade eklemez", () => {
    const collection = collectionByWindow([payment], [{ ...refund, settled: false }], cockpitWindows(new Date(dec)));
    expect(collection.refundCount.month).toBe(0);
    expect(collection.netKurus.month).toBe(10_000);
  });

  it("tahsilat eksikken gideri korur, kâr ve marjı gizler", () => {
    expect(profitLoss({ netKurus: null, spendUsd: 2, usdTry: 40 })).toEqual({
      spendKurus: 8_000, profitKurus: null, marginPct: null,
    });
  });
});

describe("ana kokpit ve maliyetler", () => {
  const paid = { ...payment, id: "q", status: "paid", amount_try: 20_000, created_at: dec, user_id: "u" };
  const tables = {
    payments: [payment, paid],
    refunds: [refund, { ...refund, payment_id: "q", amount_try: 5_000 }],
  };

  it("aynı satırlardan dönüşümü ve iadelerin kendi gününe göre net tahsilatı hesaplar", async () => {
    const queries: string[] = [];
    const service = localService(tables, {
      fail: (table, query) => {
        if (["payments", "refunds"].includes(table) && query.get("created_at")?.startsWith("gte.")) {
          queries.push(table);
        }
        return false;
      },
    });
    const cockpit = await loadCockpit(service, new Date(dec));
    expect(queries.sort()).toEqual(["payments", "refunds"]);
    expect(cockpit.conversions?.paid.today).toBe(1);
    const report = await loadFinanceReport(service, new Date(dec));
    expect(cockpit.economics.collection).toEqual(report.collection);
    expect(report.collection?.netKurus).toEqual({ today: 5_000, week: 15_000, month: 15_000 });
  });

  it.each(["payments", "refunds"])("%s eksikse iki sayfa da tahsilat ve kalan tutar göstermez", async (source) => {
    const service = localService(tables, { fail: (table) => table === source });
    const cockpit = await loadCockpit(service, new Date(dec));
    const report = await loadFinanceReport(service, new Date(dec));
    expect(cockpit.economics.collection).toBeNull();
    expect(report.collection).toBeNull();
    expect(report.pnl.month).toMatchObject({ profitKurus: null, marginPct: null });
  });

  it("tek bir fiyatı bilinmeyen çağrıda bile eksik gideri tutar ve orana yansıtmaz", async () => {
    const service = localService({
      ...tables,
      ai_usage_totals: [
        { model: "bilinen", calls: 1, tokens_in: 1000, tokens_out: 0 },
        { model: "bilinmeyen", calls: 1, tokens_in: 1000, tokens_out: 0 },
      ],
      ai_model_prices: [{ model: "bilinen", input_per_1k: 1, output_per_1k: 2 }],
    });
    const report = await loadFinanceReport(service, new Date(dec));
    expect(report.spend.today).toMatchObject({ usd: 1, unpricedCalls: 1 });
    expect(report.pnl.today).toEqual({ spendKurus: null, profitKurus: null, marginPct: null });
    expect(report.collection?.netKurus.today).toBe(5_000);
  });

  it("yalnız OpenAI gideri düşülen tutarı net kâr olarak adlandırmaz", () => {
    const main = readFileSync("src/app/admin/page.tsx", "utf8");
    const costs = readFileSync("src/app/admin/maliyetler/page.tsx", "utf8");
    expect(main).toContain('href="/admin/maliyetler"');
    expect(main + costs).not.toMatch(/net kâr|kâr marjı|conversions\.revenueKurus/i);
    expect(costs).toContain("OpenAI giderinden sonra kalan");
    expect(costs).toContain("PayTR komisyonu, vergiler ve diğer giderler");
  });
});
