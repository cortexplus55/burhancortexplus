// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NativeFirstRun } from "@/components/native/first-run/native-first-run";
import { runNativeBackHandler } from "@/lib/platform/native-back-intercept";
import { readFirstRunAnswers } from "@/lib/platform/first-run-storage";

vi.mock("next/navigation", () => ({ usePathname: () => "/kayit", useRouter: () => ({}) }));
vi.mock("@/components/native/first-run/first-run-fonts", () => ({ FIRST_RUN_FONT_CLASS: "" }));
vi.mock("@/lib/platform/native", () => ({ getNativePlatform: () => "android", isNativeApp: () => true, triggerHaptic: vi.fn() }));
vi.mock("@/lib/platform/first-run-metric", () => ({ reportFirstRunStep: vi.fn() }));
let guided = false;
vi.mock("@/lib/platform/mobile-config-client", () => ({ loadMobileConfig: async () => ({ firstRunShort: true, guestLesson: guided }) }));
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
  guided = false;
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

describe("hedefe göre kayıt öncesi ders", () => {
  async function begin() {
    guided = true;
    await act(async () => { render(<NativeFirstRun onClose={vi.fn()} />); });
    tap(/Hemen Başla/);
    expect(screen.queryByLabelText("Adın")).toBeNull();
    tap(/YKS & LGS/);
    tap("Devam");
    tap("TYT");
    tap("Devam");
    expect(screen.getByText(/En çok hangi derste/)).toBeTruthy();
  }

  it("hedefi örneğe taşır, tek ekranda plan sonra isim, dönüşte gizli taslak", async () => {
    await begin();
    tap("Matematik");
    tap("Sessiz başla");
    expect(spoken).toHaveLength(0);
    tap("Örneği göster");
    tap("Şimdi ben deneyeyim");
    tap("24");
    expect(screen.getByText(/Doğru!/)).toBeTruthy();
    tap("Planımı gör");
    expect(screen.getByText(/Yaklaşık 6 dk/)).toBeTruthy();
    expect(screen.getByText(/İki indirimi karşılaştır/)).toBeTruthy();
    tap("Ücretsiz planımı oluştur");
    fireEvent.change(screen.getByLabelText("Adın"), { target: { value: "Ekin" } });
    expect(localStorage.getItem("cp.guest.plan.1")).not.toContain("Ekin");
    cleanup();
    await act(async () => { render(<NativeFirstRun onClose={vi.fn()} />); });
    expect(screen.queryByText("Yüzde hesabı")).toBeNull();
    tap("Kaldığım yerden devam et");
    expect(screen.getByText("Yüzde hesabı")).toBeTruthy();
    tap("Kapat");
    tap("Yeni hedef seç");
    expect(localStorage.getItem("cp.guest.plan.1")).toBeNull();
    expect(screen.getByRole("button", { name: /YKS & LGS/ }).getAttribute("aria-pressed")).toBe("false");
  });

  it("Bilge seçimi ses başlatmak için bekler ve tercihi korur", async () => {
    await begin();
    tap("Bilge seçsin");
    expect(spoken).toHaveLength(0);
    tap("Sesli başla");
    await waitFor(() => expect(spoken[0].text).toMatch(/Yüzde/));
    tap("Kapat");
    tap("Devam");
    tap("Fizik");
    expect(screen.getByRole("button", { name: "Sesli başla" }).className).toContain("cta");
    expect(spoken).toHaveLength(1);
  });
});
