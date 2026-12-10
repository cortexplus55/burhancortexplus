import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/*
 * 10 Aralık 2026: ilk açılışın ve mobil temanın dört yazı tipi depodan gelir. `next/font/google` kurulum sırasında
 * Google'dan indiriyordu; Google CI ve Vercel sunucularına zaman zaman uzantısız dosya adresi verdi, yükleyici
 * "Cannot read properties of null (reading '1')" ile derlemeyi düşürdü (aynı gün beş kez, bir kez canlı yayında).
 */
const root = join(__dirname, "..", "..");
const read = (file: string) => readFileSync(join(root, file), "utf8");
const FONTS = "src/components/native/first-run/first-run-fonts.ts";
const CSS = "src/components/native/first-run/first-run-fonts.css";
const NAMES = ["jakarta", "plex-mono", "newsreader-italic", "caveat"];

describe("ilk açılış yazı tipleri depodan", () => {
  it("kurulum Google'a bağlanmaz: next/font/local, sekiz dosya depoda ve geçerli woff2", () => {
    const fonts = read(FONTS);
    expect(fonts).not.toMatch(/from "next\/font\/google"/);
    expect(fonts).toMatch(/import localFont from "next\/font\/local";/);
    for (const name of NAMES) {
      for (const subset of ["latin", "latin-ext"]) {
        const file = `src/components/native/first-run/fonts/${name}-${subset}.woff2`;
        expect(existsSync(join(root, file)), file).toBe(true);
        expect(readFileSync(join(root, file)).subarray(0, 4).toString("latin1"), file).toBe("wOF2");
        expect(fonts).toContain(`./fonts/${name}-${subset}.woff2`);
      }
    }
  });

  it("her kesit kendi harf aralığıyla; Türkçe harfler iki kesite dağılır", () => {
    const fonts = read(FONTS);
    // Yükleyici yalnız açık yazılmış değer kabul eder: aralıklar her tanımda tekrar yazılı.
    // ı latin'de; İ (U+0130), ğ (U+011F), ş (U+015F) latin-ext'in U+0100-02BA aralığında.
    expect(fonts.match(/value:\s*"U\+0000-00FF, U\+0131,/g)?.length).toBe(4);
    expect(fonts.match(/value:\s*"U\+0100-02BA,/g)?.length).toBe(4);
    expect(fonts).not.toMatch(/value: [A-Z_]+ }/);
    // Latin ailesinde yedek ölçülü aile kapalı; yoksa latin'de olmayan harf (ğ, ş, İ) yedek yazı tipiyle çizilirdi.
    expect(fonts.match(/adjustFontFallback: false,/g)?.length).toBe(4);
  });

  it("değişken zinciri: dört değişken iki kesiti sırayla bağlar, sınıf köke gider", () => {
    const css = read(CSS);
    for (const name of ["sans", "mono", "serif", "hand"]) {
      expect(css).toContain(`--font-fr-${name}: var(--font-fr-${name}-l), var(--font-fr-${name}-x);`);
    }
    expect(read(FONTS)).toContain('import "./first-run-fonts.css";');
    expect(read(FONTS)).toMatch(/"cx-fr-fonts",/);
    expect(read("src/app/layout.tsx")).toContain("${FIRST_RUN_FONT_CLASS}");
  });

  it("lisans dosyaları yazı tipleriyle birlikte", () => {
    for (const name of ["plusjakartasans", "ibmplexmono", "newsreader", "caveat"]) {
      const text = read(`src/components/native/first-run/fonts/OFL-${name}.txt`);
      expect(text).toMatch(/SIL OPEN FONT LICENSE/i);
    }
  });
});
