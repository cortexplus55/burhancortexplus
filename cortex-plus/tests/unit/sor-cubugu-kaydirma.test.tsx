// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import path from "node:path";
import { useRef } from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AskBar, ASK_BAR_STATE_ATTR } from "@/components/mobile/ask-bar";
import { ASK_BAR_COLLAPSED_LABEL, ASK_BAR_VOICE_LABEL } from "@/lib/mobile/home";
import { triggerHaptic } from "@/lib/platform/native";
import { HOME_START_EVENT } from "@/lib/ui/home-events";
import {
  SCROLL_COLLAPSE_HYSTERESIS,
  SCROLL_COLLAPSE_INITIAL,
  SCROLL_COLLAPSE_TOP,
  clampScroll,
  holdScrollCollapse,
  stepScrollCollapse,
  type ScrollCollapseState,
} from "@/lib/ui/scroll-collapse";

/*
  Mobil "Sor" çubuğu kaydırmaya duyarlı (11 Aralık 2026): aşağı kaydırınca 54 px'lik yuvarlağa iner, yukarı kaydırma,
  sayfanın başı ya da yuvarlağa dokunma açar. Saf karar (80 px tabanı, 12 px histerezis, lastik bant), kanca ve
  paylaşılan parça (pencere ya da iç kap, odak ve klavye donması, titreşim yalnız dokunuşta), stil kuralları.
*/

const nav = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: nav.push }), usePathname: () => "/ogretmen" }));
vi.mock("@/lib/platform/native", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/platform/native")>()),
  triggerHaptic: vi.fn(async () => undefined),
}));

const root = path.resolve(__dirname, "../..");
const read = (file: string) => readFileSync(path.join(root, file), "utf8");

/** Bir dizi konumu sırayla uygular; her adımdaki durumu döndürür. */
function run(positions: number[], max = 2000, start: ScrollCollapseState = SCROLL_COLLAPSE_INITIAL) {
  let state = start;
  return positions.map((y) => (state = stepScrollCollapse(state, y, max)).collapsed);
}

describe("küçülme kararı (saf)", () => {
  it("sabitler: 80 px tabanı, 12 px histerezis", () => {
    expect(SCROLL_COLLAPSE_TOP).toBe(80);
    expect(SCROLL_COLLAPSE_HYSTERESIS).toBe(12);
  });

  it("80 px'ten az kaydırılmış sayfada hep açık", () => {
    expect(run([10, 40, 79, 60, 79])).toEqual([false, false, false, false, false]);
    // Kapalıyken başa dönmek açar.
    expect(run([200, 79])).toEqual([true, false]);
  });

  it("açıkken en yüksek noktadan 12 px aşağı inince küçülür; 11 px yetmez", () => {
    let state = stepScrollCollapse(SCROLL_COLLAPSE_INITIAL, 300, 2000);
    expect(state.collapsed).toBe(true);
    state = stepScrollCollapse(state, 250, 2000); // 50 px yukarı: açılır
    expect(state.collapsed).toBe(false);
    expect(stepScrollCollapse(state, 261, 2000).collapsed).toBe(false);
    expect(stepScrollCollapse(state, 262, 2000).collapsed).toBe(true);
  });

  it("yön değişimi 12 px'ten kısaysa titremez", () => {
    expect(run([300, 295, 300, 290, 296, 289])).toEqual([true, true, true, true, true, true]);
    expect(run([300, 288])).toEqual([true, false]);
    expect(run([300, 250, 255, 248, 259])).toEqual([true, false, false, false, false]);
  });

  it("lastik bant: başta eksi, sonda en büyüğün üstü ters yönde tetiklemez", () => {
    expect(clampScroll(-40, 1000)).toBe(0);
    expect(clampScroll(1060, 1000)).toBe(1000);
    expect(clampScroll(Number.NaN, 1000)).toBe(0);
    // Sonda esneme (1060 → 1000) "yukarı kaydırma" sayılmaz.
    expect(run([400, 800, 1000, 1060, 1030, 1000], 1000)).toEqual([true, true, true, true, true, true]);
    // Başta esneme (−40) açık tutar, kapatmaz.
    expect(run([-40, -10, 0], 1000)).toEqual([false, false, false]);
  });

  it("momentum: hızla aşağı kayan ve sonda geri seken parmak açmaz", () => {
    expect(run([20, 140, 420, 760, 980, 1000, 1000, 1004, 1000], 1000).every((collapsed, index) => index === 0 || collapsed)).toBe(true);
  });

  it("80 px'ten az kayabilen sayfa hiç küçülmez", () => {
    expect(run([39, 39, 39], 39)).toEqual([false, false, false]);
  });

  it("donma durumu değiştirmez, yalnız çapayı taşır (eski fark sonradan küçültmez)", () => {
    const held = holdScrollCollapse(SCROLL_COLLAPSE_INITIAL, 600, 2000);
    expect(held).toEqual({ collapsed: false, anchor: 600 });
    expect(stepScrollCollapse(held, 605, 2000).collapsed).toBe(false);
    expect(holdScrollCollapse({ collapsed: true, anchor: 900 }, 100, 2000)).toEqual({ collapsed: true, anchor: 100 });
  });
});

function setWindowScroll(y: number, height = 3000) {
  Object.defineProperty(window, "scrollY", { value: y, configurable: true, writable: true });
  Object.defineProperty(window, "innerHeight", { value: 800, configurable: true, writable: true });
  for (const element of [document.documentElement, document.scrollingElement].filter(Boolean) as Element[]) {
    Object.defineProperty(element, "scrollHeight", { value: height, configurable: true });
  }
}

/** Tarayıcıdaki gibi kare sırası: kaydırma olayı kareyi ister, kare ayrı akar. */
const frames: FrameRequestCallback[] = [];
function flushFrames() {
  act(() => {
    while (frames.length) frames.shift()!(0);
  });
}

function scrollWindow(y: number) {
  setWindowScroll(y);
  act(() => {
    window.dispatchEvent(new Event("scroll"));
  });
  flushFrames();
}

function scrollElement(element: HTMLElement, y: number) {
  element.scrollTop = y;
  act(() => {
    element.dispatchEvent(new Event("scroll"));
  });
  flushFrames();
}

const has = (element: Element, name: string) => element.hasAttribute(name);

const bar = () => document.querySelector<HTMLElement>("[data-ask-bar]")!;
const main = () => bar().querySelector<HTMLButtonElement>(".cxm-askbar-main")!;
const mic = () => screen.getByRole("button", { name: ASK_BAR_VOICE_LABEL, hidden: true });

describe("paylaşılan soru çubuğu", () => {
  beforeEach(() => {
    frames.length = 0;
    vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => frames.push(callback));
    vi.stubGlobal("cancelAnimationFrame", () => undefined);
    setWindowScroll(0);
    vi.mocked(triggerHaptic).mockClear();
    nav.push.mockClear();
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    document.documentElement.classList.remove("cx-keyboard-open");
  });

  it("aşağı kaydırınca yuvarlağa iner: tek düğme 'Öğretmenine sor', mikrofon erişilemez; yukarı kaydırınca açılır", () => {
    render(<AskBar characterName="Bilge" />);
    expect(has(bar(), "data-collapsed")).toBe(false);
    expect(document.documentElement.getAttribute(ASK_BAR_STATE_ATTR)).toBe("open");
    expect(has(main(), "aria-label")).toBe(false);
    expect(main().textContent).toBe("Bilge'ye sor ya da konuş");

    scrollWindow(240);
    expect(has(bar(), "data-collapsed")).toBe(true);
    expect(document.documentElement.getAttribute(ASK_BAR_STATE_ATTR)).toBe("collapsed");
    expect(screen.getByRole("button", { name: ASK_BAR_COLLAPSED_LABEL })).toBe(main());
    expect(has(mic(), "inert")).toBe(true);

    scrollWindow(232); // 8 px: titreme
    expect(has(bar(), "data-collapsed")).toBe(true);
    scrollWindow(220); // 20 px yukarı
    expect(has(bar(), "data-collapsed")).toBe(false);
    expect(has(mic(), "inert")).toBe(false);

    scrollWindow(400);
    expect(has(bar(), "data-collapsed")).toBe(true);
    scrollWindow(30); // sayfanın başı
    expect(has(bar(), "data-collapsed")).toBe(false);
  });

  it("küçülürken titreşim yok; yuvarlağa dokunmak hafif titreşimle açar ve yazılı sohbeti açar", () => {
    const heard = vi.fn((event: Event) => event.preventDefault());
    window.addEventListener(HOME_START_EVENT, heard);
    render(<AskBar characterName="Aras" />);
    scrollWindow(300);
    expect(triggerHaptic).not.toHaveBeenCalled();

    fireEvent.click(main());
    expect(triggerHaptic).toHaveBeenCalledTimes(1);
    expect(triggerHaptic).toHaveBeenCalledWith("light");
    expect(heard).toHaveBeenCalledTimes(1);
    expect(nav.push).not.toHaveBeenCalled();
    expect(has(bar(), "data-collapsed")).toBe(false);

    // Açık çubuğa dokunmak titreşim vermez; dinleyen yoksa ana ekrana gidilir.
    window.removeEventListener(HOME_START_EVENT, heard);
    fireEvent.click(main());
    expect(triggerHaptic).toHaveBeenCalledTimes(1);
    expect(nav.push).toHaveBeenCalledWith("/ogretmen?basla=1");
  });

  it("klavye ya da ekran okuyucu odağı çubuktayken küçülmez; parmakla gelen odak küçülmeyi engellemez", () => {
    render(<AskBar characterName="Bilge" />);
    act(() => main().focus()); // klavye / TalkBack: önce dokunma yok
    scrollWindow(500);
    expect(has(bar(), "data-collapsed")).toBe(false);
    // Odak ayrılınca yeni bir 12 px yol gerekir (eski fark hemen küçültmez).
    act(() => main().blur());
    scrollWindow(505);
    expect(has(bar(), "data-collapsed")).toBe(false);
    scrollWindow(520);
    expect(has(bar(), "data-collapsed")).toBe(true);

    scrollWindow(100);
    expect(has(bar(), "data-collapsed")).toBe(false);
    fireEvent.pointerDown(main());
    act(() => main().focus());
    scrollWindow(400);
    expect(has(bar(), "data-collapsed")).toBe(true);
  });

  it("klavye açıkken çubuk hareket etmez", () => {
    render(<AskBar characterName="Bilge" />);
    document.documentElement.classList.add("cx-keyboard-open");
    scrollWindow(600);
    expect(has(bar(), "data-collapsed")).toBe(false);
    document.documentElement.classList.remove("cx-keyboard-open");
    scrollWindow(700);
    expect(has(bar(), "data-collapsed")).toBe(true);
    document.documentElement.classList.add("cx-keyboard-open");
    scrollWindow(100);
    expect(has(bar(), "data-collapsed")).toBe(true);
  });

  it("geniş ekranda (alt çubuk yok) hiç küçülmez", () => {
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: false,
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }));
    render(<AskBar characterName="Bilge" />);
    scrollWindow(900);
    expect(has(bar(), "data-collapsed")).toBe(false);
  });

  it("kayan kap pencere değilse ref ile o kabı dinler", () => {
    function InnerList() {
      const list = useRef<HTMLDivElement | null>(null);
      return (
        <>
          <div ref={list} data-testid="liste" />
          <AskBar characterName="Duru" scrollTarget={list} />
        </>
      );
    }
    render(<InnerList />);
    const list = screen.getByTestId("liste");
    Object.defineProperty(list, "scrollHeight", { value: 2400, configurable: true });
    Object.defineProperty(list, "clientHeight", { value: 600, configurable: true });
    scrollWindow(900); // pencere kaysa da değişmez
    expect(has(bar(), "data-collapsed")).toBe(false);
    scrollElement(list, 300);
    expect(has(bar(), "data-collapsed")).toBe(true);
    scrollElement(list, 250);
    expect(has(bar(), "data-collapsed")).toBe(false);
  });

  it("çubuk kalkınca kökteki durum özniteliği de kalkar (alt çubuk eski hâline döner)", () => {
    const view = render(<AskBar characterName="Bilge" />);
    scrollWindow(300);
    expect(document.documentElement.getAttribute(ASK_BAR_STATE_ATTR)).toBe("collapsed");
    view.unmount();
    expect(document.documentElement.hasAttribute(ASK_BAR_STATE_ATTR)).toBe(false);
  });
});

describe("paylaşılan parça ve stil kuralları", () => {
  const css = read("src/styles/mobile.css");
  const section = css.slice(css.indexOf("/* Soru çubuğu:"), css.indexOf("/* Yeni öğrencinin ilk ekranı. */"));

  it("ana ekran soru çubuğunu paylaşılan parçadan alır; kendi kopyası yok", () => {
    const home = read("src/components/mobile/mobile-home.tsx");
    expect(home).toContain('import { AskBar } from "@/components/mobile/ask-bar"');
    expect(home).not.toMatch(/function AskBar/);
    expect(read("src/components/mobile/ask-bar.tsx")).toContain("useScrollCollapse(");
  });

  it("yuvarlak 54 px, alt çubuğun soluna ve ortasına iner; alt çubuk 54 + 10 px yer açar", () => {
    expect(section).toMatch(/--cxm-ask-size:\s*54px/);
    expect(section).toMatch(/--cxm-ask-drop:\s*70px/);
    expect(section).toMatch(/\.cxm-askbar\[data-collapsed\]\s*\{[^}]*width:\s*var\(--cxm-ask-size\)[^}]*transform:\s*translate3d\(0,\s*var\(--cxm-ask-drop\),\s*0\)/);
    expect(section).toMatch(/html\[data-askbar-state="collapsed"\] \.cp-sor-root \.cp-sor-bottomnav\s*\{[^}]*padding-left:\s*calc\(var\(--cxm-ask-size\) \+ 10px\)/);
  });

  it("tek morph: 280 ms yaylı; yalnız genişlik, dolgu, transform ve opaklık geçer; bulanıklık yok", () => {
    expect(section).toMatch(/--cxm-ask-morph:\s*280ms/);
    expect(section).toMatch(/--cxm-ask-ease:\s*var\(--cx-ease-spring/);
    const transitioned = [...section.matchAll(/transition:\s*([^;]+);/g)].flatMap((match) =>
      match[1].split(",").map((part) => part.trim().split(/\s+/)[0]),
    );
    expect(new Set(transitioned)).toEqual(new Set(["width", "padding-right", "transform", "opacity", "visibility", "padding-left", "none"]));
    expect(section).not.toMatch(/backdrop-filter/);
    expect(section).not.toMatch(/transition:[^;]*(?<![\w-])(left|right|bottom|top|height)\b/);
  });

  it("metin önce söner, sonra daralır; açılırken tersi", () => {
    expect(section).toMatch(/\.cxm-askbar\[data-collapsed\]\s*\{[^}]*transition-delay:\s*var\(--cxm-ask-lead\)/);
    expect(section).toMatch(/\.cxm-askbar\[data-collapsed\] :is\(\.cxm-askbar-text, \.cxm-askbar-mic\)\s*\{[^}]*opacity:\s*0[^}]*opacity var\(--cxm-ask-fade\) ease 0s/);
    expect(section).toMatch(/\.cxm-askbar-text,\s*\.cxm-askbar-mic\s*\{\s*transition:\s*opacity var\(--cxm-ask-fade\) ease var\(--cxm-ask-tail\)/);
  });

  it("hareket azaltmada morph yok", () => {
    const reduced = section.slice(section.indexOf("@media (prefers-reduced-motion: reduce)"));
    expect(reduced).toMatch(/--cxm-ask-morph:\s*0ms/);
    for (const selector of [".cxm-askbar,", ".cxm-askbar[data-collapsed],", 'html[data-askbar-state="collapsed"] .cp-sor-root .cp-sor-bottomnav']) {
      expect(reduced).toContain(selector);
    }
    expect(reduced).toMatch(/transition:\s*none/);
  });

  it("başka bir ürünün adı yok", () => {
    for (const file of ["src/components/mobile/ask-bar.tsx", "src/lib/ui/use-scroll-collapse.ts", "src/lib/ui/scroll-collapse.ts"]) {
      expect(read(file)).not.toMatch(/astra/i);
    }
    expect(section).not.toMatch(/astra/i);
  });
});
