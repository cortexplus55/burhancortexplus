// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NativeFirstRun } from "@/components/native/first-run/native-first-run";
import { runNativeBackHandler } from "@/lib/platform/native-back-intercept";
import { readFirstRunAnswers } from "@/lib/platform/first-run-storage";

vi.mock("next/navigation", () => ({ usePathname: () => "/kayit", useRouter: () => ({}) }));
vi.mock("@/components/native/first-run/first-run-fonts", () => ({ FIRST_RUN_FONT_CLASS: "" }));
vi.mock("@/lib/platform/native", () => ({ getNativePlatform: () => "android", isNativeApp: () => true }));
vi.mock("@/lib/platform/first-run-metric", () => ({ reportFirstRunStep: vi.fn() }));
vi.mock("@/lib/platform/mobile-config-client", () => ({ loadMobileConfig: async () => ({ firstRunShort: true }) }));
vi.mock("@/lib/auth/use-password-sign-in", () => ({ usePasswordSignIn: () => ({}) }));
vi.mock("@/lib/auth/finish-signup", () => ({ completeSignupWithRetry: vi.fn() }));

const local = { name: "TR", voiceURI: "local", lang: "tr-TR", localService: true };
let voices = [local];
const spoken: SpeechSynthesisUtterance[] = [];
const tap = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const end = (index: number) => act(() => {
  const line = spoken[index];
  line.onend?.call(line, {} as SpeechSynthesisEvent);
});

async function open() {
  render(<NativeFirstRun onClose={vi.fn()} />);
  const opener = screen.getByRole("button", { name: /Örnek ders/ });
  fireEvent.click(opener);
  await screen.findByRole("dialog", { name: "Örnek ders" });
  return opener;
}

beforeEach(() => {
  voices = [local];
  spoken.length = 0;
  vi.stubGlobal("matchMedia", () => ({ matches: true }));
  vi.stubGlobal("fetch", vi.fn());
  vi.stubGlobal("SpeechSynthesisUtterance", class {
    constructor(public text: string) {}
  });
  vi.stubGlobal("speechSynthesis", {
    getVoices: () => voices,
    speak: (line: SpeechSynthesisUtterance) => spoken.push(line),
    cancel: vi.fn(),
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.localStorage.clear();
});

describe("kayıttan önceki kısa örnek ders", () => {
  it("yanlış için ipucu verir, yeniden denetir ve kayıt adımlarını atlamaz", async () => {
    await open();
    expect(spoken).toHaveLength(0);
    tap("Hesabı göster");
    expect(screen.getByText("50 N")).toBeTruthy();
    tap("Şimdi ben deneyeyim");
    tap("13 N");
    expect(screen.getByText(/10 \+ 10 \+ 10/)).toBeTruthy();
    tap("3 N");
    expect(screen.getByText(/kalan kütle/)).toBeTruthy();
    tap("30 N");
    expect(screen.getByText(/Doğru!/)).toBeTruthy();
    tap("Tanışmaya geç");
    expect(screen.getByLabelText("Adın")).toBeTruthy();
    expect(readFirstRunAnswers()).toBeNull();
    expect(fetch).not.toHaveBeenCalled();
  });

  it("yerel sesle adım adım ilerler, Android geri düğmesi geç kalan sesi de durdurur", async () => {
    const opener = await open();
    tap("Cihaz sesiyle dinle");
    await waitFor(() => expect(spoken).toHaveLength(1));
    expect(spoken[0].voice).toBe(local);
    end(0);
    await waitFor(() => expect(spoken).toHaveLength(2));
    expect(screen.getByText("50 N")).toBeTruthy();
    act(() => { runNativeBackHandler(); });
    expect(window.speechSynthesis.cancel).toHaveBeenCalled();
    expect(document.activeElement).toBe(opener);
    end(1);
    expect(spoken).toHaveLength(2);
    tap(/Örnek ders/);
    expect(screen.getByText(/Her kutunun kütlesi/)).toBeTruthy();
    tap("Kapat");
    expect(screen.getByRole("button", { name: /Hemen Başla/ })).toBeTruthy();
  });

  it("çevrimiçi sesi kullanmadan aynı örneği sessiz tamamlatır", async () => {
    voices = [{ ...local, localService: false }];
    await open();
    tap("Cihaz sesiyle dinle");
    await screen.findByText(/Yazıyla ilerleyebilirsin/);
    expect(spoken).toHaveLength(0);
    tap("Hesabı göster");
    tap("Şimdi ben deneyeyim");
    tap("Önceki adım");
    expect(screen.getByText("50 N")).toBeTruthy();
    expect(fetch).not.toHaveBeenCalled();
  });
});
