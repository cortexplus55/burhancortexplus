import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/* P12 (17 Aralık 2026, bayrak ui.v2.sakin, kapalı): sonsuz süs animasyonu ve bulanıklık yok. */

const read = (path: string) => readFileSync(path, "utf8");
const css = read("src/styles/ui-v2-sakin.css").replace(/\/\*[\s\S]*?\*\//g, "");

describe("bayrak", () => {
  it("anahtar tanımlı, panelde, kabuk yükleyicisi okur ve köke yazar", () => {
    expect(read("src/lib/ui-v2/flags.ts")).toContain('"sakin"');
    expect(read("src/app/admin/feature-flags/page.tsx")).toContain('key: "ui.v2.sakin"');
    expect(read("src/lib/student/parity-shell-props.ts")).toContain('uiV2("sakin", userId)');
    const shell = read("src/components/parity/sor-shell.tsx");
    expect(shell).toContain("data-calm={calm || undefined}");
    expect(shell).toContain('root.setAttribute("data-calm", "")');
    expect(shell).toContain('import "@/styles/ui-v2-sakin.css"');
  });
});

describe("kurallar", () => {
  it("hepsi yalnız sakin kökün altında", () => {
    const body = css.replace(/@media[^{]+\{([\s\S]*)\}\s*$/m, "$1");
    for (const rule of body.split("}").map((r) => r.trim()).filter((r) => r.includes("{"))) {
      const selector = rule.slice(0, rule.indexOf("{")).trim();
      expect(selector).toMatch(/^:is\(\.cp-sor-root\[data-calm\], html\[data-calm\]\)/);
    }
  });

  it("logo bir kez en çok 600 ms; renk akışı durur", () => {
    expect(css).toMatch(/\.lg \.sh \{\s*animation: lgsweep 600ms [^;]* 1 both;/);
    expect(css).toMatch(/\.lg \.fl \{\s*animation: none;/);
  });

  it("süs döngüleri durur, yükleme göstergeleri listede yok", () => {
    for (const decor of [".cp-path-next--focus", ".pm-orb.is-breathing", ".cp-payact__glow", ".cx-v3-waves i", ".ls-studio--plus .ls-studio-ambient"]) {
      expect(css).toContain(decor);
    }
    for (const loader of ["animate-spin", ".cx-skeleton", ".ls-loading-ring", ".cs-sor-typing", ".gw-node-ring", ".cxl-ring", ".cx-v3-spin"]) {
      expect(css).not.toContain(loader);
    }
  });

  it("listedeki her süs seçicisi gerçekten bir stil dosyasında sonsuz animasyon taşıyor", () => {
    const list = css.slice(css.indexOf(":is(\n"), css.indexOf("animation: none;", css.indexOf(":is(\n")));
    const selectors = list.split(/,\n/).map((s) => s.replace(/^[\s\S]*?:is\(\s*/, "").replace(/\)\s*\{[\s\S]*$/, "").trim()).filter(Boolean);
    const all = readdirSync("src/styles")
      .filter((f) => f.endsWith(".css") && f !== "ui-v2-sakin.css")
      .map((f) => read(`src/styles/${f}`).replace(/\/\*[\s\S]*?\*\//g, ""))
      .join("\n");
    for (const sel of selectors) {
      const at = all.indexOf(sel);
      expect(at, sel).toBeGreaterThanOrEqual(0);
    }
  });

  it("bulanıklık yok; hareket azaltmada ölçek ve kayma geçişi yok", () => {
    expect(css).toMatch(/backdrop-filter: none !important/);
    expect(css).toMatch(/prefers-reduced-motion: reduce[\s\S]*transition-property: opacity, color/);
  });

  it("kurdele token'ı genel token dosyasında, uygulama teması ondan okur", () => {
    expect(read("src/styles/tokens.css")).toMatch(/--cx-ribbon: linear-gradient\(100deg, #ffa45c/);
    const native = read("src/styles/native-theme.css");
    expect(native).not.toMatch(/--cx-ribbon:/);
    expect(native).toMatch(/--cx-gradient-signature:\s*var\(--cx-ribbon\)/);
  });
});
