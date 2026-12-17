import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/*
  Soru çubuğunun küçülme / açılma hareketi (17 Aralık 2026). Ölçüm (360 ve 430 px, her kare): sabit açık ve sabit küçük
  hâlde hiçbir alt sekme kapanmıyor; hareketin ortasında ~35-50 ms çubuk "Ana Sayfa" ve "Sınavlar"ın üstünden geçiyordu.
  Hareket sürerken çubuk dokunma hedefi değildir. Kare kare kanıt e2e'de (`sor-cubugu-kaydirma.spec.ts`, "hareket
  sırasında alt sekmeler"); burada sözleşme.
*/
const read = (path: string) => readFileSync(path, "utf8").replace(/\r\n/g, "\n");

describe("soru çubuğu: hareket sürerken dokunuş almaz", () => {
  it("işaret süresi CSS'teki hareket süresiyle aynı ve ilk çizimde konmaz", () => {
    const bar = read("src/components/mobile/ask-bar.tsx");
    const css = read("src/styles/mobile.css");
    expect(bar).toContain("export const ASK_BAR_MORPH_MS = 280;");
    expect(css).toContain("--cxm-ask-morph: 280ms;");
    expect(bar).toContain("if (!settledRef.current) {");
    expect(bar).toContain("bar.setAttribute(ASK_BAR_MOVING_ATTR, \"\");");
    expect(bar).toContain("window.setTimeout(() => bar.removeAttribute(ASK_BAR_MOVING_ATTR), ASK_BAR_MORPH_MS + 40)");
  });

  it("hareket sürerken çubuk ve içindekiler dokunuş almaz; görünüm kuralı değişmez", () => {
    const css = read("src/styles/mobile.css");
    expect(css).toContain(".cxm-askbar[data-moving],\n.cxm-askbar[data-moving] * {\n  pointer-events: none;\n}");
  });

  it("her-tuş taraması o an dokunulamayan öğeyi ölçmez; kalıcı dokunulamayan düğme tıklama turunda yakalanır", () => {
    const scan = read("tests/e2e/her-tus-scan.ts");
    expect(scan.match(/style\.pointerEvents === "none"/g)?.length).toBe(2);
    expect(scan).toContain("tıklanamadı");
  });
});
