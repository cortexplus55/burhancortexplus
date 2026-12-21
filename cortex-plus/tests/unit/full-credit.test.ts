import { describe, expect, it } from "vitest";
import { fullCreditReport } from "../../scripts/review/full-credit";

// Sentetik bir satış. Gerçek fiyat, maliyet ya da komisyon varsayımı yok.
const sample = {
  slug: "plus-aylik", channel: "web", tariff: "v1", netSalesKurus: 10_000,
  platformKurus: 500, freeKurus: 300, fixedAndOtherKurus: 700,
  unitMicros: { flashcards: 300_000, chat_message: 100_000 },
};
const scenarios = (row: Partial<typeof sample> = {}) => fullCreditReport([{ ...sample, ...row }])
  .find(r => r.slug === sample.slug && r.channel === sample.channel && r.tariff === sample.tariff)!;

describe("tam kredi kullanımı • çevrimdışı", () => {
  it("liste fiyatını tahsilat saymaz, iki tarifeyi ve üç kanalı bağımsız tutar", () => {
    const report = fullCreditReport([sample]);
    expect(report).toHaveLength(30);
    expect(new Set(report.map(r => r.channel))).toEqual(new Set(["web", "google-play", "app-store"]));
    for (const row of report.filter(r => r.channel !== "web" || r.tariff !== "v1" || r.slug !== sample.slug)) {
      expect(row.budgetMicros).toBeNull();
      expect(row.uses.every(u => u.meets25 === null)).toBe(true);
    }
    expect(report.find(r => r.slug === "plus-haftalik")).toMatchObject({ credits: 350, listTry: 349 });
    expect(report.find(r => r.slug === "sigma-aylik")).toMatchObject({ credits: 2200, listTry: 1999 });
    expect(report.find(r => r.slug === "ek-kredi-200")).toMatchObject({ credits: 200, listTry: 199 });
    expect(report.find(r => r.slug === "ek-kredi-600")).toMatchObject({ credits: 600, listTry: 599 });
    expect(scenarios().uses.find(u => u.feature === "board_lesson")?.count).toBe(120);
    expect(report.find(r => r.slug === "plus-aylik" && r.tariff === "v2")?.uses
      .find(u => u.feature === "board_lesson")?.count).toBe(24);
  });

  it("tam %25 sınırını yuvarlamaz, birim maliyet bir mikro TL artınca hedef şaşar", () => {
    const { budgetMicros, maxMicrosPerCredit, uses } = scenarios();
    expect(budgetMicros).toBe(60_000_000);
    expect(maxMicrosPerCredit).toBe(100_000);
    expect(uses.find(u => u.feature === "flashcards")).toMatchObject({
      count: 200, extraChats: 0, profitMicros: 25_000_000, meets25: true,
    });
    const over = scenarios({ unitMicros: { ...sample.unitMicros, flashcards: 300_001 } });
    expect(over.uses.find(u => u.feature === "flashcards")?.meets25).toBe(false);
  });

  it("artakalan krediyi sohbetle tüketir, maliyetsiz varsaymaz", () => {
    const voice = (unitMicros: Record<string, number>) => fullCreditReport([{
      ...sample, slug: "plus-haftalik", channel: "google-play", unitMicros,
    }]).find(r => r.slug === "plus-haftalik" && r.channel === "google-play" && r.tariff === "v1")!
      .uses.find(u => u.feature === "live_voice_minute");
    expect(voice({ live_voice_minute: 2_600_000 })).toMatchObject({ count: 23, extraChats: 5, meets25: null });
    expect(voice({ live_voice_minute: 2_600_000, chat_message: 100_000 }))
      .toMatchObject({ profitMicros: 24_700_000, meets25: false });
  });

  it("eksik gider, tam iade veya belirsiz satışta marj açıklamaz", () => {
    for (const key of ["platformKurus", "freeKurus", "fixedAndOtherKurus", "netSalesKurus"]) {
      expect(scenarios({ [key]: null }).uses.every(u => u.meets25 === null)).toBe(true);
    }
    expect(scenarios({ netSalesKurus: 0 }).uses.every(u => u.meets25 === null)).toBe(true);
    expect(scenarios({ freeKurus: 0 }).budgetMicros).toBe(63_000_000);
    expect(scenarios({ fixedAndOtherKurus: 10_000 }).uses.find(u => u.feature === "flashcards")?.meets25).toBe(false);
  });

  it("komisyonu satıştan bir kez düşer, çift kayıt ve geçersiz girdiyi reddeder", () => {
    const net = { ...sample, channel: "app-store", platformKurus: undefined, payoutKurus: 9500 };
    expect(fullCreditReport([net]).find(r => r.channel === "app-store" && r.slug === sample.slug &&
      r.tariff === sample.tariff)?.budgetMicros).toBe(60_000_000);
    expect(() => fullCreditReport([sample, sample])).toThrow();
    for (const invalid of [{ payoutKurus: 9500 }, { vatKurus: 1 }, { refundKurus: 1 }, { freeKurus: -1 },
      { freeKurus: 0.1 }, { slug: "bilinmeyen" }, { unitMicros: { flashcards: Infinity } }]) {
      expect(() => fullCreditReport([{ ...sample, ...invalid }])).toThrow();
    }
  });
});
