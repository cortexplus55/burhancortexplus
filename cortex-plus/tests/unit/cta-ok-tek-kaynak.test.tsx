// @vitest-environment jsdom
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { CtaArrow } from "@/components/ui/cta-arrow";
import { RAW_CTA_ARROWS, ctaLabel, hasRawCtaArrow } from "@/lib/ui/cta-arrow";

/*
  Düğme oku tek kaynaktan (1 Aralık 2026, ürün sahibi): "buton metni ve ikon bileşeni çift yön oku üretiyor".
  Dersin ana düğmesinde `CornerDownLeft` simgesinin yanına CSS bir "↵" daha basıyordu; birçok düğme ve
  bağlantıda metnin içinde ham ok vardı ("Başla →", "← Geri"). Kural: düğme/bağlantı metninde ham ok yok,
  yön yalnız `CtaArrow` bileşeninden. İçerikteki ok (süreç "A → B", formül, klavye tuşu) kuralın dışında.
*/

const ROOT = resolve(process.cwd(), "src");

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walk(path, out);
    else if (/\.(tsx?|css)$/.test(name)) out.push(path);
  }
  return out;
}

function stripComments(source: string): string {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, (block) => block.replace(/[^\n]/g, " "))
    .replace(/(^|[^:"'`])\/\/[^\n]*/gm, (line, lead: string) => lead + " ".repeat(line.length - lead.length));
}

/** İçerik oku taşıyan, düğme olmayan yerler: klavye tuşu ve matematik klavyesinin imleç tuşları. */
const CONTENT_ARROW_FILES = new Set([
  "components/learning/true-false-focus-card.tsx",
  "components/parity/math-keyboard.tsx",
]);

const FORWARD = "[→›➜➔⟶↗⇒]";
const BACKWARD = "[←‹⟵⇐]";

/** Bir JSX satırı düğme/bağlantı metninde ham ok taşıyor mu ("Başla →", "← Geri", tek başına "›", `{" →"}`). */
function jsxLineHasRawArrow(line: string): boolean {
  // Süreç adımlarını birleştiren `.join(" → ")` ve «…» tırnak içi içeriktir.
  const clean = line.replace(/«[^»\n]*»/g, "").replace(/\.join\(\s*["'`]\s*→\s*["'`]\s*\)/g, "");
  return (
    new RegExp(`\\s${FORWARD}\\s*(<|\\{|$)`).test(clean) ||
    new RegExp(`(>|^)\\s*${BACKWARD}\\s*\\S`).test(clean) ||
    new RegExp(`^\\s*(${FORWARD}|${BACKWARD})\\s*$`).test(clean) ||
    // Veri alanının değeri olan simge (`symbol: "→"`) içeriktir.
    new RegExp(`(?<!\\w:\\s*)["'\`]\\s*(${FORWARD}|${BACKWARD})\\s*["'\`]`).test(clean)
  );
}

/** Kısa dize etiket biçiminde ok taşıyor mu: sözcüklerden sonra ok ya da oktan sonra sözcükler. */
function isArrowLabel(value: string): boolean {
  const trimmed = value.trim();
  if (!hasRawCtaArrow(trimmed)) return false;
  // Ayraç olarak kullanılan ok (" → Doğrusu: ") ve simge listeleri etiket değildir.
  return (
    new RegExp(`^\\p{L}[\\p{L}\\s.'’]*\\s+${FORWARD}$`, "u").test(trimmed) ||
    new RegExp(`^${BACKWARD}\\s+\\p{L}[\\p{L}\\s.'’]*$`, "u").test(trimmed)
  );
}

function rawArrowLines(file: string): string[] {
  const rel = relative(ROOT, file).replace(/\\/g, "/");
  if (CONTENT_ARROW_FILES.has(rel)) return [];
  const source = stripComments(readFileSync(file, "utf8"));
  const hits: string[] = [];
  source.split("\n").forEach((line, index) => {
    if (jsxLineHasRawArrow(line)) hits.push(`${rel}:${index + 1}: ${line.trim()}`);
  });
  return hits;
}

/** `src/lib` içindeki kısa etiket dizeleri ("Başla →", "← Geri"); uzun istem metinleri içeriktir. */
function rawArrowLabels(file: string): string[] {
  const rel = relative(ROOT, file).replace(/\\/g, "/");
  if (rel === "lib/ui/cta-arrow.ts") return [];
  const source = stripComments(readFileSync(file, "utf8"));
  const hits: string[] = [];
  for (const match of source.matchAll(/"([^"\n]{1,60})"|'([^'\n]{1,60})'/g)) {
    const value = match[1] ?? match[2] ?? "";
    if (isArrowLabel(value)) hits.push(`${rel}: "${value}"`);
  }
  return hits;
}

describe("düğme oku tek kaynaktan", () => {
  it("bileşen ve sayfalarda düğme/bağlantı metninde ham ok yok", () => {
    const files = [...walk(join(ROOT, "app")), ...walk(join(ROOT, "components"))].filter((file) => /\.tsx$/.test(file));
    const hits = files.flatMap(rawArrowLines);
    expect(hits).toEqual([]);
  });

  it("src/lib'de ham oklu kısa etiket dizesi yok", () => {
    const hits = walk(join(ROOT, "lib"))
      .filter((file) => /\.tsx?$/.test(file))
      .flatMap(rawArrowLabels);
    expect(hits).toEqual([]);
  });

  it("dersin ana düğmesinde CSS ikinci ok basmaz; Enter ipucu yalnız CtaArrow'dan", () => {
    const css = stripComments(readFileSync(join(ROOT, "styles/ui-v2-ders.css"), "utf8"));
    expect(css).not.toContain("↵");
    const steps = readFileSync(join(ROOT, "components/parity/exam-lesson-steps.tsx"), "utf8");
    expect(steps).not.toMatch(/<CornerDownLeft\b/);
    expect(steps).toMatch(/<CtaArrow direction="enter" \/>/);
  });

  it("düğme seçicilerinde CSS ok basılmaz (süreç ayracı serbest)", () => {
    const hits = walk(join(ROOT, "styles"))
      .filter((file) => file.endsWith(".css"))
      .flatMap((file) => {
        const css = readFileSync(file, "utf8");
        return [...css.matchAll(/([^{}]+)\{[^}]*content:\s*"[^"]*[→←›‹↗➜➔⟶⟵⇒⇐↵][^"]*"/g)]
          .map((rule) => rule[1]!.trim())
          .filter((selector) => /cta|btn|button|continue|primary|link/i.test(selector))
          .map((selector) => `${relative(ROOT, file)}: ${selector}`);
      });
    expect(hits).toEqual([]);
  });
});

describe("bekçinin kendisi: ham oku gerçekten yakalar", () => {
  it("JSX satırında düğme oku yakalanır, içerik oku geçer", () => {
    expect(jsxLineHasRawArrow("            Başla →")).toBe(true);
    expect(jsxLineHasRawArrow("          ← Geri")).toBe(true);
    expect(jsxLineHasRawArrow("              ›")).toBe(true);
    expect(jsxLineHasRawArrow('            {arrow ? " →" : null}')).toBe(true);
    expect(jsxLineHasRawArrow("<span>Tüm planları karşılaştır →</span>")).toBe(true);
    expect(jsxLineHasRawArrow("            Başla")).toBe(false);
    expect(jsxLineHasRawArrow('aria-label={steps.join(" → ")}')).toBe(false);
    expect(jsxLineHasRawArrow("<span>35 → 100 puan</span>")).toBe(false);
  });

  it("src/lib'de etiket biçimi yakalanır, ayraç ve istem parçası geçer", () => {
    expect(isArrowLabel("Başla →")).toBe(true);
    expect(isArrowLabel("← Yola dön")).toBe(true);
    expect(isArrowLabel("Sonraki ›")).toBe(true);
    expect(isArrowLabel(" → Doğrusu: ")).toBe(false);
    expect(isArrowLabel("A → B")).toBe(false);
    expect(isArrowLabel("→←↔↑↓")).toBe(false);
  });
});

describe("ctaLabel ve hasRawCtaArrow", () => {
  it("baştaki ve sondaki oku söker, ortadaki içeriğe dokunmaz", () => {
    expect(ctaLabel("Başla →")).toBe("Başla");
    expect(ctaLabel("← Geri")).toBe("Geri");
    expect(ctaLabel("  Sonraki ›  ")).toBe("Sonraki");
    expect(ctaLabel("35 → 100")).toBe("35 → 100");
    expect(ctaLabel("«Tekrar» et")).toBe("«Tekrar» et");
    expect(hasRawCtaArrow("Devam et →")).toBe(true);
    expect(hasRawCtaArrow("‹ Önceki")).toBe(true);
    expect(hasRawCtaArrow("A → B")).toBe(false);
    expect(hasRawCtaArrow("«Kapat»")).toBe(false);
    expect(RAW_CTA_ARROWS).not.toContain("«");
  });

  it("CtaArrow tek simge çizer, ekran okuyucuya okunmaz, yönü veriden", () => {
    const { container } = render(
      <button type="button">
        Devam et
        <CtaArrow />
      </button>,
    );
    const icons = container.querySelectorAll("[data-cta-arrow]");
    expect(icons).toHaveLength(1);
    expect(icons[0]!.getAttribute("aria-hidden")).toBe("true");
    expect(icons[0]!.getAttribute("data-cta-arrow")).toBe("forward");
    expect(container.textContent).toBe("Devam et");
    const back = render(<CtaArrow direction="back" />).container.querySelector("[data-cta-arrow]");
    expect(back?.getAttribute("data-cta-arrow")).toBe("back");
  });
});
