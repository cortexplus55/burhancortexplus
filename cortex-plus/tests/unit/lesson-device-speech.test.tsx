// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { Listen } from "@/components/parity/lesson-listen";
import { speakTurkish } from "@/lib/learning/studio-speech";

const a = { voiceURI: "local-a", lang: "tr-TR", name: "Türkçe", localService: true };
const b = { ...a, voiceURI: "local-b" };
let voices = [a];
let spoken: SpeechSynthesisUtterance[];
const key = "practice:sentence";
const click = () => fireEvent.click(screen.getByRole("button"));
const count = (n: number) => waitFor(() => expect(spoken).toHaveLength(n));
const finish = (index: number) => act(() => {
  const u = spoken[index];
  u.onend?.call(u, {} as SpeechSynthesisEvent);
});
const interrupt = (index: number, error: "interrupted" | "canceled") => act(() => {
  const u = spoken[index];
  u.onerror?.call(u, { error } as SpeechSynthesisErrorEvent);
});

beforeEach(() => {
  voices = [a];
  spoken = [];
  vi.stubGlobal("SpeechSynthesisUtterance", class {
    text: string;
    constructor(text: string) { this.text = text; }
  });
  vi.stubGlobal("speechSynthesis", {
    getVoices: () => voices,
    cancel: vi.fn(),
    speak: (u: SpeechSynthesisUtterance) => spoken.push(u),
  });
});
afterEach(() => {
  cleanup();
  sessionStorage.clear();
  vi.unstubAllGlobals();
});

it("ses listesi değişirse aynı yerel sesi yeni nesnesiyle korur", async () => {
  render(<Listen text="Bir. İki." position={key} />);
  click();
  await count(1);
  const refreshed = { ...a };
  voices = [b, refreshed];
  finish(0);
  await count(2);
  expect(spoken[0].voice).toBe(a);
  expect(spoken[1].voice).toBe(refreshed);
  interrupt(0, "canceled");
  expect(screen.getByText("Dinlemeyi durdur")).toBeTruthy();
  finish(1);
  expect(sessionStorage.getItem(key)).toBeNull();
  expect(screen.getByText("Dinle · cihaz sesi")).toBeTruthy();
});

it("ilk ses kaybolursa başka bir sese veya ağdaki eşine geçmez", async () => {
  render(<Listen text="Bir. İki." position={key} />);
  click();
  await count(1);
  voices = [b, { ...a, localService: false }];
  finish(0);
  await screen.findByText(/Yerel Türkçe ses kullanılamıyor/);
  expect(spoken).toHaveLength(1);
  expect(sessionStorage.getItem(key)).toBe("1");
});

it.each(["interrupted", "canceled"] as const)("cihaz sesi keserse aynı cümle ve sesle devam eder (%s)", async error => {
  render(<Listen text="Bir. İki." position={key} />);
  click();
  await count(1);
  finish(0);
  await count(2);
  interrupt(1, error);
  expect(screen.getByText("Dinlemeye devam et · cihaz sesi")).toBeTruthy();
  voices = [b, a];
  click();
  await count(3);
  finish(1);
  expect(spoken[2].text).toBe("İki.");
  expect(spoken[2].voice).toBe(a);
  expect(screen.getByText("Dinlemeyi durdur")).toBeTruthy();
});

it("elle durdurduktan sonra geç gelen iptal yeni okumayı durdurmaz", async () => {
  render(<Listen text="Bir. İki." position={key} />);
  click();
  await count(1);
  click();
  voices = [b, a];
  click();
  await count(2);
  interrupt(0, "canceled");
  expect(screen.getByText("Dinlemeyi durdur")).toBeTruthy();
  expect(spoken[1].voice).toBe(a);
});

it("kesintiye abone olmayan diğer oynatıcıya hata veya bitiş bildirmez", async () => {
  const onError = vi.fn(), onEnd = vi.fn();
  speakTurkish("Bir.", { localOnly: true, onError, onEnd });
  await count(1);
  interrupt(0, "interrupted");
  expect(onError).not.toHaveBeenCalled();
  expect(onEnd).not.toHaveBeenCalled();
});
