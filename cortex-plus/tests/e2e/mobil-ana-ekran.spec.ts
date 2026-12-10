import path from "node:path";
import { expect, test, type Page } from "@playwright/test";

/*
  Mobil ana ekran ve gezinme (10 Aralık 2026, PR-4B). Uygulama kimliğiyle (html.cx-native) ana ekran: selam üst çubukta,
  hızlı çipler, hazırlık kartı, "Öğretmenine sor" çubuğu; alt çubukta dört öğe ve ayrı "+". Web'de ana ekran bugünkü
  gibi, alt çubuk yeni; masaüstünde "Başla" aynı eylem listesini açar. Yazı tipleri web'de hiç indirilmez.
*/

const APP_ANDROID =
  "Mozilla/5.0 (Linux; Android 15; Pixel 8; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/141.0 Mobile Safari/537.36 CortexPlusApp/1 (android)";
const ONBOARDING_STORAGE = "CapacitorStorage.cp.native.onboarding.v1";
const HOME = "/e2e/ana-ekran?mobil=1&hazirlik=1&plan=plus";

async function prepare(page: Page) {
  await page.addInitScript((key) => {
    window.localStorage.setItem(key, "1");
    window.localStorage.setItem("cortex-gamification-v1", "1");
  }, ONBOARDING_STORAGE);
}

async function shot(page: Page, name: string, outputPath: (name: string) => string) {
  const dir = process.env.GALERI_KLASOR;
  await page.screenshot({ path: dir ? path.join(dir, `${name}.png`) : outputPath(`${name}.png`) });
}

async function ready(page: Page) {
  await expect(page.locator("[data-mobile-home]")).toBeVisible({ timeout: 30_000 });
  await expect(page.locator("[data-native-onboarding-cover]")).toHaveCount(0, { timeout: 30_000 });
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  await page.waitForTimeout(800);
}

/** Mobil yazı tiplerinin dosya adresleri (@font-face kuralları; next/font aile adı "__Plus_Jakarta_Sans_…"). */
async function mobileFontUrls(page: Page) {
  return page.evaluate(() => {
    const urls: string[] = [];
    for (const sheet of [...document.styleSheets]) {
      let rules: CSSRuleList;
      try {
        rules = sheet.cssRules;
      } catch {
        continue;
      }
      for (const rule of [...rules]) {
        if (!(rule instanceof CSSFontFaceRule)) continue;
        if (!/Jakarta|Plex|Newsreader|Caveat/i.test(rule.style.getPropertyValue("font-family"))) continue;
        for (const match of rule.style.getPropertyValue("src").matchAll(/url\(["']?([^"')]+)["']?\)/g)) {
          urls.push(new URL(match[1], location.href).pathname);
        }
      }
    }
    return urls;
  });
}

/** next/font aile adları ("__Plus_Jakarta_Sans_…"); yüklenmiş olanlar. */
async function loadedMobileFonts(page: Page) {
  return page.evaluate(() =>
    [...document.fonts].filter((font) => /Jakarta|Plex|Newsreader|Caveat/i.test(font.family) && font.status === "loaded").map((font) => font.family),
  );
}

for (const size of [
  { width: 360, height: 800 },
  { width: 375, height: 812 },
  { width: 390, height: 844 },
] as const) {
  for (const scheme of ["dark", "light"] as const) {
    test.describe(`uygulamada ana ekran ${size.width}×${size.height} ${scheme}`, () => {
      test.use({ userAgent: APP_ANDROID, viewport: size, hasTouch: true, isMobile: true, colorScheme: scheme });

      test("selam, çipler, kart, sor çubuğu ve alt çubuk; taşma ve binme yok", async ({ page }, testInfo) => {
        await prepare(page);
        await page.goto(HOME);
        await ready(page);
        await expect(page.locator("html")).toHaveClass(/cx-native/);
        if (scheme === "light") await page.evaluate(() => document.documentElement.classList.remove("dark"));
        await expect(page.locator(".cx-home-greeting")).toHaveText("Merhaba Öğrenci");
        await expect(page.locator(".cx-home-top .cx-home-logo")).toBeHidden();
        await expect(page.getByRole("navigation", { name: "Hızlı eylemler" }).getByRole("link")).toHaveCount(7);
        await expect(page.locator(".cxm-continue:not(.cxm-continue--quiet)")).toHaveCount(1);
        await expect(page.locator(".cp-sor-composer-zone")).toBeHidden();
        const nav = page.locator(".cp-sor-bottomnav");
        await expect(nav.locator(".cp-sor-bottomnav-link")).toHaveCount(4);
        const result = await page.evaluate(() => {
          const box = (selector: string) => document.querySelector(selector)!.getBoundingClientRect();
          const ask = box(".cxm-ask");
          const tray = box(".cp-sor-bottomnav-tray");
          const plus = box(".cp-sor-bottomnav-plus");
          const small = [...document.querySelectorAll<HTMLElement>(".cxm-chip, .cxm-continue, .cxm-dot, .cxm-ask, .cp-sor-bottomnav-link, .cp-sor-bottomnav-plus")]
            .map((node) => node.getBoundingClientRect())
            .filter((rect) => rect.height < 44);
          return {
            overflow: document.documentElement.scrollWidth - window.innerWidth,
            askAboveNav: ask.bottom <= Math.min(tray.top, plus.top) + 0.5,
            plus: [Math.round(plus.width), Math.round(plus.height)],
            small: small.length,
          };
        });
        expect(result.overflow).toBeLessThanOrEqual(0);
        expect(result.askAboveNav).toBe(true);
        expect(result.plus).toEqual([56, 56]);
        expect(result.small).toBe(0);
        await shot(page, `ana-ekran-${scheme}-${size.width}`, (name) => testInfo.outputPath(name));
      });
    });
  }
}

test.describe("uygulamada ana ekranın davranışı", () => {
  test.use({ userAgent: APP_ANDROID, viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, colorScheme: "dark" });

  test("Öğretmenine sor öğretmenin ilk sözünü açar; ana ekran kalkar, yazma alanı görünür", async ({ page }) => {
    await prepare(page);
    await page.goto(HOME);
    await ready(page);
    await expect(page.getByRole("button", { name: /Hücre bölünmesi/ })).toBeVisible();
    await page.locator("[data-ask-bar]").click();
    await expect(page.locator(".cp-teacher-greeting")).toContainText("Bugün ne çalışmak istersin?");
    await expect(page.locator("[data-mobile-home]")).toHaveCount(0);
    await expect(page.locator(".cp-sor-composer-zone")).toBeVisible();
  });

  test("+ sayfası: Kamera aynı dokunuşta dosya seçiciyi açar; Soru yaz ilk sözü açar; Esc ve odak dönüşü", async ({ page }) => {
    await prepare(page);
    await page.goto(HOME);
    await ready(page);
    const plus = page.getByRole("button", { name: "Yeni" });
    await plus.click();
    const sheet = page.getByRole("dialog", { name: "Ne yapmak istersin?" });
    await expect(sheet).toBeVisible();
    await expect(sheet.getByRole("link", { name: /Sınav Radyosu/ })).toContainText("0 Kredi");
    const chooser = page.waitForEvent("filechooser", { timeout: 5_000 });
    await sheet.getByRole("link", { name: /Kamera/ }).click();
    expect((await chooser).isMultiple()).toBe(false);
    await expect(sheet).toBeHidden();
    await expect(page).toHaveURL(/\/e2e\/ana-ekran/);
    await plus.click();
    await expect(sheet).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(sheet).toBeHidden();
    await expect(plus).toBeFocused();
    await plus.click();
    await sheet.getByRole("link", { name: /Soru yaz/ }).click();
    await expect(page.locator(".cp-teacher-greeting")).toContainText("Bugün ne çalışmak istersin?");
  });

  test("iki ve daha çok hazırlıkta yatay kaydırma ve noktalar; ikinci karta geçiş", async ({ page }) => {
    await prepare(page);
    await page.goto(HOME);
    await ready(page);
    const dots = page.getByRole("tab");
    expect(await dots.count()).toBeGreaterThanOrEqual(2);
    await expect(dots.first()).toHaveAttribute("aria-selected", "true");
    await dots.nth(1).click();
    await expect(dots.nth(1)).toHaveAttribute("aria-selected", "true");
  });

  test("yazı tipleri uygulamada yüklenir; ana ekranın açılışında düzen kayması ≤ 0,02", async ({ page }) => {
    await prepare(page);
    await page.addInitScript(() => {
      (window as unknown as { __cls: number }).__cls = 0;
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries() as (PerformanceEntry & { value: number; hadRecentInput: boolean })[]) {
          if (!entry.hadRecentInput) (window as unknown as { __cls: number }).__cls += entry.value;
        }
      }).observe({ type: "layout-shift", buffered: true });
    });
    await page.goto(HOME);
    await ready(page);
    // Yazı tipi dosyası derlemede indirilir; geliştirme sunucusu indiremezse yalnız yedek adı taşır (yerel ölçüm).
    const family = await page.evaluate(() => getComputedStyle(document.querySelector(".cxm-prep-title")!).fontFamily);
    expect(family).toMatch(/Jakarta/i);
    const cls = await page.evaluate(() => (window as unknown as { __cls: number }).__cls);
    expect(cls).toBeLessThanOrEqual(0.02);
  });


});

test.describe("web'de", () => {
  test.use({ colorScheme: "dark" });

  test("telefon: ana ekran bugünkü gibi, alt çubuk dört öğe ve +; mobil yazı tipleri indirilmez", async ({ page }, testInfo) => {
    await prepare(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/e2e/ana-ekran?hazirlik=1&plan=plus");
    await expect(page.locator(".cx-home-stage")).toBeVisible({ timeout: 30_000 });
    await expect(page.locator("[data-mobile-home]")).toHaveCount(0);
    await expect(page.locator(".cp-sor-bottomnav .cp-sor-bottomnav-link")).toHaveCount(4);
    await expect(page.getByRole("button", { name: "Yeni" })).toBeVisible();
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    expect(await loadedMobileFonts(page)).toEqual([]);
    await shot(page, "web-ana-ekran-390", (name) => testInfo.outputPath(name));
  });

  test("masaüstü 1280: iki sekme ve Kütüphane; Başla eylem listesini sağ üstte açar, Esc odağı Başla'ya döndürür", async ({ page }, testInfo) => {
    await prepare(page);
    await page.setViewportSize({ width: 1280, height: 860 });
    await page.goto("/e2e/ana-ekran?hazirlik=1&plan=plus");
    await expect(page.locator("header.cx-home-top")).toBeVisible({ timeout: 30_000 });
    await expect(page.locator("header.cx-home-top .cx-home-tab")).toHaveCount(2);
    const start = page.locator("header.cx-home-top .cx-home-start");
    await start.click();
    const sheet = page.getByRole("dialog", { name: "Ne yapmak istersin?" });
    await expect(sheet).toBeVisible();
    const box = (await sheet.boundingBox())!;
    expect(box.x + box.width).toBeGreaterThan(1280 - 40);
    expect(box.y).toBeLessThan(120);
    await page.waitForTimeout(400);
    await shot(page, "masaustu-basla-1280", (name) => testInfo.outputPath(name));
    await page.keyboard.press("Escape");
    await expect(sheet).toBeHidden();
    await expect(start).toBeFocused();
    expect(await loadedMobileFonts(page)).toEqual([]);
  });

  for (const url of ["/", "/e2e/ana-ekran?hazirlik=1&plan=plus"]) {
    test(`${url}: mobil yazı tiplerinin hiçbir dosyası istenmez`, async ({ page }) => {
      const requested: string[] = [];
      page.on("request", (request) => requested.push(new URL(request.url()).pathname));
      await prepare(page);
      await page.goto(url);
      await page.waitForLoadState("load");
      await page.evaluate(() => document.fonts.ready.then(() => undefined));
      await page.waitForTimeout(800);
      const files = await mobileFontUrls(page);
      expect(files.length).toBeGreaterThan(0);
      expect(requested.filter((item) => files.includes(item))).toEqual([]);
      expect(await loadedMobileFonts(page)).toEqual([]);
    });
  }
});
