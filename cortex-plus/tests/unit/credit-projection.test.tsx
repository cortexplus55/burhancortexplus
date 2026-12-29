// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { CreditUsageBody } from "@/components/credits/credit-usage-body";
import { UsagePageBody } from "@/components/credits/usage-overview";
import { usageForecast, type CreditForecast } from "@/lib/credits/forecast";
import type { WalletSummary } from "@/lib/credits/wallet-view";

afterEach(() => { cleanup(); vi.restoreAllMocks(); });
const now = Date.parse("2026-12-29T13:00:00+03:00");
const wallet = { periodCredits:0, periodCreditsTotal:0, periodExpiresAt:null,
  bonusTopupCredits:60, totalCredits:60, unlimited:false };
function sample(daily: number, tariff: "v1"|"v2" = "v2") {
  return usageForecast(Array.from({length:7}, (_,i) => ({
    created_at: new Date(now - (i+1)*86_400_000).toISOString(), amount: daily,
  })), tariff, now);
}
function both(summary: WalletSummary, forecast: CreditForecast) {
  vi.spyOn(Date, "now").mockReturnValue(now);
  const view = render(<>
    <CreditUsageBody summary={summary} forecast={forecast} ledger={[]} ledgerStatus="ready" />
    <UsagePageBody summary={summary} forecast={forecast} ledger={[]} unlimited={summary.unlimited}
      rows={[]} earned={[]} status="ready" />
  </>);
  const projections = Array.from(view.container.querySelectorAll(".cx-credit-forecast"), x => x.textContent);
  expect(projections).toHaveLength(2);
  expect(projections[0]).toEqual(projections[1]);
  return projections[0];
}

it.each([[5,12],[15,4]])("8.4 · iki kullanım ekranında günlük %i krediye göre süre ve tarife aynı", (rate,days) => {
  const text = both(wallet,sample(rate));
  expect(text).toContain(days+" günlük kredi");
  expect(text).toContain("10 ders, 2 podcast veya 5 deneme");
});
it("8.4 · ücretsiz kullanımda kilitli podcast ve denemeyi vaat etmez", () => {
  const text = both({...wallet,freeDaily:true},sample(5));
  expect(text).not.toMatch(/podcast|deneme|günlük kredi/);
  expect(text).toContain("10 ders");
  expect(text).toContain("20 kart destesi");
});
it("8.4 · yeni hesapta süre tahmini yok, birinci tarife doğru", () => {
  const text = both(wallet, sample(0,"v1"));
  expect(text).not.toContain("günlük kredi");
  expect(text).toContain("12 ders, 4 podcast veya 5 deneme");
});
it("8.4 · 0 bakiyede yapılamayacak işlemleri önermez", () => {
  const text = both({...wallet,totalCredits:0,bonusTopupCredits:0},sample(5));
  expect(text).not.toMatch(/yapabilirsin|0 ders|Bir günden az/);
  expect(text).toContain("Kredin bitti");
});

it("8.4 · yeni tarifede her iki tablo ve etkinlik hesabı aynı fiyatları gösterir", () => {
  const text = both(wallet,sample(10));
  expect(text).toContain("10 ders, 2 podcast veya 5 deneme");
  const tables = document.querySelectorAll('[data-testid="credit-cost-table"]');
  expect(tables).toHaveLength(2);
  for (const table of tables) {
    expect(table.textContent).toContain("Ders + Canlı Defter6 Kredi");
    expect(table.textContent).toContain("Tahtada anlat25 Kredi");
    expect(table.textContent).toContain("Podcast30 Kredi");
    expect(table.textContent).toContain("150 karakter");
  }
});

it("8.4 · günlük hibe olmadan da ücretsiz hesapta yalnız açık etkinlikleri gösterir", () => {
  const text = both(wallet,{...sample(5),freePlan:true});
  expect(text).not.toMatch(/podcast|deneme|günlük kredi|yarın yenilenir/);
  expect(text).toContain("20 kart destesi");
});

it("8.4 · geciken eski bakiye yeni tarife, tahmin ve dökümün üzerine yazamaz", async () => {
  const { getCreditState, refreshCredits, resetCreditStoreForTests } = await import("@/lib/credits/wallet-store");
  resetCreditStoreForTests();
  let release!: (response: Response) => void;
  const older = new Promise<Response>(resolve => { release = resolve; });
  const updated = { ...wallet, tariff:"v2" };
  const api = vi.fn().mockReturnValueOnce(older)
    .mockResolvedValueOnce(Response.json({wallet:updated,ledger:[],forecast:sample(5)}))
    .mockResolvedValueOnce(Response.json({wallet}));
  vi.stubGlobal("fetch",api);
  try {
    const delayed = refreshCredits({withLedger:true});
    await refreshCredits({withLedger:true});
    release(Response.json({wallet:{...wallet,totalCredits:190},forecast:sample(30,"v1"),ledger:null}));
    await delayed;
    expect(getCreditState()).toMatchObject({summary:updated,forecast:sample(5),ledgerStatus:"ready"});
    await refreshCredits({force:true});
    expect(getCreditState().summary).toEqual(updated);
  } finally { vi.unstubAllGlobals(); resetCreditStoreForTests(); }
});

it("ilk tam yanıt gelmeden veya okuma başarısızken varsayılan fiyat gösterilmez", () => {
  const body = (status: "idle" | "loading" | "error" | "ready") =>
    <CreditUsageBody summary={wallet} ledger={null} ledgerStatus={status} />;
  const view = render(body("idle"));
  for (const status of ["idle", "loading", "error"] as const) {
    view.rerender(body(status));
    expect(view.queryByTestId("credit-cost-table")).toBeNull();
  }
  view.rerender(body("ready"));
  expect(view.getByTestId("credit-cost-table").textContent).toContain("Podcast15 Kredi");
});

it.each([false, true])("işlem sonrası bakiye geciken GET ile geri alınmaz (tam yanıt %s)", async (withLedger) => {
  const { getCreditState, hydrateCredits, refreshCredits, resetCreditStoreForTests, setCreditTotal } =
    await import("@/lib/credits/wallet-store");
  resetCreditStoreForTests();
  hydrateCredits(wallet);
  let release!: (response: Response) => void;
  const delayed = new Promise<Response>(resolve => { release = resolve; });
  vi.stubGlobal("fetch", vi.fn().mockReturnValueOnce(delayed).mockResolvedValueOnce(
    Response.json({ wallet: { ...wallet, totalCredits: 45, bonusTopupCredits: 45 } }),
  ));
  try {
    const old = refreshCredits({ force: true, withLedger });
    setCreditTotal(50);
    release(Response.json(withLedger ? { wallet: { ...wallet, tariff: "v2" }, ledger: [], forecast: sample(5) } : { wallet }));
    await old;
    expect(getCreditState().summary).toMatchObject({ totalCredits: 50, bonusTopupCredits: 50 });
    if (withLedger) expect(getCreditState()).toMatchObject({
      summary: { tariff: "v2" }, ledgerStatus: "ready", forecast: sample(5),
    });
    await refreshCredits({ force: true });
    expect(getCreditState().summary?.totalCredits).toBe(45);
  } finally { vi.unstubAllGlobals(); resetCreditStoreForTests(); }
});
