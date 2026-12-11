import { expect, test, type Page } from "@playwright/test";

/*
  Öğrenci yorumları (11 Aralık 2026, L-4): fikstür `/e2e/yorumlar` (giriş ve veritabanı yok). Ana sayfa bölümü üç
  yorumla çizilir, ikiyle hiç yok; 18 yaşından küçüğün adı sayfada yok; yıldız ve sayı yok. Öğrenci ekranında kart
  (izin işaretsiz) ve "Yorum iznim"; uçlar test içinde yakalanır. 360×800 ve 390×844 (uygulama kimliğiyle) ve 1280.
  Ekran görüntüleri `test-results/` altına yazılır.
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

async function mockStudentApis(page: Page, posted: unknown[]) {
  await page.route("**/api/feedback/testimonial", async (route) => {
    if (route.request().method() === "POST") {
      posted.push(route.request().postDataJSON());
      await route.fulfill({ json: { ok: true } });
      return;
    }
    await route.fulfill({ json: { show: true, nameAllowed: false } });
  });
  await page.route("**/api/student/testimonial-consent", async (route) => {
    if (route.request().method() === "PATCH") {
      posted.push(route.request().postDataJSON());
      await route.fulfill({ json: { ok: true, consent: false } });
      return;
    }
    await route.fulfill({ json: { hasTestimonial: true, consent: true } });
  });
}

for (const viewport of [
  { width: 360, height: 800, app: true },
  { width: 390, height: 844, app: true },
  { width: 1280, height: 800, app: false },
]) {
  test.describe(`öğrenci yorumları · ${viewport.width}`, () => {
    test.use({ viewport: { width: viewport.width, height: viewport.height }, ...(viewport.app ? { userAgent: APP_UA, hasTouch: true } : {}) });

    test("üç yorumla bölüm var; küçüğün adı yok; yıldız ve sayı yok; yana taşmaz", async ({ page }) => {
      await open(page, "/e2e/yorumlar");
      const section = page.getByTestId("home-testimonials");
      await expect(section).toBeVisible();
      await expect(section.getByRole("heading", { name: "Öğrenciler ne diyor" })).toBeVisible();
      await expect(section.getByRole("listitem")).toHaveCount(3);
      const text = (await section.textContent()) ?? "";
      expect(text).not.toContain("Zeynep");
      expect(text).toContain("12. sınıf öğrencisi");
      expect(text).toContain("Mert · KPSS");
      expect(text).not.toMatch(/★|⭐|\/5/);
      expect(await overflowX(page)).toBeLessThanOrEqual(0);
      await section.screenshot({ path: `test-results/yorumlar-ana-sayfa-${viewport.width}.png` });
    });

    test("iki yorumla bölüm hiç yok", async ({ page }) => {
      await open(page, "/e2e/yorumlar?sayi=2");
      await expect(page.getByTestId("testimonials-count")).toHaveText(/0/);
      await expect(page.getByTestId("home-testimonials")).toHaveCount(0);
      await expect(page.getByText("Öğrenciler ne diyor")).toHaveCount(0);
    });

    test("kart: izin işaretsiz gelir, gönderim izni kapalı yollar; Yorum iznim kapanır", async ({ page }) => {
      const posted: unknown[] = [];
      await mockStudentApis(page, posted);
      await open(page, "/e2e/yorumlar?ekran=ogrenci");
      const strip = page.getByRole("region", { name: "Bir cümleyle anlat" });
      await expect(strip).toBeVisible();
      const write = page.getByRole("button", { name: "Yaz" });
      expect((await write.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      await write.click();
      const consent = page.getByRole("checkbox");
      await expect(consent).not.toBeChecked();
      await expect(page.getByLabel(/Adın/)).toHaveCount(0);
      await page.getByRole("textbox", { name: "Yorumun" }).fill("Notlarım derse dönüşünce konuyu anladım.");
      // Eylem satırındaki iki düğme (başlıktaki × aynı adı taşır; görünen 32 px, dokunma alanı 44 px'lik ::after).
      const actions = page.locator(".cp-survey-actions");
      for (const name of ["Gönder", "Şimdi değil"]) {
        const box = (await actions.getByRole("button", { name, exact: true }).boundingBox())!;
        expect(box.height).toBeGreaterThanOrEqual(44);
      }
      const close = await page.locator(".cp-tm .cp-survey-close").evaluate((node) => {
        const after = getComputedStyle(node, "::after");
        return { width: parseFloat(after.width), height: parseFloat(after.height) };
      });
      expect(close.width).toBeGreaterThanOrEqual(44);
      expect(close.height).toBeGreaterThanOrEqual(44);
      expect(await overflowX(page)).toBeLessThanOrEqual(0);
      await page.screenshot({ path: `test-results/yorumlar-kart-${viewport.width}.png`, fullPage: true });
      await page.getByRole("button", { name: "Gönder" }).click();
      await expect(page.getByText(/Yorumun ekibe ulaştı/)).toBeVisible();
      expect(posted[0]).toEqual({ body: "Notlarım derse dönüşünce konuyu anladım.", displayName: null, consent: false });

      const toggle = page.getByRole("switch", { name: "Yorum iznim" });
      await expect(toggle).toHaveAttribute("aria-checked", "true");
      await toggle.click();
      await expect(toggle).toHaveAttribute("aria-checked", "false");
      expect(posted[1]).toEqual({ consent: false });
    });
  });
}
