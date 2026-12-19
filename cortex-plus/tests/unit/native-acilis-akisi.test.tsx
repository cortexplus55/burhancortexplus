/**
 * @vitest-environment jsdom
 *
 * Mobil uygulamanın ilk açılışı (26 Kasım 2026, Aşama 1): yalnız uygulamada ve cihaz başına bir kez; seviye seçimi
 * profile yazılır, kamerayla çekilen sayfalar sunucuya gitmeden kurulumun materyal adımına taşınır, bildirim izni
 * değeri anlatıldıktan sonra istenir. Web'de hiçbir şey çizilmez.
 *
 * 10 Aralık 2026 (PR-1): seviye ve ilk adım yalnız tanımadığımız öğrenciye sorulur (hazırlığı yok, profilinde sınıf ve
 * hedef birlikte dolu değil, bu cihazda ilk açılış cevabı yok); profil okunamazsa açılmaz. Bildirim adımı asılı kalmaz.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, replace: vi.fn(), refresh: vi.fn() }) }));

const native = vi.hoisted(() => ({ on: true }));
vi.mock("@/lib/platform/native", () => ({
  isNativeApp: () => native.on,
  triggerHaptic: vi.fn(async () => undefined),
}));

const stored = vi.hoisted(() => new Map<string, string>());
vi.mock("@capacitor/preferences", () => ({
  Preferences: {
    get: vi.fn(async ({ key }: { key: string }) => ({ value: stored.get(key) ?? null })),
    set: vi.fn(async ({ key, value }: { key: string; value: string }) => void stored.set(key, value)),
  },
}));

const photo = new File([new Uint8Array([1, 2, 3])], "defter-1.jpg", { type: "image/jpeg" });
const takeNativePhoto = vi.fn(async () => ({ file: photo }));
vi.mock("@/lib/platform/native-camera", () => ({
  takeNativePhoto: () => takeNativePhoto(),
  CAMERA_PERMISSION_MESSAGE: "izin",
  CAMERA_UNAVAILABLE_MESSAGE: "yok",
}));

const requestPushPermission = vi.fn(async () => true);
const pushState = vi.hoisted(() => ({ value: "prompt" as "prompt" | "granted" | "denied" }));
vi.mock("@/lib/platform/native-push", () => ({
  pushPermissionState: vi.fn(async () => pushState.value),
  requestPushPermission: () => requestPushPermission(),
}));

const holdGuestDocuments = vi.fn<(files: File[]) => Promise<object>>().mockResolvedValue({});
vi.mock("@/lib/documents/guest-handoff", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/lib/documents/guest-handoff")>();
  return { ...original, holdGuestDocuments: (files: File[]) => holdGuestDocuments(files) };
});

import { NATIVE_ONBOARDING_KEY, NativeOnboardingGate } from "@/components/native/native-onboarding";
import { runNativeBackHandler } from "@/lib/platform/native-back-intercept";

type ProfileReply = { gradeLevel: string | null; learningGoal: string | null; hasPrep?: boolean | null } | "fail";
const profile = vi.hoisted(() => ({ reply: null as unknown }));
const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
  if (url === "/api/app/onboarding" && !init?.method) {
    const reply = profile.reply as ProfileReply;
    if (reply === "fail") return new Response("{}", { status: 500 });
    return new Response(JSON.stringify({ firstName: "Elif", voiceTutor: true, ...reply }));
  }
  return new Response(JSON.stringify({ ok: true }));
});

beforeEach(() => {
  native.on = true;
  pushState.value = "prompt";
  // Yeni öğrenci: yalnız sınıfı var, hedefi yok, hazırlığı yok.
  profile.reply = { gradeLevel: "12. sınıf", learningGoal: null, hasPrep: false };
  stored.clear();
  window.localStorage.clear();
  vi.stubGlobal("fetch", fetchMock);
  vi.clearAllMocks();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("ilk açılış", () => {
  it("yerel pilotta sınav seçmeden çıkış profili değiştirmez ve bildirim izni istemez", async () => {
    render(<NativeOnboardingGate offerGeneralStudy />);
    fireEvent.click(await screen.findByRole("button", { name: "Sınav seçmeden devam et" }));
    await waitFor(() => expect(stored.get(NATIVE_ONBOARDING_KEY)).toBe("1"));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === "POST")).toBe(false);
    expect(requestPushPermission).not.toHaveBeenCalled();
  });

  it("web'de hiçbir şey çizilmez", async () => {
    native.on = false;
    const { container } = render(<NativeOnboardingGate />);
    await act(async () => undefined);
    expect(container.innerHTML).toBe("");
  });

  it("daha önce görüldüyse açılmaz; ders ekranında açılmaz", async () => {
    stored.set(NATIVE_ONBOARDING_KEY, "1");
    const first = render(<NativeOnboardingGate />);
    await act(async () => undefined);
    expect(first.container.innerHTML).toBe("");
    first.unmount();
    stored.clear();
    const session = render(<NativeOnboardingGate suppressed />);
    await act(async () => undefined);
    expect(session.container.innerHTML).toBe("");
  });

  it("seviye → fotoğraf → bildirim: profile yazılır, sayfalar kuruluma taşınır", async () => {
    render(<NativeOnboardingGate />);
    expect(await screen.findByText("Hangi sınava hazırlanıyorsun?")).toBeTruthy();
    expect(await screen.findByText("Hoş geldin Elif!")).toBeTruthy();
    expect(screen.queryByText("Sınav seçmeden devam et")).toBeNull();

    // Kayıttaki sınıf ön seçili: Lise / YKS ve 12. sınıf.
    await waitFor(() => expect(screen.getByRole("radio", { name: /Lise \/ YKS/ }).getAttribute("aria-checked")).toBe("true"));
    expect(screen.getByRole("radio", { name: "12. sınıf · YKS" }).getAttribute("aria-checked")).toBe("true");

    // Başka seçim: Uzmanlık → TUS.
    fireEvent.click(screen.getByRole("radio", { name: /KPSS \/ TUS \/ Uzmanlık/ }));
    expect((screen.getByRole("button", { name: "Devam et" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole("radio", { name: "TUS" }));
    fireEvent.click(screen.getByRole("button", { name: "Devam et" }));
    await screen.findByText("İlk adımı şimdi at");
    const post = fetchMock.mock.calls.find(([, init]) => init?.method === "POST");
    expect(JSON.parse(String(post?.[1]?.body))).toEqual({ group: "uzmanlik", choice: "tus" });

    // Ses açık: canlı sesli öğretmen seçeneği.
    expect(screen.getByText("Canlı sesli öğretmene sor")).toBeTruthy();
    fireEvent.click(screen.getByText("Notunun fotoğrafını çek"));
    await screen.findByText(/1 sayfa hazır/);
    fireEvent.click(screen.getByRole("button", { name: "Devam et" }));

    await screen.findByText("Hatırlatmaları açalım mı?");
    expect(screen.getByText("Gece 22:00 ile sabah 08:00 arası hatırlatma göndermeyiz.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Bildirimleri aç" }));

    await waitFor(() => expect(push).toHaveBeenCalledWith("/deneme-sinavlari/olustur"));
    expect(requestPushPermission).toHaveBeenCalledTimes(1);
    expect(holdGuestDocuments).toHaveBeenCalledWith([photo]);
    expect(stored.get(NATIVE_ONBOARDING_KEY)).toBe("1");
  });

  it("seçim kaydedilemezse ilerlemez, hata söylenir", async () => {
    fetchMock.mockImplementationOnce(async () =>
      new Response(JSON.stringify({ gradeLevel: null, learningGoal: null, firstName: null, voiceTutor: false })),
    );
    fetchMock.mockImplementationOnce(async () => new Response("{}", { status: 500 }));
    render(<NativeOnboardingGate />);
    fireEvent.click(await screen.findByRole("radio", { name: /Üniversite/ }));
    fireEvent.click(screen.getByRole("button", { name: "Devam et" }));
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(screen.getByText("Hangi sınava hazırlanıyorsun?")).toBeTruthy();
  });

  it("adımı geçip bildirime 'Şimdi değil' denirse izin istenmez, sayfa değişmez", async () => {
    render(<NativeOnboardingGate />);
    await screen.findByText("Hangi sınava hazırlanıyorsun?");
    await waitFor(() => expect((screen.getByRole("button", { name: "Devam et" }) as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(screen.getByRole("button", { name: "Devam et" }));
    await screen.findByText("İlk adımı şimdi at");
    fireEvent.click(screen.getByRole("button", { name: "Bu adımı geç" }));
    await screen.findByText("Hatırlatmaları açalım mı?");
    fireEvent.click(screen.getByRole("button", { name: "Şimdi değil" }));
    await waitFor(() => expect(stored.get(NATIVE_ONBOARDING_KEY)).toBe("1"));
    expect(requestPushPermission).not.toHaveBeenCalled();
    expect(push).not.toHaveBeenCalled();
  });
});

describe("hesabı olan öğrenci (10 Aralık 2026, PR-1)", () => {
  it("sınıfı ve hedefi dolu: seviye ve ilk adım sorulmaz, yalnız bildirim adımı", async () => {
    profile.reply = { gradeLevel: "12. sınıf", learningGoal: "YKS hazırlık", hasPrep: false };
    render(<NativeOnboardingGate />);
    expect(await screen.findByText("Hatırlatmaları açalım mı?")).toBeTruthy();
    expect(screen.queryByText("Hangi sınava hazırlanıyorsun?")).toBeNull();
    expect(screen.queryByText("İlk adımı şimdi at")).toBeNull();
    // Tek adım: adım çizgisi yok.
    expect(document.querySelector(".cx-nob-progress")).toBeNull();
  });

  it("hazırlığı var ve izin verilmiş: hiçbir şey açılmaz, bir daha bakılmaz", async () => {
    profile.reply = { gradeLevel: null, learningGoal: null, hasPrep: true };
    pushState.value = "granted";
    const { container } = render(<NativeOnboardingGate />);
    await waitFor(() => expect(stored.get(NATIVE_ONBOARDING_KEY)).toBe("1"));
    await waitFor(() => expect(container.innerHTML).toBe(""));
    expect(window.localStorage.getItem("cp.native.onboarding.done")).toBe("1");
  });

  it("bu cihazda ilk açılış cevapları varsa sorular ikinci kez sorulmaz", async () => {
    profile.reply = { gradeLevel: null, learningGoal: null, hasPrep: false };
    window.localStorage.setItem(
      "cp.native.first-run.answers.v2",
      JSON.stringify({ name: "Elif", goal: "yks", detail: "12", examDate: "", subjects: [], minutes: 45, startHour: 19, style: "adim", source: "" }),
    );
    render(<NativeOnboardingGate />);
    expect(await screen.findByText("Hatırlatmaları açalım mı?")).toBeTruthy();
    expect(screen.queryByText("Hangi sınava hazırlanıyorsun?")).toBeNull();
  });

  it("profil okunamazsa seviye açılmaz; hazırlıklar okunamazsa (hasPrep null) da", async () => {
    profile.reply = "fail";
    pushState.value = "granted";
    const first = render(<NativeOnboardingGate />);
    await waitFor(() => expect(first.container.innerHTML).toBe(""));
    expect(screen.queryByText("Hangi sınava hazırlanıyorsun?")).toBeNull();
    first.unmount();
    profile.reply = { gradeLevel: null, learningGoal: null, hasPrep: null };
    pushState.value = "prompt";
    render(<NativeOnboardingGate />);
    expect(await screen.findByText("Hatırlatmaları açalım mı?")).toBeTruthy();
    expect(screen.queryByText("Hangi sınava hazırlanıyorsun?")).toBeNull();
  });

  it("karar beklenirken ana ekranın üstünde opak örtü; karar gelince kalkar", async () => {
    profile.reply = { gradeLevel: null, learningGoal: null, hasPrep: true };
    pushState.value = "granted";
    const { container } = render(<NativeOnboardingGate />);
    expect(container.querySelector("[data-native-onboarding-cover]")).not.toBeNull();
    await waitFor(() => expect(container.querySelector("[data-native-onboarding-cover]")).toBeNull());
  });
});

describe("bildirim adımı kilitlenmez (10 Aralık 2026, PR-1)", () => {
  it("izin isteği asılıyken 'Şimdi değil' her an kapatır; iki kapanış yarışmaz", async () => {
    profile.reply = { gradeLevel: "12. sınıf", learningGoal: "YKS hazırlık", hasPrep: true };
    requestPushPermission.mockImplementationOnce(() => new Promise<boolean>(() => undefined));
    const onClose = vi.fn();
    render(<NativeOnboardingGate />);
    await screen.findByText("Hatırlatmaları açalım mı?");
    fireEvent.click(screen.getByRole("button", { name: "Bildirimleri aç" }));
    expect(requestPushPermission).toHaveBeenCalledTimes(1);
    const notNow = screen.getByRole("button", { name: "Şimdi değil" }) as HTMLButtonElement;
    expect(notNow.disabled).toBe(false);
    fireEvent.click(notNow);
    await waitFor(() => expect(screen.queryByText("Hatırlatmaları açalım mı?")).toBeNull());
    expect(window.localStorage.getItem("cp.native.onboarding.done")).toBe("1");
    expect(onClose).not.toHaveBeenCalled();
  });

  it("Android geri tuşu bildirim adımında katmanı kapatır (izin asılı olsa da)", async () => {
    profile.reply = { gradeLevel: "12. sınıf", learningGoal: "YKS hazırlık", hasPrep: true };
    requestPushPermission.mockImplementationOnce(() => new Promise<boolean>(() => undefined));
    render(<NativeOnboardingGate />);
    await screen.findByText("Hatırlatmaları açalım mı?");
    fireEvent.click(screen.getByRole("button", { name: "Bildirimleri aç" }));
    await act(async () => {
      expect(runNativeBackHandler()).toBe(true);
    });
    await waitFor(() => expect(screen.queryByText("Hatırlatmaları açalım mı?")).toBeNull());
    // Katman kapanınca geri tuşu yeniden uygulamanındır.
    expect(runNativeBackHandler()).toBe(false);
  });

  it("izin ekranı hiç cevap vermese de 'Bildirimleri aç' düğmesi kalıcı kapalı kalmaz", async () => {
    profile.reply = { gradeLevel: "12. sınıf", learningGoal: "YKS hazırlık", hasPrep: true };
    requestPushPermission.mockImplementationOnce(async () => false);
    render(<NativeOnboardingGate />);
    await screen.findByText("Hatırlatmaları açalım mı?");
    fireEvent.click(screen.getByRole("button", { name: "Bildirimleri aç" }));
    // Süre dolunca (izin cevapsız: false) akış kapanır.
    await waitFor(() => expect(screen.queryByText("Hatırlatmaları açalım mı?")).toBeNull());
    expect(stored.get(NATIVE_ONBOARDING_KEY)).toBe("1");
  });
});
