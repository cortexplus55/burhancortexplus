/**
 * @vitest-environment jsdom
 *
 * Mobil uygulama, açılış ve giriş kırıkları (10 Aralık 2026, PR-1; Burhan'ın Android ekran kaydından):
 * 1. Açılış ekranı ilk anlamlı boyamada kalkar; tutan parça varken kalkmaz; üst sınır 4 sn. Zemin #050506.
 * 2–3. Karşılamanın ekran kartı yükü: her karede yeniden çizilen ve katman açan animasyonlar yok (zayıf Android
 *    telefonda ana düğme, sayfa ve karartma parça parça çiziliyordu); akış açıkken arkadaki sayfa çizilmez.
 * 5. Çerez bandı uygulamada yok; web'de bugünkü gibi.
 * 6. Giriş sonrası açılış: hesabı tanıdığımız öğrenciye seviye ve ilk adım sorulmaz.
 * 7. Bildirim izni ve cihaz kaydı süreyle sınırlı; asılı kalmaz.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render } from "@testing-library/react";

const native = vi.hoisted(() => ({ on: true, platform: "android" as "android" | "ios" | "web" }));
vi.mock("@/lib/platform/native", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/platform/native")>();
  return { ...actual, isNativeApp: () => native.on, getNativePlatform: () => (native.on ? native.platform : "web") };
});

const push = vi.hoisted(() => ({
  request: vi.fn(() => new Promise<{ receive: string }>(() => undefined)),
  register: vi.fn(() => new Promise<void>(() => undefined)),
}));
vi.mock("@capacitor/push-notifications", () => ({
  PushNotifications: {
    requestPermissions: () => push.request(),
    register: () => push.register(),
    checkPermissions: async () => ({ receive: "prompt" }),
  },
}));
vi.mock("@/lib/platform/native-device", () => ({
  cortexDevice: async () => ({ pushAvailable: async () => ({ available: true }) }),
}));

const read = (file: string) => readFileSync(path.join(process.cwd(), file), "utf8");

beforeEach(() => {
  native.on = true;
  native.platform = "android";
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.clearAllMocks();
  window.localStorage.clear();
  document.cookie = "cp_consent=; max-age=0; path=/";
});

describe("1. açılış ekranı ilk anlamlı boyamada kalkar", () => {
  it("tutan parça varken kalkmaz; bırakılınca kalkar; kabuk hazır demeden kalkmaz", async () => {
    const splash = await import("@/lib/platform/native-splash");
    const hide = vi.fn(async () => undefined);
    splash.resetSplashForTests(hide);
    vi.useFakeTimers();
    splash.holdSplash("first-run");
    splash.splashBootReady();
    expect(hide).not.toHaveBeenCalled();
    splash.releaseSplash("first-run");
    expect(hide).toHaveBeenCalledTimes(1);
    expect(splash.splashHidden()).toBe(true);
    // Kalktıktan sonra yeni tutma yok sayılır.
    splash.holdSplash("onboarding");
    expect(splash.splashHolds()).toEqual([]);

    splash.resetSplashForTests(hide);
    splash.releaseSplash("hiç-tutulmadı");
    expect(hide).toHaveBeenCalledTimes(1);
    splash.splashBootReady();
    expect(hide).toHaveBeenCalledTimes(2);
  });

  it("üst sınır: tutan bırakmasa da sayfa açılışından 4 sn sonra kalkar", async () => {
    const splash = await import("@/lib/platform/native-splash");
    const hide = vi.fn(async () => undefined);
    splash.resetSplashForTests(hide);
    vi.useFakeTimers();
    vi.spyOn(performance, "now").mockReturnValue(1000);
    splash.holdSplash("onboarding");
    splash.splashBootReady();
    vi.advanceTimersByTime(2999);
    expect(hide).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(hide).toHaveBeenCalledTimes(1);
    expect(splash.SPLASH_MAX_MS).toBe(4000);
  });

  it("yerel yapılandırma: zemin #050506, en çok 4 sn; kabuk ekranı doğrudan kapatmaz", () => {
    const config = read("capacitor.config.ts");
    expect(config).toContain('const BACKGROUND = "#050506";');
    expect(config).toMatch(/launchShowDuration: 4000,/);
    expect(read("android/app/src/main/res/values/ic_launcher_background.xml")).toContain('<color name="cx_background">#050506</color>');
    expect(read("mobile/www/offline.html")).toContain("background: #050506;");
    const bootstrap = read("src/components/native/native-bootstrap.tsx");
    expect(bootstrap).toContain("afterPaint(splashBootReady)");
    expect(bootstrap).not.toContain("SplashScreen.hide(");
    const gate = read("src/components/native/native-first-run-gate.tsx");
    expect(gate).toContain("holdSplash(SPLASH_KEY)");
    expect(read("src/components/native/native-onboarding.tsx")).toContain("holdSplash(SPLASH_KEY)");
  });
});

describe("2–3. karşılamanın ekran kartı yükü", () => {
  const css = read("src/styles/first-run.css").replace(/\s+/g, " ");

  it("her karede yeniden çizdiren animasyonlar yok: arka plan konumu, çizgi kesiği, iplik başına dalgalanma", () => {
    expect(css).not.toMatch(/@keyframes cpfr-dr \{ to \{ background-position/);
    expect(css).toMatch(/@keyframes cpfr-dr \{ to \{ transform: translateX\(/);
    expect(css).not.toMatch(/\.cpfr \.amb \.pu \{[^}]*stroke-dash/);
    expect(css).toMatch(/@keyframes cpfr-pu \{ from \{ offset-distance: 0%; \} to \{ offset-distance: 100%; \} \}/);
    expect(css).not.toMatch(/\.cpfr \.amb \.sd path \{[^}]*animation/);
    expect(css).toMatch(/\.cpfr \.amb \.sd \{ transform-origin: center; animation: cpfr-fl/);
    // Atımlar SVG çizgisi değil, kendi katmanında kayan küçük öğe.
    const ribbon = read("src/components/native/first-run/ribbon.tsx");
    expect(ribbon).toMatch(/<span key=\{pulse\.d\} className="pu" style=\{\{ offsetPath:/);
    expect(ribbon).not.toMatch(/pathLength=\{1000\}/);
  });

  it("akış açıkken arkadaki sayfa çizilmez; çerez bandı uygulamada gizli", () => {
    const nativeCss = read("src/styles/native-app.css").replace(/\s+/g, " ");
    expect(nativeCss).toContain("html.cx-native body:has(> .cpfr) > :not(.cpfr):not(:has(.cp-legal-dialog)) { visibility: hidden; content-visibility: hidden; }");
    expect(nativeCss).toContain("html.cx-native [data-cookie-banner] { display: none !important; }");
  });

  it("sayfa: tek konum ve tek hareket (aşağıdan yukarı, aynı yoldan iniş), her şeyin üstünde", () => {
    expect(css).toMatch(/\.cpfr \.sheet \{[^}]*z-index: 21;[^}]*animation: cpfr-shu 0\.38s/);
    expect(css).toMatch(/\.cpfr \.sheet\.out \{ animation: cpfr-shd 0\.36s/);
    expect(css).toMatch(/@keyframes cpfr-shu \{ from \{ transform: translateY\(100%\); opacity: 0; \} \}/);
    expect(css).toMatch(/\.cpfr \.scrim \{[^}]*z-index: 20;/);
    expect(css).toMatch(/\.cpfr \.sheet \{ bottom: calc\(8px \+ var\(--fr-kb, 0px\)\);/);
  });
});

describe("5. çerez bandı", () => {
  it("uygulamada çizilmez; web'de çizilir", async () => {
    vi.doMock("next/navigation", () => ({ usePathname: () => "/giris" }));
    const { CookieBanner } = await import("@/components/legal/cookie-banner");
    const app = render(<CookieBanner />);
    await act(async () => undefined);
    expect(app.container.querySelector("[data-cookie-banner]")).toBeNull();
    app.unmount();
    native.on = false;
    const web = render(<CookieBanner />);
    await act(async () => undefined);
    expect(web.container.querySelector("[data-cookie-banner]")).not.toBeNull();
  });
});

describe("6. giriş sonrası açılış kararı", () => {
  it("tanıdığımız öğrenciye seviye ve ilk adım yok; okunamazsa açılmaz", async () => {
    const { onboardingSteps } = await import("@/lib/platform/native-onboarding");
    const base = { done: false, hasStart: false, hasFirstRunAnswers: false, permission: "prompt" as const };
    const blank = { gradeLevel: null, learningGoal: null, hasPrep: false };
    expect(onboardingSteps({ ...base, profile: blank })).toEqual([0, 1, 2]);
    expect(onboardingSteps({ ...base, profile: blank, permission: "granted" })).toEqual([0, 1]);
    expect(onboardingSteps({ ...base, profile: { ...blank, hasPrep: true } })).toEqual([2]);
    expect(onboardingSteps({ ...base, profile: { ...blank, hasPrep: true }, permission: "granted" })).toEqual([]);
    expect(onboardingSteps({ ...base, profile: { gradeLevel: "12. sınıf", learningGoal: "YKS hazırlık", hasPrep: false } })).toEqual([2]);
    // Yalnız sınıf yetmez: hedef de gerekir.
    expect(onboardingSteps({ ...base, profile: { gradeLevel: "12. sınıf", learningGoal: null, hasPrep: false } })).toEqual([0, 1, 2]);
    expect(onboardingSteps({ ...base, profile: blank, hasFirstRunAnswers: true })).toEqual([2]);
    expect(onboardingSteps({ ...base, profile: null })).toEqual([]);
    expect(onboardingSteps({ ...base, profile: { ...blank, hasPrep: null } })).toEqual([2]);
    expect(onboardingSteps({ ...base, profile: blank, done: true })).toEqual([]);
    // İlk açılışta seçilen adım: kendisi, izin sorulabiliyorsa bildirim de.
    expect(onboardingSteps({ ...base, profile: null, hasStart: true })).toEqual([3, 2]);
    expect(onboardingSteps({ ...base, profile: null, hasStart: true, done: true })).toEqual([3]);
  });

  it("uç hazırlık sayısını okur; deneme ve hedef kaydı sayılmaz", () => {
    const route = read("src/app/api/app/onboarding/route.ts");
    expect(route).toContain('.from("exam_preps")');
    expect(route).toContain('.not("exam_type", "in", "(deneme,hedef)")');
    expect(route).toContain("hasPrep: preps.error ? null : (preps.count ?? 0) > 0");
  });
});

describe("7. bildirim izni asılı kalmaz", () => {
  it("izin sorusu 3 sn'de, cihaz kaydı 2 sn'de bırakılır; izin sonradan gelirse kayıt arkada", async () => {
    const { requestPushPermission, PUSH_PERMISSION_WAIT_MS, PUSH_REGISTER_WAIT_MS } = await import("@/lib/platform/native-push");
    expect(PUSH_PERMISSION_WAIT_MS).toBe(3000);
    expect(PUSH_REGISTER_WAIT_MS).toBe(2000);
    vi.useFakeTimers();

    // İzin cevapsız: 3 sn sonra false.
    let late: (value: { receive: string }) => void = () => undefined;
    push.request.mockImplementationOnce(() => new Promise((resolve) => (late = resolve)));
    const first = requestPushPermission();
    await vi.advanceTimersByTimeAsync(PUSH_PERMISSION_WAIT_MS);
    await expect(first).resolves.toBe(false);
    // Cevap sonradan "izin" gelince kayıt arkada yapılır.
    late({ receive: "granted" });
    await vi.advanceTimersByTimeAsync(10);
    expect(push.register).toHaveBeenCalledTimes(1);

    // İzin verildi ama kayıt asılı: 2 sn sonra true.
    push.request.mockImplementationOnce(async () => ({ receive: "granted" }));
    const second = requestPushPermission();
    await vi.advanceTimersByTimeAsync(PUSH_REGISTER_WAIT_MS);
    await expect(second).resolves.toBe(true);

    // Reddedildi: hemen false, kayıt yok.
    push.register.mockClear();
    push.request.mockImplementationOnce(async () => ({ receive: "denied" }));
    await expect(requestPushPermission()).resolves.toBe(false);
    expect(push.register).not.toHaveBeenCalled();
  });
});
