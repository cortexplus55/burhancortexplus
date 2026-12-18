import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import postcss from "postcss";
import { describe, expect, it } from "vitest";

/*
  Titanyum ana düğme (18 Aralık 2026, ürün sahibinin seçimi "Fırçalanmış titanyum"; bayrak ui.v2.titanyum, kapalı).
  Bekçiler: kurallar yalnız bayrak kökünün altında ve mobil uygulamada etkisiz; yeni bir `--cx-gradient-brand` ana
  düğmesi eklenirse listeye alınmadan geçemez; hareket azaltmada ışık durur, sakin kipte sürer; yazı okunur.
  İkinci kat (18 Aralık 2026, "Bütün butonlar titanyum olsun"): öbür dolgulu eylem düğmeleri titanyum ama ışıksız.
*/

const read = (file: string) => readFileSync(file, "utf8").replace(/\r\n/g, "\n");
const CSS_FILE = "src/styles/ui-v2-titanyum.css";
const css = read(CSS_FILE);
const SCOPE = ':is(html:not(.cx-native)[data-titanyum], html:not(.cx-native) [data-ui~="titanyum"])';

/** Seçici listesini parantez dışındaki virgüllerden böler. */
function topLevelParts(selector: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let current = "";
  let quote = "";
  for (const ch of selector) {
    // Tırnak içindeki parantez sayılmaz (ör. [class*="bg-[var(--ls-accent"]).
    if (quote) {
      if (ch === quote) quote = "";
    } else if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (ch === "(") {
      depth += 1;
    } else if (ch === ")") {
      depth -= 1;
    }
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

const norm = (s: string) => s.replace(/\s+/g, " ").trim();

/** Kuralın seçicisindeki ana düğme listesi (SCOPE'tan sonraki ilk `:is(...)`). */
function buttonList(selector: string): string[] {
  const s = norm(selector);
  const start = s.indexOf(":is(", SCOPE.length);
  let depth = 0;
  let quote = "";
  for (let i = start + 3; i < s.length; i += 1) {
    if (quote) {
      if (s[i] === quote) quote = "";
      continue;
    }
    if (s[i] === '"' || s[i] === "'") {
      quote = s[i];
      continue;
    }
    if (s[i] === "(") depth += 1;
    if (s[i] === ")") {
      depth -= 1;
      if (depth === 0) return topLevelParts(s.slice(start + 4, i));
    }
  }
  throw new Error("liste bulunamadı: " + selector);
}

const root = postcss.parse(css);
const scopedRules: postcss.Rule[] = [];
root.walkRules((rule) => {
  if (rule.parent?.type === "atrule" && /keyframes/.test((rule.parent as postcss.AtRule).name)) return;
  if (rule.selector === ":root") return;
  scopedRules.push(rule);
});
/** Ana düğme katı (ışıklı) ve ikinci kat (ışıksız) kuralları. */
const mainRules = scopedRules.filter((r) => buttonList(r.selector).includes(".cx-brand"));
const secondRules = scopedRules.filter((r) => buttonList(r.selector).includes("a.cortex-premium-btn-primary"));
const declOf = (rule: postcss.Rule, prop: string) => {
  let value = "";
  rule.walkDecls(prop, (d) => {
    value = d.value;
  });
  return value.replace(/\s+/g, " ").trim();
};

describe("bayrak", () => {
  it("anahtar tanımlı, panelde Türkçe satırı var", () => {
    expect(read("src/lib/ui-v2/flags.ts")).toContain('"titanyum"');
    const admin = read("src/app/admin/feature-flags/page.tsx");
    expect(admin).toContain('key: "ui.v2.titanyum"');
  });

  it("kabuk yükleyicisi kişi bazlı okur, kabuk köke ve pencereler için html'e yazar, iskelet de taşır", () => {
    expect(read("src/lib/student/parity-shell-props.ts")).toContain('uiV2("titanyum", userId)');
    const shell = read("src/components/parity/sor-shell.tsx");
    expect(shell).toContain('data-ui={titanyum ? "titanyum" : undefined}');
    expect(shell).toContain('root.setAttribute("data-titanyum", "")');
    expect(read("src/lib/ui/shell-snapshot.ts")).toMatch(/titanyum\?: boolean;/);
    const skeleton = read("src/components/parity/shell-skeleton.tsx");
    expect(skeleton.match(/data-ui=\{snapshot\?\.titanyum \? "titanyum" : undefined\}/g)).toHaveLength(2);
  });

  it("giriş, kayıt ve şifre sayfaları durağan bayrakla anahtarı ekler", () => {
    for (const layout of ["src/app/giris/layout.tsx", "src/app/kayit/layout.tsx", "src/app/sifremi-unuttum/layout.tsx"]) {
      expect(read(layout), layout).toContain('uiV2Static("titanyum")');
    }
  });

  it("tanıtım sayfaları (ana sayfa dahil) durağan bayrakla köke ekler", () => {
    const wrapper = read("src/components/parity/marketing.tsx");
    expect(wrapper).toContain('uiV2Static("titanyum")');
    expect(wrapper).not.toContain("cookies(");
    expect(read("src/components/parity/marketing-shell.tsx")).toContain('[tanitim && "tanitim", titanyum && "titanyum"]');
  });

  it("stil dosyası kök düzende yüklenir (pencereler ve bütün sayfalar için; kurallar bayraksız etkisiz)", () => {
    expect(read("src/app/layout.tsx")).toContain('import "@/styles/ui-v2-titanyum.css";');
  });
});

describe("kurallar", () => {
  it("hepsi yalnız bayrak kökünün altında ve mobil uygulamada (html.cx-native) etkisiz", () => {
    expect(scopedRules.length).toBeGreaterThanOrEqual(5);
    for (const rule of scopedRules) {
      for (const part of topLevelParts(rule.selector)) {
        expect(norm(part).startsWith(SCOPE), part).toBe(true);
      }
    }
  });

  it("her kural ya ana düğme katında ya ikinci katta; her katın listesi kendi içinde aynı", () => {
    expect(mainRules.length).toBeGreaterThanOrEqual(5);
    expect(secondRules.length).toBe(2);
    expect(mainRules.length + secondRules.length).toBe(scopedRules.length);
    expect(new Set(mainRules.map((r) => buttonList(r.selector).join(" | "))).size).toBe(1);
    expect(new Set(secondRules.map((r) => buttonList(r.selector).join(" | "))).size).toBe(1);
  });

  it("ikinci kat ışıksız: dönen kenar ve parıltı yok, kenar sabit gümüş; ana düğme kurallarından önce", () => {
    const [open, closed] = secondRules;
    expect(norm(open.selector)).toMatch(/:not\(:disabled, \[aria-disabled="true"\], \.cx-glass, \.is-glass\)$/);
    expect(declOf(open, "animation")).toBe("none");
    expect(declOf(open, "background")).not.toContain("conic-gradient");
    expect(declOf(open, "background")).not.toContain("--cx-ti-s");
    expect(declOf(open, "background")).toContain("var(--cx-ti-chrome) padding-box");
    expect(declOf(open, "color")).toBe("#ffffff");
    expect(declOf(closed, "animation")).toBe("none");
    expect(scopedRules.indexOf(closed)).toBeLessThan(scopedRules.indexOf(mainRules[0]));
  });

  it("ikinci kat ana düğme listesiyle çakışmaz; ana düğme seçicisi daha özgül (aynı öğede onun kuralı kazanır)", () => {
    const main = buttonList(mainRules[0].selector);
    const second = buttonList(secondRules[0].selector);
    for (const item of second) expect(main, item).not.toContain(item);
    // Ana katın listesinde kimlik seçicisi var: :is() en özgül argümanın özgüllüğünü aldığı için ana kural kazanır.
    expect(main.join(" ")).toContain("#planlar");
    expect(second.join(" ")).not.toContain("#");
  });

  it("ikinci kat bütün dolgulu eylem düğmelerini kapsar; giriş sağlayıcıları ve gezinme dışarıda", () => {
    const second = buttonList(secondRules[0].selector).join(" ");
    for (const must of [
      "a.cortex-premium-btn-primary",
      ".cs-btn-primary",
      ".cp-duel-primary",
      '[data-slot="button"][data-variant="brand"]',
      ".cx-pp-gold",
      ".lp-btn--plus",
      ".cp-path-jump",
      ".cp-prep-card-go",
    ]) {
      expect(second, must).toContain(must);
    }
    for (const banned of [".cp-sor-bottomnav", ".cx-store-buy", ".cx-lock-action", "bg-white", ".apw-quick-btn", ".cp-chip"]) {
      expect(second).not.toContain(banned);
    }
  });

  it("açık düğmede kenar ışığı ve parıltı; kapalı düğmede yok", () => {
    const open = scopedRules.find((r) => /:not\(:disabled, \[aria-disabled="true"\]\)$/.test(norm(r.selector)));
    expect(open).toBeTruthy();
    const decl = (rule: postcss.Rule, prop: string) => {
      let value = "";
      rule.walkDecls(prop, (d) => {
        value = d.value;
      });
      return norm(value);
    };
    expect(decl(open!, "animation")).toContain("cx-ti-spin 4.2s linear infinite");
    expect(decl(open!, "animation")).toContain("cx-ti-sheen 8s");
    expect(decl(open!, "border")).toBe("1.5px solid transparent");
    expect(decl(open!, "color")).toBe("#ffffff");
    const closed = scopedRules.find((r) => /:is\(:disabled, \[aria-disabled="true"\]\)$/.test(norm(r.selector)));
    expect(closed).toBeTruthy();
    expect(decl(closed!, "animation")).toBe("none");
  });

  it("hareket azaltmada ve tanıtım üst çubuğunda ışık durur, sakin kipte sürer; bu kural üzerine gelme kuralından sonra", () => {
    // Ürün sahibinin seçimi (18 Aralık 2026): sakin kip (ui.v2.sakin) ana düğmenin ışığını durdurmaz.
    expect(css).not.toMatch(/\[data-calm\]/);
    const calmIndex = scopedRules.findIndex((r) => norm(r.selector).endsWith(":not(:disabled, [aria-disabled=\"true\"]).mkh-cta"));
    const hoverIndex = scopedRules.findIndex((r) => norm(r.selector).endsWith(":is(:hover, :focus-visible)"));
    expect(calmIndex).toBeGreaterThan(hoverIndex);
    expect(hoverIndex).toBeGreaterThan(-1);
    let reduced = false;
    root.walkAtRules("media", (at) => {
      if (!/prefers-reduced-motion: reduce/.test(at.params)) return;
      at.walkDecls("animation", (d) => {
        if (/none/.test(d.value)) reduced = true;
      });
    });
    expect(reduced).toBe(true);
  });
});

describe("ana düğme listesi", () => {
  /*
    `--cx-gradient-brand` ile çizilen her ana düğme ya listede ya da gerekçesiyle dışarıda. Yeni bir ana düğme yazılırsa
    bu test düşer: listeye ekle (ya da aşağıya gerekçesiyle dışarıda bırak).
  */
  const EXCLUDED: Record<string, string> = {
    ".cx-lock-action, .cx-update-action": "yalnız mobil uygulamada (beyaz hap)",
    ".cx-store-buy": "yalnız mobil uygulamada (mağaza ekranı)",
    ".cx-rv-ptt[data-held]": "bas-konuş düğmesi basılıyken; ana eylem değil",
    "[data-ui~=\"studyoTek\"] .ls-studio .ls-play-orb": "yuvarlak oynat düğmesi; ana eylem değil",
  };
  const COVERED = [
    ".cx-confirm-btn[data-tone=\"brand\"]",
    ".cp-sor-main.cx-app-main .cx-mk-body .mk-btn-primary",
    ".cp-sor-main.cx-app-main .cp-ref-primary",
    ".cx-brand",
    ".cxm-continue",
    ".cxm-exam-go.is-primary",
    ".cp-prep-layout .cp-path-next .cp-step-actions > .cp-exam-continue--primary",
    ".cx-crop-primary",
    ".cp-prep-layout .cp-path-next .cp-path-next-actions > .cp-exam-continue--primary",
    ".cx-status-brand",
    ".cx-v3-action",
    "[data-ui~=\"deneme\"] :is(.mock-exam-footer, .mock-exam-map, .mock-exam-modal) .cp-exam-continue--primary",
    "[data-ui~=\"deneme\"] .exam-review-notebook",
    "[data-ui~=\"deneme\"] .cx-exam-result-cta",
    "[data-ui~=\"ders\"] .als-cta:not(.als-cta--inline)",
    "[data-ui~=\"duello\"] .cp-duel-primary",
    "[data-ui~=\"giris\"] button.cortex-premium-btn-primary, [data-ui~=\"giris\"] button[type=\"submit\"].mk-btn-outline, [data-ui~=\"giris\"] button[type=\"submit\"].signup-continue",
    "[data-ui~=\"giris\"] .signup-wizard .signup-continue",
    "[data-ui~=\"kurulum\"] .apw .apw-cta",
    "[data-ui~=\"ogretmen\"] .cp-send",
    "[data-ui~=\"pay\"] #planlar .cs-pay-card--recommended [data-cx-main=\"plus\"], [data-ui~=\"pay\"] #planlar [data-cx-picked=\"week\"] [data-cx-main=\"week\"], [data-ui~=\"pay\"] #planlar [data-cx-picked=\"sigma\"] [data-cx-main=\"sigma\"]",
    "[data-ui~=\"odeme\"] #planlar #paketler .cs-pay-card[data-cx-picked] [data-cx-main]:not(:disabled), [data-ui~=\"odeme\"] #planlar:not(:has([data-cx-picked])) #paketler .cs-pay-card--recommended [data-cx-main]:not(:disabled)",
    "[data-ui~=\"odeme\"] #planlar #ek-kredi .cs-pay-card[data-cx-picked] [data-topup]:not(:disabled)",
    "[data-ui~=\"studyoTek\"] .ls-cta",
    "[data-ui~=\"studyoTek\"] .ls-studio :is(a, button)[class*=\"bg-[var(--ls-accent\"]",
    "[data-ui~=\"studyoTek\"] .ls-studio .gw-primary",
    "[data-ui~=\"studyoTek\"] .tools-deck:not(.tools-cram) .tools-deck-go",
    "[data-ui~=\"tekrar\"] .cp-exam-continue--primary",
    "[data-ui~=\"tekrar\"] .tf-focus-next",
  ];

  it("her ana düğme kuralı ya kapsanıyor ya da gerekçesiyle dışarıda", () => {
    const dir = "src/styles";
    const found: string[] = [];
    for (const file of readdirSync(dir).filter((f) => f.endsWith(".css") && f !== path.basename(CSS_FILE))) {
      postcss.parse(read(path.join(dir, file))).walkDecls(/^background(-image)?$/, (d) => {
        if (!/var\(--cx-gradient-brand[,)]/.test(d.value)) return;
        const rule = d.parent as postcss.Rule;
        let parent = rule.parent;
        let nativeOnly = false;
        while (parent && parent.type !== "root") {
          if (parent.type === "rule" && /cx-native/.test((parent as postcss.Rule).selector)) nativeOnly = true;
          parent = parent.parent;
        }
        if (nativeOnly || /html\.cx-native|\.cx-native /.test(rule.selector)) return;
        // Üzerine gelme / odak / basma hâlleri ana kuralın kapsamında.
        if (/:hover|:active|:focus-visible/.test(rule.selector)) return;
        found.push(norm(rule.selector));
      });
    }
    const unknown = found.filter((s) => !COVERED.includes(s) && !(s in EXCLUDED));
    expect(unknown, "yeni ana düğme: ui-v2-titanyum.css listesine ekle ya da gerekçesiyle dışarıda bırak").toEqual([]);
  });

  it("listede mobil uygulamaya özgü ya da ana eylem olmayan düğme yok", () => {
    const list = buttonList(mainRules[0].selector).join(" ");
    for (const banned of [".cx-store-buy", ".cx-lock-action", ".cx-update-action", ".cx-rv-ptt", ".ls-play-orb"]) {
      expect(list).not.toContain(banned);
    }
    // Öğretmen ekranının tek eylem düğmesi yalnız "Gönder" kipinde marka düğmesidir ("Konuş" beyaz, "Durdur" gri).
    expect(list).toContain('.cx-v3-action[data-mode="send"]');
    // Sonuç ekranının ve "Hazırsın" ekranının tek ana eylemi de ışıklı.
    expect(list).toContain(".cx-result-btn.is-brand");
    expect(list).toContain(".cp-report-btn--primary");
  });
});

describe("okunurluk", () => {
  const hex = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
  const lum = (c: number[]) => {
    const [r, g, b] = c.map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const contrastWithWhite = (c: number[]) => 1.05 / (lum(c) + 0.05);
  const stops = (css.match(/--cx-ti-chrome: linear-gradient\(180deg, ([^;]+)\);/)?.[1] ?? "")
    .split(/,\s*/)
    .map((s) => s.trim().split(/\s+/))
    .map(([color, at]) => [Number.parseFloat(at), hex(color)] as [number, number[]]);
  const at = (p: number) => {
    for (let i = 0; i < stops.length - 1; i += 1) {
      const [p1, c1] = stops[i];
      const [p2, c2] = stops[i + 1];
      if (p >= p1 && p <= p2) return c1.map((v, k) => v + (c2[k] - v) * ((p - p1) / (p2 - p1)));
    }
    throw new Error("durak yok");
  };

  it("yazı alanında (düğmenin %30–%70'i) beyaz yazı en az 6:1, parıltının tepesinde en az 4,5:1", () => {
    expect(stops.length).toBe(6);
    const sheen = Number.parseFloat(css.match(/--cx-ti-sheen: rgb\(255 255 255 \/ ([0-9.]+)\)/)?.[1] ?? "1");
    for (let p = 30; p <= 70; p += 2) {
      expect(contrastWithWhite(at(p)), `%${p}`).toBeGreaterThanOrEqual(6);
      const lit = at(p).map((v) => v * (1 - sheen) + sheen);
      expect(contrastWithWhite(lit), `%${p} parıltı`).toBeGreaterThanOrEqual(4.5);
    }
  });
});
