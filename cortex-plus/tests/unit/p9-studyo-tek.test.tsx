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

  it("ikincil düğmeler sarmalayıcı değişkeniyle hap, yoksa bugünkü köşe", () => {
    const variants = read("src/components/ui/button-variants.ts");
    for (const name of ["secondary", "ghost", "outline"]) {
      const line = variants.slice(variants.indexOf(`${name}:`), variants.indexOf("\n", variants.indexOf(`${name}:`) + name.length + 4) + 200);
      expect(line, name).toContain("rounded-[var(--btn-soft-r,var(--r-md))]");
    }
    expect(read("src/styles/ui-v2-studyo-tek.css")).toMatch(/\[data-ui~="studyoTek"\] \{\s*--btn-soft-r: 9999px;/);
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
