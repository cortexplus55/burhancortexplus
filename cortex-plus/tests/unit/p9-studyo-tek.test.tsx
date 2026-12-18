// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";

/* P9 (17 Aralık 2026, bayrak ui.v2.studyoTek, kapalı): Çalışma Stüdyosu ve /studio/* tek tasarım dili. */

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => "/araclar",
  useSearchParams: () => new URLSearchParams(),
}));

const read = (path: string) => readFileSync(path, "utf8");
afterEach(() => cleanup());

describe("bayrak ve tasarım kuralları", () => {
  it("anahtar tanımlı, panelde Türkçe, sayfalar sarmalayıcıyla okur", async () => {
    vi.doMock("server-only", () => ({}));
    const flags = read("src/lib/ui-v2/flags.ts");
    expect(flags).toContain('"studyoTek"');
    expect(read("src/app/admin/feature-flags/page.tsx")).toContain('key: "ui.v2.studyoTek"');
    expect(read("src/app/studio/layout.tsx")).toContain('uiV2("studyoTek", user.id)');
    expect(read("src/app/araclar/page.tsx")).toContain("tabs={tek}");
  });

  it("Plus'a özel görünüm, yedi vurgu rengi ve Anlatarak Öğren parıltısı bayrak altında kalkar", () => {
    const css = read("src/styles/ui-v2-studyo-tek.css");
    expect(css).toMatch(/\[data-ui~="studyoTek"\] \.ls-studio--plus \.ls-studio-ambient[\s\S]*animation: none/);
    expect(css).toContain('[data-ui~="studyoTek"] .ls-studio[class*="ls-studio--"]');
    expect(css).toMatch(/ls-studio--anlat \.ls-studio-kicker[\s\S]*display: none/);
    // Kapsamsız kural yok: bayrak kapalıyken hiçbir stüdyo kuralı eşleşmez.
    for (const rule of css.split("}").map((r) => r.trim()).filter((r) => r.includes("{"))) {
      const selector = rule.slice(0, rule.indexOf("{"));
      if (/ls-studio|btn-soft-r/.test(rule)) expect(selector).toContain('[data-ui~="studyoTek"]');
    }
  });

  // Denetim P9-studyo-17 (18 Aralık 2026): button-variants sınıf dizesi bayraktan bağımsız değişiyordu (bayrak
  // sızıntısı). Bileşen bugünkü sınıfında kalır; hap köşesi yalnız sarmalayıcının altında CSS ile verilir.
  it("ikincil düğmeler yalnız sarmalayıcının altında hap; Button sınıfı bayraktan bağımsız değişmez", () => {
    const variants = read("src/components/ui/button-variants.ts");
    expect(variants).not.toContain("btn-soft-r");
    for (const name of ["secondary", "ghost", "outline"]) {
      const start = variants.indexOf(`${name}:`);
      expect(variants.slice(start, start + 200), name).toContain("rounded-[var(--r-md)]");
    }
    const css = read("src/styles/ui-v2-studyo-tek.css");
    expect(css).toMatch(/\[data-ui~="studyoTek"\] :is\(a, button\)\[class\*="rounded-\[var\(--r-md\)\]"\] \{\s*border-radius: var\(--cx-radius-max\);/);
    expect(css).toMatch(/\[data-ui~="studyoTek"\] \.ls-studio :is\(a, button\)\.rounded-xl \{[^}]*border-radius: var\(--cx-radius-max\);/);
  });
});

describe("tasarım sistemine uyum (denetim P9-studyo, 18 Aralık 2026)", () => {
  const css = () => read("src/styles/ui-v2-studyo-tek.css");

  it("yalnız tanımlı token: ham renk, yedek değer ve tanımsız --cx-text-1/2 yok", () => {
    const body = css().replace(/\/\*[\s\S]*?\*\//g, "");
    expect(body).not.toMatch(/#[0-9a-f]{3,8}\b/i);
    expect(body).not.toMatch(/rgba?\(/);
    expect(body).not.toMatch(/var\(--[\w-]+,/);
    const tokens = read("src/styles/tokens.css");
    for (const name of new Set(body.match(/--cx-[\w-]+/g) ?? [])) {
      expect(tokens, name).toContain(`${name}:`);
    }
  });

  it("vurgu marka metni; vurgu dolgulu düğmeler sabit beyaz yazı yerine marka çifti (uygulamada beyaz + koyu)", () => {
    const body = css();
    expect(body).toMatch(/\.ls-studio\[class\*="ls-studio--"\] \{\s*--ls-accent: var\(--cx-text-brand\);/);
    expect(body).toMatch(
      /\.ls-studio :is\(a, button\)\[class\*="bg-\[var\(--ls-accent"\] \{\s*background: var\(--cx-gradient-brand\);\s*color: var\(--cx-text-on-brand\);/,
    );
    expect(body).toMatch(/\.ls-cta \{[^}]*background: var\(--cx-gradient-brand\);[^}]*color: var\(--cx-text-on-brand\);[^}]*box-shadow: none;/);
    expect(body).not.toContain("--glow-action");
  });

  // İkinci tur (18 Aralık 2026): denetimin kalan sapmaları; değerler yalnız token'dan.
  it("pasif cam, D/Y şık tablosu, podcast çubuğu, deste düğmesi ve kenarlıksız kaplar", () => {
    const body = css();
    expect(body).toMatch(/\.ls-ghost:disabled,[^{]*\{\s*background: var\(--cx-bg-2\);\s*box-shadow: none;\s*color: var\(--cx-text-disabled\);/);
    expect(body).toMatch(/\.ls-tf-card\.is-correct \{\s*border-color: transparent;\s*background: var\(--cx-success-weak\);/);
    expect(body).toMatch(/\.ls-tf-card\.is-wrong \{\s*border-color: transparent;\s*background: var\(--cx-danger-weak\);/);
    expect(body).toMatch(/\.ls-pod-progress span \{\s*background: var\(--cx-gradient-signature\);/);
    expect(body).toMatch(/\.tools-deck:not\(\.tools-cram\) \.tools-deck-go \{\s*background: var\(--cx-gradient-brand\);\s*color: var\(--cx-text-on-brand\);/);
    expect(body).toMatch(/\.ls-seg button \{[^}]*background: var\(--cx-bg-2\);/);
    expect(body).toMatch(/:is\(\.ls-setup, \.ls-explain\) \{\s*border-color: transparent;/);
    expect(body).toMatch(/:is\(\.tools-deck, \.tool-card\):focus-visible \{\s*outline: 1px solid var\(--cx-focus\);\s*outline-offset: 3px;/);
    // Marka düğmelerinde Tailwind parlaması yok; büyüme var.
    expect(body).toMatch(/\[class\*="bg-\[var\(--ls-accent"\]:focus-visible \{\s*filter: none;\s*scale: var\(--cx-scale-hover\);/);
  });

  it("odak tek halka; sekmeler kapsam altında", () => {
    const body = css();
    expect(body).toMatch(/\.tools-tab:focus-visible \{\s*outline: 1px solid var\(--cx-focus\);\s*outline-offset: 3px;/);
    for (const rule of body.split("}").filter((r) => r.includes("{"))) {
      const selector = rule.slice(0, rule.indexOf("{"));
      if (/\.tools-tab|\.tools-deck|\.sg-cell/.test(selector)) expect(selector).toContain('[data-ui~="studyoTek"]');
    }
  });
});

describe("/araclar iki sekme", () => {
  it("bayrak kapalıyken sekme yok, Kısayollar duruyor", async () => {
    const { ToolsHub } = await import("@/components/parity/tools-hub");
    render(<ToolsHub />);
    expect(screen.queryByRole("tablist")).toBeNull();
    expect(screen.getByLabelText("Kısayollar")).toBeTruthy();
  });

  it("açıkken iki sekme, Kısayollar yok, ok tuşlarıyla geçilir", async () => {
    const { ToolsHub, TOOLS_TABS } = await import("@/components/parity/tools-hub");
    render(<ToolsHub tabs />);
    const tabs = screen.getAllByRole("tab");
    expect(tabs.map((t) => t.textContent)).toEqual(TOOLS_TABS.map((t) => t.label));
    expect(screen.queryByLabelText("Kısayollar")).toBeNull();
    const labs = document.getElementById("tools-panel-araclar")!;
    expect(labs.hidden).toBe(true);
    fireEvent.keyDown(tabs[0], { key: "ArrowRight" });
    expect(labs.hidden).toBe(false);
    expect(tabs[1].getAttribute("aria-selected")).toBe("true");
    expect(document.activeElement).toBe(tabs[1]);
    fireEvent.click(tabs[0]);
    expect(document.getElementById("tools-panel-studyolar")!.hidden).toBe(false);
  });
});

describe("sonuç kartı", () => {
  it("bayrak kapalıyken Paylaş yok; sarmalayıcının içinde Paylaş var", async () => {
    const { StudioResults } = await import("@/components/learning/studio/studio-shared");
    const props = { tool: "quiz" as const, topic: "Türev", title: "Bitti", lead: "5/5", onAgain: () => {}, onNew: () => {} };
    const off = render(<StudioResults {...props} />);
    expect(screen.queryByRole("button", { name: "Paylaş" })).toBeNull();
    off.unmount();
    await act(async () => {
      render(
        <div data-ui="studyo studyoTek">
          <StudioResults {...props} />
        </div>,
      );
    });
    expect(screen.getByRole("button", { name: "Paylaş" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Kartı indir" })).toBeTruthy();
  });

  it("kart şerit logolu ve puan kurdele gradyanıyla çizilir", async () => {
    const { paintStudioCardV2 } = await import("@/lib/learning/studio-share-card");
    const stops: string[] = [];
    const calls: string[] = [];
    const ctx = {
      fillStyle: "",
      font: "",
      fillRect: () => undefined,
      fillText: (text: string) => calls.push(text),
      measureText: (text: string) => ({ width: text.length * 20 }),
      createLinearGradient: () => ({ addColorStop: (_: number, color: string) => stops.push(color) }),
      drawImage: (...args: unknown[]) => calls.push(`logo:${args.length}`),
    };
    paintStudioCardV2(ctx as never, { tool: "quiz", topic: "Türev", title: "5 soruda 5", scoreLabel: "%100" }, { width: 200, height: 100 } as never);
    expect(calls).toContain("logo:5");
    expect(calls).toContain("Cortex Plus");
    expect(calls).toContain("%100");
    expect(stops).toEqual(["#FFA45C", "#F0508A", "#8B5CF6", "#3B82F6", "#22D3EE"]);
  });

  it("Paylaş telefonun paylaşım sayfasını kullanan ortak yoldan", () => {
    const card = read("src/lib/learning/studio-share-card.ts");
    expect(card).toContain('await import("@/lib/share/share-image")');
    expect(card).toContain("shareCardImage(blob");
  });
});
