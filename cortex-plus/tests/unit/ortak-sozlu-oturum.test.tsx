// @vitest-environment jsdom
/**
 * Ortak Sözlü Sınav oturumu (1 Aralık 2026, ürün sahibi): "Bağımsız Stüdyo (/studio/sozlu) ve hazırlık içi 'AI ile
 * Sözlü Deneme' farklı bileşen/akış kullandığı için okuma süresi iyileştirmesi hazırlık içi sözlüye yansımıyor."
 * İki yüzey aynı oturum kancasını ve aynı okuma payı bileşenini kullanır: soru açılınca 5 sn "Soruyu oku", süre o
 * arada işlemez; "Cevaba başla", mikrofon ya da yazmak süreyi hemen başlatır. Ders bağımsız: sorular örnek metindir.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, renderHook, screen } from "@testing-library/react";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/studio",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock("@/lib/student/student-shell-context", () => ({
  useStudentShellAccount: () => ({ isPremium: true }),
  useIsFounder: () => false,
}));
const recognizerStart = vi.hoisted(() => vi.fn());
vi.mock("@/lib/learning/studio-speech", () => ({
  speakTurkish: vi.fn(),
  stopSpeech: vi.fn(),
  createRecognizer: () => ({ start: recognizerStart, stop: vi.fn(), onresult: null, onerror: null, onend: null }),
  pickVoiceFor: () => null,
  pickTurkishVoice: () => null,
}));
const startRecording = vi.hoisted(() => vi.fn(async () => null));
vi.mock("@/lib/learning/voice-recorder", () => ({
  isRecordingSupported: () => true,
  startRecording: (...args: unknown[]) => startRecording(...(args as [])),
  transcribe: vi.fn(async () => ""),
}));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn(), message: vi.fn() } }));
vi.mock("@/components/paywall/credit-gate", () => ({ CreditGate: () => null }));

const postStudio = vi.hoisted(() => vi.fn());
vi.mock("@/components/learning/studio/studio-shared", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/components/learning/studio/studio-shared")>();
  return { ...actual, postStudio: (...args: unknown[]) => postStudio(...args) };
});

import { OralStudio } from "@/components/learning/studio/oral-studio";
import { OralAnswerDesk } from "@/components/parity/oral-answer-desk";
import { useOralQuestionSession } from "@/components/learning/oral/oral-question-session";
import { ORAL_PREP_SECONDS, oralReadPauseNote } from "@/lib/learning/oral-studio-turn";

const read = (path: string) => readFileSync(join(process.cwd(), path), "utf8");

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  postStudio.mockReset();
  recognizerStart.mockReset();
  startRecording.mockClear();
});

function tick(ms: number) {
  act(() => {
    vi.advanceTimersByTime(ms);
  });
}

const PROMPTS = ["Birinci soru metni nedir?", "İkinci soru metni nedir?"];

function Desk({ index = 0, value = "", minutes = 3 }: { index?: number; value?: string; minutes?: number }) {
  return (
    <OralAnswerDesk
      index={index}
      total={PROMPTS.length}
      prompt={PROMPTS[index]!}
      probeKind="detail"
      persona="helpful"
      minutes={minutes}
      value={value}
      onChange={() => undefined}
      onAdvance={() => undefined}
      onFinish={() => undefined}
    />
  );
}

const sessionClock = () => screen.getByTestId("oral-session-timer").textContent ?? "";

describe("hazırlık içi sözlü deneme: stüdyoyla aynı okuma payı", () => {
  it("soru açılınca 5 sn okuma payı; sınav süresi bu arada işlemez, pay bitince işler", () => {
    vi.useFakeTimers();
    render(<Desk />);
    expect(screen.getByText(PROMPTS[0]!)).toBeTruthy();
    expect(screen.getByTestId("oral-prep")).toBeTruthy();
    expect(screen.getByText(`Soruyu oku · ${ORAL_PREP_SECONDS}`)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Cevaba başla" })).toBeTruthy();
    expect(sessionClock()).toBe("03:00");

    tick(3000);
    expect(screen.getByText("Soruyu oku · 2")).toBeTruthy();
    expect(sessionClock()).toBe("03:00");

    tick(2000);
    expect(screen.queryByTestId("oral-prep")).toBeNull();
    expect(sessionClock()).toBe("03:00");
    tick(1000);
    expect(sessionClock()).toBe("02:59");
  });

  it("'Cevaba başla' payı atlar: süre hemen işler", () => {
    vi.useFakeTimers();
    render(<Desk />);
    tick(1000);
    fireEvent.click(screen.getByRole("button", { name: "Cevaba başla" }));
    expect(screen.queryByTestId("oral-prep")).toBeNull();
    tick(2000);
    expect(sessionClock()).toBe("02:58");
  });

  it("yazmaya başlamak payı bitirir", () => {
    vi.useFakeTimers();
    render(<Desk />);
    fireEvent.change(screen.getByLabelText("Cevabın"), { target: { value: "Kısa bir cevap" } });
    expect(screen.queryByTestId("oral-prep")).toBeNull();
    tick(1000);
    expect(sessionClock()).toBe("02:59");
  });

  it("mikrofona dokunmak payı bitirir", async () => {
    vi.useFakeTimers();
    render(<Desk />);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Konuşarak cevapla" }));
      await Promise.resolve();
    });
    expect(startRecording).toHaveBeenCalled();
    expect(screen.queryByTestId("oral-prep")).toBeNull();
    tick(1000);
    expect(sessionClock()).toBe("02:59");
  });

  it("sonraki soruda pay yeniden; sınav süresi kaldığı yerden sürer, payda durur", () => {
    vi.useFakeTimers();
    const { rerender } = render(<Desk />);
    fireEvent.click(screen.getByRole("button", { name: "Cevaba başla" }));
    tick(10_000);
    expect(sessionClock()).toBe("02:50");

    rerender(<Desk index={1} />);
    expect(screen.getByText(PROMPTS[1]!)).toBeTruthy();
    expect(screen.getByText(`Soruyu oku · ${ORAL_PREP_SECONDS}`)).toBeTruthy();
    tick(4000);
    expect(sessionClock()).toBe("02:50");
    tick(1000);
    tick(1000);
    expect(sessionClock()).toBe("02:49");
  });

  it("ekran okuyucu kuralı bir kez söyler (yüzeye göre)", () => {
    render(<Desk />);
    expect(screen.getByText(oralReadPauseNote("session", 180))).toBeTruthy();
    expect(oralReadPauseNote("question", 45)).toBe("45 saniyelik cevap süren okuma payından sonra başlar.");
  });
});

describe("Çalışma Stüdyosu sözlüsü: aynı oturum kancası", () => {
  async function startStudio() {
    postStudio.mockResolvedValue({ ok: true, data: { title: "Örnek", questions: PROMPTS.map((prompt) => ({ prompt })) } });
    render(<OralStudio creditCost={null} initialTopic="Örnek konu" />);
    fireEvent.click(screen.getByRole("button", { name: "Sözlüyü başlat" }));
    await act(async () => {
      await Promise.resolve();
    });
    await act(async () => {
      await Promise.resolve();
    });
  }

  it("okuma payında soru süresi işlemez; mikrofon payı bitirir ve 45'ten işler", async () => {
    vi.useFakeTimers();
    await startStudio();
    expect(screen.getByTestId("oral-prep")).toBeTruthy();
    expect(screen.queryByTestId("oral-turn-timer")).toBeNull();
    tick(2000);
    fireEvent.click(screen.getByRole("button", { name: "Mikrofonla cevapla" }));
    expect(recognizerStart).toHaveBeenCalled();
    expect(screen.queryByTestId("oral-prep")).toBeNull();
    expect(screen.getByTestId("oral-turn-timer").textContent).toBe("45s");
    tick(1000);
    expect(screen.getByTestId("oral-turn-timer").textContent).toBe("44s");
  });

  it("'Tekrar' turu (aynı ilk soru) okuma payını ve soru süresini baştan açar", () => {
    vi.useFakeTimers();
    const { result } = renderHook(() =>
      useOralQuestionSession({ questionKey: 0, answerSeconds: 45, scope: "question" }),
    );
    act(() => result.current.beginAnswer());
    tick(3000);
    expect(result.current.reading).toBe(false);
    expect(result.current.answerLeft).toBe(42);
    act(() => result.current.restart());
    expect(result.current.reading).toBe(true);
    expect(result.current.readLeft).toBe(ORAL_PREP_SECONDS);
    expect(result.current.answerLeft).toBe(45);
    tick(2000);
    expect(result.current.answerLeft).toBe(45);
  });

  it("oturum ekranda değilken sayaçlar durur", () => {
    vi.useFakeTimers();
    const { result } = renderHook(() =>
      useOralQuestionSession({ questionKey: 0, answerSeconds: 45, scope: "question", active: false }),
    );
    tick(10_000);
    expect(result.current.reading).toBe(true);
    expect(result.current.readLeft).toBe(ORAL_PREP_SECONDS);
    expect(result.current.answerLeft).toBe(45);
  });
});
describe("kaynak bekçisi: iki yüzey tek oturum", () => {
  it("iki yüzey de ortak modülü kullanır; kendi okuma payı ya da süre sayacı yok", () => {
    const studio = read("src/components/learning/studio/oral-studio.tsx");
    const desk = read("src/components/parity/oral-answer-desk.tsx");
    for (const source of [studio, desk]) {
      expect(source).toMatch(/from "@\/components\/learning\/oral\/oral-question-session"/);
      expect(source).toMatch(/useOralQuestionSession\(/);
      expect(source).toMatch(/<OralReadPause/);
      expect(source).not.toMatch(/>\s*Cevaba başla\s*</);
      expect(source).not.toMatch(/oralPrepLabel\(/);
    }
    expect(studio).not.toMatch(/setInterval/);
    expect(desk).not.toMatch(/setLeft\(/);
    expect(desk).toMatch(/scope: "session"/);
    expect(studio).toMatch(/scope: "question"/);
  });

  it("ortak bileşen hareket azaltmaya uyar; çizim bileşeni (exam-node) durum tutmaz", () => {
    const css = read("src/styles/oral-studio-prep.css");
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\)\s*\{\s*\.ls-oral-prep-bar::after\s*\{\s*animation: none;/);
    expect(read("src/components/learning/oral/oral-question-session.tsx")).toMatch(/import "@\/styles\/oral-studio-prep\.css"/);
    const play = read("src/components/parity/exam-node/oral.tsx");
    expect(play).not.toMatch(/useState|useEffect/);
  });
});
