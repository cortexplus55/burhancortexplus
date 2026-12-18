// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render } from "@testing-library/react";

/* P13 (17 Aralık 2026, bayrak ui.v2.odeme, kapalı): /pay yalnız görünüş; fiyat, kredi, paket ve akış değişmez. */

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(""),
}));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

import { SubscriptionCards } from "@/components/parity/subscription-cards";

afterEach(() => cleanup());

const read = (path: string) => readFileSync(path, "utf8");
const css = read("src/styles/ui-v2-odeme.css").replace(/\/\*[\s\S]*?\*\//g, "");

/** Seçicinin kurallarını (blok gövdeleri) birleştirir. */
function body(selectorPart: string): string {
  return css
    .split("}")
    .filter((rule) => rule.includes("{") && rule.slice(0, rule.indexOf("{")).includes(selectorPart))
    .map((rule) => rule.slice(rule.indexOf("{") + 1))
    .join("\n");
}

const PLANS = [
  { id: "plus-haftalik", name: "Sınav Haftası", description: null, price_try: 34900, credit_amount: 350, is_premium: true, billing_period: "weekly", tier: "plus", period_days: 7 },
  { id: "plus-aylik", name: "Plus", description: null, price_try: 59900, credit_amount: 600, is_premium: true, billing_period: "monthly", tier: "plus", period_days: 30 },
];

function renderCards(twoToneHeading?: boolean) {
  Element.prototype.scrollIntoView = vi.fn();
  return render(
    createElement(
      "div",
      { id: "planlar" },
      createElement(SubscriptionCards, { plans: PLANS, embedded: true, headingLevel: "h1", checkoutEnabled: true, twoToneHeading }),
    ),
  );
}

describe("bayrak", () => {
  it("tanımlı, panelde, /pay sarmalar", () => {
    expect(read("src/lib/ui-v2/flags.ts")).toContain('"odeme"');
    expect(read("src/app/admin/feature-flags/page.tsx")).toContain('key: "ui.v2.odeme"');
    const page = read("src/app/pay/page.tsx");
    expect(page).toContain('uiV2("odeme", user.id)');
    expect(page).toContain('...(odemeV2 ? ["odeme"] : [])');
    expect(page).toContain('import "@/styles/ui-v2-odeme.css"');
    expect(page).toContain("twoToneHeading={odemeV2}");
  });

  it("sayfa ve fikstür iki dosyayı aynı sırayla alır: önce pay, sonra odeme", () => {
    for (const file of ["src/app/pay/page.tsx", "src/app/e2e/paketler/page.tsx"]) {
      const source = read(file);
      const pay = source.indexOf('import "@/styles/ui-v2-pay.css"');
      const odeme = source.indexOf('import "@/styles/ui-v2-odeme.css"');
      expect(pay, file).toBeGreaterThan(-1);
      expect(odeme, file).toBeGreaterThan(pay);
    }
  });
});

describe("bayrak kapalıyken DOM aynı", () => {
  it("başlıkta yeni sınıf ya da ton yok; metin tek parça", () => {
    const { getByTestId } = renderCards();
    const header = getByTestId("pay-header");
    expect(header.className).toBe("mx-auto max-w-md space-y-2");
    expect(header.querySelector("[data-tone]")).toBeNull();
    expect(header.querySelector("h1")?.innerHTML).toBe("Paketler ve Ek Kredi");
  });

  it("açıkken iki ton; metin ve erişilebilir ad aynı", () => {
    const { getByTestId, getByRole } = renderCards(true);
    const header = getByTestId("pay-header");
    expect(header.querySelector('[data-tone="accent"]')?.textContent).toBe("Paketler");
    expect(header.querySelector('[data-tone="lead"]')?.textContent).toBe("ve Ek Kredi");
    expect(getByRole("heading", { level: 1 }).textContent).toBe("Paketler ve Ek Kredi");
  });
});

describe("görünüm", () => {
  it("kurallar yalnız sarmalayıcı altında (@media içindekiler de); ham renk, outline: none yok", () => {
    // Tek @media telefon başlığı içindir (PageShell'in `.cx-page-title` kuralıyla aynı kırılım ve değer); başka at-kuralı yok.
    expect(css.match(/@[a-z-]+[^{]*/g)?.map((at) => at.trim())).toEqual(["@media (max-width: 767px)"]);
    const flat = css.replace(/@media[^{]*\{((?:[^{}]*\{[^{}]*\})*)\s*\}/g, "$1");
    for (const rule of flat.split("}").map((r) => r.trim()).filter((r) => r.includes("{"))) {
      const selector = rule.slice(0, rule.indexOf("{")).trim();
      for (const part of selector.split(",")) expect(part.trim()).toMatch(/^\[data-ui~="odeme"\] /);
    }
    expect(css).not.toMatch(/#[0-9a-f]{3,8}\b/i);
    expect(css).not.toMatch(/outline:\s*none/);
    expect(css).not.toContain("--c-action");
    expect(css).not.toContain("backdrop-filter");
  });

  it("açık yeşil bant nötr; başlık ortada; paketler alt alta, aralık 8", () => {
    expect(body(".cs-pay-restudy-band")).toMatch(/background: var\(--cx-bg-1\)/);
    expect(body(".cs-pay-restudy-band")).toMatch(/border-radius: var\(--cx-radius-m\)/);
    expect(body('[data-testid="pay-header"]')).toContain("text-align: center");
    expect(body("#planlar #paketler")).toMatch(/grid-template-columns: minmax\(0, 1fr\)/);
    expect(body("#planlar #paketler")).toMatch(/gap: var\(--cx-space-8\)/);
  });

  it("plan kartı §7: 1 px bg-3 çerçeve, köşe 16 + 1, dolgu 14 / 16; seçili kart imza çerçevesi, gölge yok", () => {
    const card = css.slice(css.indexOf('[data-ui~="odeme"] #planlar #paketler .cs-pay-card {'));
    const cardBody = card.slice(card.indexOf("{") + 1, card.indexOf("}"));
    expect(cardBody).toContain("border: 1px solid var(--cx-bg-3)");
    expect(cardBody).toContain("border-radius: calc(var(--cx-radius-m) + 1px)");
    expect(cardBody).toContain("padding: var(--cx-space-14) var(--cx-space-16)");
    expect(cardBody).toContain("box-shadow: none");
    expect(css).toMatch(
      /#planlar:not\(:has\(\[data-cx-picked\]\)\) #paketler \.cs-pay-card--recommended \{[^}]*var\(--cx-gradient-signature\) border-box[^}]*box-shadow: none/,
    );
  });

  it("tek marka düğmesi: seçili (sayfada seçim yoksa önerilen) paketinki ya da seçili Ek Kredi; pasif marka almaz", () => {
    const weak = body("#paketler [data-cx-main],");
    expect(weak).toContain("background: var(--cx-bg-2)");
    expect(weak).toContain("color: var(--cx-text-secondary)");
    expect(weak).toContain("transform: none");
    const brand = css.match(/\[data-cx-main\]:not\(:disabled\) \{([^}]*)\}/)?.[1] ?? "";
    expect(brand).toContain("background: var(--cx-gradient-brand)");
    expect(brand).toContain("color: var(--cx-text-on-brand)");
    expect(brand).toContain("font: var(--cx-t-button-l)");
    expect(css).toMatch(/#planlar:not\(:has\(\[data-cx-picked\]\)\) #paketler \.cs-pay-card--recommended \[data-cx-main\]:not\(:disabled\)/);
    expect(css).toMatch(/#ek-kredi \.cs-pay-card\[data-cx-picked\] \[data-topup\]:not\(:disabled\) \{[^}]*var\(--cx-gradient-brand\)/);
    expect(body("[data-cx-main]:disabled")).toMatch(/background: var\(--cx-bg-2\)[\s\S]*color: var\(--cx-text-disabled\)/);
    expect(css).toMatch(/:focus-visible[^{]*\{\s*outline: 1px solid var\(--cx-focus\);\s*outline-offset: 3px/);
  });

  it("başlık heading-xl (telefonda 32, kurucuda h2 title-l); rozet ve düğme yazıları token; 700 yok", () => {
    const h1 = css.match(/\[data-testid="pay-header"\] h1 \{([^}]*)\}/)?.[1] ?? "";
    expect(h1).toContain("font: var(--cx-t-heading-xl)");
    expect(h1).toContain("letter-spacing: var(--cx-ls-heading)");
    expect(h1).toContain("text-wrap: balance");
    expect(css).toMatch(/@media \(max-width: 767px\) \{\s*\[data-ui~="odeme"\] #planlar \[data-testid="pay-header"\] h1 \{\s*font-size: 2rem;/);
    expect(css.match(/\[data-testid="pay-header"\] h2 \{([^}]*)\}/)?.[1]).toContain("font: var(--cx-t-title-l)");
    expect(body(".cs-pay-recommended-badge")).toContain("min-height: var(--cx-space-20)");
    expect(css).not.toMatch(/min-height:\s*\d+px/);
    expect(css).not.toMatch(/font-weight:\s*700/);
    const topup = css.match(/#ek-kredi \[data-topup\] \{([^}]*)\}/)?.[1] ?? "";
    expect(topup).toContain("font: var(--cx-t-button-s)");
    expect(topup).toContain("padding-inline: var(--cx-space-18)");
    for (const selector of [".cp-veli-wa-btn {", ".cp-veli-wa-ghost {", ".cp-veli-wa-back {"]) {
      expect(css.slice(css.indexOf(selector)).split("}")[0], selector).toContain("font: var(--cx-t-button-s)");
    }
  });

  it("veli kartı ve kurucu bağlantısı: ikinci dolu eylem yok, seçim yeşil değil", () => {
    expect(body(".cp-veli-wa-choice[data-active")).toMatch(/background: var\(--cx-bg-3\)[\s\S]*box-shadow: none/);
    expect(body(".cp-veli-wa-choice")).toContain("border-color: transparent");
    expect(body(".cp-veli-wa-ghost")).toMatch(/background: var\(--cx-bg-2\)[\s\S]*color: var\(--cx-text-secondary\)/);
    for (const selector of [".cp-veli-wa-back", ".cp-pay-founder-link"]) {
      expect(body(selector), selector).toMatch(/background: var\(--cx-glass-background\)[\s\S]*box-shadow: var\(--cx-glass-bevel\)/);
    }
    expect(body(".cp-veli-wa-message")).toContain("background: var(--cx-bg-2)");
    expect(css).toMatch(/\.cp-pay-founder-link:focus-visible \{\s*outline: 1px solid var\(--cx-focus\)/);
  });

  it("Plus ve Sınav Haftası altın; Sigma plan kimliğinin tonu (hata kırmızısı değil)", () => {
    expect(body('[data-pkg="plus"]')).toMatch(/background: var\(--cx-highlight-weak\)[\s\S]*color: var\(--cx-text-highlight\)/);
    expect(css).toMatch(/data-pkg="week"\][^{]*\{\s*background: var\(--cx-highlight-weak\)/);
    expect(body('[data-pkg="sigma"]')).toContain("color: var(--cx-sigma)");
    expect(body('[data-pkg="sigma"]')).not.toContain("--cx-danger");
  });

  it("fiyat, kredi ve ödeme mantığına dokunulmadı", () => {
    const cards = read("src/components/parity/subscription-cards.tsx");
    expect(cards).toContain("formatTryWhole(priceKurus ?? grant.priceTry * 100)");
    expect(cards).toContain('<header className="mx-auto max-w-md space-y-2" data-testid="pay-header">');
    expect(cards).not.toContain("cs-pay-header");
  });
});
