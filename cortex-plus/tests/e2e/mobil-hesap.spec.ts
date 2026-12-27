import { expect, test, type Page } from "@playwright/test";
import { studioChoices } from "../../src/lib/studio-screen";

type AccountScreen = 122 | 127 | 128 | 139 | 140 | 148;

test.use({
  userAgent: "Mozilla/5.0 (Linux; Android 15; Pixel 8; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/141.0 Mobile Safari/537.36 CortexPlusApp/1 (android)",
  isMobile: true,
  hasTouch: true,
});

async function openScreen(page: Page, id: AccountScreen) {
  await page.addInitScript(() => {
    localStorage.setItem("CapacitorStorage.cp.native.onboarding.v1", "1");
    localStorage.setItem("cp.native.onboarding.done", "1");
    localStorage.setItem("cortex-gamification-v1", "1");
  });
  const response = await page.goto(`/e2e/mobil-hesap?ekran=${id}`);
  expect(response?.status()).toBe(200);
  const root = page.locator(`main [data-cp-screen="${id}"]`).first();
  await expect(root).toBeVisible();
  await expect(root).toHaveAttribute("data-cp-design", studioChoices[id]);
  await page.evaluate(() => document.fonts.ready);
  return root;
}

async function checkWidth(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
  const clipped = await page.locator('main [data-cp-screen] :is(button,a,summary):visible').evaluateAll((controls) =>
    controls.filter((control) => {
      const { left, right } = control.getBoundingClientRect();
      return left < -1 || right > window.innerWidth + 1 || control.scrollWidth > control.clientWidth + 1;
    }).map((control) => control.textContent),
  );
  expect(clipped).toEqual([]);
}

for (const [width, height] of [[320, 640], [390, 844]]) {
  test.describe(`Hesap ve destek · ${width} px`, { tag: "@public" }, () => {
    test.use({ viewport: { width, height } });

    test("122 · Bas konuş varsayılandır, kullanıcı tercihi saklanır", async ({ page }) => {
      const root = await openScreen(page, 122);
      const toggle = root.getByRole("switch", { name: "Sürekli dinleme" });
      await expect(toggle).toBeEnabled();
      await expect(toggle).not.toBeChecked();
      await expect(root.locator("#ses h2")).toHaveText("Bas konuş");
      await toggle.click();
      await expect(root.locator("#ses h2")).toHaveText("Eller serbest");
      await page.reload();
      await expect(toggle).toBeChecked();
      await toggle.click();
      await expect(root.locator("#ses h2")).toHaveText("Bas konuş");
      await checkWidth(page);
    });

    test("127 · Geri dönüş ve kalıcı silme ayrı eylemlerdir", async ({ page }) => {
      const root = await openScreen(page, 127);
      const back = root.getByRole("link", { name: "Vazgeç" });
      const remove = root.getByRole("button", { name: "Kalıcı olarak sil" });
      await expect(back).toHaveAttribute("href", "/");
      await expect(remove).toBeVisible();
      await expect(root).toContainText("Bu işlem geri alınamaz.");
      expect((await back.boundingBox())!.y + (await back.boundingBox())!.height).toBeLessThanOrEqual((await remove.boundingBox())!.y);
      await checkWidth(page);
    });

    test("128 · Hızlı konu seçimi öğrencinin yazdığı metni korur", async ({ page }) => {
      const root = await openScreen(page, 128);
      await root.getByRole("button", { name: "Ses", exact: true }).click();
      await expect(root.locator("#support-category")).toHaveValue("teknik");
      await expect(root.locator("#support-subject")).toHaveValue("Sesli öğretmen");
      await root.locator("#support-subject").fill("Kendi konum");
      await root.locator("#support-message").fill("Bilge’nin sesi gelmiyor.");
      await root.getByRole("button", { name: "Ders", exact: true }).click();
      await expect(root.locator("#support-subject")).toHaveValue("Kendi konum");
      await expect(root.locator("#support-message")).toHaveValue("Bilge’nin sesi gelmiyor.");
      await expect(root.getByRole("button", { name: "Gönder" })).toBeEnabled();
      await checkWidth(page);
    });

    test("139 · Tutar ve sözleşme aynı işlemde bulunur", async ({ page }) => {
      const row = (await openScreen(page, 139)).locator(".v2-payment-entry");
      await expect(row).toContainText("₺349");
      await expect(row).toContainText("Tamamlandı");
      await expect(row.getByRole("link", { name: "Sözleşme örneği" })).toHaveAttribute("href", "/odemeler/sozlesme/CP-1212");
      await checkWidth(page);
    });

    test("140 · Grup oluşturma açılıp kapandığında katılım kodu korunur", async ({ page }) => {
      const root = await openScreen(page, 140);
      const join = root.getByRole("button", { name: "Gruba katıl" });
      await expect(join).toBeDisabled();
      await root.locator("#join-code").fill("a1b2c3");
      await expect(join).toBeEnabled();
      await root.locator("summary").click();
      await expect(root.locator("#class-name")).toBeVisible();
      await checkWidth(page);
      await root.locator("summary").click();
      await expect(root.locator("#class-name")).toBeHidden();
      await expect(root.locator("#join-code")).toHaveValue("A1B2C3");
    });

    test("148 · QR koduna ve davet adresine paylaşmadan erişilir", async ({ page }) => {
      const root = await openScreen(page, 148);
      const qr = root.getByRole("img", { name: "Davet QR kodu" });
      await expect(root.getByRole("button", { name: /Daveti paylaş|Bağlantıyı kopyala/ })).toBeVisible();
      await expect(qr).toBeHidden();
      await root.locator("summary").click();
      await expect(qr).toBeVisible();
      await qr.evaluate((image: HTMLImageElement) => image.decode());
      await expect(root.locator("details")).toContainText("A1B2C3");
      await checkWidth(page);
      await root.locator("summary").click();
      await expect(qr).toBeHidden();
    });
  });
}
