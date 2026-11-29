import { expect, test, type Page } from "@playwright/test";

/**
 * Özel Ders Hocası Yükseltmesi (29 Kasım 2026), gerçek ders ekranıyla, veritabanısız fikstürde (`/e2e/ozel-ders`).
 * Telefonda (390×844, dokunmatik) ve masaüstünde (1280 px):
 * - "Kaynak notu gör" araç satırında; öğrencinin kendi fotoğrafı resim, slayt metin olarak açılır; pencere sabit
 *   "Devam et" çubuğunun üstünde; Esc kapatır, odak düğmeye döner; kaynaksız derste düğme yok.
 * - Yeni ritim: sezgisel çapa ("Şöyle düşün:"), tahtada çözümlü örneğin her adımında "Neden?", hocanın fısıldadığı
 *   tuzak, yanlış şıkta "Senin seçimin" koçluğu. Yana taşma yok; ekran görüntüleri.
 */

const VIEWPORTS = [
  { name: "390", width: 390, height: 844, mobile: true },
  { name: "1280", width: 1280, height: 800, mobile: false },
] as const;

const PHOTO_ID = "33333333-3333-4333-8333-333333333333";
/** Öğrencinin defter fotoğrafının yerine geçen sahte resim (yalnız ASCII; ağ isteği yok). */
const NOTE_IMAGE = `data:image/svg+xml;base64,${Buffer.from(
  '<svg xmlns="http://www.w3.org/2000/svg" width="600" height="800"><rect width="600" height="800" fill="#fbf7ee"/>' +
    '<text x="40" y="140" font-size="44" font-family="cursive" fill="#1d2a6b">P = F / A</text>' +
    '<text x="40" y="230" font-size="30" font-family="cursive" fill="#b3261e">* alan kucukse basinc buyuk!</text></svg>',
).toString("base64")}`;

async function mockPreview(page: Page) {
  await page.route("**/api/documents/*/page-preview*", async (route) => {
    const url = route.request().url();
    const body = url.includes(PHOTO_ID)
      ? { ok: true, page: 1, fileName: "Defter fotoğrafı.jpg", kind: "image", signedUrl: NOTE_IMAGE, text: "okunan metin" }
      : { ok: true, page: 2, fileName: "Kaynak", kind: "text", signedUrl: null, text: "Basınç, birim alana düşen dik kuvvettir. P = F / A" };
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
  });
}

async function overflow(page: Page) {
  return page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
}

for (const viewport of VIEWPORTS) {
  test.describe(`${viewport.name} px`, () => {
    test.use({ viewport: { width: viewport.width, height: viewport.height }, hasTouch: viewport.mobile, isMobile: viewport.mobile });

    test("Kaynak notu gör: kendi fotoğrafı resim, slayt metin; pencere çubuğun üstünde; Esc kapatır", async ({ page }) => {
      await mockPreview(page);
      await page.goto("/e2e/ozel-ders");
      const button = page.getByRole("button", { name: "Kaynak notu gör" });
      await expect(button).toBeVisible({ timeout: 30_000 });
      expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(viewport.mobile ? 44 : 40);

      await button.click();
      const dialog = page.getByRole("dialog");
      await expect(dialog).toBeVisible();
      // Büyüyerek açılma hareketi (0,22 sn) bitmeden ölçülmez.
      await dialog.evaluate((el) => Promise.all(el.getAnimations().map((animation) => animation.finished)));
      // Pencere gövdede (portal): dersin sabit "Devam et" çubuğu üstüne binmez.
      const onTop = await dialog.evaluate((el) => {
        const head = el.querySelector("header")!.getBoundingClientRect();
        const hit = document.elementFromPoint(head.left + 12, head.top + head.height / 2);
        return { inDialog: Boolean(hit && el.contains(hit)), parent: el.parentElement?.parentElement?.tagName };
      });
      expect(onTop).toEqual({ inDialog: true, parent: "BODY" });

      const tabs = dialog.locator(".als-source-notes-tab");
      await expect(tabs).toHaveCount(4);
      for (const tab of await tabs.all()) expect((await tab.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      await expect(dialog.getByText(/birim alana düşen dik kuvvettir/)).toBeVisible();

      await dialog.getByRole("button", { name: "Defter fotoğrafı.jpg" }).click();
      const image = dialog.getByRole("img");
      await expect(image).toBeVisible();
      await expect.poll(() => image.evaluate((img) => (img as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
      await expect(dialog.getByRole("heading")).toHaveText("Defter fotoğrafı.jpg");
      expect(await overflow(page)).toBeLessThanOrEqual(0);
      await page.screenshot({ path: `test-results/ozel-ders-kaynak-${viewport.name}.png` });

      await page.keyboard.press("Escape");
      await expect(dialog).toHaveCount(0);
      await expect(button).toBeFocused();
    });

    test("kaynaksız derste (hazır müfredat, belgesiz) 'Kaynak notu gör' yok", async ({ page }) => {
      await page.goto("/e2e/ozel-ders?kaynak=yok");
      await expect(page.locator(".als")).toBeVisible({ timeout: 30_000 });
      await expect(page.getByRole("button", { name: "Kaynak notu gör" })).toHaveCount(0);
    });

    test("özel ders ritmi: çapa, tahtada çözüm ve 'Neden?', hoca tuzağı, yanlış şıkta koçluk", async ({ page }) => {
      await page.goto("/e2e/ozel-ders");
      await expect(page.locator(".als")).toBeVisible({ timeout: 30_000 });
      // Giriş kartı → 1. ekran (önce dene).
      await page.getByRole("button", { name: /^Devam et/ }).first().click();
      // Önce dene: ekranın geri kalanı cevaptan sonra açılır (yanlış cevap: "Doğru").
      await page.getByRole("button", { name: /Doğru/ }).first().click();
      await expect(page.getByRole("heading", { level: 1, name: "Basınç neye bağlı?" })).toBeVisible();
      // Yanlış cevapta koçluk: yanılgının neden çekici olduğu kabul edilir.
      await expect(page.locator(".als-explain")).toContainText("Bu fikre kapılman çok doğal");
      await page.getByRole("button", { name: /^Devam et/ }).first().click();

      await expect(page.getByRole("heading", { level: 1, name: "Basıncı hesapla" })).toBeVisible();
      await expect(page.locator(".als-step-content")).toContainText("Şöyle düşün:");
      await expect(page.locator(".als-kicker--trap")).toHaveText("Sınav tuzağı · Çoğu kişi burada düşer");
      await page.getByRole("button", { name: /Önce kendin dene, sonra sonucu göster/ }).click();
      const reasons = page.locator(".als-board-why");
      await expect(reasons).toHaveCount(3);
      await expect(reasons.first()).toContainText("Neden?");

      await page.getByRole("button", { name: /Yarıya iner/ }).click();
      const coach = page.locator(".als-coach-why");
      await expect(coach).toContainText("Senin seçimin · B");
      await expect(coach).toContainText("alanla basıncı aynı yönde düşündün");
      expect(await overflow(page)).toBeLessThanOrEqual(0);
      await page.screenshot({ path: `test-results/ozel-ders-ritim-${viewport.name}.png`, fullPage: true });
    });
  });
}
