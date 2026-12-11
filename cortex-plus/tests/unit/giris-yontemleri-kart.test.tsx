// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

/* Ayarlar → Giriş yöntemleri kartı (G-3; güvenli akış G-4, 11 Aralık 2026): pencere, kimlik doğrulama, kilit, dönüş satırı. */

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
import { ACCOUNT_SECURITY_COPY, ACCOUNT_SECURITY_ERROR } from "@/lib/auth/account-security-copy";

const rows = (providers: string[], manualLinking = true) =>
  signInMethodRows({
    identities: providers.map((provider) => ({ provider, identity_data: { email: "elif@example.com" } })),
    email: "elif@example.com",
    manualLinking,
    enabled: { google: true, apple: true },
  });

type Reply = { status: number; body: Record<string, unknown> };
let replies: Record<string, Reply[]> = {};
const calledPaths: { path: string; body: unknown }[] = [];
const reply = (path: string, ...items: Reply[]) => (replies[path] = items);

beforeEach(() => {
  calls.native_app = false;
  replies = {};
  calledPaths.length = 0;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (path: string, init?: RequestInit) => {
      calledPaths.push({ path, body: init?.body ? JSON.parse(String(init.body)) : null });
      const next = replies[path]?.shift() ?? { status: 200, body: { ok: true } };
      return new Response(JSON.stringify(next.body), { status: next.status });
    }),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  calls.web.mockClear();
  calls.native.mockClear();
  calls.refresh.mockClear();
  window.history.replaceState(null, "", "/");
});

const METHODS = { password: true, code: true, emailHint: "el•••@example.com" };

describe("giriş yöntemleri kartı", () => {
  it("Bağla önce ne olacağını anlatır; Devam et izin alır ve sağlayıcıya gider", async () => {
    render(<SignInMethodsCard rows={rows(["email"])} nativeOAuth={false} appleNative={false} />);
    expect(screen.getAllByText(SIGN_IN_METHODS_COPY.linked)).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: `Google: ${SIGN_IN_METHODS_COPY.link}` }));
    expect(await screen.findByText(ACCOUNT_SECURITY_COPY.linkTitle("google"))).toBeTruthy();
    expect(calls.web).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: ACCOUNT_SECURITY_COPY.linkStart }));
    await vi.waitFor(() => expect(calls.web).toHaveBeenCalledWith("google", "/ayarlar", { link: true }));
    expect(calledPaths[0]).toEqual({ path: "/api/auth/identity/link-start", body: { provider: "google" } });
    expect(screen.getByText(SIGN_IN_METHODS_COPY.lastMethod)).toBeTruthy();
  });

  it("kimlik doğrulaması istenirse şifre sorulur; doğrulanınca bağlama kendiliğinden sürer", async () => {
    reply("/api/auth/identity/link-start", { status: 403, body: { error: "reauth_required", methods: METHODS } }, { status: 200, body: { ok: true } });
    reply("/api/auth/reauth", { status: 400, body: { error: "wrong_password" } }, { status: 200, body: { ok: true } });
    render(<SignInMethodsCard rows={rows(["email"])} nativeOAuth={false} appleNative={false} />);
    fireEvent.click(screen.getByRole("button", { name: `Apple: ${SIGN_IN_METHODS_COPY.link}` }));
    fireEvent.click(await screen.findByRole("button", { name: ACCOUNT_SECURITY_COPY.linkStart }));
    const field = await screen.findByLabelText(ACCOUNT_SECURITY_COPY.passwordLabel);
    expect(screen.getByText(ACCOUNT_SECURITY_COPY.reauthTitle)).toBeTruthy();
    fireEvent.change(field, { target: { value: "yanlis" } });
    fireEvent.click(screen.getByRole("button", { name: ACCOUNT_SECURITY_COPY.verify }));
    expect(await screen.findByText(ACCOUNT_SECURITY_ERROR.wrong_password)).toBeTruthy();
    fireEvent.change(field, { target: { value: "dogru" } });
    fireEvent.click(screen.getByRole("button", { name: ACCOUNT_SECURITY_COPY.verify }));
    await vi.waitFor(() => expect(calls.web).toHaveBeenCalledWith("apple", "/ayarlar", { link: true }));
    expect(calledPaths.map((call) => call.path)).toEqual([
      "/api/auth/identity/link-start",
      "/api/auth/reauth",
      "/api/auth/reauth",
      "/api/auth/identity/link-start",
    ]);
  });

  it("şifre yerine e-posta kodu: gönder, yaz, doğrula", async () => {
    reply("/api/auth/identity/link-start", { status: 403, body: { error: "reauth_required", methods: METHODS } });
    reply("/api/auth/reauth", { status: 200, body: { ok: true, resendIn: 30, emailHint: "el•••@example.com" } }, { status: 200, body: { ok: true } });
    render(<SignInMethodsCard rows={rows(["email"])} nativeOAuth={false} appleNative={false} />);
    fireEvent.click(screen.getByRole("button", { name: `Google: ${SIGN_IN_METHODS_COPY.link}` }));
    fireEvent.click(await screen.findByRole("button", { name: ACCOUNT_SECURITY_COPY.linkStart }));
    fireEvent.click(await screen.findByRole("button", { name: ACCOUNT_SECURITY_COPY.useCodeInstead }));
    fireEvent.click(screen.getByRole("button", { name: ACCOUNT_SECURITY_COPY.sendCode }));
    const field = await screen.findByLabelText(ACCOUNT_SECURITY_COPY.codeLabel);
    expect(screen.getByRole("button", { name: ACCOUNT_SECURITY_COPY.resendIn(30) })).toBeTruthy();
    fireEvent.change(field, { target: { value: "123 456" } });
    fireEvent.click(screen.getByRole("button", { name: ACCOUNT_SECURITY_COPY.verify }));
    await vi.waitFor(() => expect(calls.web).toHaveBeenCalled());
    expect(calledPaths[2]).toEqual({ path: "/api/auth/reauth", body: { method: "code", code: "123456" } });
  });

  it("Kaldır onaylanınca kaldırılır, sonuç satırı ve sayfa tazelenir", async () => {
    render(<SignInMethodsCard rows={rows(["email", "google"])} nativeOAuth={false} appleNative={false} />);
    fireEvent.click(screen.getByRole("button", { name: `Google: ${SIGN_IN_METHODS_COPY.unlink}` }));
    expect(await screen.findByText(ACCOUNT_SECURITY_COPY.unlinkTitle("google"))).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: ACCOUNT_SECURITY_COPY.unlinkConfirm }));
    await vi.waitFor(() => expect(calls.refresh).toHaveBeenCalled());
    expect(calledPaths[0]).toEqual({ path: "/api/auth/identity/unlink", body: { provider: "google" } });
    expect(screen.getByTestId("sign-in-methods-notice").textContent).toBe(ACCOUNT_SECURITY_COPY.unlinked("google"));
  });

  it("24 saatlik kilit nedeniyle anlatılır; günlük sınır yalnız Tamam bırakır", async () => {
    reply(
      "/api/auth/identity/unlink",
      { status: 409, body: { error: "recent_link_lock", provider: "apple", until: "2026-12-12T09:05:00Z" } },
      { status: 429, body: { error: "daily_limit" } },
    );
    render(<SignInMethodsCard rows={rows(["email", "google", "apple"])} nativeOAuth={false} appleNative={false} />);
    fireEvent.click(screen.getByRole("button", { name: `Google: ${SIGN_IN_METHODS_COPY.unlink}` }));
    fireEvent.click(await screen.findByRole("button", { name: ACCOUNT_SECURITY_COPY.unlinkConfirm }));
    expect(await screen.findByText(ACCOUNT_SECURITY_COPY.lockTitle)).toBeTruthy();
    expect(screen.getByText(/12 Aralık 12:05/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: ACCOUNT_SECURITY_COPY.ok }));
    await vi.waitFor(() => expect(screen.queryByText(ACCOUNT_SECURITY_COPY.lockTitle)).toBeNull());
    fireEvent.click(screen.getByRole("button", { name: `Google: ${SIGN_IN_METHODS_COPY.unlink}` }));
    fireEvent.click(await screen.findByRole("button", { name: ACCOUNT_SECURITY_COPY.unlinkConfirm }));
    expect(await screen.findByText(ACCOUNT_SECURITY_ERROR.daily_limit)).toBeTruthy();
    expect(screen.queryByRole("button", { name: ACCOUNT_SECURITY_COPY.unlinkConfirm })).toBeNull();
  });

  it("bağlamanın dönüşü tek satırla söylenir ve adres temizlenir", async () => {
    window.history.replaceState(null, "", "/ayarlar?baglama=baska-hesap&saglayici=google#giris-yontemleri");
    render(<SignInMethodsCard rows={rows(["email"])} nativeOAuth={false} appleNative={false} />);
    const notice = await screen.findByTestId("sign-in-methods-notice");
    expect(notice.textContent).toBe(ACCOUNT_SECURITY_COPY.linkResult("baska-hesap", "google"));
    expect(notice.getAttribute("role")).toBe("alert");
    expect(window.location.search).toBe("");
  });

  it("uygulamada güvenli pencere ister; MOBILE_NATIVE_OAUTH kapalıysa Bağla çizilmez", () => {
    calls.native_app = true;
    render(<SignInMethodsCard rows={rows(["email"])} nativeOAuth={false} appleNative={false} />);
    expect(screen.queryByRole("button", { name: `Google: ${SIGN_IN_METHODS_COPY.link}` })).toBeNull();
  });

  it("bağlama kapalıyken yalnız liste: Bağla ve Kaldır yok, son yöntem notu da yok", () => {
    render(<SignInMethodsCard rows={rows(["email", "google"], false)} nativeOAuth={false} appleNative={false} />);
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.queryByText(SIGN_IN_METHODS_COPY.lastMethod)).toBeNull();
  });

  it("şifresi olmayan hesapta Şifre belirle bağlantısı", () => {
    render(<SignInMethodsCard rows={rows(["apple"])} nativeOAuth={false} appleNative={false} />);
    expect(screen.getByRole("link", { name: SIGN_IN_METHODS_COPY.setPassword }).getAttribute("href")).toBe("/sifremi-unuttum");
  });
});
