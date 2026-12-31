// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { InsufficientCreditsHost } from "@/components/credits/insufficient-credits-dialog";
import { PaymentActivation, PAYMENT_STATUS_URL } from "@/components/billing/payment-activation";
import { ExamLessonSteps } from "@/components/parity/exam-lesson-steps";
import { hydrateCredits, observeCreditResponse, resetCreditStoreForTests, setCreditTotal, WALLET_URL } from "@/lib/credits/wallet-store";
import { paymentOkPath } from "@/lib/payments/purchasable";
import { forgetInterruptedLesson, interruptedLesson, watchLessonCredits } from "@/lib/learning/interrupted-lesson";
import { examPrepNodeHref } from "@/lib/learning/exam-prep-hrefs";
import type { PublicLessonV3 } from "@/lib/learning/lesson-play-v3";

vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn() }) }));
vi.mock("@/lib/ui/confetti", () => ({ celebrate: vi.fn() }));

const orderId = "cp" + "a".repeat(28);
const positionKey = "cp:lesson:v1:attempt:edition";
const path = examPrepNodeHref("prep", "node");
const status = PAYMENT_STATUS_URL + "?siparis=" + orderId;
const api = vi.fn(async (url: string) => {
  if (url === status) return Response.json({
    payment: { orderId, status: "paid", forChild: false }, purchase: { kind: "topup", credits: 200 },
  });
  if (url.startsWith(WALLET_URL)) return Response.json({ wallet: {
    periodCredits: 0, periodCreditsTotal: 0, bonusTopupCredits: 0, totalCredits: 0, unlimited: false,
  } });
  throw new Error(url);
});

beforeEach(() => {
  window.history.replaceState(null, "", path);
  vi.stubGlobal("fetch", api);
});
afterEach(() => {
  cleanup();
  resetCreditStoreForTests();
  api.mockClear();
  vi.unstubAllGlobals();
  sessionStorage.clear();
  localStorage.clear();
  window.history.replaceState(null, "", "/");
});

const prompt = "Dört eş parçadan birini boyadım. Payda kaçtır?";
const lesson: PublicLessonV3 = { format: 3, title: "Kesirler", screens: [
  { heading: "Payda", blocks: [{ type: "text", text: "Payda bütünün kaç eş parçaya bölündüğünü söyler." }] },
  { heading: "Payda", blocks: [{ type: "check", check: { type: "mcq", prompt, options: ["Dört", "Bir"] } }] },
] };

function begin(gradeCheck: React.ComponentProps<typeof ExamLessonSteps>["gradeCheck"]) {
  const props = { lesson, positionKey, gradeCheck, onFinish: vi.fn() };
  const view = render(<><ExamLessonSteps {...props} /><InsufficientCreditsHost /></>);
  fireEvent.click(screen.getByRole("button", { name: /Devam et/ }));
  fireEvent.click(screen.getByRole("button", { name: /Dört/ }));
  return { props, unmount: view.unmount };
}

it("K067 · 402 sonrasında ödeme dönüşü aynı soruda kalır, seçim kendiliğinden gönderilmez", async () => {
  const grade = vi.fn().mockImplementationOnce(async () => {
    observeCreditResponse("/api/learning/exam-prep/node", "POST",
      Response.json({ code: "INSUFFICIENT_CREDITS", required: 1, available: 0 }, { status: 402 }));
    throw new Error("insufficient_credits");
  }).mockResolvedValueOnce({ correct: true });
  const { props, unmount } = begin(grade);
  const dialog = await screen.findByRole("dialog", { name: "Yetersiz Kredi" });
  fireEvent.click(within(dialog).getByText("Kredi al"));
  const link = within(dialog).getByRole("link", { name: /200 Ek Kredi Al/ }) as HTMLAnchorElement;
  const returnTo = new URL(link.href).searchParams.get("returnTo");
  expect(returnTo).toBe(path);
  expect(JSON.parse(sessionStorage.getItem(positionKey)!)).toMatchObject({
    index: 1, picked: 0, gradeResult: null, lessonAnswers: {}, missed: [],
  });
  unmount();
  sessionStorage.clear(); // Uygulama kapatıldı, sekme taslağı artık yok.
  resetCreditStoreForTests();
  const ok = paymentOkPath({ kind: "topup", forChild: false, returnTo });
  const back = new URL(ok, location.origin).searchParams.get("donus");
  history.replaceState(null, "", ok);
  const payment = render(<PaymentActivation signedIn orderId={orderId} homeHref={back!} />);
  const resume = await screen.findByRole("link", { name: "Derse devam et" });
  expect(resume.getAttribute("href")).toBe(path);
  payment.unmount();

  history.replaceState(null, "", path);
  render(<ExamLessonSteps {...props} />);
  expect(screen.getByText(prompt)).toBeTruthy();
  expect(screen.getByRole("button", { name: /Dört/, pressed: true })).toBeTruthy();
  expect(screen.queryByText(/Harika|Yanlış/)).toBeNull();
  expect(props.onFinish).not.toHaveBeenCalled();
  expect(grade).toHaveBeenCalledTimes(1);
  expect(api.mock.calls.every(([url]) => url === status || url.startsWith(WALLET_URL))).toBe(true);
  fireEvent.click(screen.getByRole("button", { name: /Dört/ }));
  await screen.findByText(/Harika/);
  expect(grade).toHaveBeenCalledTimes(2);
});

it("8.2 · son yanıt giderken sayfa kapanırsa geç değerlendirme yeni ekrana veya başka derse taşınmaz", async () => {
  let resolve!: (result: { correct: boolean }) => void;
  const grade = vi.fn(() => new Promise<{ correct: boolean }>(done => { resolve = done; }));
  const { props, unmount } = begin(grade);
  unmount();
  const other = render(<ExamLessonSteps {...props} positionKey={positionKey + "-new"} />);
  expect(screen.queryByText(prompt)).toBeNull();
  other.unmount();
  render(<ExamLessonSteps {...props} />);
  await act(async () => resolve({ correct: false }));
  expect(screen.getByRole("button", { name: /Dört/, pressed: true })).toBeTruthy();
  expect(screen.queryByText(/Yanlış/)).toBeNull();
  expect(grade).toHaveBeenCalledTimes(1);
  expect(JSON.parse(sessionStorage.getItem(positionKey)!)).toMatchObject({ lessonAnswers: {}, missed: [] });
});

it("K067 · son cevap daha önce ölçüldüyse bakiyenin bitmesi yeni notlandırma başlatmaz", async () => {
  const grade = vi.fn().mockResolvedValue({ correct: true });
  const { props, unmount } = begin(grade);
  await screen.findByText(/Harika/);
  observeCreditResponse("/api/learning/exam-prep/reexplain", "POST",
    Response.json({ code: "INSUFFICIENT_CREDITS", required: 2, available: 0 }, { status: 402 }));
  await screen.findByRole("dialog");
  unmount();
  sessionStorage.clear();
  resetCreditStoreForTests();
  render(<ExamLessonSteps {...props} />);
  expect(screen.getByText(/Harika/)).toBeTruthy();
  expect(screen.getByRole("button", { name: /Dört/ }).getAttribute("data-cx-option")).toBe("right");
  expect(grade).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole("button", { name: /Devam et/ }));
  expect(props.onFinish).toHaveBeenCalledWith([], { 1: { pick: 0 } }, {});
});

it("8.2 · son kredide konum kaydolur, içeriğin kendisi saklanmaz ve başka sürüme taşınmaz", () => {
  hydrateCredits({ totalCredits: 1, periodCredits: 0, periodCreditsTotal: 0, bonusTopupCredits: 1,
    periodExpiresAt: null, unlimited: false });
  const stop = watchLessonCredits(positionKey, {
    index: 3, preface: false, readingOpener: false, picked: 1, written: "Kişisel not",
    lessonAnswers: { 2: { pick: 1 } }, retryAnswers: {}, missed: [2],
    gradeResult: { correct: false, answerIndex: 3, explanation: "Yanıt anahtarı" },
    revisit: { 2: { prompt: "Belgeden alınan soru" } },
  });
  expect(interruptedLesson(positionKey)).toBeNull();
  setCreditTotal(0);
  stop();
  const raw = localStorage.getItem("cp:lesson:interrupted:v1")!;
  expect(raw).not.toMatch(/Kişisel not|Yanıt anahtarı|Belgeden alınan soru|answerIndex|written/);
  const other = positionKey + "-other";
  expect(interruptedLesson(other)).toBeNull();
  forgetInterruptedLesson(other);
  expect(interruptedLesson(positionKey)).toMatchObject({
    index: 3, picked: 1, gradeResult: { correct: false }, missed: [2], lessonAnswers: { 2: { pick: 1 } },
  });
  forgetInterruptedLesson(positionKey);
  expect(interruptedLesson(positionKey)).toBeNull();
  const data = JSON.parse(raw);
  for (const savedAt of [Date.now() - 86_400_000, Date.now() + 60_000]) {
    localStorage.setItem("cp:lesson:interrupted:v1", JSON.stringify({ ...data, savedAt }));
    expect(interruptedLesson(positionKey)).toBeNull();
    expect(localStorage.getItem("cp:lesson:interrupted:v1")).toBeNull();
  }
});
