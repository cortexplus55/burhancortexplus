// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render } from "@testing-library/react";
import { useRef } from "react";
import {
  VIEW_TRANSITION_WAIT_MS,
  navigateWithTransition,
  notifyPathCommitted,
  tabDirection,
} from "@/lib/ui/view-transition-nav";
import { STEP_ENTER_SHIFT, stepEnterKeyframes, useStepEnter } from "@/lib/ui/use-step-enter";

/**
 * Sinematik geçişler (5 Aralık 2026, ürün sahibinin kararı: "oyunlaştırılmış + sinematik ama düzen sade"; hareket
 * beklemeye dönüşmez). Sekme geçişi tarayıcının görünüm geçişiyle (yön, süzülen sekme hapı), ders adımı ve test sorusu
 * yalnız girişte kayarak. Destek yoksa ya da "hareketi azalt" açıksa bugünkü davranış birebir.
 */

type ClickInit = Partial<{ button: number; metaKey: boolean; ctrlKey: boolean; shiftKey: boolean; altKey: boolean; defaultPrevented: boolean }>;
function click(init: ClickInit = {}) {
  const preventDefault = vi.fn();
  const event = { button: 0, metaKey: false, ctrlKey: false, shiftKey: false, altKey: false, defaultPrevented: false, preventDefault, ...init };
  return { event: event as unknown as Parameters<typeof navigateWithTransition>[0], preventDefault };
}

function stubMotion(reduce: boolean) {
  vi.stubGlobal(
    "matchMedia",
    vi.fn((query: string) => ({ matches: reduce && query.includes("reduce"), media: query, addEventListener() {}, removeEventListener() {} })),
  );
}

type Started = { update: () => Promise<void> | void; finish: () => void };
function stubViewTransitions() {
  const started: Started[] = [];
  const start = vi.fn((update: () => Promise<void> | void) => {
    let finish!: () => void;
    const finished = new Promise<void>((resolve) => (finish = resolve));
    const done = Promise.resolve().then(() => update());
    started.push({ update, finish });
    return { ready: Promise.resolve(), updateCallbackDone: done, finished };
  });
  Object.defineProperty(document, "startViewTransition", { value: start, configurable: true, writable: true });
  return { start, started };
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  delete (document as unknown as { startViewTransition?: unknown }).startViewTransition;
  delete document.documentElement.dataset.vt;
  delete document.documentElement.dataset.calm;
});

describe("sekme yönü", () => {
  it("sağdaki sekme ileri, soldaki geri; alt sayfadan sekmenin kendisine dönüş geri; sekme dışı yerinde", () => {
    // 10 Aralık 2026 (PR-4B): görünür sıra Ana Sayfa, Sınavlar, Kütüphane, Profil; "+" bölgesi (/araclar) sekme değil.
    expect(tabDirection("/ogretmen", "/deneme-sinavlari")).toBe("forward");
    expect(tabDirection("/deneme-sinavlari", "/dokumanlar")).toBe("forward");
    expect(tabDirection("/dokumanlar", "/ogretmen")).toBe("back");
    expect(tabDirection("/profil", "/deneme-sinavlari")).toBe("back");
    expect(tabDirection("/profil", "/dokumanlar")).toBe("back");
    expect(tabDirection("/deneme-sinavlari/abc", "/deneme-sinavlari")).toBe("back");
    expect(tabDirection("/dokumanlar", "/araclar")).toBe("fade");
    expect(tabDirection("/araclar", "/ogretmen")).toBe("fade");
    expect(tabDirection("/ogretmen", "/ogretmen")).toBe("fade");
  });
});

describe("görünüm geçişiyle gezinme", () => {
  beforeEach(() => stubMotion(false));

  it("telefon hareketi azaltmasa da hafif kabukta sekme bağlantısını tarayıcı geçişiyle sarmalamaz", () => {
    const { start } = stubViewTransitions();
    document.documentElement.dataset.calm = "";
    const { event, preventDefault } = click();
    navigateWithTransition(event, { href: "/deneme-sinavlari", push: vi.fn(), direction: "forward" });
    expect(start).not.toHaveBeenCalled();
    expect(preventDefault).not.toHaveBeenCalled();
    expect(document.documentElement.dataset.vt).toBeUndefined();
  });

  it("destek yoksa hiçbir şey yapmaz: bağlantı bugünkü gibi", () => {
    const push = vi.fn();
    const { event, preventDefault } = click();
    navigateWithTransition(event, { href: "/deneme-sinavlari", push, direction: "forward" });
    expect(preventDefault).not.toHaveBeenCalled();
    expect(push).not.toHaveBeenCalled();
    expect(document.documentElement.dataset.vt).toBeUndefined();
  });

  it("geçiş içinde gezinir, yeni ekran çizilince sürer; bitince işaret kalkar", async () => {
    const { start, started } = stubViewTransitions();
    const push = vi.fn();
    const { event, preventDefault } = click();
    navigateWithTransition(event, { href: "/deneme-sinavlari?x=1", push, direction: "forward" });
    expect(preventDefault).toHaveBeenCalledTimes(1);
    expect(start).toHaveBeenCalledTimes(1);
    expect(document.documentElement.dataset.vt).toBe("forward");

    let updated = false;
    const update = Promise.resolve(started[0]!.update()).then(() => (updated = true));
    await Promise.resolve();
    expect(push).toHaveBeenCalledWith("/deneme-sinavlari?x=1");
    expect(updated).toBe(false);
    // Başka bir adres beklemeyi bitirmez; hedef adres bitirir.
    notifyPathCommitted("/araclar");
    await Promise.resolve();
    expect(updated).toBe(false);
    notifyPathCommitted("/deneme-sinavlari");
    await update;
    expect(updated).toBe(true);

    started[0]!.finish();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(document.documentElement.dataset.vt).toBeUndefined();
  });

  it("yeni ekran gecikirse beklenmez (en çok VIEW_TRANSITION_WAIT_MS)", async () => {
    vi.useFakeTimers();
    const { started } = stubViewTransitions();
    const push = vi.fn();
    navigateWithTransition(click().event, { href: "/araclar", push, direction: "forward" });
    let updated = false;
    const update = Promise.resolve(started[0]!.update()).then(() => (updated = true));
    await vi.advanceTimersByTimeAsync(VIEW_TRANSITION_WAIT_MS - 10);
    expect(updated).toBe(false);
    await vi.advanceTimersByTimeAsync(20);
    await update;
    expect(updated).toBe(true);
  });

  it("değiştirici tuş, orta tık, aynı sayfa, başka site ve hareket azaltma: dokunulmaz", () => {
    const { start } = stubViewTransitions();
    const push = vi.fn();
    for (const init of [{ metaKey: true }, { ctrlKey: true }, { shiftKey: true }, { altKey: true }, { button: 1 }, { defaultPrevented: true }]) {
      const { event, preventDefault } = click(init);
      navigateWithTransition(event, { href: "/araclar", push, direction: "forward" });
      expect(preventDefault).not.toHaveBeenCalled();
    }
    const same = click();
    navigateWithTransition(same.event, { href: window.location.pathname, push, direction: "fade" });
    expect(same.preventDefault).not.toHaveBeenCalled();
    const external = click();
    navigateWithTransition(external.event, { href: "https://ornek.test/araclar", push, direction: "fade" });
    expect(external.preventDefault).not.toHaveBeenCalled();

    stubMotion(true);
    const reduced = click();
    navigateWithTransition(reduced.event, { href: "/araclar", push, direction: "forward" });
    expect(reduced.preventDefault).not.toHaveBeenCalled();
    expect(start).not.toHaveBeenCalled();
    expect(push).not.toHaveBeenCalled();
  });

  it("geçiş başlatılamazsa gezinme yine olur", () => {
    Object.defineProperty(document, "startViewTransition", {
      value: () => {
        throw new Error("InvalidStateError");
      },
      configurable: true,
      writable: true,
    });
    const push = vi.fn();
    navigateWithTransition(click().event, { href: "/profil", push, direction: "forward" });
    expect(push).toHaveBeenCalledWith("/profil");
    expect(document.documentElement.dataset.vt).toBeUndefined();
  });
});

describe("adım girişi", () => {
  function Step({ index, enabled }: { index: number; enabled: boolean }) {
    const ref = useRef<HTMLDivElement | null>(null);
    useStepEnter(() => [ref.current], index, enabled);
    return <div ref={ref}>Adım {index}</div>;
  }

  let animate: ReturnType<typeof vi.fn>;
  beforeEach(() => {
    stubMotion(false);
    animate = vi.fn(() => ({ cancel: vi.fn() }));
    (HTMLElement.prototype as unknown as { animate: unknown }).animate = animate;
  });
  afterEach(() => {
    delete (HTMLElement.prototype as unknown as { animate?: unknown }).animate;
  });

  it("ilk çizimde yok; ileri adımda sağdan, geride soldan; opaklık okunur değerden başlar", () => {
    const view = render(<Step index={0} enabled />);
    expect(animate).not.toHaveBeenCalled();
    act(() => view.rerender(<Step index={1} enabled />));
    expect(animate).toHaveBeenCalledTimes(1);
    expect(animate.mock.calls[0]![0]).toEqual(stepEnterKeyframes(1));
    expect(String((animate.mock.calls[0]![0] as Keyframe[])[0]!.transform)).toContain(`${STEP_ENTER_SHIFT}px`);
    expect(Number((animate.mock.calls[0]![0] as Keyframe[])[0]!.opacity)).toBeGreaterThan(0.3);
    act(() => view.rerender(<Step index={0} enabled />));
    expect(animate.mock.calls[1]![0]).toEqual(stepEnterKeyframes(-1));
  });

  it("hafif kabukta adım hemen görünür, standart ayara dönünce yalnız sonraki adım kayar", () => {
    const view = render(<Step index={0} enabled />);
    document.documentElement.dataset.calm = "";
    view.rerender(<Step index={1} enabled />);
    expect(view.getByText("Adım 1")).toBeTruthy();
    expect(animate).not.toHaveBeenCalled();
    delete document.documentElement.dataset.calm;
    view.rerender(<Step index={2} enabled />);
    expect(animate).toHaveBeenCalledTimes(1);
  });

  it("kapalıyken ve hareket azaltmada hareket yok", () => {
    const view = render(<Step index={0} enabled={false} />);
    act(() => view.rerender(<Step index={1} enabled={false} />));
    expect(animate).not.toHaveBeenCalled();
    stubMotion(true);
    const reduced = render(<Step index={0} enabled />);
    act(() => reduced.rerender(<Step index={1} enabled />));
    expect(animate).not.toHaveBeenCalled();
  });
});

describe("bağlantılar ve görünüm", () => {
  it("kabuğun sekmeleri ve Geri geçişle; kabuk ve iskelet yeni adresi bildirir", () => {
    const shell = readFileSync("src/components/parity/sor-shell.tsx", "utf8");
    // Üst tepsi sekmeleri ve alt çubuğun ortak parçası (10 Aralık 2026: `StudentBottomNav`).
    expect(shell.match(/navigateWithTransition\(event, \{ href: tab\.href, push: pushPath, direction: tabDirection\(pathname/g)?.length).toBe(1);
    expect(shell).toContain('onTab={(event, href) => navigateWithTransition(event, { href, push: pushPath, direction: tabDirection(pathname ?? "", href) })}');
    expect(shell).toContain('navigateWithTransition(event, { href: backHref, push: pushPath, direction: "back" })');
    expect(shell).toContain("usePathCommitted(pathname);");
    expect(readFileSync("src/components/parity/shell-skeleton.tsx", "utf8")).toContain("usePathCommitted(pathname);");
  });

  it("adım geçişi yalnız yol dersinde ve süresiz yol testinde açık", () => {
    expect(readFileSync("src/components/parity/exam-node/lesson.tsx", "utf8")).toMatch(/live=\{\{ autoplay: !startedBefore \}\}[\s\S]*stepMotion\r?\n/);
    expect(readFileSync("src/components/parity/exam-node/quiz.tsx", "utf8")).toContain("stepMotion={!isTimedExam}");
    expect(readFileSync("src/components/parity/exam-lesson-steps.tsx", "utf8")).toContain("stepMotion = false,");
    expect(readFileSync("src/components/parity/exam-quiz-play.tsx", "utf8")).toContain("stepMotion = false,");
  });

  it("adlar yalnız geçiş sürerken; eski ekran opak ve yerinde, parlama yok; hareket azaltmada animasyon yok", () => {
    const css = readFileSync("src/styles/view-transitions.css", "utf8");
    const named = css
      .split("}")
      .filter((chunk) => chunk.includes("view-transition-name:"))
      .map((chunk) => chunk.split("{")[0]!.trim().split("\n").pop()!.trim());
    expect(named.length).toBe(4);
    for (const selector of named) expect(selector.startsWith("html[data-vt]")).toBe(true);
    expect(css).toMatch(/::view-transition-old\(root\) \{\s*animation: none;\s*mix-blend-mode: normal;/);
    expect(css).toMatch(/::view-transition-new\(root\) \{\s*mix-blend-mode: normal;/);
    expect(css).toMatch(/prefers-reduced-motion: reduce\)[\s\S]*animation: none !important/);
  });
});
