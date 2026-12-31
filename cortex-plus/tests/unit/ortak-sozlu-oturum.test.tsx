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
import type { Recorder } from "@/lib/learning/voice-recorder";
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
const startRecording = vi.hoisted(() => vi.fn(async (): Promise<Recorder | null> => null));
const transcribe = vi.hoisted(() => vi.fn<(blob: Blob, signal?: AbortSignal) => Promise<string | null>>());
vi.mock("@/lib/learning/voice-recorder", () => ({
  isRecordingSupported: () => true,
  startRecording: (...args: unknown[]) => startRecording(...(args as [])),
  transcribe,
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
  startRecording.mockReset();
  transcribe.mockReset();
  vi.restoreAllMocks();
});

function tick(ms: number) {
  act(() => {
    vi.advanceTimersByTime(ms);
  });
}

const PROMPTS = ["Birinci soru metni nedir?", "İkinci soru metni nedir?"];

function Desk({ index = 0, value = "", minutes = 3, onChange = () => undefined }: {
  index?: number; value?: string; minutes?: number; onChange?: (value: string) => void;
}) {
  return (
    <OralAnswerDesk
      index={index}
      total={PROMPTS.length}
      prompt={PROMPTS[index]!}
      probeKind="detail"
      persona="helpful"
      minutes={minutes}
      value={value}
      onChange={onChange}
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

describe("Sözlü denemede mikrofonun açılması ve kapanması", () => {
  const button = (name: string) => screen.getByRole("button", { name });
  const mockMic = () => ({ cancel: vi.fn(), stop: vi.fn(async () => new Blob(["ses"])) });
  const space = { code: "Space", key: " " };

  it("odaktaki denetimin boşluk tuşunu tüketmez ve okuma süresini başlatmaz", () => {
    render(<Desk value="Taslak" />);
    for (const target of [...screen.getAllByRole("button"), screen.getByRole("textbox")]) {
      target.focus();
      expect(fireEvent.keyDown(target, space)).toBe(true);
      expect(fireEvent.keyDown(window, space)).toBe(true);
    }
    expect(startRecording).not.toHaveBeenCalled();
    expect(screen.getByTestId("oral-prep")).toBeTruthy();
  });

  it("sayfadaki yalın boşluk tek izin ister, tuş tekrarı ve hızlı ikinci dokunuş çift kayıt başlatmaz", async () => {
    const permission = Promise.withResolvers<Recorder>();
    startRecording.mockReturnValueOnce(permission.promise);
    render(<Desk />);
    for (const modifier of ["shiftKey", "altKey", "metaKey", "ctrlKey", "repeat", "isComposing"]) {
      expect(fireEvent.keyDown(document.body, { ...space, [modifier]: true })).toBe(true);
    }
    expect(startRecording).not.toHaveBeenCalled();
    expect(fireEvent.keyDown(document.body, space)).toBe(false);
    fireEvent.click(button("Konuşarak cevapla"));
    fireEvent.keyDown(window, space);
    expect(startRecording).toHaveBeenCalledOnce();
    await act(async () => permission.resolve(mockMic()));
    expect(button("Kaydı bitir")).toBeTruthy();
  });

  it.each(["çıkış", "bitiş", "süre sonu", "soru", "takip", "dinle", "atla", "yazma", "pagehide", "arka plan"])(
    "%s sonrasında gelen izni iptal eder", async reason => {
      if (reason === "süre sonu") vi.useFakeTimers();
      const permission = Promise.withResolvers<Recorder>();
      const mic = mockMic();
      startRecording.mockReturnValueOnce(permission.promise);
      const view = render(<Desk value="Kısa" />);
      fireEvent.click(button("Konuşarak cevapla"));
      if (reason === "çıkış") view.unmount();
      if (reason === "bitiş") fireEvent.click(button("Sınavı bitir"));
      if (reason === "süre sonu") tick(180_000);
      if (reason === "soru") view.rerender(<Desk index={1} />);
      if (reason === "takip") {
        fireEvent.click(button("Cevabı gönder"));
        expect(screen.getByLabelText("Takip cevabın")).toBeTruthy();
      }
      if (reason === "dinle") fireEvent.click(button("Soruyu dinle"));
      if (reason === "atla") fireEvent.click(button("Bilmiyorum"));
      if (reason === "yazma") fireEvent.change(screen.getByLabelText("Cevabın"), { target: { value: "Yazdım" } });
      if (reason === "pagehide") fireEvent(window, new Event("pagehide"));
      if (reason === "arka plan") {
        const hidden = vi.spyOn(document, "hidden", "get").mockReturnValue(true);
        fireEvent(document, new Event("visibilitychange"));
        fireEvent.click(button("Konuşarak cevapla"));
        hidden.mockReturnValue(false);
        fireEvent(document, new Event("visibilitychange"));
      }
      await act(async () => permission.resolve(mic));
      expect(startRecording).toHaveBeenCalledOnce();
      expect(mic.cancel).toHaveBeenCalledOnce();
      expect(screen.queryByLabelText("Kaydı bitir")).toBeNull();
      expect(transcribe).not.toHaveBeenCalled();
    },
  );

  it("iptal edilen ilk iznin geç gelmesi yeni kaydı kapatmaz veya değiştirmez", async () => {
    const pending = Promise.withResolvers<Recorder>();
    const first = mockMic();
    const second = mockMic();
    startRecording.mockReturnValueOnce(pending.promise).mockResolvedValueOnce(second);
    transcribe.mockResolvedValueOnce("Yeni yanıt");
    const onChange = vi.fn();
    const view = render(<Desk />);
    fireEvent.click(button("Konuşarak cevapla"));
    view.rerender(<Desk index={1} onChange={onChange} />);
    await act(async () => { fireEvent.click(button("Konuşarak cevapla")); });
    await act(async () => pending.resolve(first));
    expect(first.cancel).toHaveBeenCalledOnce();
    expect(second.cancel).not.toHaveBeenCalled();
    await act(async () => { fireEvent.click(button("Kaydı bitir")); });
    expect(second.stop).toHaveBeenCalledOnce();
    expect(first.stop).not.toHaveBeenCalled();
    expect(onChange).toHaveBeenCalledWith("Yeni yanıt");
  });

  it("arka planda etkin kaydı keser, dönüşte kullanıcı açana kadar dinlemez", async () => {
    const mic = mockMic();
    startRecording.mockResolvedValueOnce(mic);
    render(<Desk />);
    await act(async () => { fireEvent.click(button("Konuşarak cevapla")); });
    expect(button("Kaydı bitir")).toBeTruthy();
    const hidden = vi.spyOn(document, "hidden", "get").mockReturnValue(true);
    fireEvent(document, new Event("visibilitychange"));
    hidden.mockReturnValue(false);
    fireEvent(document, new Event("visibilitychange"));
    expect(mic.cancel).toHaveBeenCalledOnce();
    expect(button("Konuşarak cevapla")).toBeTruthy();
    expect(startRecording).toHaveBeenCalledOnce();
    expect(transcribe).not.toHaveBeenCalled();
  });

  it("soru değişince önceki sesin geç gelen dökümünü yeni cevaba yazmaz", async () => {
    const late = Promise.withResolvers<string>();
    const onChange = vi.fn();
    transcribe.mockReturnValueOnce(late.promise);
    startRecording.mockResolvedValueOnce(mockMic());
    const view = render(<Desk onChange={onChange} />);
    await act(async () => { fireEvent.click(button("Konuşarak cevapla")); });
    await act(async () => { fireEvent.click(button("Kaydı bitir")); });
    expect(transcribe).toHaveBeenCalledOnce();
    view.rerender(<Desk index={1} onChange={onChange} />);
    expect(transcribe.mock.calls[0][1]?.aborted).toBe(true);
    await act(async () => late.resolve("Önceki soru"));
    expect(onChange).not.toHaveBeenCalled();
  });

  it("aynı soruda dökümü beklerken yazılan taslağın sonuna ekler", async () => {
    const late = Promise.withResolvers<string>();
    const onChange = vi.fn();
    transcribe.mockReturnValueOnce(late.promise);
    startRecording.mockResolvedValueOnce(mockMic());
    const view = render(<Desk value="İlk" onChange={onChange} />);
    await act(async () => { fireEvent.click(button("Konuşarak cevapla")); });
    await act(async () => { fireEvent.click(button("Kaydı bitir")); });
    view.rerender(<Desk value="İlk cümle" onChange={onChange} />);
    await act(async () => late.resolve("ve devamı"));
    expect(onChange).toHaveBeenCalledWith("İlk cümle ve devamı");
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
