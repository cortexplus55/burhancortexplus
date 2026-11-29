import { expect, test, type Page } from "@playwright/test";

/**
 * 5 konulu canlı testin arayüz pürüzleri (29 Kasım 2026), gerçek bileşenlerle, veritabanısız fikstürlerde. Telefonda
 * (390×844, dokunmatik) ve masaüstünde (1280 px):
 * - Doğru/Yanlış geri bildirim başlığında yazı tipine bağlı karakter yok (kutu "▯" çıkmaz); simge SVG.
 * - Sınav sabahı kâğıdının formül özetinde aynı bağıntı bir kez (birleşik kart tekili kapsar; aynı başlık iki konuda bir kez).
 * - Ders açıldıktan sonra kalan kavramlar yazılırken üstteki süre rozeti planlanan süreyi gösterir; "Hazırlanıyor" takılı kalmaz.
 */

const VIEWPORTS = [
  { name: "390", width: 390, height: 844, mobile: true },
  { name: "1280", width: 1280, height: 800, mobile: false },
] as const;

async function overflow(page: Page) {
  return page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
}

for (const viewport of VIEWPORTS) {
  test.describe(`${viewport.name} px`, () => {
    test.use({ viewport: { width: viewport.width, height: viewport.height }, hasTouch: viewport.mobile, isMobile: viewport.mobile });

    test.beforeEach(async ({ page }) => {
      await page.addInitScript(() => {
        try {
          window.localStorage.setItem("cortex-gamification-v1", "1");
        } catch {
          /* yok */
        }
      });
    });

    test("Doğru/Yanlış: geri bildirim başlığında SVG simge, ✓/✕ karakteri yok", async ({ page }) => {
      await page.goto("/e2e/egitmene-sor?tur=dy");
      const choice = page.locator(".tf-focus-choice--yes");
      await expect(choice).toBeVisible({ timeout: 30_000 });
      await choice.click();
      const verdict = page.locator(".tf-focus-verdict");
      await expect(verdict).toBeVisible();
      await expect(verdict).toContainText("Doğru bildin");
      expect((await verdict.textContent()) ?? "").not.toMatch(/[✓✕✗▯]/u);
      await expect(verdict.locator("svg")).toHaveCount(1);
      const box = (await verdict.locator("svg").boundingBox())!;
      expect(box.width).toBeGreaterThan(10);
      expect(await overflow(page)).toBeLessThanOrEqual(0);
      await page.screenshot({ path: `test-results/bes-konu-dy-${viewport.name}.png` });
    });

    test("Sınav sabahı: formül özetinde her bağıntı bir kez", async ({ page }) => {
      await page.goto("/e2e/sinav-sabahi?tekrar=1");
      const summary = page.locator(".cp-cram-formulas");
      await expect(summary).toBeVisible({ timeout: 30_000 });
      const cards = summary.locator(".cp-cram-formula");
      // Birinci konudaki tekil kart birleşik karta, üçüncü konudaki aynı başlıklı kart ikinci konudakine katıldı.
      await expect(cards).toHaveCount(2);
      const titles = await cards.allTextContents();
      expect(titles.join(" | ")).toContain("Birleşik bağıntı");
      expect(titles.join(" | ")).not.toContain("Birinci bağıntı");
      expect(titles.filter((text) => /İkinci bağıntı/iu.test(text))).toHaveLength(1);
      // "Tümü" görünümünde konu bölümleri özetteki formülü yinelemez.
      await expect(page.locator(".cp-cram-section .cp-cram-item--formula")).toHaveCount(0);
      expect(await overflow(page)).toBeLessThanOrEqual(0);
      await page.screenshot({ path: `test-results/bes-konu-formul-${viewport.name}.png`, fullPage: true });
    });

    test("Ders yazılırken süre rozeti planlanan süreyi gösterir", async ({ page }) => {
      await page.goto("/e2e/ders-onsoz?durum=yaziliyor");
      const badges = page.locator(".als-preface-badges");
      await expect(badges).toBeVisible({ timeout: 30_000 });
      await expect(badges).toContainText("~7 dk");
      await expect(page.getByText("Hazırlanıyor", { exact: true })).toHaveCount(0);
      expect(await overflow(page)).toBeLessThanOrEqual(0);
      await page.screenshot({ path: `test-results/bes-konu-sure-${viewport.name}.png` });
    });
  });
}
