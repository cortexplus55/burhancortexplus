import { existsSync, readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CortexMark } from "@/components/brand/cortex-mark";
import { CortexLogoMotion } from "@/components/brand/cortex-logo-motion";

/*
  9 Kasım 2026, ürün sahibi yeni 3B logoyu verdi. İşaret tek dosyadan (`public/logo-mark.png`) geliyor:
  uygulamadaki işaret, hareketli logo; sekme, telefon ve paylaşım görselleri `src/app` altındaki statik
  PNG'ler. Bu test kodla çizilen eski işaretin (sinir ağı, C + yıldız) bir yerde geri kalmasını ve
  hareketin hareket azaltma ayarını yok saymasını yakalar.
*/

const read = (path: string) => readFileSync(path, "utf8").replace(/\r\n/g, "\n");

describe("yeni 3B logo", () => {
  it("işaret PNG'den, verilen boyutta ve dekoratif", () => {
    const html = renderToStaticMarkup(<CortexMark size={20} />);
    expect(html).toContain("logo-mark.png");
    expect(html).toContain('width="20"');
    expect(html).toContain('height="20"');
    expect(html).toContain('alt=""');
    expect(html).toContain('aria-hidden="true"');
    expect(html).not.toContain("<svg");
  });

  it("hareketli logo: yükleniyor hali ayrı sınıfta, ikisi de aynı işaret", () => {
    const intro = renderToStaticMarkup(<CortexLogoMotion size={120} />);
    const loop = renderToStaticMarkup(<CortexLogoMotion size={120} mode="loop" />);
    expect(intro).not.toContain("cxl--loop");
    expect(loop).toContain("cxl--loop");
    expect(loop).toContain("cxl-ring");
    for (const html of [intro, loop]) expect(html).toContain("logo-mark.png");
  });

  it("hareket azaltma açıkken logo ve ana sayfa durur", () => {
    expect(read("src/styles/brand-motion.css")).toMatch(/prefers-reduced-motion: reduce[\s\S]*animation: none !important/);
    expect(read("src/styles/landing.css")).toMatch(/prefers-reduced-motion: reduce[\s\S]*animation: none !important/);
  });

  it("simge ve paylaşım görselleri statik dosya; kodla çizen üreticiler kalmadı", () => {
    for (const path of [
      "src/app/favicon.ico",
      "src/app/icon.png",
      "src/app/apple-icon.png",
      "src/app/opengraph-image.png",
      "src/app/twitter-image.png",
      "public/icon-192.png",
      "public/icon-512.png",
      "public/icon-maskable-512.png",
      "public/logo-mark.png",
      "public/logo-full.png",
      "public/email/logo-email.png",
      "public/email/logo-email-white.png",
    ]) {
      expect(existsSync(path), path).toBe(true);
    }
    // Aynı adla .tsx ve .png birlikte olursa Next derlemede çakışır.
    for (const path of [
      "src/app/icon.tsx",
      "src/app/apple-icon.tsx",
      "src/app/opengraph-image.tsx",
      "src/app/twitter-image.tsx",
      "src/app/icon-maskable.png/route.tsx",
      "src/components/brand/cortex-icon-svg.tsx",
      "src/components/brand/cortex-geometry.ts",
    ]) {
      expect(existsSync(path), path).toBe(false);
    }
    expect(read("src/app/opengraph-image.alt.txt").trim()).toBe("Cortex Plus — Ders notundan sınav hazırlığı");
  });

  it("hazırlanıyor ekranı ve ana sayfanın son çağrısı hareketli logoyu kullanır", () => {
    // 3 Aralık 2026: yol ve stüdyo aynı bekleme kartını çizer; hareketli logo o kartta.
    expect(read("src/components/parity/node-generation-progress.tsx")).toContain("<GenerationWaitCard");
    expect(read("src/components/learning/generation-wait-card.tsx")).toContain('<CortexLogoMotion size={96} mode="loop" />');
    expect(read("src/components/landing/landing-page.tsx")).toContain("<CortexLogoReveal");
  });

  it("e-posta başlıkları mutlak https logo adresi, en/boy ve alt metni taşır", async () => {
    const { emailBrandHeader } = await import("@/lib/email/brand-header");
    const dark = emailBrandHeader("dark");
    const light = emailBrandHeader("light");
    expect(dark).toContain('src="https://cortexplus.app/email/logo-email.png"');
    expect(light).toContain('src="https://cortexplus.app/email/logo-email-white.png"');
    for (const html of [dark, light]) {
      expect(html).toContain('width="240" height="67" alt="Cortex Plus"');
      expect(html).toContain('role="presentation"');
    }
    expect(read("src/lib/email/mailer.ts")).toContain('emailBrandHeader("dark")');
    expect(read("src/lib/email/templates.ts")).toContain('emailBrandHeader("light")');
  });

  it("pazarlama menüsünde bozuk Türkçe karakter yok", () => {
    expect(read("src/components/marketing/parity-site-header.tsx")).not.toMatch(/Ã|Ä±|Å/);
  });

  it("uygulama üst çubuğu eski küçük harf cortex yazısını kullanmaz", () => {
    // 13 Kasım 2026 (Faz 2, tasarım tahtası): depodaki dosya düz <img> 76×49 (telefonda 56×36); üstünde iki maskeli
    // katman (parıltı, renk akışı), arkada yumuşak ışık. "Cortex" beyaz, "Plus" gradyan; yazı telefonda da görünür.
    const shell = read("src/components/parity/sor-shell.tsx");
    expect(shell).toMatch(/<span className="cx-home-logo-word">\s*Cortex <span className="gp">Plus<\/span>/);
    expect(shell).not.toContain('cx-home-logo-word">cortex<');
    expect(shell).toContain('src="/logo-mark-trim.png"');
    for (const layer of ['className="gl"', 'className="sh"', 'className="fl"']) expect(shell).toContain(layer);
    expect(shell).not.toContain('from "next/image"');
    const css = read("src/styles/cx-shell.css");
    expect(css).toMatch(/\.cx-home-logo \.lg \{[^}]*width: 76px;[^}]*height: 49px;/);
    expect(css).toContain("mask: url(/logo-mark-trim.png) center / contain no-repeat;");
    expect(css).toMatch(/prefers-reduced-motion: reduce\) \{\s*\.cx-home-logo \.lg \.sh,\s*\.cx-home-logo \.lg \.fl \{\s*animation: none;/);
    expect(css).not.toMatch(/\.cx-home-logo-word \{\s*display:\s*none/);
  });
});
