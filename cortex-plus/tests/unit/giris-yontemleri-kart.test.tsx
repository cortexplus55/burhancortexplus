// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

/* Ayarlar → Giriş yöntemleri kartı (10 Aralık 2026, G-3): liste, Bağla, onaylı Kaldır, son yöntem notu. */

const calls = vi.hoisted(() => ({
  web: vi.fn(async (_provider: string, _next: string, _options?: { link?: boolean }) => "redirected"),
  native: vi.fn(async (_provider: string, _next: string, _options?: { link?: boolean }) => "opened"),
  refresh: vi.fn(),
  native_app: false,
}));

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: calls.refresh }) }));
vi.mock("@/lib/auth/oauth-start", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/auth/oauth-start")>()),
  startWebOAuth: calls.web,
}));
vi.mock("@/lib/platform/native-auth", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/platform/native-auth")>()),
  startNativeOAuth: calls.native,
}));
vi.mock("@/lib/platform/use-native-app", () => ({ useNativeApp: () => calls.native_app }));

import { SignInMethodsCard } from "@/components/settings/sign-in-methods-card";
import { SIGN_IN_METHODS_COPY, signInMethodRows } from "@/lib/auth/sign-in-methods";

const rows = (providers: string[], manualLinking = true) =>
  signInMethodRows({
    identities: providers.map((provider) => ({ provider, identity_data: { email: "elif@example.com" } })),
    email: "elif@example.com",
    manualLinking,
    enabled: { google: true, apple: true },
  });

beforeEach(() => {
  calls.native_app = false;
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ ok: true }), { status: 200 })));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  calls.web.mockClear();
  calls.native.mockClear();
  calls.refresh.mockClear();
});

describe("giriş yöntemleri kartı", () => {
  it("bağlı yöntemler 'Bağlı'; bağlanmamış sağlayıcıda Bağla web'de linkIdentity ile", async () => {
    render(<SignInMethodsCard rows={rows(["email"])} nativeOAuth={false} appleNative={false} />);
    expect(screen.getByText("E-posta ve şifre")).toBeTruthy();
    expect(screen.getAllByText(SIGN_IN_METHODS_COPY.linked)).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: `Google: ${SIGN_IN_METHODS_COPY.link}` }));
    await vi.waitFor(() => expect(calls.web).toHaveBeenCalledWith("google", "/ayarlar", { link: true }));
    expect(screen.getByText(SIGN_IN_METHODS_COPY.lastMethod)).toBeTruthy();
  });

  it("uygulamada güvenli pencere ister; MOBILE_NATIVE_OAUTH kapalıysa Bağla çizilmez", () => {
    calls.native_app = true;
    render(<SignInMethodsCard rows={rows(["email"])} nativeOAuth={false} appleNative={false} />);
    expect(screen.queryByRole("button", { name: `Google: ${SIGN_IN_METHODS_COPY.link}` })).toBeNull();
  });

  it("Kaldır onay penceresiyle; onaylanınca uç çağrılır ve sayfa tazelenir", async () => {
    render(<SignInMethodsCard rows={rows(["email", "google"])} nativeOAuth={false} appleNative={false} />);
    fireEvent.click(screen.getByRole("button", { name: `Google: ${SIGN_IN_METHODS_COPY.unlink}` }));
    expect(await screen.findByText(SIGN_IN_METHODS_COPY.confirmTitle("Google"))).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: SIGN_IN_METHODS_COPY.unlink }));
    await vi.waitFor(() => expect(calls.refresh).toHaveBeenCalled());
    const [url, init] = (fetch as unknown as ReturnType<typeof vi.fn>).mock.calls[0]!;
    expect(url).toBe("/api/auth/identity/unlink");
    expect(JSON.parse(String((init as RequestInit).body))).toEqual({ provider: "google" });
  });

  it("bağlama kapalıyken yalnız liste: Bağla ve Kaldır yok, son yöntem notu da yok", () => {
    render(<SignInMethodsCard rows={rows(["email", "google"], false)} nativeOAuth={false} appleNative={false} />);
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.queryByText(SIGN_IN_METHODS_COPY.lastMethod)).toBeNull();
  });

  it("şifresi olmayan hesapta 'Şifre belirle' bağlantısı", () => {
    render(<SignInMethodsCard rows={rows(["apple"])} nativeOAuth={false} appleNative={false} />);
    expect(screen.getByRole("link", { name: SIGN_IN_METHODS_COPY.setPassword }).getAttribute("href")).toBe("/sifremi-unuttum");
  });
});
