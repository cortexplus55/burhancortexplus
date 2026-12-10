// @vitest-environment jsdom
import { createHash } from "crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";

/*
  iPhone'da yerel Apple girişi (10 Aralık 2026, G-2): nonce, akış, ortak düğmenin yerel yolu seçmesi ve eski sürüme
  düşüş. Eklenti, Supabase istemcisi ve sayfa yönlendirmesi sahte; nonce ve sıra gerçek kodla.
*/

const env = vi.hoisted(() => ({ platform: "ios" as "ios" | "android" | "web", methods: new Set<string>() }));
const device = vi.hoisted(() => ({
  signInWithApple: vi.fn(async (_options: { nonce: string; scopes: string[] }) => ({}) as Record<string, unknown>),
  present: true,
}));
const supabase = vi.hoisted(() => ({
  signInWithIdToken: vi.fn(async (_input: Record<string, unknown>) => ({ data: {}, error: null as unknown })),
}));
const oauth = vi.hoisted(() => ({
  native: vi.fn(async (_provider: string, _next: string) => "opened" as string),
}));

vi.mock("@/lib/platform/native", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/platform/native")>();
  return { ...actual, isNativeApp: () => env.platform !== "web", getNativePlatform: () => env.platform };
});
vi.mock("@/lib/platform/native-device", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/platform/native-device")>();
  return {
    ...actual,
    nativePluginHasMethod: (method: string) => env.methods.has(method),
    cortexDevice: async () => (device.present ? { signInWithApple: device.signInWithApple } : {}),
  };
});
vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({ auth: supabase }) }));
vi.mock("@/lib/platform/native-auth", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/platform/native-auth")>();
  return { ...actual, startNativeOAuth: oauth.native };
});

import { SocialSignInButtons } from "@/components/auth/social-sign-in-buttons";
import {
  APPLE_NATIVE_SCOPES,
  PROVIDER_SESSION_ENDPOINT,
  appleNativeAvailable,
  createAppleNonce,
  startNativeApple,
} from "@/lib/auth/apple-native";
import { SOCIAL_SIGN_IN_COPY } from "@/lib/auth/sign-in-providers";

const assign = vi.fn();
const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) =>
  new Response(JSON.stringify({ redirect: "/onay?next=%2Fogretmen" }), { status: 200 }),
);

beforeEach(() => {
  env.platform = "ios";
  env.methods = new Set(["startAuthSession", "signInWithApple"]);
  device.present = true;
  device.signInWithApple.mockReset().mockResolvedValue({
    identityToken: "kimlik.belirteci.imza",
    authorizationCode: "c0de",
    givenName: "Elif",
    familyName: "Kaya",
  });
  supabase.signInWithIdToken.mockReset().mockResolvedValue({ data: {}, error: null });
  oauth.native.mockReset().mockResolvedValue("opened");
  fetchMock.mockClear();
  assign.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  Object.defineProperty(window, "location", { configurable: true, value: { ...window.location, assign } });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const flush = async () => {
  await act(async () => {
    for (let i = 0; i < 8; i += 1) await Promise.resolve();
  });
};

describe("nonce", () => {
  it("ham nonce 32 rastgele bayt; Apple'a giden SHA-256 özeti (küçük harfli onaltılık)", async () => {
    const a = await createAppleNonce();
    const b = await createAppleNonce();
    expect(a.raw).toMatch(/^[0-9a-f]{64}$/);
    expect(a.hashed).toBe(createHash("sha256").update(a.raw).digest("hex"));
    expect(a.raw).not.toBe(b.raw);
  });
});

describe("kullanılabilirlik", () => {
  it("yalnız iPhone, anahtar açık ve uygulama yöntemi taşıyorsa", () => {
    expect(appleNativeAvailable(true)).toBe(true);
    expect(appleNativeAvailable(false)).toBe(false);
    expect(appleNativeAvailable(undefined)).toBe(false);
    env.methods.delete("signInWithApple");
    expect(appleNativeAvailable(true)).toBe(false);
    env.methods.add("signInWithApple");
    env.platform = "android";
    expect(appleNativeAvailable(true)).toBe(false);
    env.platform = "web";
    expect(appleNativeAvailable(true)).toBe(false);
  });
});

describe("akış", () => {
  it("Apple'a özet, Supabase'e ham nonce; sunucunun yolu açılır", async () => {
    await expect(startNativeApple("/kayit/tamamla")).resolves.toBe("redirected");
    const sent = device.signInWithApple.mock.calls[0]![0];
    expect(sent.scopes).toEqual([...APPLE_NATIVE_SCOPES]);
    const call = supabase.signInWithIdToken.mock.calls[0]![0] as { provider: string; token: string; nonce: string };
    expect(call.provider).toBe("apple");
    expect(call.token).toBe("kimlik.belirteci.imza");
    expect(createHash("sha256").update(call.nonce).digest("hex")).toBe(sent.nonce);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe(PROVIDER_SESSION_ENDPOINT);
    expect(JSON.parse(String(init?.body))).toEqual({
      provider: "apple",
      next: "/kayit/tamamla",
      authorizationCode: "c0de",
      givenName: "Elif",
      familyName: "Kaya",
    });
    expect(assign).toHaveBeenCalledWith("/onay?next=%2Fogretmen");
  });

  it("vazgeçmek sessiz: Supabase'e gidilmez", async () => {
    device.signInWithApple.mockResolvedValueOnce({ cancelled: true });
    await expect(startNativeApple("/ogretmen")).resolves.toBe("cancelled");
    expect(supabase.signInWithIdToken).not.toHaveBeenCalled();
    expect(assign).not.toHaveBeenCalled();
  });

  it("belirteç yoksa, eklenti hata verirse ya da Supabase reddederse: başarısız, yönlenme yok", async () => {
    device.signInWithApple.mockResolvedValueOnce({ error: "no_token" });
    await expect(startNativeApple("/ogretmen")).resolves.toBe("failed");
    device.signInWithApple.mockRejectedValueOnce(new Error("kopuk"));
    await expect(startNativeApple("/ogretmen")).resolves.toBe("failed");
    supabase.signInWithIdToken.mockResolvedValueOnce({ data: {}, error: { code: "bad_jwt", status: 400 } });
    await expect(startNativeApple("/ogretmen")).resolves.toBe("failed");
    expect(fetchMock).not.toHaveBeenCalled();
    expect(assign).not.toHaveBeenCalled();
  });

  it("sunucu adımı düşerse oturum açık: next'e gidilir; sunucunun tehlikeli yolu kabul edilmez", async () => {
    fetchMock.mockRejectedValueOnce(new Error("ağ yok"));
    await startNativeApple("/kayit/tamamla");
    expect(assign).toHaveBeenLastCalledWith("/kayit/tamamla");
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ redirect: "//kotu.example" }), { status: 200 }));
    await startNativeApple("/ogretmen");
    expect(assign).toHaveBeenLastCalledWith("/ogretmen");
    fetchMock.mockResolvedValueOnce(new Response("{}", { status: 500 }));
    await startNativeApple("//kotu.example");
    expect(assign).toHaveBeenLastCalledWith("/ogretmen");
  });

  it("eski sürüm (yöntem yok): unavailable", async () => {
    device.present = false;
    await expect(startNativeApple("/ogretmen")).resolves.toBe("unavailable");
  });
});

describe("ortak düğme", () => {
  const apple = () => screen.getByRole("button", { name: SOCIAL_SIGN_IN_COPY.apple });

  it("iPhone + anahtar açık: Apple sistemin sayfasıyla; güvenli pencere açılmaz", async () => {
    render(<SocialSignInButtons providers={["apple", "google"]} appleNative next="/ogretmen" />);
    fireEvent.click(apple());
    await vi.waitFor(() => expect(assign).toHaveBeenCalled());
    expect(device.signInWithApple).toHaveBeenCalledTimes(1);
    expect(oauth.native).not.toHaveBeenCalled();
  });

  it("Google ve anahtar kapalıyken güvenli pencere (bugünkü akış)", async () => {
    render(<SocialSignInButtons providers={["apple", "google"]} next="/ogretmen" />);
    fireEvent.click(apple());
    await flush();
    expect(device.signInWithApple).not.toHaveBeenCalled();
    expect(oauth.native).toHaveBeenCalledWith("apple", "/ogretmen");
    cleanup();
    oauth.native.mockClear();
    render(<SocialSignInButtons providers={["apple", "google"]} appleNative next="/ogretmen" />);
    fireEvent.click(screen.getByRole("button", { name: SOCIAL_SIGN_IN_COPY.google }));
    await flush();
    expect(oauth.native).toHaveBeenCalledWith("google", "/ogretmen");
    expect(device.signInWithApple).not.toHaveBeenCalled();
  });

  it("uygulamanın eski sürümü yöntemi taşımıyorsa güvenli pencereye düşer", async () => {
    env.methods.delete("signInWithApple");
    render(<SocialSignInButtons providers={["apple"]} appleNative next="/ogretmen" />);
    fireEvent.click(apple());
    await flush();
    expect(device.signInWithApple).not.toHaveBeenCalled();
    expect(oauth.native).toHaveBeenCalledWith("apple", "/ogretmen");
  });

  it("vazgeçince düğmeler sessizce açılır; hata olursa tek cümle ve Tekrar dene", async () => {
    device.signInWithApple.mockResolvedValueOnce({ cancelled: true });
    render(<SocialSignInButtons providers={["apple"]} appleNative next="/ogretmen" />);
    fireEvent.click(apple());
    await vi.waitFor(() => expect(device.signInWithApple).toHaveBeenCalledTimes(1));
    await vi.waitFor(() => expect((apple() as HTMLButtonElement).disabled).toBe(false));
    expect(screen.queryByRole("alert")).toBeNull();

    supabase.signInWithIdToken.mockResolvedValueOnce({ data: {}, error: { code: "bad_jwt", status: 400 } });
    fireEvent.click(apple());
    await vi.waitFor(() => expect(screen.getByRole("alert").textContent).toContain(SOCIAL_SIGN_IN_COPY.failed));
    expect(screen.getByRole("button", { name: SOCIAL_SIGN_IN_COPY.retry })).toBeTruthy();
    expect(oauth.native).not.toHaveBeenCalled();
  });
});
