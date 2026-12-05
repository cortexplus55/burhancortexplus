import { expect, test } from "@playwright/test";

/*
  Oyunlaştırma (5 Aralık 2026): seviye çubuğu, sayaç, Ayarlar'daki ses/titreşim anahtarları ve kutlama kartı. Telefonda
  (375) ve masaüstünde taşma yok, satırlar ≥ 44 px, kart üst çubuğun altında ve ekranda, iki temada okunur.
*/

for (const size of [{ width: 375, height: 667 }, { width: 1280, height: 800 }]) {
  for (const tema of ["koyu", "acik"] as const) {
    test(`oyunlaştırma ${size.width} px ${tema}: seviye, anahtarlar, kutlama kartı`, { tag: ["@public"] }, async ({ page }) => {
      await page.setViewportSize(size);
      await page.route("**/api/stars**", (route) => route.fulfill({ json: { me: { today: 30, week: 120, all: 120 } } }));
      const theme = tema === "acik" ? "light" : "dark";
      await page.addInitScript((value) => window.localStorage.setItem("theme", value), theme);
      await page.goto("/e2e/oyunlastirma");
      await expect(page.locator("html")).toHaveClass(new RegExp(theme));

      await expect(page.getByText("Seviye 3")).toBeVisible();
      await expect(page.getByRole("progressbar", { name: "Seviye 3 ilerlemesi" })).toBeVisible();
      await expect(page.getByText("+17 yıldız", { exact: true }).first()).toBeAttached();

      // Anahtar satırları: dokunma ≥ 44 px, varsayılan açık, kapatınca kapalı kalır.
      const sound = page.getByRole("switch", { name: /Ses efektleri/ });
      await expect(sound).toBeChecked();
      const row = page.locator(".cp-feedback-row").first();
      expect((await row.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      await row.click();
      await expect(sound).not.toBeChecked();
      await page.reload();
      await expect(page.getByRole("switch", { name: /Ses efektleri/ })).not.toBeChecked();

      // Kazanç: 80 → 120 yıldız, seviye 1 → 2: küçük kart, ekranda, taşma yok.
      await page.getByRole("button", { name: "Kazanç" }).click();
      const card = page.locator(".cp-celebrate");
      await expect(card).toContainText("Seviye 2");
      // Giriş hareketi (0,24 sn) bitince ölçülür.
      await page.waitForTimeout(400);
      const box = (await card.boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(size.width + 1);
      expect(box.height).toBeGreaterThanOrEqual(44);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow).toBeLessThanOrEqual(1);
      // Kart yazısı zeminine karşı okunur (WCAG 4,5:1).
      const contrast = await card.evaluate((node) => {
        const parse = (value: string) => (value.match(/[\d.]+/g) ?? []).slice(0, 3).map(Number);
        const lum = ([r, g, b]: number[]) => {
          const ch = (c: number) => {
            const v = c / 255;
            return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
          };
          return 0.2126 * ch(r) + 0.7152 * ch(g) + 0.0722 * ch(b);
        };
        const fg = lum(parse(getComputedStyle(node.querySelector("strong")!).color));
        const bg = lum(parse(getComputedStyle(node).backgroundColor));
        return (Math.max(fg, bg) + 0.05) / (Math.min(fg, bg) + 0.05);
      });
      expect(contrast).toBeGreaterThanOrEqual(4.5);
      await page.screenshot({ path: test.info().outputPath(`oyunlastirma-${size.width}-${tema}.png`) });
      // Dokununca hemen kalkar.
      await card.click();
      await expect(card).toHaveCount(0);
    });
  }
}
