import { expect, test, type Page } from "@playwright/test";

/*
  Ders programı ve hatırlatıcılar (11 Aralık 2026, L-5): fikstür `/e2e/ders-programi` (giriş ve veritabanı yok; uçlar
  test içinde yakalanır). 360×800 ve 390×844 uygulama kimliğiyle, 1280 web. Ekran görüntüleri `test-results/` altına.
*/

const APP_UA =
  "Mozilla/5.0 (Linux; Android 15; Pixel 8; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/141.0 Mobile Safari/537.36 CortexPlusApp/1 (android)";

async function open(page: Page, path: string) {
  await page.goto(path);
  await page.addStyleTag({ content: "nextjs-portal { display: none !important; }" });
}

async function overflowX(page: Page) {
  return page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
}

async function smallTargets(page: Page, scope: string) {
  return page.locator(`${scope} button, ${scope} select, ${scope} input:not([type=file])`).evaluateAll((nodes) =>
    nodes
      .filter((node) => (node as HTMLElement).offsetParent !== null)
      .map((node) => {
        const box = node.getBoundingClientRect();
        return { label: node.getAttribute("aria-label") ?? node.textContent?.trim() ?? node.tagName, height: box.height, width: box.width };
      })
      .filter((box) => box.height < 44 || box.width < 44),
  );
}

for (const viewport of [
  { width: 360, height: 800, app: true },
  { width: 390, height: 844, app: true },
  { width: 1280, height: 800, app: false },
]) {
  test.describe(`ders programı · ${viewport.width}`, () => {
    test.use({ viewport: { width: viewport.width, height: viewport.height }, ...(viewport.app ? { userAgent: APP_UA, hasTouch: true } : {}) });

    test("elle giriş: onay ekranı, hatalı satır, kayıt ve haftalık görünüm", async ({ page }) => {
      const saved: unknown[] = [];
      await page.route("**/api/schedule", async (route) => {
        const body = route.request().postDataJSON() as { entries: unknown[] };
        saved.push(body);
        await route.fulfill({ json: { ok: true, entries: body.entries } });
      });
      await open(page, "/e2e/ders-programi");
      const section = page.getByTestId("weekly-schedule");
      await expect(section).toBeVisible();
      await section.getByRole("button", { name: "Elle gir" }).click();
      const dialog = page.getByRole("dialog", { name: "Programını kontrol et" });
      await expect(dialog).toBeVisible();
      await dialog.getByRole("button", { name: "Kaydet" }).click();
      await expect(dialog.getByRole("alert")).toContainText("1 satır eksik ya da hatalı");
      expect(saved).toHaveLength(0);
      await dialog.getByRole("textbox", { name: "1. satır ders adı" }).fill("Matematik");
      await dialog.getByRole("button", { name: "Satır ekle" }).click();
      await dialog.getByRole("combobox", { name: "2. satır günü" }).selectOption("3");
      await dialog.getByLabel("2. satır başlangıç saati").fill("10:10");
      await dialog.getByLabel("2. satır bitiş saati").fill("10:50");
      await dialog.getByRole("textbox", { name: "2. satır ders adı" }).fill("Kimya 9-A");
      expect(await overflowX(page)).toBeLessThanOrEqual(0);
      expect(await smallTargets(page, ".cx-ws-sheet")).toEqual([]);
      const sheet = (await page.locator(".cx-ws-sheet").boundingBox())!;
      expect(sheet.width).toBeLessThanOrEqual(viewport.width);
      await page.screenshot({ path: `test-results/ders-programi-duzenle-${viewport.width}.png` });
      await dialog.getByRole("button", { name: "Kaydet" }).click();
      await expect(dialog).toBeHidden();
      expect(saved[0]).toEqual({
        entries: [
          { day: 1, start: "08:30", end: "09:10", subject: "Matematik" },
          { day: 3, start: "10:10", end: "10:50", subject: "Kimya 9-A" },
        ],
      });
      await expect(section.getByText("Pazartesi")).toBeVisible();
      await expect(section.getByText("Çarşamba")).toBeVisible();
    });

    test("fotoğraf: okunan tablo önce onay ekranında; okunamazsa iade iletisi", async ({ page }) => {
      let unreadable = false;
      await page.route("**/api/schedule/read", async (route) => {
        if (unreadable) {
          await route.fulfill({
            status: 422,
            json: { code: "schedule_unreadable", refunded: true, error: "Bu fotoğrafta ders programı okunamadı. Kredin iade edildi; daha net bir fotoğraf dene ya da elle gir." },
          });
          return;
        }
        await route.fulfill({ json: { entries: [{ day: 2, start: "08:30", end: "09:10", subject: "Fizik" }], charged: 2 } });
      });
      await open(page, "/e2e/ders-programi");
      const section = page.getByTestId("weekly-schedule");
      const photo = section.getByRole("button", { name: /Fotoğrafla ekle · 2 Kredi/ });
      await expect(photo).toBeVisible();
      expect((await photo.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      const file = { name: "program.png", mimeType: "image/png", buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64") };
      await page.locator('input[type="file"]').setInputFiles(file);
      const dialog = page.getByRole("dialog", { name: "Programını kontrol et" });
      await expect(dialog.getByText(/Fotoğraftan okundu/)).toBeVisible();
      await expect(dialog.getByRole("textbox", { name: "1. satır ders adı" })).toHaveValue("Fizik");
      await dialog.getByRole("button", { name: "Vazgeç" }).click();
      await expect(dialog).toBeHidden();

      unreadable = true;
      await page.locator('input[type="file"]').setInputFiles(file);
      await expect(section.getByRole("alert")).toContainText("Kredin iade edildi");
      await expect(page.getByRole("dialog")).toHaveCount(0);
    });

    test("kayıtlı program günlere göre; yana taşmaz", async ({ page }) => {
      await open(page, "/e2e/ders-programi?durum=dolu");
      const section = page.getByTestId("weekly-schedule");
      await expect(section.getByText("Türk Dili ve Edebiyatı")).toBeVisible();
      expect(await overflowX(page)).toBeLessThanOrEqual(0);
      expect(await smallTargets(page, "[data-testid=weekly-schedule] .cx-ws-head")).toEqual([]);
      await section.screenshot({ path: `test-results/ders-programi-hafta-${viewport.width}.png` });
    });

    test(viewport.app ? "hatırlatıcılar uygulamada; gece saatine kurulamaz" : "hatırlatıcılar web'de yok", async ({ page }) => {
      await open(page, "/e2e/ders-programi");
      const reminders = page.getByTestId("custom-reminders");
      if (!viewport.app) {
        await expect(reminders).toHaveCount(0);
        return;
      }
      await expect(reminders).toBeVisible();
      await reminders.getByRole("textbox", { name: "Hatırlatıcı" }).fill("Kelime tekrarı");
      await reminders.getByLabel("Saat").fill("23:00");
      await reminders.getByRole("button", { name: "Hatırlatıcı ekle" }).click();
      await expect(reminders.getByRole("alert")).toContainText("22:00–08:00");
      expect(await smallTargets(page, "[data-testid=custom-reminders]")).toEqual([]);
      expect(await overflowX(page)).toBeLessThanOrEqual(0);
      await reminders.screenshot({ path: `test-results/hatirlaticilar-${viewport.width}.png` });
    });
  });
}
