// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { FIRST_RUN_SHORT_STEPS, STEP, shortNextStep, shortSegmentFill } from "@/lib/platform/first-run";
import { buildMobileConfig } from "@/lib/platform/mobile-config";
import { FIRST_SCREEN_EXTRAS, SAMPLE_BOARD_HREF, SAMPLE_LESSON_HREF, topicChips, topicSetupHref } from "@/lib/mobile/first-screen";
import { parseFirstRunMetric } from "@/lib/platform/first-run-metric-input";
import { buildFunnel } from "@/lib/admin/first-run-funnel";
import { MobileFirstScreen } from "@/components/mobile/mobile-first-screen";
import { UI_V2_KEYS } from "@/lib/ui-v2/flags";

/*
  U1 (17 Aralık 2026, yol haritası; bayrak `ui.v2.ilkdeneyim`, kapalı): kısa ilk açılış (5 adım), kayıttan sonraki ilk
  ekranın ekleri (konu kutusu, ders çipleri, fotoğraf ipucu, "Örneği dene" 0 Kredi) ve web hunisi. Bayrak kapalıyken
  bugünkü 12 adım ve bugünkü ilk ekran.
*/

const push = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, replace: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/ogretmen",
}));

afterEach(() => {
  cleanup();
  push.mockReset();
});

const read = (path: string) => readFileSync(path, "utf8").replace(/\r\n/g, "\n");

describe("kısa ilk açılış", () => {
  it("beş adım: karşılama, ad, hedef, ayrıntı, sınav ve dersler; sonra kayıt sayfası", () => {
    expect(FIRST_RUN_SHORT_STEPS).toEqual([STEP.welcome, STEP.name, STEP.goal, STEP.detail, STEP.focus]);
    expect(shortNextStep(STEP.welcome)).toBe(STEP.name);
    expect(shortNextStep(STEP.detail)).toBe(STEP.focus);
    expect(shortNextStep(STEP.focus)).toBeNull();
    expect(shortSegmentFill(STEP.goal)).toMatchObject({ index: 2, fills: [100, 100, 60, 0, 0] });
  });

  it("yapılandırma genel bayraktan; verilmezse bugünkü 12 adım", () => {
    expect(buildMobileConfig("ios", "1.0", {}).firstRunShort).toBe(false);
    expect(buildMobileConfig("ios", "1.0", {}, null, { firstRunShort: true }).firstRunShort).toBe(true);
    const route = read("src/app/api/mobile/config/route.ts");
    expect(route).toContain('const FIRST_RUN_SHORT_FLAG = "ui.v2.ilkdeneyim";');
    expect(route).toContain("return await isFeatureEnabled(createServiceClient(), FIRST_RUN_SHORT_FLAG, null);");
    const flow = read("src/components/native/first-run/native-first-run.tsx");
    expect(flow).toContain("setShortFlow(Boolean(config?.firstRunShort));");
    expect(flow).toContain("const following = nextStep(step, latest.current.answers.goal, shortFlowRef.current);");
  });
});

describe("ilk ekranın ekleri", () => {
  it("konu kutusu sohbetli kurulumu açar; boş ya da tek harf açmaz", () => {
    expect(topicSetupHref("  Hücre   bölünmesi ")).toBe(`/deneme-sinavlari/olustur?istem=${encodeURIComponent("Hücre bölünmesi")}`);
    expect(topicSetupHref("a")).toBeNull();
    expect(topicSetupHref("")).toBeNull();
  });

  it("çipler ders adıdır: ilk açılışta seçilen dersler, yoksa hedefin dersleri; en çok 6", () => {
    const fallback = topicChips(null);
    expect(fallback.length).toBeGreaterThan(0);
    expect(fallback.length).toBeLessThanOrEqual(6);
    expect(topicChips({ goal: "", subjects: ["bilinmeyen"] })).toEqual(fallback);
  });

  it("bayrak kapalıyken ekler yok; açıkken kutu, çip, ipucu ve 0 Kredi örnekler", () => {
    const { rerender } = render(<MobileFirstScreen levelLabel="YKS" curriculumHref="/mufredat" giftGranted />);
    expect(screen.queryByLabelText(FIRST_SCREEN_EXTRAS.topicLabel)).toBeNull();
    expect(screen.queryByText(FIRST_SCREEN_EXTRAS.photoTip)).toBeNull();
    rerender(<MobileFirstScreen levelLabel="YKS" curriculumHref="/mufredat" giftGranted extras />);
    expect(screen.getByText(FIRST_SCREEN_EXTRAS.photoTip)).toBeTruthy();
    const input = screen.getByLabelText(FIRST_SCREEN_EXTRAS.topicLabel) as HTMLInputElement;
    const start = screen.getByRole("button", { name: FIRST_SCREEN_EXTRAS.topicStart }) as HTMLButtonElement;
    expect(start.disabled).toBe(true);
    const chip = screen.getAllByRole("button").find((node) => node.className.includes("cxm-first-chip"))!;
    fireEvent.click(chip);
    expect(input.value).toBe(`${chip.textContent}: `);
    fireEvent.change(input, { target: { value: "Türev" } });
    fireEvent.click(start);
    expect(push).toHaveBeenCalledWith(`/deneme-sinavlari/olustur?istem=${encodeURIComponent("Türev")}`);
    expect(screen.getByRole("link", { name: /Örnek dersi incele/ }).getAttribute("href")).toBe(SAMPLE_LESSON_HREF);
    expect(screen.getByRole("link", { name: /Tahta demosunu izle/ }).getAttribute("href")).toBe(SAMPLE_BOARD_HREF);
  });

  it("öğretmen ekranı ekleri bayrakla ve yalnız ilk ekran çizilecekken okur", () => {
    const page = read("src/app/ogretmen/page.tsx");
    expect(page).toContain('const firstExtras = firstPlan ? await uiV2("ilkdeneyim", user.id) : false;');
    expect(page).toContain("extras={firstExtras}");
    expect(UI_V2_KEYS).toContain("ilkdeneyim");
    expect(read("src/app/admin/feature-flags/page.tsx")).toContain('key: "ui.v2.ilkdeneyim"');
  });
});

describe("web hunisi", () => {
  it("web platformu kabul edilir; tablo göçü CHECK'i genişletir; rota bayrakla yazar", () => {
    expect(parseFirstRunMetric({ step: "welcome", platform: "web" })).toEqual({ step: "welcome", platform: "web" });
    expect(parseFirstRunMetric({ step: "welcome", platform: "desktop" })).toBeNull();
    expect(read("supabase/migrations/20261217190000_first_run_metric_web.sql")).toContain("CHECK (platform IN ('ios', 'android', 'web'))");
    const metric = read("src/app/api/app/first-run-metric/route.ts");
    expect(metric).toContain('if (input.platform === "web" && !(await webCountingOn())) {');
    expect(metric).toContain('return await isFeatureEnabled(createServiceClient(), "ui.v2.ilkdeneyim", null);');
    expect(read("src/app/kayit/signup-wizard.tsx")).toContain('reportWebSignupStep(step === "account" ? "save" : "welcome");');
  });

  it("kokpit hunisi web'i ayrı sayar ve toplama katar", () => {
    const funnel = buildFunnel([
      { day: "2026-12-17", platform: "ios", step: "welcome", count: 3 },
      { day: "2026-12-17", platform: "web", step: "welcome", count: 2 },
      { day: "2026-12-17", platform: "web", step: "save", count: 1 },
    ]);
    const welcome = funnel.find((row) => row.step === "welcome")!;
    expect(welcome).toMatchObject({ ios: 3, android: 0, web: 2, total: 5, share: 100 });
    expect(funnel.find((row) => row.step === "save")).toMatchObject({ web: 1, total: 1, share: 20 });
  });
});
