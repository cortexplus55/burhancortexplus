// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import {
  SHARE_DRAFT_EVENT, sharedDraft, sharedItem, type ShareItem,
} from "@/lib/platform/native-share-inbox";
import { NativeShareInbox } from "@/components/native/native-share-inbox";

const mocks = vi.hoisted(() => ({
  bridge: {
    peek: vi.fn(),
    read: vi.fn(),
    discard: vi.fn(async () => undefined),
    addListener: vi.fn(async () => ({ remove: async () => undefined })),
  },
  push: vi.fn(),
  route: "/ogretmen",
  native: true,
}));
vi.mock("next/navigation", () => ({ usePathname: () => mocks.route, useRouter: () => ({ push: mocks.push }) }));
vi.mock("@/lib/platform/native", () => ({ isNativeApp: () => mocks.native }));
vi.mock("@capacitor/core", () => ({
  Capacitor: { isPluginAvailable: (name: string) => name === "CortexShare" },
  registerPlugin: () => mocks.bridge,
}));
vi.mock("@capacitor/app", () => ({ App: { addListener: async () => ({ remove: async () => undefined }) } }));

const input = "%PDF-1.7\nshared";
const item: ShareItem = { id: "fe7a5575-dd3b-44db-a332-1a454bcb5abc", mime: "application/pdf", size: input.length };
const read = (path: string) => readFileSync(path, "utf8");

beforeEach(() => {
  mocks.native = true;
  mocks.route = "/ogretmen";
  mocks.bridge.peek.mockResolvedValue(item);
  mocks.bridge.read.mockResolvedValue({ data: btoa(input) });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
  document.documentElement.classList.remove("cx-locked");
});

describe("paylaşılan belge yalnızca yerel taslağa girer", () => {
  it("kimlik, biçim ve gerçek dosya boyutu denetlenir", () => {
    expect(sharedItem({ ...item, name: "başka.pdf", path: "/test" })).toEqual(item);
    for (const change of [
      { remainingMs: 0 }, { remainingMs: 600_001 }, { remainingMs: NaN },
      { id: "../file" }, { mime: "text/html" }, { mime: "image/svg+xml" }, { mime: "toString" },
      { size: 0 }, { size: NaN }, { size: 1.5 }, { size: 50 * 1024 * 1024 + 1 },
      { size: 15 * 1024 * 1024 + 1, mime: "image/jpeg" },
    ]) expect(sharedItem({ ...item, ...change })).toBeNull();
  });

  it("yanlış başlık, kısa veri veya iptal durumunda dosya oluşturmaz", async () => {
    const scope = new AbortController();
    mocks.bridge.read.mockResolvedValueOnce({ data: btoa("x".repeat(input.length)) });
    await expect(sharedDraft(mocks.bridge, item, scope.signal)).rejects.toThrow("unexpected_content");
    mocks.bridge.read.mockResolvedValueOnce({ data: btoa("%PDF-") });
    await expect(sharedDraft(mocks.bridge, item, scope.signal)).rejects.toThrow("unexpected_content");
    scope.abort();
    await expect(sharedDraft(mocks.bridge, item, scope.signal)).rejects.toThrow("cancelled");
    expect(mocks.bridge.read).toHaveBeenCalledTimes(2);
  });

  it("sınırdaki parçalar sırayla tek bir dosyaya dönüşür", async () => {
    const chunk = 128 * 1024;
    const photo = { ...item, mime: "image/jpeg" as const, size: chunk + 7 };
    mocks.bridge.read.mockResolvedValueOnce({ data: btoa("\xff\xd8\xff".padEnd(chunk, "a")) })
      .mockResolvedValueOnce({ data: btoa("b".repeat(7)) });
    const file = await sharedDraft(mocks.bridge, photo, new AbortController().signal);
    expect(file.type).toBe(photo.mime);
    expect(file.size).toBe(photo.size);
    expect(file.name).toBe("Paylaşılan fotoğraf.jpg");
    expect(mocks.bridge.read).toHaveBeenLastCalledWith({ id: item.id, offset: chunk });
  });

  it("öğrenci önizlemeyi seçene kadar içerik okunmaz, kabul edilince silinir, ağ çağrısı yok", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    const receive = vi.fn((event: Event) => event.preventDefault());
    window.addEventListener(SHARE_DRAFT_EVENT, receive, { once: true });
    render(<NativeShareInbox />);
    const button = await screen.findByRole("button", { name: "Taslakta önizle" });
    expect(mocks.bridge.read).not.toHaveBeenCalled();
    fireEvent.click(button);
    await waitFor(() => expect(mocks.bridge.discard).toHaveBeenCalledWith({ id: item.id }));
    expect(receive).toHaveBeenCalledOnce();
    expect((receive.mock.calls[0][0] as CustomEvent<File>).detail.name).toBe("Paylaşılan not.pdf");
    expect(fetch).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: "Taslakta önizle" })).toBeNull();
  });

  it("hedef hazır değilse taslak korunur, sil eylemi sadece o dosyayı kaldırır", async () => {
    render(<NativeShareInbox />);
    fireEvent.click(await screen.findByText("Taslakta önizle"));
    expect(await screen.findByText(/Önce açık eki/)).toBeTruthy();
    expect(mocks.bridge.discard).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Paylaşımı sil" }));
    await waitFor(() => expect(mocks.bridge.discard).toHaveBeenCalledWith({ id: item.id }));
  });

  it("başka bir sekmeden yalnızca kullanıcının dokunuşuyla öğretmen ekranına geçer", async () => {
    mocks.route = "/araclar";
    render(<NativeShareInbox />);
    fireEvent.click(await screen.findByText("Öğretmen ekranını aç"));
    expect(mocks.push).toHaveBeenCalledWith("/ogretmen");
    expect(mocks.bridge.read).not.toHaveBeenCalled();
    expect(mocks.bridge.discard).not.toHaveBeenCalled();
  });

  it("kayıt akışında göstermez ve çıkışta bekleyen dosyayı siler", async () => {
    mocks.route = "/kayit";
    render(<NativeShareInbox />);
    await waitFor(() => expect(mocks.bridge.peek).toHaveBeenCalled());
    expect(document.querySelector(".cx-share-inbox")).toBeNull();
    const form = document.createElement("form");
    form.action = "/api/auth/signout";
    document.body.append(form);
    fireEvent.submit(form);
    form.remove();
    await waitFor(() => expect(mocks.bridge.discard).toHaveBeenCalledWith({ id: item.id }));
    expect(mocks.bridge.read).not.toHaveBeenCalled();
  });

  it("dokuzuncu dakikada ilk kez görülen paylaşımın yalnız bir dakikası kalır", async () => {
    vi.useFakeTimers();
    mocks.bridge.peek.mockResolvedValue({ ...item, remainingMs: 60_000 });
    await act(async () => { render(<NativeShareInbox />); });
    expect(screen.getByText("Taslakta önizle")).toBeTruthy();
    mocks.bridge.peek.mockResolvedValue(null);
    await act(async () => { await vi.advanceTimersByTimeAsync(59_999); });
    expect(screen.getByText("Taslakta önizle")).toBeTruthy();
    await act(async () => { await vi.advanceTimersByTimeAsync(1); });
    expect(screen.queryByText("Taslakta önizle")).toBeNull();
    expect(mocks.bridge.read).not.toHaveBeenCalled();
  });

  it("eski köprü okuma sırasında süresi dolan dosyayı yeniden denetleyip gizler", async () => {
    render(<NativeShareInbox />);
    const button = await screen.findByText("Taslakta önizle");
    mocks.bridge.peek.mockResolvedValue(null);
    mocks.bridge.read.mockRejectedValueOnce(new Error("expired"));
    fireEvent.click(button);
    await waitFor(() => expect(screen.queryByText("Taslakta önizle")).toBeNull());
    expect(mocks.bridge.discard).not.toHaveBeenCalled();
  });

  it("web tarayıcısında köprü çalışmaz", () => {
    mocks.native = false;
    render(<NativeShareInbox />);
    expect(mocks.bridge.peek).not.toHaveBeenCalled();
  });
});

describe("yerel paylaşım hedefleri", () => {
  it("Android tek paylaşım, content URI ve geçici okuma yetkisi ister", () => {
    const manifest = read("android/app/src/main/AndroidManifest.xml");
    const entry = read("android/app/src/main/java/app/cortexplus/mobile/CortexSharePlugin.java");
    expect(manifest).toContain("android.intent.action.SEND");
    expect(manifest).not.toMatch(/EXTERNAL_STORAGE|SEND_MULTIPLE/);
    expect(entry).toContain("SCHEME_CONTENT");
    expect(entry).toContain("FLAG_GRANT_READ_URI_PERMISSION");
    expect(entry).toContain("checkUriPermission");
    expect(entry).toContain("SystemClock.elapsedRealtime()");
    expect(entry).toContain('result.put("remainingMs"');
    expect(read("android/app/src/main/java/app/cortexplus/mobile/MainActivity.java")).toContain("registerPlugin(CortexSharePlugin.class)");
  });

  it("iOS uzantısı App Group ile çalışır, ana uygulamayı özel API ile açmaz", () => {
    const project = read("ios/App/App.xcodeproj/project.pbxproj");
    const ext = read("ios/App/CortexShare/ShareViewController.swift");
    const info = read("ios/App/CortexShare/Info.plist");
    expect(info).toContain("com.apple.share-services");
    expect(info).toContain("com.adobe.pdf");
    expect(info).toContain("public.image");
    expect(info).not.toContain("TRUEPREDICATE");
    expect(read("ios/App/CortexShare/CortexShare.entitlements")).toContain("group.app.cortexplus.mobile");
    expect(project).toContain("CortexShareExtension.appex in Embed Foundation Extensions");
    expect(project.match(/PRODUCT_BUNDLE_IDENTIFIER = app\.cortexplus\.mobile\.share;/g)).toHaveLength(2);
    expect(project.match(/ShareInbox.swift in Sources \*\//g)).toHaveLength(4);
    expect(project).toContain("CortexSharePlugin.swift in Sources");
    expect(read("ios/App/App/CortexSharePlugin.swift")).toContain('"remainingMs": remaining');
    expect(ext).not.toMatch(/UIApplication|URLSession|URLRequest/);
    expect(ext).toContain("completeFileProtection");
  });
});
