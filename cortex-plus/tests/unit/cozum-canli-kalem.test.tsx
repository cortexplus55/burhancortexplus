// @vitest-environment jsdom
/**
 * Soru çözüm kartında Canlı Defter (30 Kasım 2026). Ürün sahibi: "diğer ekranda kalemle yazıyormuş hissi verdik,
 * burada direkt açılıyor; burada da aynı mantığı istiyorum".
 *
 * - Yeni çözümde ipucu satırı, adım başlıkları ve "Mantığı" kelime kelime; formül tek parça (ham TeX bölünmez); doğru
 *   cevap kartı tek kutu olarak sırayla açılır. Okunan soru ve mod anahtarı hemen görünür.
 * - "Hepsini göster" anında tam açar; yazım bitince aynı yerde "Tekrar oynat".
 * - Aynı çözüm yeniden çizilince ve hareket azaltmada yazım yok, çıktı bugünkü gibi düz metin.
 * - İpucu modunda öğrencinin açtığı adım da yazılır; "Çözüm Adımlarını Göster" düğmesi hiç gizlenmez.
 * - Kalem izleme: sohbetin kendi kayan kutusu bulunur; ders pencereyi kaydırmaya devam eder.
 * Animasyon kareleri elle ilerletilir (gerçek zaman beklenmez).
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { SolutionView, shouldWriteSolution, solutionWriteKey } from "@/components/learning/question-solver";
import { nearestScroller } from "@/components/parity/live-notebook/live-engine";
import type { SolveDone } from "@/lib/solve/solve-client";

let serial = 0;
/** Her test kendi çözümünü alır (yazılmış çözümler sayfa boyunca hatırlanır). */
function phase(overrides: Partial<SolveDone["solution"]> = {}): SolveDone {
  serial += 1;
  return {
    kind: "done",
    solution: {
      readable: true,
      subject: "Matematik",
      question: `P(x) = x² + x − 6 ise lim x→2 P(x)/(x − 2) kaçtır? (${serial})`,
      options: [
        { letter: "A", text: "3" },
        { letter: "B", text: "5" },
      ],
      kind: "mcq",
      intro: "Payı çarpanlarına ayırıp ortak çarpanı sadeleştireceğiz.",
      given: [],
      asked: "limit",
      steps: [
        { title: "Payı çarpanlarına ayıralım", math: "$x^2 + x - 6 = (x + 3)(x - 2)$", say: "Çarpımları −6, toplamları 1 olan sayılar 3 ve −2." },
        { title: "Sadeleştirelim", math: "$\\frac{(x + 3)(x - 2)}{x - 2} = x + 3$", say: "Ortak çarpan x − 2 sadeleşir." },
      ],
      answer: { letter: "B", value: "5", text: "Limit 5'tir." },
      optionsWhy: [],
      trap: "x = 2'yi doğrudan yazmak 0/0 verir.",
      tip: "",
      check: "",
      ...overrides,
    } as SolveDone["solution"],
    status: "checked",
    verifying: false,
    agreed: true,
    ms: 9000,
  };
}

function frames() {
  let queue: FrameRequestCallback[] = [];
  let id = 0;
  let now = 0;
  const raf = window.requestAnimationFrame;
  const caf = window.cancelAnimationFrame;
  window.requestAnimationFrame = (callback) => {
    queue.push(callback);
    id += 1;
    return id;
  };
  window.cancelAnimationFrame = () => {
    queue = [];
  };
  return {
    advance(ms: number) {
      act(() => {
        for (let elapsed = 0; elapsed < ms; elapsed += 16) {
          now += 16;
          const run = queue;
          queue = [];
          for (const callback of run) callback(now);
        }
      });
    },
    restore() {
      window.requestAnimationFrame = raf;
      window.cancelAnimationFrame = caf;
    },
  };
}

let clock: ReturnType<typeof frames>;
const matchMedia = window.matchMedia;

beforeEach(() => {
  window.localStorage.clear();
  clock = frames();
});

afterEach(() => {
  cleanup();
  clock.restore();
  window.matchMedia = matchMedia;
});

const scope = () => document.querySelector(".cp-solver-flow") as HTMLElement;
const units = () => [...scope().querySelectorAll(".lw")];

describe("çözüm kartı kalemle yazılır", () => {
  it("yeni çözüm: kelimeler, tek parça formül, sırayla açılan cevap kartı; okunan soru hemen görünür", () => {
    render(<SolutionView phase={phase()} initialTutorStyle="direct_solve" />);
    expect(scope().classList.contains("lw-playing")).toBe(true);
    expect(document.querySelector(".lw-pen")).toBeTruthy();
    // Okunan soru ve mod anahtarı yazım alanının dışında.
    expect(document.querySelector(".cp-solver-readback")?.closest(".cp-solver-flow")).toBeNull();
    expect(document.querySelector(".cp-solver-modes")?.closest(".cp-solver-flow")).toBeNull();
    // Başlık ve "Mantığı" kelime kelime.
    const title = document.querySelector(".cp-solver-step h3")!;
    expect(title.querySelectorAll(".lw").length).toBe(3);
    expect(title.textContent).toBe("Payı çarpanlarına ayıralım");
    expect(document.querySelector(".cp-solver-say")!.querySelectorAll(".lw").length).toBeGreaterThan(5);
    // Formül tek parça: ham "$" kelimeye bölünmez.
    const math = document.querySelectorAll(".cp-solver-math");
    expect([...math].every((node) => node.classList.contains("lw-atom"))).toBe(true);
    expect(units().some((node) => node.textContent?.trim().startsWith("$"))).toBe(false);
    // Cevap kartı tek kutu, başta kapalı.
    const answer = document.querySelector(".cp-solver-answer")!;
    expect(answer.classList.contains("lw-block")).toBe(true);
    expect(answer.classList.contains("is-in")).toBe(false);
    expect(screen.getByRole("button", { name: "Hepsini göster" })).toBeTruthy();

    clock.advance(4000);
    expect(units().every((node) => node.classList.contains("is-in"))).toBe(true);
    expect(answer.classList.contains("is-in")).toBe(true);
    expect(screen.queryByRole("button", { name: "Hepsini göster" })).toBeNull();
    expect(screen.getByRole("button", { name: "Tekrar oynat" })).toBeTruthy();
  });

  it("cevap kartı adımlardan sonra açılır (öğretmen önce yazar, sonra sonucu söyler)", () => {
    render(<SolutionView phase={phase()} initialTutorStyle="direct_solve" />);
    clock.advance(400);
    const answer = document.querySelector(".cp-solver-answer")!;
    expect(document.querySelector(".cp-solver-step h3 .lw")!.classList.contains("is-in")).toBe(true);
    expect(answer.classList.contains("is-in")).toBe(false);
  });

  it("'Hepsini göster' anında tam açar; 'Tekrar oynat' baştan yazar", () => {
    render(<SolutionView phase={phase()} initialTutorStyle="direct_solve" />);
    fireEvent.click(screen.getByRole("button", { name: "Hepsini göster" }));
    expect(scope().classList.contains("lw-playing")).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "Tekrar oynat" }));
    expect(scope().classList.contains("lw-playing")).toBe(true);
    expect(document.querySelector(".cp-solver-answer")!.classList.contains("is-in")).toBe(false);
  });

  it("aynı çözüm yeniden çizilince yazım yok, metin bugünkü gibi düz", () => {
    const done = phase();
    const first = render(<SolutionView phase={done} initialTutorStyle="direct_solve" />);
    first.unmount();
    render(<SolutionView phase={done} initialTutorStyle="direct_solve" />);
    expect(scope().classList.contains("lw-playing")).toBe(false);
    expect(document.querySelectorAll(".lw").length).toBe(0);
    expect(document.querySelector(".lw-pen")).toBeNull();
    expect(screen.queryByRole("button", { name: "Hepsini göster" })).toBeNull();
    expect(screen.getByText("Payı çarpanlarına ayıralım")).toBeTruthy();
  });

  it("hareket azaltmada yazım yok", () => {
    window.matchMedia = ((query: string) => ({ matches: query.includes("reduce"), media: query })) as unknown as typeof window.matchMedia;
    const done = phase();
    expect(shouldWriteSolution(solutionWriteKey(done.solution, false))).toBe(false);
    render(<SolutionView phase={done} initialTutorStyle="direct_solve" />);
    expect(document.querySelectorAll(".lw").length).toBe(0);
  });

  it("ipucu modu: öğrencinin açtığı adım da yazılır; düğme hiç gizlenmez", async () => {
    render(<SolutionView phase={phase()} initialTutorStyle="hints_first" />);
    const button = screen.getByRole("button", { name: "Çözüm Adımlarını Göster" });
    expect(button.hasAttribute("data-lw-skip")).toBe(true);
    expect(button.classList.contains("lw")).toBe(false);
    clock.advance(4000);
    fireEvent.click(button);
    // Gözlemci yeni adımı mikro görevde sıraya alır.
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    const fresh = document.querySelector(".cp-solver-step h3 .lw")!;
    expect(scope().classList.contains("lw-playing")).toBe(true);
    expect(fresh.classList.contains("is-in")).toBe(false);
    clock.advance(4000);
    expect(fresh.classList.contains("is-in")).toBe(true);
  });

  it("kalem sohbetin kendi kayan kutusunda izlenir; kutu taşmıyorsa pencere", () => {
    const box = document.createElement("div");
    box.style.overflowY = "auto";
    const inner = document.createElement("div");
    box.appendChild(inner);
    document.body.appendChild(box);
    Object.defineProperty(box, "scrollHeight", { value: 2000, configurable: true });
    Object.defineProperty(box, "clientHeight", { value: 600 });
    expect(nearestScroller(inner)).toBe(box);
    Object.defineProperty(box, "scrollHeight", { value: 500, configurable: true });
    expect(nearestScroller(inner)).toBeNull();
    box.remove();
  });
});

describe("kaynak sözleşmesi", () => {
  const read = (file: string) => readFileSync(path.join(process.cwd(), file), "utf8");

  it("ders pencereyi kaydırmaya devam eder; çözüm kartı en yakın kutuyu izler", () => {
    expect(read("src/components/parity/exam-lesson-steps.tsx")).not.toMatch(/follow:\s*"nearest"/);
    expect(read("src/components/learning/question-solver.tsx")).toMatch(/follow:\s*"nearest"/);
  });

  it("boş 'Mantığı' kutusu ve adım çizgisi yazım oraya gelene kadar görünmez", () => {
    const css = read("src/styles/question-solver.css");
    expect(css).toContain(".lw-playing .cp-solver-say:not(:has(.lw.is-in))");
    expect(css).toContain(".lw-playing .cp-solver-timeline li:not(:has(.lw.is-in))::after");
    expect(css).toMatch(/:root:not\(\.dark\) \.cp-solver-live \{[^}]*--lw-pen-body/);
  });
});
