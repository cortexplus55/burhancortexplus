import { expect, test } from "@playwright/test";

/*
  Ayarlar → Giriş yöntemleri (10 Aralık 2026, G-3), fikstür `/e2e/ayarlar`: 360, 390 ve 1280 px'te yana taşma yok,
  düğmeler ve bağlantılar en az 44 px, "Kaldır" onay penceresi açar ve Escape kapatır, son yöntem notu.
*/

const SIZES = [
  { width: 360, height: 800 },
  { width: 390, height: 844 },
  { width: 1280, height: 900 },
];

for (const size of SIZES) {
  test.describe(`giriş yöntemleri ${size.width}px`, () => {
    test.use({ viewport: size });

    test("iki yöntem: Bağlı rozetleri, Bağla ve Kaldır; onay penceresi", async ({ page }, testInfo) => {
      await page.goto("/e2e/ayarlar?durum=iki");
      const card = page.getByTestId("sign-in-methods");
      await expect(card).toBeVisible();
      await expect(card.getByText("Bağlı")).toHaveCount(2);
      const targets = card.locator("button, a");
      for (let i = 0; i < (await targets.count()); i += 1) {
        const box = await targets.nth(i).boundingBox();
        expect(box?.height ?? 0, `dokunma ${i}`).toBeGreaterThanOrEqual(44);
      }
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(overflow).toBeLessThanOrEqual(0);
      await card.scrollIntoViewIfNeeded();
      await page.screenshot({ path: testInfo.outputPath(`giris-yontemleri-${size.width}.png`) });
      await page.getByRole("button", { name: "Google: Kaldır" }).click();
      await expect(page.getByText("Google bağlantısı kaldırılsın mı?")).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(page.getByText("Google bağlantısı kaldırılsın mı?")).toBeHidden();
    });

    test("tek yöntem: gizli e-posta adıyla, son yöntem notu, Kaldır yok", async ({ page }) => {
      await page.goto("/e2e/ayarlar?durum=tek");
      const card = page.getByTestId("sign-in-methods");
      await expect(card.getByText("Apple ile gizlenen e-posta").first()).toBeVisible();
      await expect(card.getByText("Son giriş yöntemin; kaldırmak için önce başka bir yöntem bağla.")).toBeVisible();
      await expect(card.getByRole("button", { name: /Kaldır/ })).toHaveCount(0);
      await expect(card.getByRole("link", { name: "Şifre belirle" })).toBeVisible();
    });

    test("bağlama kapalı: yalnız liste", async ({ page }) => {
      await page.goto("/e2e/ayarlar?durum=kapali");
      await expect(page.getByTestId("sign-in-methods").getByRole("button")).toHaveCount(0);
    });
  });
}
