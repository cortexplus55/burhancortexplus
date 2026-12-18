import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/* P12 (17 Aralık 2026, bayrak ui.v2.sakin, kapalı): sonsuz süs animasyonu ve bulanıklık yok. */

const read = (path: string) => readFileSync(path, "utf8").replace(/\r\n/g, "\n");
const css = read("src/styles/ui-v2-sakin.css").replace(/\/\*[\s\S]*?\*\//g, "");

/** Seçici listesini parantez dışındaki virgüllerden böler. */
function topLevelParts(selector: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let current = "";
  for (const ch of selector) {
    if (ch === "(") depth += 1;
    if (ch === ")") depth -= 1;
    if (ch === "," && depth === 0) {
      parts.push(current.trim());
      current = "";
      continue;
    }
    current += ch;
  }
  parts.push(current.trim());
  return parts.filter(Boolean);
}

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

  it("anında iskelet sakin bilgisini son görünen kabuktan alır (geçişte sakin görünüm kesilmez)", () => {
    expect(read("src/lib/ui/shell-snapshot.ts")).toMatch(/calm\?: boolean;/);
    expect(read("src/components/parity/sor-shell.tsx")).toContain("streak: streakCount, calm });");
    const skeleton = read("src/components/parity/shell-skeleton.tsx");
    expect(skeleton.match(/data-calm=\{snapshot\?\.calm \|\| undefined\}/g)).toHaveLength(2);
    expect(skeleton).toContain('import "@/styles/ui-v2-sakin.css"');
  });

  it("logonun parıltısı oturumda bir kez: ilk oynayış bitince html'e işaret", () => {
    const shell = read("src/components/parity/sor-shell.tsx");
    expect(shell).toContain('const CALM_LOGO_ATTR = "data-calm-logo";');
    expect(shell).toMatch(/event\.animationName === "lgsweep"\) mark\(\)/);
    expect(shell).toContain('document.addEventListener("animationend", onEnd)');
  });
});

describe("kurallar", () => {
  it("hepsi yalnız sakin kökün altında", () => {
    const body = css.replace(/@media[^{]+\{([\s\S]*)\}\s*$/m, "$1");
    const root = /^:is\(\.cp-sor-root\[data-calm\], html\[data-calm\]\)/;
    const logoOnce = /^html:not\(\[data-calm-logo\]\) \.cp-sor-root\[data-calm\] /;
    for (const rule of body.split("}").map((r) => r.trim()).filter((r) => r.includes("{"))) {
      for (const part of topLevelParts(rule.slice(0, rule.indexOf("{")))) {
        expect(root.test(part) || logoOnce.test(part), part).toBe(true);
      }
    }
  });

  it("logo öne çıkık: renk katmanı ve ışık yerinde, akış durur; parıltı bir kez, en çok 600 ms (token)", () => {
    expect(css).toMatch(/\.lg \.sh,\n:is\([^)]*\) \.cx-home-logo \.lg \.fl \{\s*animation: none;/);
    expect(css).toMatch(
      /html:not\(\[data-calm-logo\]\) \.cp-sor-root\[data-calm\] \.cx-home-logo \.lg \.sh \{\s*animation: lgsweep var\(--cx-dur-settle\) var\(--cx-ease-settle\) 1 both;/,
    );
    expect(read("src/styles/tokens.css")).toMatch(/--cx-dur-settle: 600ms;/);
    // Renk katmanı gizlenmez, ışık (.gl) ve logo dosyasına dokunulmaz.
    expect(css).not.toMatch(/\.lg \.(fl|gl)[^{]*\{[^}]*(opacity|display|visibility)/);
    expect(css).not.toMatch(/\.lg (img|\.gl)/);
  });

  it("süs döngüleri ve canlı durum nabızları durur; yalnız yükleme göstergeleri listede yok", () => {
    const list = css.slice(css.indexOf(":is(\n"), css.indexOf("animation: none;", css.indexOf(":is(\n")));
    for (const decor of [".cp-path-next--focus", ".pm-orb.is-breathing", ".cp-payact__glow", ".cx-v3-waves i", ".ls-studio--plus .ls-studio-ambient"]) {
      expect(list).toContain(decor);
    }
    for (const loader of ["animate-spin", ".cx-skeleton", ".ls-loading-ring", ".cs-sor-typing", ".gw-node-ring", ".cxl-ring", ".cx-v3-spin"]) {
      expect(css).not.toContain(loader);
    }
    // Mikrofon açık, kayıt sürüyor, rakip şu an bu soruda: nabız durur (panel metni "yalnız yükleme göstergeleri döner").
    for (const live of [
      ".ls-mic-orb.is-live",
      ".ls-timer-ring.is-listening",
      ".cp-oral-orb-wrap.is-listening .cp-oral-orb",
      ".cp-oral-orb-wrap.is-recording .cp-oral-orb",
      ".cp-duel-bot-track li.is-live",
    ]) {
      expect(list, live).toContain(live);
    }
    // Sözde öğeler :is() içinde geçersiz: ses çipinin noktası ayrı tam seçiciyle durur.
    expect(css).toMatch(
      /:is\(\.cp-sor-root\[data-calm\], html\[data-calm\]\) \.cp-exam-talk\.is-live::before,\n:is\(\.cp-sor-root\[data-calm\], html\[data-calm\]\) \.cp-sor-voice-chip\.is-live::before \{\s*animation: none;\s*\}/,
    );
    expect(read("src/app/admin/feature-flags/page.tsx")).toContain("yalnız yükleme göstergeleri döner");
  });

  it("canlı durum nabızsız da görünür kalır: dinlenme hâlinde durağan renk ya da halka", () => {
    const source = (file: string) => read(`src/styles/${file}`).replace(/\/\*[\s\S]*?\*\//g, "");
    const restRule = (file: string, selector: string) => {
      const text = source(file);
      const at = text.indexOf(`${selector} {`);
      expect(at, selector).toBeGreaterThanOrEqual(0);
      return text.slice(at, text.indexOf("}", at));
    };
    // Kendi stil dosyasında nabızdan bağımsız, durağan görünür bir özellik taşıyanlar.
    expect(restRule("learning-studio.css", ".ls-mic-orb.is-live")).toMatch(/box-shadow: 0 0 0 10px/);
    expect(restRule("oral-exam-chrome.css", ".cp-oral-orb-wrap.is-recording .cp-oral-orb")).toMatch(/box-shadow:\s*0 0 0 8px/);
    expect(restRule("duel.css", ".cp-duel-bot-track li.is-live")).toMatch(/background: var\(--c-action/);
    expect(restRule("parity-shell.css", ".cp-sor-voice-chip.is-live::before")).toMatch(/background: #ef4444;/);
    // Dinleyen sözlü küre dinlenmede halkasız (0 0 0 0): sakin kipte durağan halka alır, yalnız token, kayıtta değil.
    expect(restRule("oral-exam-chrome.css", ".cp-oral-orb-wrap.is-listening .cp-oral-orb")).toMatch(/box-shadow: 0 0 0 0 /);
    expect(css).toMatch(
      /\.cp-oral-orb-wrap\.is-listening:not\(\.is-recording\) \.cp-oral-orb \{\s*box-shadow: 0 0 0 var\(--cx-space-4\) color-mix\(in srgb, var\(--c-action\) 35%, transparent\);/,
    );
  });

  it("listedeki her süs seçicisi gerçekten bir stil dosyasında sonsuz animasyon taşıyor", () => {
    const list = css.slice(css.indexOf(":is(\n"), css.indexOf("animation: none;", css.indexOf(":is(\n")));
    const selectors = list.split(/,\n/).map((s) => s.replace(/^[\s\S]*?:is\(\s*/, "").replace(/\)\s*\{[\s\S]*$/, "").trim()).filter(Boolean);
    expect(selectors.length).toBeGreaterThan(10);
    // Sözde öğe :is() içinde geçersizdir; listede olmamalı.
    for (const sel of selectors) expect(sel, sel).not.toContain("::");
    const all = readdirSync("src/styles")
      .filter((f) => f.endsWith(".css") && f !== "ui-v2-sakin.css")
      .map((f) => read(`src/styles/${f}`).replace(/\/\*[\s\S]*?\*\//g, ""))
      .join("\n");
    for (const sel of selectors) {
      const at = all.indexOf(sel);
      expect(at, sel).toBeGreaterThanOrEqual(0);
    }
  });

  it("bulanıklık yok (sözde öğeler dahil); hareket azaltmada ölçek ve kayma geçişi yok", () => {
    expect(css).toMatch(/backdrop-filter: none !important/);
    expect(css).not.toMatch(/:is\(\*, \*::before/);
    expect(css).toMatch(/\) \*::before,\n:is\([^)]*\) \*::after \{\s*-webkit-backdrop-filter: none !important;/);
    expect(css).toMatch(/prefers-reduced-motion: reduce[\s\S]*\) \*::after \{\s*transition-property: opacity, color/);
  });

  it("bulanıklığa yaslanan yarı saydam zeminler opak tabana iner (yalnız token)", () => {
    expect(css).toMatch(/\.cp-video-frame :is\(\.cp-video-heading, \.cp-video-caption\) \{\s*background: var\(--cp-video-scrim-solid\);/);
    expect(read("src/styles/video-lesson.css")).toMatch(/--cp-video-scrim-solid: rgba\(9, 13, 22, 0\.92\);/);
    for (const backdrop of [".cp-profile-backdrop", ".cp-jr-info-backdrop", ".cp-jr-unlock-backdrop", ".cp-qreport-backdrop", ".cp-oral-modal-back", ".ug-backdrop"]) {
      expect(css).toContain(backdrop);
    }
    expect(css).toMatch(/\.ug-backdrop\s*\) \{\s*background: var\(--cx-dim\);/);
    expect(css).toMatch(/\.osf-bar \{\s*background: var\(--c-bg\);/);
    expect(css).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(/i);
  });

  it("kurdele token'ı yalnız uygulama temasında (bayrak kapalıyken açık temada bağlam noktası marka renginde kalır)", () => {
    expect(read("src/styles/tokens.css")).not.toMatch(/--cx-ribbon:/);
    const native = read("src/styles/native-theme.css");
    expect(native).toMatch(/--cx-ribbon: linear-gradient\(100deg, #ffa45c/);
    expect(native).toMatch(/--cx-gradient-signature:\s*var\(--cx-ribbon\)/);
  });
});
