import { expect, test, type Page } from "@playwright/test";

/*
  Mağaza deneme teklifi (11 Aralık 2026, L-2): onaylı tasarımın ölçüleri uygulama kimliğiyle 360×800 ve 390×844'te.
  Fikstür `/e2e/deneme-teklifi` (tarih sabit) ve abonelik ekranı `/e2e/magaza?deneme=1|0`. Ağ isteği yok.
*/

const APP_UA =
  "Mozilla/5.0 (Linux; Android 15; Pixel 8; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/141.0 Mobile Safari/537.36 CortexPlusApp/1 (android)";

for (const viewport of [
  { width: 360, height: 800 },
  { width: 390, height: 844 },
]) {
  test.describe(`deneme teklifi · ${viewport.width}`, () => {
    test.use({ viewport, userAgent: APP_UA, hasTouch: true });

    async function open(page: Page, path: string) {
      await page.goto(path);
      await page.addStyleTag({ content: "nextjs-portal { display: none !important; }" });
    }

    test("tasarımın ölçüleri: başlık, üç durak, 54 px birincil, 48 px ikincil, 44 px kapat ve bağlantılar; taşma yok", async ({ page }) => {
      await open(page, "/e2e/deneme-teklifi");
      const dialog = page.getByRole("dialog", { name: /3 gün ücretsiz Pro/ });
      await expect(dialog).toBeVisible();
      await expect(page.locator(".cx-trial-when")).toHaveText(["BUGÜN · 11 ARA", "2. GÜN · 13 ARA", "3. GÜN · 14 ARA"]);
      const title = await page.locator(".cx-trial-title").evaluate((node) => {
        const style = getComputedStyle(node);
        return { size: style.fontSize, weight: style.fontWeight, em: getComputedStyle(node.querySelector("em")!).fontStyle };
      });
      expect(title).toEqual({ size: "31px", weight: "700", em: "italic" });
      const box = async (name: string | RegExp, role: "button" | "link" = "button") =>
        (await page.getByRole(role, { name }).boundingBox())!;
      expect((await box("3 gün ücretsiz dene")).height).toBeGreaterThanOrEqual(54);
      expect((await box("25 Kredi ile devam et")).height).toBeGreaterThanOrEqual(48);
      const close = await box("Kapat");
      expect(close.width).toBeGreaterThanOrEqual(44);
      expect(close.height).toBeGreaterThanOrEqual(44);
      for (const [name, role] of [
        ["Satın alımları geri yükle", "button"],
        ["Kullanım Şartları", "link"],
        ["Gizlilik", "link"],
      ] as const) {
        expect((await box(name, role)).height).toBeGreaterThanOrEqual(44);
      }
      // Birincil düğme ekranın genişliğinde (kenar payı hariç) ve beyaz hap.
      const start = await box("3 gün ücretsiz dene");
      expect(start.width).toBeGreaterThan(viewport.width - 48);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(overflow).toBeLessThanOrEqual(0);
      await page.screenshot({ path: `test-results/deneme-teklifi-${viewport.width}.png`, fullPage: false });
    });

    test("Esc ve '25 Kredi ile devam et' teklifi kapatır", async ({ page }) => {
      await open(page, "/e2e/deneme-teklifi");
      // Ekran açılınca odak kapat düğmesine gelir: sayfa etkileşime hazır (Esc bundan önce basılırsa dinlenmez).
      await expect(page.getByRole("button", { name: "Kapat" })).toBeFocused();
      await page.keyboard.press("Escape");
      await expect(page.getByTestId("trial-offer-closed")).toBeVisible();
      await page.getByRole("button", { name: "Teklifi yeniden aç" }).click();
      await page.getByRole("button", { name: "25 Kredi ile devam et" }).click();
      await expect(page.getByTestId("trial-offer-closed")).toBeVisible();
    });

    test("abonelik ekranı: deneme sunuluyorsa Pro kartında söz ve fiyat; sunulmuyorsa 'ücretsiz' yok", async ({ page }) => {
      await open(page, "/e2e/magaza?deneme=1");
      await expect(page.locator(".cx-store-plan-name")).toHaveText(["Go", "Pro", "Elite"]);
      await expect(page.getByTestId("store-trial")).toHaveText("3 gün ücretsiz dene");
      await expect(page.getByText("Sonra ₺599 / ay. Deneme bitmeden en az 24 saat önce mağazadan iptal edersen ücret alınmaz.")).toBeVisible();
      await page.screenshot({ path: `test-results/magaza-deneme-${viewport.width}.png`, fullPage: false });
      const unavailable = page.getByText("Bu ürün şu an mağazada görünmüyor. Biraz sonra yeniden dene.", { exact: true });
      await page.getByRole("button", { name: "3 gün ücretsiz dene" }).click();
      await expect(unavailable).toBeVisible();
      await open(page, "/e2e/magaza?deneme=0");
      const text = await page.locator(".cx-store").evaluate((node) => {
        const clone = node.cloneNode(true) as HTMLElement;
        clone.querySelector('[data-testid="store-current-plan"]')?.remove();
        return clone.textContent ?? "";
      });
      expect(text).not.toMatch(/ücretsiz/i);
      await page.getByRole("button", { name: /Pro .*ile başla/ }).click();
      await expect(unavailable).toBeVisible();
    });
  });
}
