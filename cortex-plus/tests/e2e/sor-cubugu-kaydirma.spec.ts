import path from "node:path";
import { expect, test, type Page } from "@playwright/test";

/*
  Mobil "Sor" çubuğu kaydırmaya duyarlı (11 Aralık 2026). Uygulama kimliğiyle: aşağı kaydırınca çubuk 54 px'lik
  yuvarlağa iner, alt çubuğun soluna, onunla aynı dikey merkeze oturur; alt çubuk 54 + 10 px sağa daralır. Yukarı
  kaydırma ve sayfanın başı açar; yuvarlağa dokunmak yazılı sohbeti açar. Hareket azaltmada geçiş anlık. 360 px'ten dar
  ekranda alt çubuk kaymaz, yuvarlak yerinde küçülür. Çubuk ana ekranda ve Sınavlar, hazırlık, Stüdyo, Kütüphane
  sekmelerinde aynı parça. iPhone güvenli alanı (ana ekran çizgisi) CSS'teki `env(safe-area-inset-bottom)` 34 px'e
  çevrilerek denenir: Chromium o boşluğu kendisi veremiyor.

  Eşik kaydırılabilir yükseklikle ölçeklenir: min(80, kaydırılabilir × 0,5). Ana ekran 390×844'te tek sayfaya sığar.
  Kısa pencere de aynı gerçek içerikle denenir. Uzun sayfayı taklit eden testler ana ekranın sonuna stil kuralıyla boş bir
  blok ekler (metin yok).
*/

const APP_ANDROID =
  "Mozilla/5.0 (Linux; Android 15; Pixel 8; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/141.0 Mobile Safari/537.36 CortexPlusApp/1 (android)";
const APP_IOS =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 CortexPlusApp/1 (ios)";
const ONBOARDING_STORAGE = "CapacitorStorage.cp.native.onboarding.v1";
const HOME = "/e2e/ana-ekran?mobil=1&hazirlik=1&plan=plus";
const EXAMS = "/e2e/mobil/sinavlar-liste?sor=1";
const PREP = "/e2e/hazirlik-sekmeler?sor=1";
/** Morph 280 ms + 66 ms gecikme; yaylı eğrinin yerleşmesi için pay. */
const SETTLE_MS = 650;

async function prepare(page: Page) {
  await page.addInitScript((key) => {
    window.localStorage.setItem(key, "1");
    // Açılış kararının senkron yansısı. Yoksa hidrasyondan sonra karar beklenirken ana ekranın üstüne opak örtü
    // (#050506) çizilir (`NativeOnboardingGate`); örtü gelmeden "örtü yok" denetimi geçer, görüntü kara çıkardı.
    window.localStorage.setItem("cp.native.onboarding.done", "1");
    window.localStorage.setItem("cortex-gamification-v1", "1");
  }, ONBOARDING_STORAGE);
}

type OpenOptions = { url?: string; ready?: string; longContent?: boolean };

async function open(page: Page, { url = HOME, ready = "[data-mobile-home]", longContent = true }: OpenOptions = {}) {
  await prepare(page);
  await page.goto(url);
  await expect(page.locator(ready).first()).toBeVisible({ timeout: 30_000 });
  await expect(page.locator(".cxm-askbar")).toBeVisible();
  await expect(page.locator("[data-native-onboarding-cover]")).toHaveCount(0);
  await page.waitForFunction(() => document.fonts.status === "loaded");
  // Geliştirme sunucusunun köşe göstergesi yuvarlağın üstüne biner (üretimde yok). Uzun içerik: içeriğin sonunda
  // boş blok (stil kuralı; React yeniden çizse de kalır).
  const spacer = longContent ? ".cxm-home::after, .cp-sor-main > *:last-child::after { content: ''; display: block; flex: none; height: 1200px; }" : "";
  await page.addStyleTag({ content: `nextjs-portal { display: none !important; } ${spacer}` });
  await page.waitForTimeout(400);
}

async function shot(page: Page, name: string, outputPath: (name: string) => string) {
  const dir = process.env.GALERI_KLASOR;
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
      await shot(page, `sor-cubugu-acik-${size.width}`, (name) => testInfo.outputPath(name));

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
    });
  });
}

test.describe("açık tema", () => {
  test.use({ userAgent: APP_ANDROID, viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, colorScheme: "light" });

  test("yuvarlak ve alt çubuk açık temada: hizalı, okunur zemin", async ({ page }, testInfo) => {
    // Öğrencinin Ayarlar'dan seçtiği tema (next-themes; varsayılan koyu).
    await page.addInitScript(() => window.localStorage.setItem("theme", "light"));
    await open(page);
    await expect(page.locator("html")).not.toHaveClass(/\bdark\b/);
    expectOpen(await geometry(page));
    await shot(page, "sor-cubugu-acik-390-acik-tema", (name) => testInfo.outputPath(name));
    await wheel(page, 420);
    await expect(collapsedBar(page)).toHaveCount(1);
    await page.waitForTimeout(SETTLE_MS);
    expectCollapsed(await geometry(page));
    // Yuvarlağın zemini sayfadan ayrılır (açık tema: bg-1 + kenarlık).
    const colors = await page.evaluate(() => ({
      bar: getComputedStyle(document.querySelector(".cxm-askbar")!).backgroundColor,
      border: getComputedStyle(document.querySelector(".cxm-askbar")!).borderTopColor,
      body: getComputedStyle(document.body).backgroundColor,
    }));
    expect(colors.bar).not.toBe("rgba(0, 0, 0, 0)");
    expect(colors.border).not.toBe("rgba(0, 0, 0, 0)");
    await shot(page, "sor-cubugu-kapali-390-acik-tema", (name) => testInfo.outputPath(name));
  });
});

test.describe("kısa sayfa (gerçek içerik)", () => {
  test.use({ userAgent: APP_ANDROID, viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, colorScheme: "dark" });

  test("ana ekran 390×844'te kaydırmadan sığar ve Sor çubuğu açık kalır", async ({ page }) => {
    await open(page, { longContent: false });
    await expect.poll(() => page.evaluate(() => document.scrollingElement!.scrollHeight - innerHeight)).toBe(0);
    await wheel(page, 400);
    await page.waitForTimeout(SETTLE_MS);
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
    expectOpen(await geometry(page));
  });

  test("kısa pencerede eşik içeriğe göre ölçeklenir, en altta yuvarlak ve başta açık", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 490 });
    await open(page, { longContent: false });
    const range = await page.evaluate(() => document.scrollingElement!.scrollHeight - window.innerHeight);
    // Titreme önleme alt sınırı ile eski sabit 80 px eşiği arasında kalmalı.
    expect(range).toBeGreaterThanOrEqual(24);
    expect(range).toBeLessThan(80);
    await wheel(page, 400);
    await expect(collapsedBar(page)).toHaveCount(1);
    await page.waitForTimeout(SETTLE_MS);
    expectCollapsed(await geometry(page));
    await scrollTo(page, 0);
    await expect(collapsedBar(page)).toHaveCount(0);
  });
});

test.describe("dar ekran (320 px)", () => {
  test.use({ userAgent: APP_ANDROID, viewport: { width: 320, height: 640 }, hasTouch: true, isMobile: true, colorScheme: "dark" });

  test("alt çubuk kaymaz; yuvarlak yerinde küçülür; sekmeler ve yuvarlak 44 px'ten büyük", async ({ page }, testInfo) => {
    await open(page);
    const before = await geometry(page);
    expectOpen(before);
    await wheel(page, 420);
    await expect(collapsedBar(page)).toHaveCount(1);
    await page.waitForTimeout(SETTLE_MS);
    const geo = await geometry(page);
    expect(Math.round(geo.ask.width)).toBe(54);
    expect(Math.round(geo.ask.left)).toBe(12);
    // Açık çubuğun yerinde: alt çubuğun 12 px üstünde.
    expect(Math.round(geo.tray.top - geo.ask.bottom)).toBe(12);
    expect(Math.abs(geo.ring.cx - geo.ask.cx)).toBeLessThanOrEqual(1);
    expect(Math.abs(geo.ring.cy - geo.ask.cy)).toBeLessThanOrEqual(1);
    // Alt çubuk yerinde, sekmeler daralmadı.
    expect(Math.round(geo.tray.left)).toBe(Math.round(before.tray.left));
    expect(Math.round(geo.tray.right)).toBe(Math.round(before.tray.right));
    expect(geo.minTab).toBe(before.minTab);
    expect(geo.minTab).toBeGreaterThanOrEqual(44);
    expect(geo.main.width).toBeGreaterThanOrEqual(44);
    expect(geo.main.height).toBeGreaterThanOrEqual(44);
    expect(geo.textOpacity).toBe(0);
    expect(geo.micVisible).toBe(false);
    expect(geo.overflow).toBeLessThanOrEqual(0);
    await shot(page, "sor-cubugu-kapali-320", (name) => testInfo.outputPath(name));
    await page.touchscreen.tap(geo.ask.cx, geo.ask.cy);
    await expect(page.locator(".cp-teacher-greeting")).toContainText("Bugün ne çalışmak istersin?");
  });
});

test.describe("soru çubuğunun davranışı", () => {
  test.use({ userAgent: APP_ANDROID, viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, colorScheme: "dark" });

  test("yuvarlağa gerçek dokunuş (koordinatla) alt çubuğa değil yuvarlağa düşer ve yazılı sohbeti açar", async ({ page }) => {
    await open(page);
    await wheel(page, 420);
    await expect(collapsedBar(page)).toHaveCount(1);
    await page.waitForTimeout(SETTLE_MS);
    const geo = await geometry(page);
    // Dairenin içindeki her nokta yuvarlağın düğmesine düşer (alt çubuk üstüne çizilmez, dokunuşu yutmaz).
    const hits = await page.evaluate(({ cx, cy }) => {
      const points: Array<[number, number]> = [[cx, cy], [cx - 18, cy], [cx + 18, cy], [cx, cy - 18], [cx, cy + 18]];
      return points.map(([x, y]) => Boolean(document.elementFromPoint(x, y)?.closest(".cxm-askbar-main")));
    }, geo.ask);
    expect(hits).toEqual([true, true, true, true, true]);
    await page.touchscreen.tap(geo.ask.cx, geo.ask.cy);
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

for (const tab of [
  // Karakter adı hesaptan (kabuk yükleyicisi); Sınavlar örneği Duru verir, hazırlık örneği varsayılanı (Bilge).
  { name: "Sınavlar", url: EXAMS, ready: ".cxm-exams", key: "sinavlar", line: "Duru'ya sor ya da konuş" },
  { name: "hazırlık ekranı", url: PREP, ready: ".cp-path-next", key: "hazirlik", line: "Bilge'ye sor ya da konuş" },
] as const) {
  test.describe(`sekmede soru çubuğu: ${tab.name}`, () => {
    test.use({ userAgent: APP_ANDROID, viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, colorScheme: "dark" });

    test("aynı parça: açık, aşağıda yuvarlak + alt çubuk hizalı; sayfanın sonu açık çubuğun altında kalmaz", async ({ page }, testInfo) => {
      await open(page, { url: tab.url, ready: tab.ready, longContent: false });
      await expect(page.locator(".cxm-askbar[data-placement='shell']")).toHaveCount(1);
      await expect(page.locator(".cxm-askbar-text")).toContainText(tab.line);
      expectOpen(await geometry(page));
      await shot(page, `sor-cubugu-${tab.key}-acik`, (name) => testInfo.outputPath(name));

      // Sayfanın sonu: son içerik, açık çubuğun üstünde biter (kabuğun boşluğu 54 + 12).
      const end = await page.evaluate(() => {
        window.scrollTo({ top: document.scrollingElement!.scrollHeight, behavior: "instant" });
        const main = document.querySelector(".cp-sor-main")!;
        let bottom = 0;
        for (const node of main.querySelectorAll<HTMLElement>("*")) {
          const rect = node.getBoundingClientRect();
          const style = getComputedStyle(node);
          if (!rect.height || style.position === "fixed" || style.visibility === "hidden" || style.display === "none") continue;
          if (!(node.textContent ?? "").trim() && !node.matches("button, a, img, svg")) continue;
          bottom = Math.max(bottom, rect.bottom);
        }
        const tray = document.querySelector(".cp-sor-bottomnav-tray")!.getBoundingClientRect();
        return { contentBottom: bottom, openBarTop: tray.top - 12 - 54, range: document.scrollingElement!.scrollHeight - window.innerHeight };
      });
      expect(end.contentBottom).toBeLessThanOrEqual(end.openBarTop + 1);

      if (end.range >= 24) {
        await expect(collapsedBar(page)).toHaveCount(1);
        await page.waitForTimeout(SETTLE_MS);
        expectCollapsed(await geometry(page));
        await shot(page, `sor-cubugu-${tab.key}-kapali`, (name) => testInfo.outputPath(name));
        await scrollTo(page, 0);
        await expect(collapsedBar(page)).toHaveCount(0);
      }
    });
  });
}

test.describe("mikrofon sekmede", () => {
  test.use({ userAgent: APP_ANDROID, viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, colorScheme: "dark" });

  test("Sınavlar sekmesinde mikrofon ana ekrandaki gibi sesli görüşmeyi açar (yazılı sohbeti değil)", async ({ page }) => {
    await open(page, { url: EXAMS, ready: ".cxm-exams", longContent: false });
    // Öğretmen ekranı oturum ister (örnek ekranda yok); istemci içi geçişin istediği adres yeter.
    const voiceRequest = page.waitForRequest((request) => new URL(request.url()).pathname === "/ogretmen" && new URL(request.url()).searchParams.get("konus") === "1");
    const wrote: string[] = [];
    page.on("request", (request) => {
      const url = new URL(request.url());
      if (url.pathname === "/ogretmen" && url.searchParams.get("basla") === "1") wrote.push(url.toString());
    });
    await page.getByRole("button", { name: "Sesli konuş" }).tap();
    await voiceRequest;
    expect(wrote).toEqual([]);
  });
});

test.describe("Sınav Radyosu çubuğu ile", () => {
  test.use({ userAgent: APP_ANDROID, viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, colorScheme: "dark" });

  test("radyo çubuğu açık soru çubuğunun üstüne kayar, yuvarlakken yerine döner; hiçbir hâlde üst üste binmez", async ({ page }) => {
    await open(page, { url: PREP, ready: ".cp-path-next" });
    // Radyo çubuğunun kendisi (`prep-radio.tsx`) ses ister; burada yalnız yerleşimi denenir: aynı sınıfla boş kutu.
    await page.evaluate(() => {
      const bar = document.createElement("div");
      bar.className = "cp-prep-radio-bar";
      bar.style.height = "88px";
      bar.style.animation = "none";
      document.body.appendChild(bar);
    });
    const overlap = async () =>
      page.evaluate(() => {
        const a = document.querySelector(".cxm-askbar")!.getBoundingClientRect();
        const r = document.querySelector(".cp-prep-radio-bar")!.getBoundingClientRect();
        const n = document.querySelector(".cp-sor-bottomnav-tray")!.getBoundingClientRect();
        const cross = (x: DOMRect, y: DOMRect) => !(x.right <= y.left || y.right <= x.left || x.bottom <= y.top || y.bottom <= x.top);
        return { ask: cross(a, r), nav: cross(r, n) };
      });
    await page.waitForTimeout(SETTLE_MS);
    expect(await overlap()).toEqual({ ask: false, nav: false });
    await wheel(page, 420);
    await expect(collapsedBar(page)).toHaveCount(1);
    await page.waitForTimeout(SETTLE_MS);
    expect(await overlap()).toEqual({ ask: false, nav: false });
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

for (const size of [{ width: 360, height: 800 }, { width: 390, height: 844 }, { width: 430, height: 932 }]) {
  test.describe(`hareket sırasında alt sekmeler ${size.width} px`, () => {
    test.use({ userAgent: APP_ANDROID, viewport: size, hasTouch: true, isMobile: true, colorScheme: "dark" });
    test("küçülürken ve açılırken hiçbir karede alt sekmenin ortası çubuğun altında kalmaz; sabit hâllerde de", async ({ page }) => {
      // 17 Aralık 2026: hareketin ortasında çubuk "Ana Sayfa" ve "Sınavlar"ın üstünden geçiyordu (~35-50 ms). Her kare
      // örneklenir: sekmenin ortasına düşen öğe sekmenin kendisi olmalı.
      await open(page, { url: EXAMS, ready: ".cp-sor-bottomnav" });
      const frames = await page.evaluate(async () => {
        const covered = () => {
          const out: string[] = [];
          for (const el of document.querySelectorAll<HTMLElement>("nav.cp-sor-bottomnav a, nav.cp-sor-bottomnav button")) {
            const rect = el.getBoundingClientRect();
            if (!rect.width) continue;
            const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
            if (hit && !(el === hit || el.contains(hit) || hit.contains(el))) out.push(`${(el.getAttribute("aria-label") ?? el.textContent ?? "").trim()} < ${hit.className}`);
          }
          return out;
        };
        // Uzun sınav listesi ana alanın içinde kayar. Alt menü sabit kalır.
        const main = document.querySelector<HTMLElement>("main.cp-sor-main")!;
        const sample = async (top: number) => {
          const seen: string[] = [...covered()];
          const states = new Set<string>();
          main.scrollTo({ top, behavior: "instant" });
          const start = performance.now();
          while (performance.now() - start < 700) {
            await new Promise((resolve) => requestAnimationFrame(resolve));
            states.add(document.documentElement.getAttribute("data-askbar-state") ?? "");
            seen.push(...covered());
          }
          return { seen, y: main.scrollTop, states: [...states] };
        };
        const down = await sample(420);
        const up = await sample(0);
        return { down, up };
      });
      // Hareket gerçekten yaşandı (küçüldü ve yeniden açıldı), ama hiçbir karede sekme kapanmadı.
      expect(frames.down.y).toBe(420);
      expect(frames.up.y).toBe(0);
      expect(frames.down.states).toContain("collapsed");
      expect(frames.up.states).toContain("open");
      expect(frames.down.seen).toEqual([]);
      expect(frames.up.seen).toEqual([]);
    });
  });
}
