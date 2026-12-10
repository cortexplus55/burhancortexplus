// @vitest-environment jsdom
import { readFileSync } from "fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";

/*
  Google ve Apple ile devam et (10 Aralık 2026, G-1): tek bileşenin davranışı, onay ekranındaki yeni hesap bilgisi,
  "Daha önce başka yöntemle kayıt oldum" ucu ve uygulamada dönüşün sağlamlığı.
*/

const native = vi.hoisted(() => ({ value: false }));
const oauth = vi.hoisted(() => ({
  web: vi.fn(async (_provider: string, _next: string) => "redirected" as "redirected" | "failed"),
  native: vi.fn(async (_provider: string, _next: string) => "opened" as string),
}));

vi.mock("@/lib/platform/native", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/platform/native")>();
  return { ...actual, isNativeApp: () => native.value, getNativePlatform: () => (native.value ? "android" : "web") };
});
vi.mock("@/lib/auth/oauth-start", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/auth/oauth-start")>();
  return { ...actual, startWebOAuth: oauth.web };
});
vi.mock("@/lib/platform/native-auth", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/platform/native-auth")>();
  return { ...actual, startNativeOAuth: oauth.native };
});

import { SocialSignInButtons, ANDROID_RETURN_UNLOCK_MS } from "@/components/auth/social-sign-in-buttons";
import { SOCIAL_SIGN_IN_COPY } from "@/lib/auth/sign-in-providers";
import { nativePluginHasMethod } from "@/lib/platform/native-device";
import { AUTH_RETURN_KEY, consumeAuthReturn } from "@/lib/platform/native-auth";
import { NEW_ACCOUNT_COPY, OnayClient } from "@/app/onay/onay-client";

const read = (path: string) => readFileSync(path, "utf8").replace(/\r\n/g, "\n");
const flush = async () => {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
};

beforeEach(() => {
  native.value = false;
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  oauth.web.mockReset().mockResolvedValue("redirected");
  oauth.native.mockReset().mockResolvedValue("opened");
  delete (window as unknown as { Capacitor?: unknown }).Capacitor;
  window.sessionStorage.clear();
});

describe("tek bileşen", () => {
  it("verilen sırayla çizer; boş listede hiçbir şey çizmez", () => {
    const view = render(<SocialSignInButtons providers={["google", "apple"]} next="/ogretmen" />);
    expect(screen.getAllByRole("button").map((button) => button.textContent)).toEqual([SOCIAL_SIGN_IN_COPY.google, SOCIAL_SIGN_IN_COPY.apple]);
    view.unmount();
    const empty = render(<SocialSignInButtons providers={[]} next="/ogretmen" />);
    expect(empty.container.innerHTML).toBe("");
  });

  it("basılınca hepsi kilitlenir, basılanda ilerleme halkası; çağıranın e-posta düğmesi de kilitlenir", async () => {
    let resolve: (value: "redirected" | "failed") => void = () => undefined;
    oauth.web.mockImplementationOnce(() => new Promise((done) => (resolve = done)));
    const busy = vi.fn();
    render(<SocialSignInButtons providers={["google", "apple"]} next="/pay" onBusyChange={busy} />);
    fireEvent.click(screen.getByRole("button", { name: SOCIAL_SIGN_IN_COPY.apple }));
    expect(oauth.web).toHaveBeenCalledWith("apple", "/pay");
    expect(busy).toHaveBeenLastCalledWith(true);
    for (const button of screen.getAllByRole("button")) expect(button.hasAttribute("disabled")).toBe(true);
    expect(screen.getByRole("button", { name: SOCIAL_SIGN_IN_COPY.apple }).getAttribute("aria-busy")).toBe("true");
    // İkinci basış ikinci akış açmaz.
    fireEvent.click(screen.getByRole("button", { name: SOCIAL_SIGN_IN_COPY.google }));
    expect(oauth.web).toHaveBeenCalledTimes(1);
    resolve("redirected");
    await flush();
  });

  it("hata: tek cümle ve 'Tekrar dene' (aynı sağlayıcıyla yeniden)", async () => {
    oauth.web.mockResolvedValueOnce("failed");
    render(<SocialSignInButtons providers={["google"]} next="/ogretmen" />);
    fireEvent.click(screen.getByRole("button", { name: SOCIAL_SIGN_IN_COPY.google }));
    await flush();
    expect(screen.getByRole("alert").textContent).toContain(SOCIAL_SIGN_IN_COPY.failed);
    expect(screen.getByRole("button", { name: SOCIAL_SIGN_IN_COPY.google }).hasAttribute("disabled")).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: SOCIAL_SIGN_IN_COPY.retry }));
    expect(oauth.web).toHaveBeenLastCalledWith("google", "/ogretmen");
    await flush();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("uygulamada vazgeçme sessiz: bildirim yok, düğmeler açılır", async () => {
    native.value = true;
    oauth.native.mockResolvedValueOnce("cancelled");
    const busy = vi.fn();
    render(<SocialSignInButtons providers={["apple", "google"]} next="/ogretmen" onBusyChange={busy} />);
    fireEvent.click(screen.getByRole("button", { name: SOCIAL_SIGN_IN_COPY.apple }));
    await flush();
    expect(oauth.native).toHaveBeenCalledWith("apple", "/ogretmen");
    expect(screen.queryByRole("alert")).toBeNull();
    expect(busy).toHaveBeenLastCalledWith(false);
    expect(screen.getByRole("button", { name: SOCIAL_SIGN_IN_COPY.apple }).hasAttribute("disabled")).toBe(false);
  });

  it("Android: tarayıcıdan giriş yapmadan dönülünce düğmeler uygulama öne gelince açılır", async () => {
    vi.useFakeTimers();
    native.value = true;
    vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
    render(<SocialSignInButtons providers={["google", "apple"]} next="/ogretmen" />);
    fireEvent.click(screen.getByRole("button", { name: SOCIAL_SIGN_IN_COPY.google }));
    await flush();
    expect(screen.getByRole("button", { name: SOCIAL_SIGN_IN_COPY.google }).hasAttribute("disabled")).toBe(true);
    act(() => void document.dispatchEvent(new Event("visibilitychange")));
    act(() => void vi.advanceTimersByTime(ANDROID_RETURN_UNLOCK_MS - 1));
    expect(screen.getByRole("button", { name: SOCIAL_SIGN_IN_COPY.google }).hasAttribute("disabled")).toBe(true);
    act(() => void vi.advanceTimersByTime(1));
    expect(screen.getByRole("button", { name: SOCIAL_SIGN_IN_COPY.google }).hasAttribute("disabled")).toBe(false);
  });

  it("web: sağlayıcı sayfasından geri tuşuyla dönülünce (sayfa önbelleği) düğmeler açılır", async () => {
    render(<SocialSignInButtons providers={["google", "apple"]} next="/ogretmen" />);
    fireEvent.click(screen.getByRole("button", { name: SOCIAL_SIGN_IN_COPY.google }));
    await flush();
    expect(screen.getByRole("button", { name: SOCIAL_SIGN_IN_COPY.google }).hasAttribute("disabled")).toBe(true);
    act(() => {
      const event = new Event("pageshow") as PageTransitionEvent;
      Object.defineProperty(event, "persisted", { value: true });
      window.dispatchEvent(event);
    });
    expect(screen.getByRole("button", { name: SOCIAL_SIGN_IN_COPY.google }).hasAttribute("disabled")).toBe(false);
  });

  it("uygulamanın eski sürümü güvenli pencereyi taşımıyorsa düğme çizilmez", () => {
    native.value = true;
    (window as unknown as { Capacitor: unknown }).Capacitor = {
      PluginHeaders: [{ name: "CortexDevice", methods: [{ name: "biometricStatus" }] }],
    };
    expect(nativePluginHasMethod("startAuthSession")).toBe(false);
    const view = render(<SocialSignInButtons providers={["apple", "google"]} next="/ogretmen" />);
    expect(view.container.innerHTML).toBe("");
    (window as unknown as { Capacitor: unknown }).Capacitor = {
      PluginHeaders: [{ name: "CortexDevice", methods: [{ name: "startAuthSession" }] }],
    };
    expect(nativePluginHasMethod("startAuthSession")).toBe(true);
  });

  it("logolar: Google 'G' kendi dört rengiyle, Apple tek renk; web düğmeleri 48 px", () => {
    render(<SocialSignInButtons providers={["google", "apple"]} next="/ogretmen" />);
    const google = screen.getByRole("button", { name: SOCIAL_SIGN_IN_COPY.google });
    const fills = [...google.querySelectorAll("path")].map((path) => path.getAttribute("fill"));
    expect(fills).toEqual(["#4285F4", "#34A853", "#FBBC05", "#EA4335"]);
    const apple = screen.getByRole("button", { name: SOCIAL_SIGN_IN_COPY.apple });
    expect(apple.querySelectorAll("path")).toHaveLength(1);
    for (const button of [google, apple]) expect(button.className).toContain("min-h-12");
  });
});

describe("uygulamada dönüşün sağlamlığı", () => {
  it("aynı dönüş iki kez işlenmez (açılış adresi her yeniden yüklemede yine okunur)", () => {
    const url = "app.cortexplus.mobile://auth/callback?code=abc&next=%2Fogretmen&p=google";
    expect(consumeAuthReturn(url)).toBe("/auth/callback?code=abc&next=%2Fogretmen&p=google");
    expect(window.sessionStorage.getItem(AUTH_RETURN_KEY)).toBe(url);
    expect(consumeAuthReturn(url)).toBeNull();
    expect(consumeAuthReturn("app.cortexplus.mobile://deneme-sinavlari")).toBeNull();
    expect(consumeAuthReturn("https://baska.example/auth/callback?code=x")).toBeNull();
  });

  it("soğuk açılışta açılış adresi okunur; ilk açılış akışı yalnız oturum açılınca 'görüldü'", () => {
    const boot = read("src/components/native/native-bootstrap.tsx");
    expect(boot).toContain("await App.getLaunchUrl()");
    expect(boot).toContain("consumeAuthReturn(launch?.url)");
    const flow = read("src/components/native/first-run/native-first-run.tsx");
    expect(flow).not.toContain("startNativeOAuth(");
    expect(read("src/components/native/native-onboarding.tsx")).toContain("if (isNativeApp()) markFirstRunSeen();");
  });
});

describe("onay ekranı: girişte yeni hesap açıldı", () => {
  const state = { missing: [{ type: "kvkk_aydinlatma" as const, version: "2026-12-03", previous: null }], ageNeeded: true };

  it("bilgi ve 'Daha önce başka yöntemle kayıt oldum': ucu çağırır, giriş sayfasına döner", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ deleted: true })));
    vi.stubGlobal("fetch", fetchMock);
    const assign = vi.fn();
    vi.spyOn(window, "location", "get").mockReturnValue({ ...window.location, assign } as Location);
    render(<OnayClient state={state} next="/ogretmen" notice={{ provider: "apple", email: "ye•••@example.com" }} />);
    expect(screen.getByText(NEW_ACCOUNT_COPY.lead("apple"))).toBeTruthy();
    expect(screen.getByText("Apple hesabınla yeni bir Cortex Plus hesabı açılıyor.")).toBeTruthy();
    expect(screen.getByText("ye•••@example.com")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: NEW_ACCOUNT_COPY.other }));
    await flush();
    expect(fetchMock).toHaveBeenCalledWith("/api/auth/new-account/discard", { method: "POST" });
    expect(assign).toHaveBeenCalledWith("/giris");
    vi.unstubAllGlobals();
  });

  it("yeni hesap değilse bilgi yok", () => {
    render(<OnayClient state={state} next="/ogretmen" />);
    expect(screen.queryByText(NEW_ACCOUNT_COPY.other)).toBeNull();
  });
});
