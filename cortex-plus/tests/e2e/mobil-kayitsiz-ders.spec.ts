import { expect, test } from "@playwright/test";

const android = "Mozilla/5.0 (Linux; Android 15; Pixel 8; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/141.0 Mobile Safari/537.36 CortexPlusApp/1 (android)";
const ios = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 CortexPlusApp/1 (ios)";

for (const [width, height, userAgent] of [[320, 568, ios], [360, 640, android], [390, 844, ios], [430, 932, ios]] as const) {
  test.describe(`Kayıt öncesi örnek ders (${width} px)`, () => {
    test.use({ userAgent, viewport: { width, height }, hasTouch: true, isMobile: true });

    test("ana düğme korunur, örnek tamamlanınca ad sorulur", async ({ page }) => {
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.goto("/kayit");
      const flow = page.locator(".cpfr");
      await expect(flow).toHaveAttribute("data-step", "0", { timeout: 30_000 });
      await page.addStyleTag({ content: "nextjs-portal { display: none !important; } .cpfr { --fr-top: 31px; }" });
      const start = flow.locator(".bot .cta");
      await expect(start).toBeInViewport({ ratio: 1 });
      const open = flow.getByRole("button", { name: /Örnek ders/ });
      await open.tap();
      const dialog = flow.getByRole("dialog", { name: "Örnek ders" });
      await expect(dialog).toBeFocused();
      await page.keyboard.press("Escape");
      await expect(open).toBeFocused();
      await open.tap();
      await dialog.getByRole("button", { name: "Hesabı göster" }).tap();
      await dialog.getByRole("button", { name: "Şimdi ben deneyeyim" }).tap();
      await page.evaluate(() => document.fonts.ready);
      await expect(dialog.getByText(/İki kutuyu çıkarırsan/)).toBeInViewport({ ratio: 1 });
      expect(await dialog.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
      for (const btn of await dialog.getByRole("button").all()) {
        await expect(btn).toBeInViewport({ ratio: 1 });
        const box = (await btn.boundingBox())!;
        expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
      }
      await dialog.getByRole("button", { name: "13 N" }).tap();
      await expect(dialog.getByText(/10 \+ 10 \+ 10/)).toBeVisible();
      await dialog.getByRole("button", { name: "30 N" }).tap();
      await expect(dialog.getByText(/Doğru!/)).toBeVisible();
      await dialog.getByRole("button", { name: "Tanışmaya geç" }).tap();
      await expect(flow.getByLabel("Adın")).toBeVisible();
    });
  });
}
