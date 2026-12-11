import path from "node:path";
import { expect, test, type Page } from "@playwright/test";

/*
  Mobil "Sor" çubuğu kaydırmaya duyarlı (11 Aralık 2026). Uygulama kimliğiyle ana ekran: aşağı kaydırınca çubuk 54 px'lik
  yuvarlağa iner, alt çubuğun soluna, onunla aynı dikey merkeze oturur; alt çubuk 54 + 10 px sağa daralır. Yukarı
  kaydırma ve sayfanın başı açar; yuvarlağa dokunmak yazılı sohbeti açar. Hareket azaltmada geçiş anlık. iPhone
  güvenli alanı (ana ekran çizgisi) CSS'teki `env(safe-area-inset-bottom)` 34 px'e çevrilerek denenir: Chromium o
  boşluğu kendisi veremiyor.

  Ana ekranın içeriği bugün kısa (390×844'te sayfa 39 px kayar, 80 px tabanının altında: çubuk hiç küçülmez). Uzun
  içeriği taklit etmek için test ana ekranın sonuna stil kuralıyla boş bir blok ekler (metin yok).
*/

const APP_ANDROID =
  "Mozilla/5.0 (Linux; Android 15; Pixel 8; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/141.0 Mobile Safari/537.36 CortexPlusApp/1 (android)";
const APP_IOS =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 CortexPlusApp/1 (ios)";
const ONBOARDING_STORAGE = "CapacitorStorage.cp.native.onboarding.v1";
const HOME = "/e2e/ana-ekran?mobil=1&hazirlik=1&plan=plus";
/** Morph 280 ms + 66 ms gecikme; yaylı eğrinin yerleşmesi için pay. */
const SETTLE_MS = 650;

async function prepare(page: Page) {
  await page.addInitScript((key) => {
    window.localStorage.setItem(key, "1");
    window.localStorage.setItem("cortex-gamification-v1", "1");
  }, ONBOARDING_STORAGE);
}

async function open(page: Page) {
  await prepare(page);
  await page.goto(HOME);
  await expect(page.locator("[data-mobile-home]")).toBeVisible({ timeout: 30_000 });
  await expect(page.locator("[data-native-onboarding-cover]")).toHaveCount(0, { timeout: 30_000 });
  // `document.fonts.ready` sözünü beklemek bu ortamda sonraki görüntüleri boş kareye düşürüyordu; durum yoklanır.
  await page.waitForFunction(() => document.fonts.status === "loaded");
  // Geliştirme sunucusunun köşe göstergesi yuvarlağın üstüne biner (üretimde yok). Uzun içerik: ana ekranın sonunda
  // boş blok (stil kuralı; React yeniden çizse de kalır).
  await page.addStyleTag({
    content: "nextjs-portal { display: none !important; } .cxm-home::after { content: ''; display: block; flex: none; height: 1200px; }",
  });
  await page.waitForTimeout(400);
}

async function shot(page: Page, name: string, outputPath: (name: string) => string) {
  const dir = process.env.GALERI_KLASOR;
  // Bu ortamda yüklemenin hemen ardından alınan görüntü ara sıra boş (kara) kare yakalıyor (çubuksuz "ilk ekran"
  // görüntüsünde de, bu değişiklikten önce de); kaydırmadan sonraki kareler sağlam. Görüntüler bu yüzden kaydırmadan
  // sonra alınır; iki kare beklenir.
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await page.screenshot({ path: dir ? path.join(dir, `${name}.png`) : outputPath(`${name}.png`) });
}

const collapsedBar = (page: Page) => page.locator(".cxm-askbar[data-collapsed]");

/** Gerçek kaydırma girdisi: tekerlek, imleç içeriğin ortasındayken (üst çubuğun ya da kenarın üstünde değil). */
async function wheel(page: Page, deltaY: number) {
  const viewport = page.viewportSize()!;
  await page.mouse.move(viewport.width / 2, viewport.height / 2);
  await page.mouse.wheel(0, deltaY);
}

async function scrollTo(page: Page, top: number) {
  await page.evaluate((y) => window.scrollTo({ top: y, behavior: "instant" }), top);
}

async function geometry(page: Page) {
  return page.evaluate(() => {
    const box = (selector: string) => document.querySelector(selector)!.getBoundingClientRect();
    const ask = box(".cxm-askbar");
    const ring = box(".cxm-askbar-ring");
    const tray = box(".cp-sor-bottomnav-tray");
    const plus = box(".cp-sor-bottomnav-plus");
    const main = box(".cxm-askbar-main");
    const tabs = [...document.querySelectorAll<HTMLElement>(".cp-sor-bottomnav-link")].map((node) => node.getBoundingClientRect());
    const text = document.querySelector<HTMLElement>(".cxm-askbar-text")!;
    const mic = document.querySelector<HTMLElement>(".cxm-askbar-mic")!;
    return {
      vw: window.innerWidth,
      vh: window.innerHeight,
      ask: { left: ask.left, right: ask.right, top: ask.top, bottom: ask.bottom, width: ask.width, height: ask.height, cy: ask.top + ask.height / 2, cx: ask.left + ask.width / 2 },
      ring: { cx: ring.left + ring.width / 2, cy: ring.top + ring.height / 2 },
      tray: { left: tray.left, right: tray.right, top: tray.top, cy: tray.top + tray.height / 2 },
      plus: { left: plus.left, cy: plus.top + plus.height / 2 },
      main: { width: main.width, height: main.height },
      minTab: Math.min(...tabs.map((rect) => Math.min(rect.width, rect.height))),
      textOpacity: Number(getComputedStyle(text).opacity),
      micVisible: getComputedStyle(mic).visibility === "visible" && Number(getComputedStyle(mic).opacity) > 0,
      overflow: document.documentElement.scrollWidth - window.innerWidth,
      rootState: document.documentElement.getAttribute("data-askbar-state"),
    };
  });
}

/** Yuvarlak ve alt çubuk: aynı hizada, üst üste binmeden, dokunma alanları yerinde. */
function expectCollapsed(geo: Awaited<ReturnType<typeof geometry>>) {
  expect(Math.round(geo.ask.width)).toBe(54);
  expect(Math.round(geo.ask.height)).toBe(54);
  expect(Math.round(geo.ask.left)).toBe(12);
  expect(Math.abs(geo.ask.cy - geo.tray.cy)).toBeLessThanOrEqual(1);
  expect(Math.abs(geo.ask.cy - geo.plus.cy)).toBeLessThanOrEqual(1);
  expect(Math.abs(geo.ring.cx - geo.ask.cx)).toBeLessThanOrEqual(1);
  expect(Math.abs(geo.ring.cy - geo.ask.cy)).toBeLessThanOrEqual(1);
  expect(Math.round(geo.tray.left - geo.ask.right)).toBe(10);
  expect(geo.tray.right).toBeLessThanOrEqual(geo.plus.left);
  expect(geo.main.width).toBeGreaterThanOrEqual(44);
  expect(geo.main.height).toBeGreaterThanOrEqual(44);
  expect(geo.minTab).toBeGreaterThanOrEqual(44);
  expect(geo.textOpacity).toBe(0);
  expect(geo.micVisible).toBe(false);
  expect(geo.overflow).toBeLessThanOrEqual(0);
  expect(geo.rootState).toBe("collapsed");
}

function expectOpen(geo: Awaited<ReturnType<typeof geometry>>) {
  expect(Math.round(geo.ask.width)).toBe(geo.vw - 24);
  expect(Math.round(geo.ask.left)).toBe(12);
  expect(Math.round(geo.tray.top - geo.ask.bottom)).toBe(12);
  expect(Math.round(geo.tray.left)).toBe(12);
  expect(geo.textOpacity).toBe(1);
  expect(geo.micVisible).toBe(true);
  expect(geo.rootState).toBe("open");
}

for (const size of [
  { width: 360, height: 800 },
  { width: 390, height: 844 },
  { width: 430, height: 932 },
] as const) {
  test.describe(`soru çubuğu kaydırmada ${size.width}×${size.height}`, () => {
    test.use({ userAgent: APP_ANDROID, viewport: size, hasTouch: true, isMobile: true, colorScheme: "dark" });

    test("aşağı kaydır → yuvarlak + alt çubuk hizalı; yukarı kaydır → açık; sayfanın başı → açık", async ({ page }, testInfo) => {
      await open(page);
      const before = await geometry(page);
      expectOpen(before);

      await wheel(page, 420);
      await expect(collapsedBar(page)).toHaveCount(1);
      await page.waitForTimeout(SETTLE_MS);
      expectCollapsed(await geometry(page));
      await expect(page.getByRole("button", { name: "Öğretmenine sor" })).toBeVisible();
      await expect(page.getByRole("button", { name: "Sesli konuş" })).toHaveCount(0);
      await shot(page, `sor-cubugu-kapali-${size.width}`, (name) => testInfo.outputPath(name));

      // 12 px'ten kısa yukarı hareket titretmez; 12 px'i aşan açar.
      const y = await page.evaluate(() => window.scrollY);
      await scrollTo(page, y - 8);
      await page.waitForTimeout(150);
      await expect(collapsedBar(page)).toHaveCount(1);
      await scrollTo(page, y - 24);
      await expect(collapsedBar(page)).toHaveCount(0);
      await page.waitForTimeout(SETTLE_MS);
      expectOpen(await geometry(page));

      await wheel(page, 300);
      await expect(collapsedBar(page)).toHaveCount(1);
      await scrollTo(page, 0);
      await expect(collapsedBar(page)).toHaveCount(0);
      await page.waitForTimeout(SETTLE_MS);
      expectOpen(await geometry(page));
      await shot(page, `sor-cubugu-acik-${size.width}`, (name) => testInfo.outputPath(name));
    });
  });
}

test.describe("soru çubuğunun davranışı", () => {
  test.use({ userAgent: APP_ANDROID, viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, colorScheme: "dark" });

  test("yuvarlağa dokunmak yazılı sohbeti açar", async ({ page }) => {
    await open(page);
    await wheel(page, 420);
    await expect(collapsedBar(page)).toHaveCount(1);
    await page.waitForTimeout(SETTLE_MS);
    await page.getByRole("button", { name: "Öğretmenine sor" }).tap();
    await expect(page.locator(".cp-teacher-greeting")).toContainText("Bugün ne çalışmak istersin?");
    await expect(page.locator("[data-mobile-home]")).toHaveCount(0);
    await expect(page.locator("html")).not.toHaveAttribute("data-askbar-state", /.+/);
  });

  test("morph süreli: küçülme başladığında çubuk henüz tam genişlikte", async ({ page }) => {
    await open(page);
    const widthAtStart = await page.evaluate(async () => {
      const bar = document.querySelector<HTMLElement>(".cxm-askbar")!;
      const flipped = new Promise<void>((resolve) => {
        new MutationObserver((_, observer) => {
          if (bar.hasAttribute("data-collapsed")) {
            observer.disconnect();
            resolve();
          }
        }).observe(bar, { attributes: true });
      });
      window.scrollTo({ top: 420, behavior: "instant" });
      await flipped;
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      return bar.getBoundingClientRect().width;
    });
    expect(widthAtStart).toBeGreaterThan(300);
  });

  test("klavye odağı çubuktayken küçülmez", async ({ page }) => {
    await open(page);
    await page.locator(".cxm-askbar-main").focus();
    await scrollTo(page, 500);
    await page.waitForTimeout(300);
    await expect(collapsedBar(page)).toHaveCount(0);
    await page.locator(".cxm-askbar-main").blur();
    await scrollTo(page, 540);
    await expect(collapsedBar(page)).toHaveCount(1);
  });
});

test.describe("hareket azaltma", () => {
  test.use({
    userAgent: APP_ANDROID,
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    colorScheme: "dark",
    contextOptions: { reducedMotion: "reduce" },
  });

  test("morph yok: durum ilk karede son hâlinde", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await open(page);
    expect(await page.evaluate(() => matchMedia("(prefers-reduced-motion: reduce)").matches)).toBe(true);
    const result = await page.evaluate(async () => {
      const bar = document.querySelector<HTMLElement>(".cxm-askbar")!;
      const nav = document.querySelector<HTMLElement>(".cp-sor-bottomnav")!;
      const flipped = new Promise<void>((resolve) => {
        new MutationObserver((_, observer) => {
          if (bar.hasAttribute("data-collapsed")) {
            observer.disconnect();
            resolve();
          }
        }).observe(bar, { attributes: true });
      });
      window.scrollTo({ top: 420, behavior: "instant" });
      await flipped;
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const text = document.querySelector<HTMLElement>(".cxm-askbar-text")!;
      return {
        width: bar.getBoundingClientRect().width,
        // Genel hareket azaltma kuralı süreyi `!important` ile 150 ms yazar; geçiş özelliği "none" olduğu için geçiş yok.
        property: getComputedStyle(bar).transitionProperty,
        navProperty: getComputedStyle(nav).transitionProperty,
        textProperty: getComputedStyle(text).transitionProperty,
        textOpacity: getComputedStyle(text).opacity,
        trayLeft: document.querySelector(".cp-sor-bottomnav-tray")!.getBoundingClientRect().left,
      };
    });
    expect(Math.round(result.width)).toBe(54);
    expect(result.property).toBe("none");
    expect(result.navProperty).toBe("none");
    expect(result.textProperty).toBe("none");
    expect(result.textOpacity).toBe("0");
    expect(Math.round(result.trayLeft)).toBe(76);
  });
});

test.describe("iPhone güvenli alanı", () => {
  test.use({ userAgent: APP_IOS, viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, colorScheme: "dark" });

  test("ana ekran çizgisi (34 px) ile çakışma yok; yuvarlak alt çubukla aynı merkezde", async ({ page }, testInfo) => {
    await open(page);
    const inset = 34;
    // Chromium güvenli alanı vermediği için CSS'teki `env(safe-area-inset-bottom, …)` 34 px'e çevrilir.
    await page.evaluate((value) => {
      const pattern = /env\(\s*safe-area-inset-bottom\s*(,[^)]*)?\)/g;
      const visit = (rules: CSSRuleList) => {
        for (const rule of [...rules]) {
          if ("cssRules" in rule && (rule as CSSGroupingRule).cssRules) visit((rule as CSSGroupingRule).cssRules);
          if (!(rule instanceof CSSStyleRule)) continue;
          for (const name of [...rule.style]) {
            const current = rule.style.getPropertyValue(name);
            if (pattern.test(current)) rule.style.setProperty(name, current.replace(pattern, `${value}px`), rule.style.getPropertyPriority(name));
            pattern.lastIndex = 0;
          }
        }
      };
      for (const sheet of [...document.styleSheets]) {
        try {
          visit(sheet.cssRules);
        } catch {
          /* başka kökenden stil dosyası */
        }
      }
    }, inset);
    await page.waitForTimeout(200);
    expectOpen(await geometry(page));
    await scrollTo(page, 420);
    await expect(collapsedBar(page)).toHaveCount(1);
    await page.waitForTimeout(SETTLE_MS);
    const geo = await geometry(page);
    expectCollapsed(geo);
    expect(geo.ask.bottom).toBeLessThanOrEqual(geo.vh - inset);
    expect(Math.round(geo.vh - geo.ask.bottom)).toBe(inset + 16);
    await shot(page, "sor-cubugu-kapali-iphone-guvenli-alan", (name) => testInfo.outputPath(name));
  });
});
