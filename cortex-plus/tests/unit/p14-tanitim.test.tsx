// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

// Kabuğun kaydırma görünümü gsap'ı test bittikten sonra yükleyebiliyor (CI'da teardown hatası); burada etkisiz.
vi.mock("@/components/marketing/cinematic-scroll-reveal", () => ({
  CinematicScrollReveal: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

import { ParitySiteHeader } from "@/components/marketing/parity-site-header";
import { ParityMarketingShell } from "@/components/parity/marketing-shell";
import { CREDIT_TABLE_HREF, CREDIT_TABLE_TITLE, CreditTableLink } from "@/components/marketing/credit-cost-table";
import { HERO_SOLVE_LINE } from "@/lib/marketing/landing-content";
import { WELCOME_CTA } from "@/lib/credits/config";
import { MARKETING_AUTH } from "@/lib/parity/marketing-nav";

const ROOT = path.resolve(__dirname, "../..");
const read = (file: string) => readFileSync(path.join(ROOT, file), "utf8");

afterEach(cleanup);

// Kabuktaki kaydırma görünümü (CinematicScrollReveal) hareket tercihini sorar.
Object.defineProperty(window, "matchMedia", {
  writable: true,
  value: (query: string) => ({ matches: false, media: query, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, onchange: null, dispatchEvent: () => false }),
});
if (!("IntersectionObserver" in window)) {
  Object.defineProperty(window, "IntersectionObserver", { writable: true, value: class { observe() {} unobserve() {} disconnect() {} takeRecords() { return []; } } });
}

/*
  P14 (18 Aralık 2026, bayrak `ui.v2.tanitim`, varsayılan kapalı): tanıtım sayfalarında tek kayıt etiketi, ekranda tek ana
  düğme, kredi tablosu tek yerde (Fiyatlandırma), ilk ekranda çözüm cümlesi, kredi düzenini anlatan metinler.
*/
describe("P14 bayrağı", () => {
  it("anahtar listede ve yönetim panelinde satırı var; okuma durağan (çerezsiz)", () => {
    expect(read("src/lib/ui-v2/flags.ts")).toMatch(/\r?\n  "tanitim",\r?\n/);
    expect(read("src/app/admin/feature-flags/page.tsx")).toContain('key: "ui.v2.tanitim"');
    const wrapper = read("src/components/parity/marketing.tsx");
    expect(wrapper).toContain('uiV2Static("tanitim")');
    expect(wrapper).not.toContain("cookies(");
  });

  it("istemci sayfası (kurulum) bayrak okuyucusunu değil kabuğu içe aktarır", () => {
    const onboarding = read("src/app/onboarding/page.tsx");
    expect(onboarding).toContain('"@/components/parity/marketing-shell"');
    expect(onboarding).not.toContain('from "@/components/parity/marketing"');
  });
});

describe("üst çubuğun kayıt düğmesi", () => {
  it("bayrak kapalıyken bugünkü gibi: ana düğme, eski etiket", () => {
    render(<ParitySiteHeader />);
    const link = screen.getByRole("link", { name: MARKETING_AUTH.signupLabel });
    expect(link.className).toContain("mk-btn-primary");
    expect(link.querySelector(".mkh-cta-gift")).toBeNull();
  });

  it("bayrak açıkken öbür kayıt düğmeleriyle aynı etiket ve ikincil hap", () => {
    render(<ParitySiteHeader tanitim />);
    const link = screen.getByRole("link", { name: WELCOME_CTA });
    expect(link.className).toContain("mk-btn-outline");
    expect(link.className).not.toContain("mk-btn-primary");
    // Dar ekranda gizlenen hediye kısmı ayrı parçada; ekran okuyucu etiketin tamamını okur.
    expect(link.querySelector(".mkh-cta-gift")?.textContent).toBe(WELCOME_CTA.slice(0, WELCOME_CTA.indexOf("·") + 1));
    expect(screen.queryByText(MARKETING_AUTH.signupLabel)).toBeNull();
  });
});

describe("kabuk", () => {
  it("data-ui yalnız bayrak açıkken", () => {
    const off = render(<ParityMarketingShell variant="marketing">x</ParityMarketingShell>);
    expect(off.container.firstElementChild?.getAttribute("data-ui")).toBeNull();
    cleanup();
    const on = render(
      <ParityMarketingShell variant="marketing" tanitim>
        x
      </ParityMarketingShell>,
    );
    expect(on.container.firstElementChild?.getAttribute("data-ui")).toBe("tanitim");
    cleanup();
    // Titanyum ana düğme (18 Aralık 2026, ui.v2.titanyum): aynı köke eklenir; ikisi açıkken ikisi de listede.
    const ti = render(
      <ParityMarketingShell variant="marketing" titanyum>
        x
      </ParityMarketingShell>,
    );
    expect(ti.container.firstElementChild?.getAttribute("data-ui")).toBe("titanyum");
    cleanup();
    const both = render(
      <ParityMarketingShell variant="marketing" tanitim titanyum>
        x
      </ParityMarketingShell>,
    );
    expect(both.container.firstElementChild?.getAttribute("data-ui")).toBe("tanitim titanyum");
  });
});

describe("kredi tablosu tek yerde", () => {
  it("bağlantı Fiyatlandırma'daki tabloya gider, başlık aynı", () => {
    render(<CreditTableLink />);
    const link = screen.getByRole("link", { name: CREDIT_TABLE_TITLE });
    expect(link.getAttribute("href")).toBe(CREDIT_TABLE_HREF);
    expect(CREDIT_TABLE_HREF).toBe("/fiyatlandirma#fiyat-kredi-tablosu");
    expect(read("src/app/fiyatlandirma/page.tsx")).toContain('<CreditCostTable id="fiyat-kredi-tablosu"');
    expect(link.className).not.toMatch(/primary/);
  });

  it("ana sayfa ve Özellikler bayrak açıkken tabloyu değil bağlantıyı çizer", () => {
    expect(read("src/components/landing/landing-page.tsx")).toContain(
      '{tanitim ? <CreditTableLink /> : <CreditCostTable id="lp-credit-table" />}',
    );
    expect(read("src/app/ozellikler/page.tsx")).toContain(
      '{tanitim ? <CreditTableLink /> : <CreditCostTable id="oz-credit-table" />}',
    );
  });
});

describe("metinler", () => {
  it("ilk ekranda çözüm cümlesi yalnız bayrak açıkken; söz bugün çalışan iki özellikten", () => {
    const hero = read("src/components/landing/audience-hero.tsx");
    expect(hero).toContain("{tanitim ? <span className=\"hm-lead-solve\"> {HERO_SOLVE_LINE}</span> : null}");
    expect(HERO_SOLVE_LINE).toMatch(/fotoğraf/);
    expect(HERO_SOLVE_LINE).toMatch(/tahtada/);
    expect(HERO_SOLVE_LINE).not.toMatch(/\bAI\b|yapay zek|sembolik|%100/i);
  });

  it("Telefondan kullanım: yeni metinde mağaza sözü ve AI yok; eski metin bayrak kapalıyken aynı", () => {
    const page = read("src/app/mobil-uygulama/page.tsx");
    const v2 = page.slice(page.indexOf("const COPY_V2"), page.indexOf("} as const;"));
    expect(v2).not.toMatch(/mağaza|\bAI\b|yapay zek/i);
    expect(page).toContain('"Mağaza uygulaması yok, gerek de yok"');
    expect(page).toContain("const DESCRIPTION = \"Ders, podcast, test ve AI öğretmen telefonunun ana ekranında — mağazadan indirmeye gerek yok.\";");
  });

  it("Hakkımızda: harcama ilkesi kredi diliyle, iade cümlesi tek kaynaktan", () => {
    const page = read("src/app/hakkimizda/page.tsx");
    expect(page).toContain("const SPEND_BODY_V2 = `Her işin kaç kredi tuttuğu başlatmadan önce yazar;");
    expect(page).toContain("${REOPEN_AND_REFUND_SENTENCE}");
    expect(page).toContain("Ne kadar kullandığın Profil → Kullanım'da yüzde olarak görünür.");
  });
});

describe("stil", () => {
  it("her kural bayrak kapsamında; ham renk, gölge, bulanıklık yok", () => {
    const css = read("src/styles/ui-v2-tanitim.css").replace(/\/\*[\s\S]*?\*\//g, "");
    const selectors = css
      .split("}")
      .map((block) => block.slice(0, block.lastIndexOf("{")).replace(/@media[^{]*\{/, "").trim())
      .filter(Boolean);
    for (const selector of selectors) expect(selector).toMatch(/^\[data-ui~="tanitim"\]/);
    expect(css).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(|box-shadow|backdrop-filter|blur\(/i);
    expect(read("src/components/parity/marketing-shell.tsx")).toContain('import "@/styles/ui-v2-tanitim.css";');
  });
});
