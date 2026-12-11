import path from "node:path";
import { expect, test, type Page } from "@playwright/test";

/*
  Çoklu konunun kalan yerleri (10 Aralık 2026): Sözlü Sınav ve Anlatarak Öğren "Ne hakkında olsun?" akışında birden
  çok konu taşır (Sözlü kendiliğinden başlar, Anlatarak Öğren başlamaz); sohbetteki birden çok konulu podcast kartı
  konuları gösterir, stüdyo ucunu konu listesiyle çağırır, bitince kayıtlı podcast'i açar. Uçlar testte yakalanır,
  model çağrısı yok. 360 ve 390 px: yana taşma yok, dokunma ≥ 44 px. Görüntüler `GALERI_KLASOR` verilirse oraya.
*/

const APP_ANDROID =
  "Mozilla/5.0 (Linux; Android 15; Pixel 8; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/141.0 Mobile Safari/537.36 CortexPlusApp/1 (android)";
const ONBOARDING_STORAGE = "CapacitorStorage.cp.native.onboarding.v1";

async function shot(page: Page, name: string, outputPath: (name: string) => string) {
  const dir = process.env.GALERI_KLASOR;
  await page.screenshot({ path: dir ? path.join(dir, `${name}.png`) : outputPath(`${name}.png`), fullPage: true });
}

async function open(page: Page, url: string) {
  await page.goto(url);
  await expect(page.locator("[data-gallery]")).toBeVisible({ timeout: 30_000 });
  await expect(page.locator("[data-native-onboarding-cover]")).toHaveCount(0, { timeout: 30_000 });
}

async function checkLayout(page: Page, selector: string) {
  const report = await page.evaluate((scope) => {
    const overflow = document.documentElement.scrollWidth - window.innerWidth;
    const small = [...document.querySelectorAll<HTMLElement>(`${scope} button, ${scope} a`)]
      .filter((node) => node.offsetParent !== null)
      .map((node) => {
        const box = node.getBoundingClientRect();
        return { text: node.textContent?.trim().slice(0, 24), width: box.width, height: box.height };
      })
      .filter((item) => item.height < 44 || item.width < 44);
    return { overflow, small };
  }, selector);
  expect(report.overflow, "yana taşma").toBeLessThanOrEqual(0);
  expect(report.small, "dokunma alanı").toEqual([]);
}

for (const size of [
  { width: 360, height: 800 },
  { width: 390, height: 844 },
]) {
  test.describe(`çoklu konu kalanlar ${size.width} px`, () => {
    test.use({ userAgent: APP_ANDROID, viewport: size, hasTouch: true, isMobile: true, colorScheme: "dark" });
    test.beforeEach(async ({ page }) => {
      await page.addInitScript((key) => {
        window.localStorage.setItem(key, "1");
        // Senkron yansı: yoksa karar beklenirken açılış örtüsü (#050506) bir an çizilir, görüntü kara çıkar.
        window.localStorage.setItem("cp.native.onboarding.done", "1");
        window.localStorage.setItem("cortex-gamification-v1", "1");
      }, ONBOARDING_STORAGE);
    });

    test("Sözlü: iki konu, kendiliğinden başlar", async ({ page }, testInfo) => {
      await open(page, "/e2e/mobil/uret-sozlu");
      await page.getByText("Biyoloji · Hücre Bölünmeleri").click();
      await page.getByRole("checkbox", { name: /Mitoz bölünme/ }).click();
      await page.getByRole("checkbox", { name: /Hücre döngüsü/ }).click();
      await page.getByRole("button", { name: "Seçilenleri kullan (2)" }).click();
      await expect(page.locator(".cxm-flow-material")).toHaveCount(2);
      await checkLayout(page, ".cxm-flow");
      await shot(page, `coklu-${size.width}-sozlu-ozet`, (name) => testInfo.outputPath(name));
      const [request] = await Promise.all([
        page.waitForRequest((req) => req.url().includes("/studio/sozlu")),
        page.getByRole("button", { name: /Sözlü sınavı başlat · \d+ Kredi/ }).click(),
      ]);
      const url = new URL(request.url());
      expect(url.searchParams.getAll("topics")).toEqual(["Mitoz bölünme", "Hücre döngüsü"]);
      expect(url.searchParams.get("baslat")).toBe("1");
    });

    test("Anlatarak Öğren: iki konu, öğrenci önce yazar", async ({ page }) => {
      await open(page, "/e2e/mobil/uret-anlat");
      await page.getByText("Biyoloji · Hücre Bölünmeleri").click();
      await page.getByRole("checkbox", { name: /Mitoz bölünme/ }).click();
      await page.getByRole("checkbox", { name: /Hücre döngüsü/ }).click();
      await page.getByRole("button", { name: "Seçilenleri kullan (2)" }).click();
      const [request] = await Promise.all([
        page.waitForRequest((req) => req.url().includes("/studio/anlat")),
        page.getByRole("button", { name: /Anlatmaya başla · \d+ Kredi/ }).click(),
      ]);
      const url = new URL(request.url());
      expect(url.searchParams.getAll("topics")).toEqual(["Mitoz bölünme", "Hücre döngüsü"]);
      expect(url.searchParams.get("baslat")).toBeNull();
    });

    test("sohbet: birden çok konulu podcast kartı", async ({ page }, testInfo) => {
      let body: Record<string, unknown> | null = null;
      await page.route("**/api/learning/podcast/generate", async (route) => {
        body = route.request().postDataJSON() as Record<string, unknown>;
        await new Promise((resolve) => setTimeout(resolve, 600));
        await route.fulfill({ json: { title: "Bölünme", chapters: [{ title: "Giriş", lines: [] }], podcastId: "pod-1" } });
      });
      await open(page, "/e2e/mobil/uretim-podcast-konular");
      await expect(page.getByText("2 konu", { exact: true })).toBeVisible();
      await expect(page.getByText("Biyoloji", { exact: true })).toBeVisible();
      await expect(page.getByText("Mayoz Bölünme", { exact: true })).toBeVisible();
      await checkLayout(page, ".cxm-prod");
      await shot(page, `coklu-${size.width}-sohbet-kart`, (name) => testInfo.outputPath(name));
      await page.getByRole("button", { name: /Oluştur · \d+ Kredi/ }).click();
      await expect(page.getByText(/Hazırlanıyor/)).toBeVisible();
      const ready = page.getByRole("link", { name: "Hazır · Aç (0 Kredi)" });
      await expect(ready).toBeVisible({ timeout: 10_000 });
      await expect(ready).toHaveAttribute("href", "/studio/podcast?podcastId=pod-1");
      // Gövde yakalayıcının içinde atanıyor; TypeScript burada değişkeni null sanıp "never"a daraltıyordu (main tip denetimi).
      expect((body as Record<string, unknown> | null)?.topics).toEqual(["Mitoz Bölünme", "Mayoz Bölünme"]);
      await shot(page, `coklu-${size.width}-sohbet-hazir`, (name) => testInfo.outputPath(name));
    });
  });
}
