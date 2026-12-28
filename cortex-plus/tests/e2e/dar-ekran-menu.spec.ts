import { expect, test } from "@playwright/test";

test.use({
  isMobile: true,
  hasTouch: true,
  viewport: { width: 320, height: 568 },
  userAgent: "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/130.0.0.0 Mobile Safari/537.36",
});

for (const path of ["/email-dogrula", "/odeme/basarisiz", "/e2e/sinif-paylas"]) {
  test(`320 px · üst menü ekrana sığar · ${path} @public`, async ({ page }) => {
    await page.goto(path);
    const menu = page.getByRole("button", { name: "Menüyü aç", exact: true });
    await expect(menu).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    // Mobil tarayıcı içeriği küçülterek iki genişliği de 320 px'in üzerinde eşitleyebilir.
    const metrics = await menu.evaluate((button) => {
      const b = button.getBoundingClientRect();
      return { viewport: innerWidth, content: document.documentElement.scrollWidth,
        right: b.right, target: Math.min(b.width, b.height) };
    });
    expect(metrics.viewport).toBe(320);
    expect(metrics.content).toBeLessThanOrEqual(320);
    expect(metrics.right).toBeLessThanOrEqual(320);
    expect(metrics.target).toBeGreaterThanOrEqual(44);
    await menu.click({ trial: true });
  });
}

test.describe("Ödeme sonucu ve çerez tercihi", () => {
  test.use({ storageState: { cookies: [], origins: [] } });
  for (const width of [320, 360, 390]) {
    test(`${width} px · iki kat yazıda ödeme kontrolü ve üç çerez seçimi erişilir @public`, async ({ page }) => {
      await page.setViewportSize({ width, height: width === 320 ? 568 : 800 });
      await page.goto("/odeme/basarisiz");
      const banner = page.getByRole("region", { name: "Çerez tercihi" });
      await expect(banner).toBeVisible();
      await page.evaluate(async () => {
        document.documentElement.style.setProperty("font-size", "200%", "important");
        await document.fonts.ready;
      });
      const buttons = banner.getByRole("button");
      await expect(buttons).toHaveCount(3);
      const sizes = await buttons.evaluateAll(nodes => nodes.map(el => {
        const box = el.getBoundingClientRect();
        return [box.width, box.height, el.scrollWidth - el.clientWidth];
      }));
      for (const [w, h, extra] of sizes) {
        expect(w).toBeGreaterThanOrEqual(44);
        expect(h).toBeGreaterThanOrEqual(44);
        expect(extra).toBeLessThanOrEqual(1);
      }
      expect(sizes[0]).toEqual(sizes[2]);
      for (const btn of await buttons.all()) await btn.click({ trial: true });
      await banner.getByRole("button", { name: "Reddet" }).click();
      await expect(banner).toHaveCount(0);
      await expect(page.getByRole("heading", { name: "Ödeme tamamlanamadı" })).toBeVisible();
      await expect(page.getByText(/yeniden ödeme yapma/)).toBeVisible();
      await page.getByRole("link", { name: "Ödeme geçmişini aç" }).click({ trial: true });
      expect(await page.evaluate(() => [innerWidth, document.documentElement.scrollWidth])).toEqual([width, width]);
    });
  }
});
