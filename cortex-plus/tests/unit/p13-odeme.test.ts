import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/* P13 (17 Aralık 2026, bayrak ui.v2.odeme, kapalı): /pay yalnız görünüş; fiyat, kredi, paket ve akış değişmez. */

const read = (path: string) => readFileSync(path, "utf8");
const css = read("src/styles/ui-v2-odeme.css").replace(/\/\*[\s\S]*?\*\//g, "");

describe("bayrak", () => {
  it("tanımlı, panelde, /pay sarmalar", () => {
    expect(read("src/lib/ui-v2/flags.ts")).toContain('"odeme"');
    expect(read("src/app/admin/feature-flags/page.tsx")).toContain('key: "ui.v2.odeme"');
    const page = read("src/app/pay/page.tsx");
    expect(page).toContain('uiV2("odeme", user.id)');
    expect(page).toContain('...(odemeV2 ? ["odeme"] : [])');
    expect(page).toContain('import "@/styles/ui-v2-odeme.css"');
  });
});

describe("görünüm", () => {
  it("kurallar yalnız sarmalayıcı altında", () => {
    for (const rule of css.split("}").map((r) => r.trim()).filter((r) => r.includes("{"))) {
      const selector = rule.slice(0, rule.indexOf("{")).trim();
      for (const part of selector.split(",")) expect(part.trim()).toMatch(/^\[data-ui~="odeme"\] /);
    }
  });
  it("açık yeşil bant nötr; kartlar alt alta; seçili kart imza çerçevesi", () => {
    expect(css).toMatch(/\.cs-pay-restudy-band \{[\s\S]*?background: var\(--cx-bg-1\)/);
    expect(css).toMatch(/#paketler \{\s*grid-template-columns: minmax\(0, 1fr\)/);
    expect(css).toMatch(/\[data-cx-picked\][\s\S]*?var\(--cx-gradient-signature\) border-box/);
  });
  it("tek marka düğmesi: seçili (yoksa önerilen) paketinki; öbürleri zayıf", () => {
    expect(css).toMatch(/#paketler \[data-cx-main\],[\s\S]*?background: var\(--cx-bg-2\)/);
    expect(css).toMatch(/\.cs-pay-card\[data-cx-picked\] \[data-cx-main\],\s*\[data-ui~="odeme"\] #paketler:not\(:has\(\[data-cx-picked\]\)\) \.cs-pay-card--recommended \[data-cx-main\] \{\s*background: var\(--c-action\)/);
  });
  it("Plus altın, Sigma kırmızı (P8 token'ları)", () => {
    expect(css).toMatch(/data-pkg="plus"\] \{[\s\S]*?color: var\(--cx-plan-plus-mark\)/);
    expect(css).toMatch(/data-pkg="sigma"\] \{[\s\S]*?background: var\(--cx-plan-sigma-line\)/);
  });
  it("fiyat, kredi ve ödeme mantığına dokunulmadı", () => {
    const cards = read("src/components/parity/subscription-cards.tsx");
    expect(cards).toContain("formatTryWhole(priceKurus ?? grant.priceTry * 100)");
    expect(cards).toContain('className="cs-pay-header mx-auto max-w-md space-y-2"');
  });
});
