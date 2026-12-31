// @vitest-environment jsdom
import { useLayoutEffect } from "react";
import { ExamQuizPlay } from "@/components/parity/exam-quiz-play";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ExamIntroQuiz } from "@/components/parity/exam-intro-quiz";
import { readIntroProgress } from "@/lib/learning/intro-progress";
import { bank } from "../../src/app/e2e/mobil-hazirlik/bank";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));
vi.mock("@/components/paywall/credit-gate", () => ({ CreditGate: () => null }));
vi.mock("@/lib/feedback/feedback", () => ({ feedback: vi.fn() }));

const questions = [bank[1], bank[2], bank[0]].map(q => ({ ...q, multi: false, correct: [q.options[q.answer]] }));
const start = { attemptId: "a", questions };
const quiz = <ExamIntroQuiz prepId="p" topicLabel="Üçgenler" />;
const key = "cp:intro:p:a";
const tap = (name: string, y = 320) => fireEvent.click(screen.getByRole("button", { name }), { detail: 1, clientX: 215, clientY: y });
const pick = (i: number) => fireEvent.click(document.querySelectorAll("button[data-cx-option]")[i]!);

afterEach(() => {
  cleanup();
  sessionStorage.clear();
  vi.unstubAllGlobals();
});

it("61 · aynı konumdaki ikinci dokunuş testi ertelemez, farklı konuma açık dokunuş erteler", async () => {
  const api = vi.fn().mockResolvedValueOnce(Response.json(start)).mockResolvedValueOnce(Response.json({ nextHref: "/yol" }));
  vi.stubGlobal("fetch", api);
  render(quiz);
  await screen.findByText("Soru 1 / 3");
  pick(0);
  tap("Kontrol et");
  tap("Devam et", 814);
  tap("Sonra yaparım, derse geç", 814);
  expect(screen.getByText("Soru 2 / 3")).toBeTruthy();
  expect(document.querySelector('[data-cx-option="right"]')).toBeNull();
  expect(api).toHaveBeenCalledTimes(1);
  tap("Sonra yaparım, derse geç", 720);
  expect(JSON.parse(api.mock.calls[1][1].body).action).toBe("skip");
});

it("61 · ikinci soru yenilemede korunur, eksik sonuç sıfıra dönüşmez, yeniden teslim aynı cevaplarla yapılır", async () => {
  const api = vi.fn().mockResolvedValueOnce(Response.json(start)).mockResolvedValueOnce(Response.json(start))
    .mockResolvedValueOnce(Response.json({ ok: true, done: true }))
    .mockResolvedValueOnce(Response.json({ ok: true, done: true, score: 2, total: 3 }));
  vi.stubGlobal("fetch", api);
  const first = render(quiz);
  await screen.findByText("Soru 1 / 3");
  pick(0);
  tap("Kontrol et");
  tap("Devam et");
  pick(1);
  expect(JSON.parse(sessionStorage.getItem(key)!)).toEqual({ cursor: 1, picks: [[0], [1]] });
  first.unmount();
  render(quiz);
  await screen.findByText("Soru 2 / 3");
  expect(document.querySelector('[data-cx-option="selected"]')?.textContent).toContain("20");
  tap("Kontrol et");
  tap("Devam et");
  pick(1);
  tap("Kontrol et");
  tap("Testi bitir");
  await screen.findByText("Sonuç doğrulanamadı. Tekrar dene.");
  expect(screen.queryByText("0/3")).toBeNull();
  tap("Tekrar dene", 500);
  await screen.findByText("2/3");
  expect(sessionStorage.getItem(key)).toBeNull();
  expect(api.mock.calls[2][1].body).toBe(api.mock.calls[3][1].body);
  expect(JSON.parse(api.mock.calls[3][1].body)).toMatchObject({ attemptId: "a", answers: { 0: "55°", 1: "20", 2: "10" } });
});

it("61 · farklı deneme ya da hazırlık taslağı, geçersiz sıra ve boş önceki cevap kabul edilmez", () => {
  sessionStorage.setItem(key, JSON.stringify({ cursor: 1, picks: [[0], [1]] }));
  expect(readIntroProgress("cp:intro:p:b", questions)).toBeUndefined();
  expect(readIntroProgress("cp:intro:q:a", questions)).toBeUndefined();
  for (const picks of [[[], [1]], [[0], [14]], [[0], [0, 1]], [[0]]]) {
    sessionStorage.setItem(key, JSON.stringify({ cursor: 1, picks }));
    expect(readIntroProgress(key, questions)).toBeUndefined();
  }
});

it("61 · sonuçtaki Devam et bağlantısı Testi bitir ile aynı konumda da çalışır", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(Response.json({ ...start, questions: [questions[0]] }))
    .mockResolvedValueOnce(Response.json({ score: 0, total: 1 })));
  render(quiz);
  await screen.findByText("Soru 1 / 1");
  pick(0);
  tap("Kontrol et");
  tap("Testi bitir", 548);
  const link = await screen.findByRole("link", { name: "Devam et" });
  const reached = vi.fn((e: Event) => e.preventDefault());
  link.addEventListener("click", reached);
  fireEvent.click(link, { detail: 1, clientX: 215, clientY: 544 });
  expect(reached).toHaveBeenCalledOnce();
});

it("61 · bağlantı kesildiğinde aynı düğme yeniden gönderir, beklerken ikinci kez göndermez", async () => {
  let confirm!: (response: Response) => void;
  const pending = new Promise<Response>(resolve => { confirm = resolve; });
  const api = vi.fn().mockResolvedValueOnce(Response.json(start))
    .mockRejectedValueOnce(new TypeError("Failed to fetch"))
    .mockReturnValueOnce(pending);
  vi.stubGlobal("fetch", api);
  sessionStorage.setItem(key, JSON.stringify({ cursor: 2, picks: [[0], [1], [1]] }));
  render(quiz);
  await screen.findByText("Soru 3 / 3");
  tap("Kontrol et");
  const finish = screen.getByRole("button", { name: "Testi bitir" });
  fireEvent.click(finish);
  const alert = await screen.findByRole("alert");
  expect(alert.textContent).toBe("Bağlantı kesildi. Kayıt doğrulanamadı.");
  expect(screen.getByRole("button", { name: "Tekrar dene" })).toBe(finish);
  expect(finish.getAttribute("aria-describedby")).toBe(alert.id);
  expect(document.activeElement).toBe(finish);
  expect(finish.hasAttribute("aria-busy")).toBe(false);
  expect(screen.queryByText("Kaydediliyor…")).toBeNull();
  expect(sessionStorage.getItem(key)).not.toBeNull();

  tap("Tekrar dene");
  expect(screen.queryByRole("alert")).toBeNull();
  expect(screen.getByRole("button", { name: "Kaydediliyor…", busy: true }).hasAttribute("disabled")).toBe(true);
  fireEvent.click(finish);
  expect(api).toHaveBeenCalledTimes(3);
  expect(api.mock.calls[2][1].body).toBe(api.mock.calls[1][1].body);
  confirm(Response.json({ score: 2, total: 3 }));
  await screen.findByText("2/3");
  expect(screen.queryByRole("alert")).toBeNull();
  expect(sessionStorage.getItem(key)).toBeNull();
});

it("61 · geri yüklenen seçimi ilk anda kontrol etmek açıklamayı geri kapatmaz", () => {
  const reveal = vi.fn();
  const finish = vi.fn();
  function Resume() {
    // İlk dokunuşu düğme hazır olduktan hemen sonra, pasif etkilerden önce gönder.
    useLayoutEffect(() => {
      screen.getByRole("button", { name: "Kontrol et" }).click();
    }, []);
    return <ExamQuizPlay questions={questions} index={2} value={questions[2].options[1]}
      onChange={vi.fn()} onContinue={finish} onReveal={reveal} continueLabel="Bitir" />;
  }
  render(<Resume />);
  expect(reveal).toHaveBeenCalledOnce();
  expect(finish).not.toHaveBeenCalled();
  expect(screen.getByRole("button", { name: "Testi bitir" })).toBeTruthy();
});

it("61 · şık ve açıklama açılırken eylem düğmesinin altında kaydırma sürmez", async () => {
  const api = vi.fn().mockResolvedValueOnce(Response.json(start));
  vi.stubGlobal("fetch", api);
  const scrolls: { card: boolean; options?: ScrollIntoViewOptions }[] = [];
  const original = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "scrollIntoView");
  Object.defineProperty(HTMLElement.prototype, "scrollIntoView", {
    configurable: true,
    value(this: HTMLElement, options?: ScrollIntoViewOptions) {
      scrolls.push({ card: this.matches(".cp-quiz-feedback"), options });
    },
  });
  try {
    render(quiz);
    await screen.findByText("Soru 1 / 3");
    pick(0);
    tap("Kontrol et");
    expect(scrolls).toEqual([
      { card: false, options: { block: "nearest", behavior: "instant" } },
      { card: true, options: { block: "nearest", behavior: "instant" } },
    ]);
    tap("Devam et");
    expect(screen.getByText("Soru 2 / 3")).toBeTruthy();
    expect(JSON.parse(sessionStorage.getItem(key)!)).toEqual({ cursor: 1, picks: [[0], []] });
    expect(api).toHaveBeenCalledOnce();
  } finally {
    if (original) Object.defineProperty(HTMLElement.prototype, "scrollIntoView", original);
    else Reflect.deleteProperty(HTMLElement.prototype, "scrollIntoView");
  }
});
