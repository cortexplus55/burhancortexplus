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
