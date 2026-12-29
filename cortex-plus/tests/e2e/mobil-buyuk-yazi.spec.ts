import { expect, test, type Page } from "@playwright/test";

test.use({ hasTouch: true, storageState: { cookies: [], origins: [] } });

async function setTextSize(page: Page, percent: number) {
  await page.evaluate(async (size) => {
    document.documentElement.style.setProperty("font-size", size + "%", "important");
    await document.fonts.ready;
  }, percent);
  await expect(page.locator("html")).toHaveCSS("font-size", percent === 200 ? "32px" : "16px");
}

for (const [width, height] of [[360, 800], [390, 844], [430, 932]]) {
  test.describe(`@public mobil metin · ${width}px`, () => {
    test.use({ viewport: { width, height } });

    test("yedi günün tarihleri ve süreleri kartın içinde ayrı ayrı okunur", async ({ page }) => {
      await page.goto("/e2e/ilerleme");
      const chart = page.getByRole("list", { name: "Son 7 günün dakikaları" });
      await expect(chart.getByRole("listitem")).toHaveCount(7);
      for (const percent of [100, 200]) {
        await setTextSize(page, percent);
        const result = await chart.evaluate((list) => {
          const card = list.closest("section")!.getBoundingClientRect();
          const days = Array.from(list.children);
          const labels = days.flatMap(day => Array.from(day.querySelectorAll(":scope > span:not(.sr-only)")))
            .filter(label => label.textContent).map(label => label.getBoundingClientRect());
          const clipped = labels.some(rect => rect.left < card.left - 1 || rect.right > card.right + 1 ||
            rect.top < card.top - 1 || rect.bottom > card.bottom + 1);
          // Büyük yazıda günler alt satıra geçebilir. İki eksende de kesişen etiketler çakışır.
          const overlap = labels.some((a, i) => labels.slice(i + 1).some(b =>
            Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 &&
            Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1));
          return {
            outside: card.left < -1 || card.right > innerWidth + 1,
            clipped, overlap, rows: new Set(days.map(day => Math.round(day.getBoundingClientRect().bottom))).size,
          };
        });
        expect(result, `%${percent}`).toMatchObject({ outside: false, clipped: false, overlap: false });
        if (percent === 100) expect(result.rows).toBe(1);
      }
    });

    test("üç çerez seçeneği aynı boyda ve okunur kalır, ret çalışır", async ({ page }) => {
      await page.route("**/api/consent/cookies", route => route.fulfill({ json: { ok: true } }));
      await page.goto("/kvkk");
      const banner = page.getByRole("region", { name: "Çerez tercihi" });
      const buttons = banner.getByRole("button");
      await expect(buttons).toHaveText(["Reddet", "Tercihler", "Kabul et"]);
      for (const percent of [100, 200]) {
        await setTextSize(page, percent);
        const sizes = await buttons.evaluateAll(items => items.map(button => {
          const rect = button.getBoundingClientRect();
          const range = document.createRange();
          range.selectNodeContents(button);
          const label = range.getBoundingClientRect();
          return {
            width: Math.round(rect.width), height: Math.round(rect.height),
            fits: rect.left >= 0 && rect.right <= innerWidth && label.left >= rect.left - 1 &&
              label.right <= rect.right + 1 && label.top >= rect.top - 1 && label.bottom <= rect.bottom + 1,
          };
        }));
        for (const size of sizes) {
          expect(size, `%${percent}`).toEqual(sizes[0]);
          expect(size.height).toBeGreaterThanOrEqual(44);
          expect(size.fits).toBe(true);
        }
      }
      await banner.getByRole("button", { name: "Reddet" }).tap();
      await expect(banner).toBeHidden();
    });

    test("Yorum iznim anahtarının üst ve alt kenarına dokunarak seçim değişir", async ({ page }) => {
      const changes: unknown[] = [];
      await page.route("**/api/feedback/testimonial", route => route.fulfill({ json: { show: false } }));
      await page.route("**/api/student/testimonial-consent", route => {
        if (route.request().method() === "PATCH") changes.push(route.request().postDataJSON());
        return route.fulfill({ json: { hasTestimonial: true, consent: true } });
      });
      await page.goto("/e2e/yorumlar?ekran=ogrenci");
      const toggle = page.getByRole("switch", { name: "Yorum iznim" });
      await expect(toggle).toBeChecked();
      for (const percent of [100, 200]) {
        await setTextSize(page, percent);
        // Konumu iç dolgudan değil, dokunulabilir alanın dış kenarından ölç.
        for (const checked of [false, true]) {
          await toggle.scrollIntoViewIfNeeded();
          const box = (await toggle.boundingBox())!;
          expect(box.height).toBeGreaterThanOrEqual(44);
          expect(box.width).toBeGreaterThanOrEqual(44);
          await page.touchscreen.tap(box.x + box.width / 2, box.y + (checked ? box.height - 2 : 2));
          await expect(toggle).toBeChecked({ checked });
        }
      }
      expect(changes).toEqual([{ consent: false }, { consent: true }, { consent: false }, { consent: true }]);
    });
  });
}
