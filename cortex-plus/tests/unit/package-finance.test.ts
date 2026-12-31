import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PackageReport } from "@/components/admin/package-report";
import { featureReport, packageReport, PACKAGE_EVENT } from "@/lib/admin/package-finance";
import { makeFakeDb } from "./helpers/fake-supabase";

vi.mock("@/app/admin/daily-cost-action", () => ({ confirmPackageCosts: vi.fn() }));

const now = new Date("2026-12-28T09:00:00Z");
const created_at = "2026-12-28T08:00:00Z";
const usage = { created_at, action_code: "REALTIME_VOICE", model: "ses", tokens_in: 1000, tokens_out: 0 };
const tariff = { model: "ses", input_per_1k: 0.3, output_per_1k: 0.1 };

afterEach(() => vi.useRealTimers());

describe("Özellik maliyeti", () => {
  it("ölçüm gelmeyince tarife bulunsa bile sıfıra çevirmez", async () => {
    const { client } = makeFakeDb({
      ai_usage_events: [{ ...usage, tokens_in: 0, tokens_out: 0, cost_usd_estimate: null },
        { ...usage, cost_usd_estimate: 0.2 }],
      ai_model_prices: [tariff],
    });
    expect((await featureReport(client, "today", now))?.[0][1]).toEqual({ calls: 2, usd: 0.2, unknown: true });
  });

  it("aramayı ve ücretsiz çağrıyı kayıtlı tutardan sayar, geçmişi yeni tarifeyle fiyatlamaz", async () => {
    const { client, db } = makeFakeDb({
      ai_usage_events: [
        { ...usage, model: "web_search_call", tokens_in: 1, cost_usd_estimate: "0.025000" },
        { ...usage, cost_usd_estimate: 0.2 },
        { ...usage, cost_usd_estimate: 0 },
      ],
      ai_model_prices: [tariff],
    });
    expect(await featureReport(client, "today", now)).toEqual([
      ["Canlı sesli öğretmen", { calls: 3, usd: 0.225, unknown: false }],
    ]);
    expect(db.log.some(entry => entry.table === "ai_model_prices")).toBe(false);
  });

  it.each([null, undefined, "", " ", -1, "hata", false, NaN, Infinity])(
    "eksik veya geçersiz tutarda (%j) yalnız bu çağrıyı tarifeden hesaplar", async cost => {
      const { client } = makeFakeDb({
        ai_usage_events: [{ ...usage, cost_usd_estimate: 0 }, { ...usage, model: "ses-fast", cost_usd_estimate: cost }],
        ai_model_prices: [tariff],
      });
      expect((await featureReport(client, "week", now))?.[0][1]).toEqual({ calls: 2, usd: 0.6, unknown: false });
    },
  );

  it("tarifesi bulunmayan çağrıyı işaretler ve bilinen kısmı gösterir", async () => {
    vi.useFakeTimers().setSystemTime(now);
    const { client } = makeFakeDb({
      ai_usage_events: [{ ...usage, cost_usd_estimate: 0.2 }, { ...usage, cost_usd_estimate: null }],
      ai_model_prices: [{ ...tariff, input_per_1k: -1 }],
    });
    const html = renderToStaticMarkup(await PackageReport({ service: client, selected: "month" }));
    expect(html).toContain("Bilinen tutar $0,2000 · Bazı fiyatlar eksik");
  });
});

describe("Paket marjında gelir ve gider kaynakları", () => {
  const payment = { created_at, id: "pay", plan_id: "plan", status: "paid", amount_try: 10000, merchant_oid: "RC123" };
  const plans = [{ id: "plan", name: "Plus" }];
  const entry = {
    created_at, entity_id: "plan", entity_type: "plan", action: PACKAGE_EVENT,
    metadata: { period: "today", day: "2026-12-28", net: 10000, costs: [4100, 1000, 500, 1000, 900, 100], estimated: false },
  };

  it("mağaza satışında komisyon ve vergiyi bir kez düşer, katalog fiyatını ve düşük marjı açıklar", async () => {
    vi.useFakeTimers().setSystemTime(now);
    const { client, db } = makeFakeDb({ plans, payments: [{ ...payment, net_amount_try: 8100 }], audit_logs: [entry] });
    const html = renderToStaticMarkup(await PackageReport({ service: client, selected: "today" }));
    expect(html).toContain("Tahmini net tahsilat");
    expect(html).toContain("Mağaza işlemlerinde katalog fiyatı kullanıldı");
    expect(html).toContain("Doğrulanmış giderler");
    expect(html).toContain("Net marj %24");
    expect(html).toContain("Marj %25 altında. En büyük gider kalemi API");
    expect(html).toContain("faturasını ve pakete ayrılan payı kontrol et");
    expect(db.log.every(entry => entry.op === "select")).toBe(true);
  });

  it.each([
    [74000, "%26", false], [75000, "%25", false], [75001, "%24,999", true], [76000, "%24", true],
  ] as const)("8.10 · gider %i kuruş, görünür oran ve uyarı aynı eşiği kullanır", async (cost, label, low) => {
    vi.useFakeTimers().setSystemTime(now);
    const { client, db } = makeFakeDb({
      plans, payments: [{ ...payment, amount_try: 100000, merchant_oid: "cp123" }],
      audit_logs: [{ ...entry, metadata: { ...entry.metadata, net:100000,
        costs:[cost - 35000, 10000, 5000, 10000, 9000, 1000], estimated:true } }],
    });
    const html = renderToStaticMarkup(await PackageReport({ service:client, selected:"today" }));
    expect(html).toContain("Net marj " + label);
    expect(html).toContain("Tahmin · eksik fatura");
    expect(html.includes("Marj %25 altında. En büyük gider kalemi API")).toBe(low);
    expect(db.log.every(row => row.op === "select")).toBe(true);
  });

  it("web tahsilatında fatura eksiğini ayrıca belirtir", async () => {
    vi.useFakeTimers().setSystemTime(now);
    const { client } = makeFakeDb({
      plans, payments: [{ ...payment, merchant_oid: "cp123" }],
      audit_logs: [{ ...entry, metadata: { ...entry.metadata, estimated: true } }],
    });
    const html = renderToStaticMarkup(await PackageReport({ service: client, selected: "today" }));
    expect(html).not.toContain("Tahmini net tahsilat");
    expect(html).not.toContain("katalog fiyatı");
    expect(html).toContain("Tahmin · eksik fatura");
  });

  it("kaynağı eksik giderleri doğrulanmış saymaz", async () => {
    const { client } = makeFakeDb({
      plans, payments: [payment], audit_logs: [{ ...entry, metadata: { ...entry.metadata, estimated: null } }],
    });
    expect(await packageReport(client, "today", now)).toMatchObject([
      { estimatedRevenue: true, cost: null, margin: null, low: false },
    ]);
  });

  it("önceki dönemin mağaza satışına ait iadeyi güncel web tahsilatıyla birlikte işaretler", async () => {
    const { client } = makeFakeDb({
      plans, payments: [
        { ...payment, created_at: "2026-11-14T08:00:00Z" },
        { ...payment, id: "web", merchant_oid: "cp123" },
      ],
      refunds: [{ created_at, payment_id: "pay", amount_try: 2000 }],
    });
    expect(await packageReport(client, "today", now)).toMatchObject([
      { net: 8000, estimatedRevenue: true, cost: null, margin: null },
    ]);
  });
});
