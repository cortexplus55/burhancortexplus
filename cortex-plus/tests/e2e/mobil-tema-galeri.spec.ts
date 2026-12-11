import path from "node:path";
import { expect, test, type Page } from "@playwright/test";

/*
  Mobil ekran galerisi (10 Aralık 2026, PR-4A): `/e2e/mobil/[ekran]` uygulama kimliğiyle (html.cx-native) açılır;
  tema katmanı, dokunma hedefleri, yana taşma ve en küçük yazı ölçülür; her ekranın görüntüsü alınır
  (`GALERI_KLASOR` verilirse oraya). Web'de aynı sayfa tema almaz.
*/

const APP_ANDROID =
  "Mozilla/5.0 (Linux; Android 15; Pixel 8; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/141.0 Mobile Safari/537.36 CortexPlusApp/1 (android)";
const ONBOARDING_STORAGE = "CapacitorStorage.cp.native.onboarding.v1";

const SCREENS = [
  { key: "ana-ekran-hazirlik", url: "/e2e/mobil/ana-ekran?durum=hazirlik" },
  { key: "ana-ekran-iki", url: "/e2e/mobil/ana-ekran?durum=iki" },
  { key: "ana-ekran-bos", url: "/e2e/mobil/ana-ekran?durum=bos" },
  { key: "arti", url: "/e2e/mobil/arti" },
  { key: "sinavlar", url: "/e2e/mobil/sinavlar" },
  { key: "profil", url: "/e2e/mobil/profil" },
  { key: "ogretmen", url: "/e2e/mobil/ogretmen" },
  { key: "iskelet", url: "/e2e/mobil/iskelet" },
] as const;

const SIZES = [
  { width: 360, height: 800 },
  { width: 390, height: 844 },
] as const;

async function shot(page: Page, name: string, outputPath: (name: string) => string) {
  const dir = process.env.GALERI_KLASOR;
  await page.screenshot({ path: dir ? path.join(dir, `${name}.png`) : outputPath(`${name}.png`) });
}

async function measure(page: Page) {
  return page.evaluate(() => {
    const overflow = document.documentElement.scrollWidth - window.innerWidth;
    const small = [...document.querySelectorAll<HTMLElement>(".cxm-root *")]
      .filter((node) => node.offsetParent !== null && node.childNodes.length > 0)
      .filter((node) => [...node.childNodes].some((child) => child.nodeType === 3 && child.textContent?.trim()))
      .map((node) => ({ text: node.textContent?.trim().slice(0, 30) ?? "", size: parseFloat(getComputedStyle(node).fontSize) }))
      .filter((item) => item.size < 11);
    const targets = [
      ...document.querySelectorAll<HTMLElement>(
        ".cxm-root :is(.cp-sor-bottomnav-link, .cp-sor-bottomnav-plus, .cxm-chip, .cxm-continue, .cxm-row, .cxm-send-btn, .cxm-all, .cxm-strip-box, .cxm-askbar-main, .cxm-askbar-mic, .cxm-sheet-close, .cxm-first-pick, .cxm-first-camera, .cxm-first-row)",
      ),
    ]
      .filter((node) => node.offsetParent !== null || getComputedStyle(node).position === "fixed")
      .map((node) => {
        const box = node.getBoundingClientRect();
        return { cls: node.className, text: node.textContent?.trim().slice(0, 20), width: box.width, height: box.height };
      })
      .filter((item) => item.height < 44 || item.width < 28);
    // Yazı ile arkasındaki ilk dolu zemin arasındaki karşıtlık (beyaz zemine beyaz yazı kalmasın).
    const rgb = (value: string) => {
      const nums = (value.match(/[\d.]+/g) ?? []).map(Number);
      // "color(srgb 1 0.7 0.8)" biçimi 0–1 aralığında gelir.
      return value.startsWith("color(") ? [nums[0] * 255, nums[1] * 255, nums[2] * 255, ...(nums.length > 3 ? [nums[3]] : [])] : nums;
    };
    const lum = ([r, g, b]: number[]) => {
      const f = (c: number) => ((c /= 255) <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
      return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
    };
    const lowContrast = [...document.querySelectorAll<HTMLElement>("[data-gallery] *")]
      .filter((node) => node.offsetParent !== null && !node.closest("[aria-hidden='true'], .sr-only"))
      .filter((node) => [...node.childNodes].some((child) => child.nodeType === 3 && child.textContent?.trim()))
      .flatMap((node) => {
        const fg = rgb(getComputedStyle(node).color);
        if (fg.length > 3 && fg[3] === 0) return [];
        let el: HTMLElement | null = node;
        while (el) {
          const style = getComputedStyle(el);
          if (style.backgroundImage !== "none") return [];
          const bg = rgb(style.backgroundColor);
          if (bg.length === 3 || (bg.length > 3 && bg[3] > 0.6)) {
            const [a, b] = [lum(fg), lum(bg)].sort((x, y) => y - x);
            const ratio = (a + 0.05) / (b + 0.05);
            return ratio < 3 ? [{ text: node.textContent?.trim().slice(0, 30), ratio: Math.round(ratio * 100) / 100 }] : [];
          }
          el = el.parentElement;
        }
        return [];
      });
    return { overflow, small, targets, lowContrast };
  });
}

for (const size of SIZES) {
  test.describe(`mobil galeri ${size.width}×${size.height}`, () => {
    test.use({ userAgent: APP_ANDROID, viewport: size, hasTouch: true, isMobile: true, colorScheme: "dark" });

    test.beforeEach(async ({ page }) => {
      await page.addInitScript((key) => {
        window.localStorage.setItem(key, "1");
        // Senkron yansı: yoksa karar beklenirken açılış örtüsü (#050506) bir an çizilir, görüntü kara çıkar.
        window.localStorage.setItem("cp.native.onboarding.done", "1");
        // Seri karşılama penceresi galeriye ait değil (kendi testi var).
        window.localStorage.setItem("cortex-gamification-v1", "1");
      }, ONBOARDING_STORAGE);
    });

    for (const screen of SCREENS) {
      test(`${screen.key}: tema, taşma, dokunma, yazı boyu`, async ({ page }, testInfo) => {
        await page.goto(screen.url);
        await expect(page.locator("html")).toHaveClass(/cx-native/);
        await expect(page.locator("[data-gallery]")).toBeVisible({ timeout: 30_000 });
        if (screen.key === "arti") await expect(page.getByRole("dialog", { name: "Ne yapmak istersin?" })).toBeVisible();
        // Giriş sonrası karşılama kararı beklenirken örtü durur; kalkınca ekran çizilmiştir.
        await expect(page.locator("[data-native-onboarding-cover]")).toHaveCount(0, { timeout: 30_000 });
        await page.waitForTimeout(1200);
        const bg = await page.evaluate(() => getComputedStyle(document.querySelector(".cxm-root")!).backgroundColor);
        expect(bg).toBe("rgb(5, 5, 6)");
        const result = await measure(page);
        expect(result.overflow).toBeLessThanOrEqual(0);
        expect(result.small).toEqual([]);
        expect(result.targets).toEqual([]);
        expect(result.lowContrast).toEqual([]);
        await shot(page, `${screen.key}-${size.width}`, (name) => testInfo.outputPath(name));
      });
    }

    test("ana ekran: metin yazı tipi mobil (Plus Jakarta Sans), alt çubukta dört simge sekme ve 62 px +", async ({ page }) => {
      await page.goto("/e2e/mobil/ana-ekran?durum=hazirlik");
      await expect(page.locator("[data-mobile-home]")).toBeVisible({ timeout: 30_000 });
      const font = await page.evaluate(() => getComputedStyle(document.querySelector(".cxm-home")!).fontFamily);
      expect(font).toMatch(/Jakarta/i);
      const nav = page.getByRole("navigation", { name: "Ana gezinme" });
      const tabs = nav.locator(".cp-sor-bottomnav-link");
      await expect(tabs).toHaveCount(4);
      for (const name of ["Ana Sayfa", "Sınavlar", "Kütüphane", "Profil"]) await expect(nav.getByRole(name === "Kütüphane" ? "button" : "link", { name })).toBeVisible();
      expect(await tabs.evaluateAll((nodes) => nodes.map((node) => (node.textContent ?? "").trim()))).toEqual(["", "", "", ""]);
      const plus = page.getByRole("button", { name: "Yeni" });
      const box = await plus.boundingBox();
      expect(Math.round(box!.width)).toBe(62);
      expect(Math.round(box!.height)).toBe(62);
      await plus.click();
      const sheet = page.getByRole("dialog", { name: "Ne yapmak istersin?" });
      await expect(sheet).toBeVisible();
      await expect(page.getByRole("button", { name: "Kapat" }).first()).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(sheet).toBeHidden();
      await expect(plus).toBeFocused();
    });

    test("+ sayfası: dışarı dokunuş kapatır; satırlar kredi bedelini yazar", async ({ page }) => {
      await page.goto("/e2e/mobil/arti");
      const sheet = page.getByRole("dialog", { name: "Ne yapmak istersin?" });
      await expect(sheet).toBeVisible({ timeout: 30_000 });
      await expect(sheet.getByRole("link", { name: /Sınav Radyosu/ })).toContainText("0 Kredi");
      await expect(sheet.getByRole("link", { name: /Konu Testi/ })).toContainText(/\d+ Kredi/);
      await page.mouse.click(size.width / 2, 12);
      await expect(sheet).toBeHidden();
    });
  });
}

test.describe("web'de galeri", () => {
  test.use({ viewport: { width: 390, height: 844 }, colorScheme: "dark" });

  test("tema katmanı web'de uygulanmaz", async ({ page }) => {
    await page.goto("/e2e/mobil/ana-ekran?durum=hazirlik");
    await expect(page.locator("[data-mobile-home]")).toBeVisible({ timeout: 30_000 });
    await expect(page.locator("html")).not.toHaveClass(/cx-native/);
    const bg = await page.evaluate(() => getComputedStyle(document.querySelector(".cxm-root")!).backgroundColor);
    expect(bg).not.toBe("rgb(5, 5, 6)");
  });
});
