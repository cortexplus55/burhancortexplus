import { expect, test } from "@playwright/test";

/*
  Faz 8 (14 Kasım 2026, `ui.v2.studyo`; Merkezi Kredi ile 4 Aralık 2026'da güncellendi): /araclar fikstüründe stüdyo
  kartlarının kapısı. Paket kilidi ve "Plus" rozeti yok; tek koşul kredinin yetmesi. 25 Kredi Hediye'si olan ücretsiz
  hesapta podcast (15 Kredi) açık; kredisi kalmamış hesapta kart kilitli, basınca sayfa değişmez, "Yetersiz Kredi"
  penceresi açılır. Gerçek üretim çağrısı yok.
*/

const WIDTHS = [375, 768, 1280] as const;

for (const width of WIDTHS) {
  test.describe(`faz 8 · ${width}px`, () => {
    test.use({ viewport: { width, height: 860 } });

    test("ücretsiz (25 Kredi Hediye): podcast kartı kilitsiz, Plus rozeti yok, bağlantı aynen", { tag: ["@public"] }, async ({ page }) => {
      await page.addInitScript(() => window.localStorage.setItem("cortex-gamification-v1", "1"));
      await page.goto("/e2e/studyo?ui=v2");
      const card = page.locator('[data-studio="podcast"]');
      await expect(card).not.toHaveAttribute("data-gate", "locked");
      await expect(card).toHaveAttribute("href", "/studio/podcast");
      await expect(card).not.toContainText("PLUS");
      await expect(card.locator(".sg-plus")).toHaveCount(0);
      const radius = await card.evaluate((node) => getComputedStyle(node).borderTopLeftRadius);
      expect(radius).toBe("24px");
    });

    test("kredisi kalmamış: podcast kartı kilitli, basınca Yetersiz Kredi, sayfa değişmez", { tag: ["@public"] }, async ({ page }) => {
      await page.addInitScript(() => window.localStorage.setItem("cortex-gamification-v1", "1"));
      // Pencerenin kredi okuması fikstürde ağa çıkmasın.
      await page.route("**/api/credits/wallet**", (route) =>
        route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: false }) }),
      );
      await page.goto("/e2e/studyo?ui=v2&kredi=yok");
      const card = page.locator('[data-studio="podcast"]');
      await expect(card).toHaveAttribute("data-gate", "locked");
      // Kilit kredinin yetmemesi; paket adı yazmaz.
      await expect(card).not.toContainText("PLUS");
      const box = await card.boundingBox();
      expect(box!.height).toBeGreaterThanOrEqual(44);
      await card.click();
      const dialog = page.getByRole("dialog", { name: "Yetersiz Kredi" });
      await expect(dialog).toBeVisible();
      await expect(dialog.getByTestId("credit-shortfall")).toContainText("Gereken");
      expect(new URL(page.url()).pathname).toBe("/e2e/studyo");
      await page.keyboard.press("Escape");
      await expect(dialog).toBeHidden();
      await expect(card).toBeFocused();
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow).toBeLessThanOrEqual(0);
    });

    test("Plus: kart kilitsiz, bağlantı aynen", { tag: ["@public"] }, async ({ page }) => {
      await page.addInitScript(() => window.localStorage.setItem("cortex-gamification-v1", "1"));
      await page.goto("/e2e/studyo?ui=v2&plan=plus");
      const card = page.locator('[data-studio="podcast"]');
      await expect(card).not.toHaveAttribute("data-gate", "locked");
      await expect(card).toHaveAttribute("href", "/studio/podcast");
      await expect(card).not.toContainText("PLUS");
    });

    test("bayrak kapalı: kapı yok, Plus rozeti yok", { tag: ["@public"] }, async ({ page }) => {
      await page.addInitScript(() => window.localStorage.setItem("cortex-gamification-v1", "1"));
      await page.goto("/e2e/studyo");
      const card = page.locator('[data-studio="podcast"]');
      await expect(card).not.toHaveAttribute("data-gate", /.+/);
      await expect(card.locator(".sg-plus")).toHaveCount(0);
      await expect(card).toHaveAttribute("href", "/studio/podcast");
    });
  });
}
