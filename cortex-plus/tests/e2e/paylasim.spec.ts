import { writeFileSync, mkdirSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";

/*
  Paylaşım kartları (11 Aralık 2026, L-3): fikstür `/e2e/paylasim` (giriş ve veritabanı yok, ağ isteği yok). Uygulama
  kimliğiyle 360×800 ve 390×844'te önizleme ekrana sığar, yana taşmaz; kartın PNG'si 1080×1920 ve 1080×1350.
  Üretilen kartlar ve pencere ekran görüntüsü `test-results/` altına yazılır.
*/

const APP_UA =
  "Mozilla/5.0 (Linux; Android 15; Pixel 8; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/141.0 Mobile Safari/537.36 CortexPlusApp/1 (android)";

async function open(page: Page, path: string) {
  await page.goto(path);
  await page.addStyleTag({ content: "nextjs-portal { display: none !important; }" });
}

async function saveCard(page: Page, name: string) {
  const src = await page.getByTestId("share-preview").getAttribute("src");
  if (!src?.startsWith("data:image/png;base64,")) return;
  mkdirSync("test-results", { recursive: true });
  writeFileSync(`test-results/${name}.png`, Buffer.from(src.slice("data:image/png;base64,".length), "base64"));
}

async function natural(page: Page) {
  return page.getByTestId("share-preview").evaluate((node) => {
    const image = node as HTMLImageElement;
    return { width: image.naturalWidth, height: image.naturalHeight };
  });
}

for (const viewport of [
  { width: 360, height: 800 },
  { width: 390, height: 844 },
]) {
  test.describe(`paylaşım kartı · ${viewport.width}`, () => {
    test.use({ viewport, userAgent: APP_UA, hasTouch: true });

    test("dört kart açılır; önizleme ekrana sığar, yana taşmaz; dokunma alanları yeterli", async ({ page }) => {
      await open(page, "/e2e/paylasim");
      for (const [label, stem] of [
        ["Seriyi paylaş", "seri"],
        ["Seviyeni paylaş", "seviye"],
        ["Sınav kartını paylaş", "sinav"],
        ["Sonucunu paylaş", "sonuc"],
      ] as const) {
        await page.getByRole("button", { name: label }).click();
        const dialog = page.getByRole("dialog", { name: "Kartını paylaş" });
        await expect(dialog).toBeVisible();
        await expect(page.getByTestId("share-preview")).toBeVisible();
        expect(await natural(page)).toEqual({ width: 1080, height: 1920 });
        const sheet = (await page.locator(".cx-share-sheet").boundingBox())!;
        expect(sheet.y).toBeGreaterThanOrEqual(0);
        expect(sheet.y + sheet.height).toBeLessThanOrEqual(viewport.height + 1);
        expect(sheet.width).toBeLessThanOrEqual(viewport.width);
        const go = (await page.getByRole("button", { name: "Paylaş", exact: true }).boundingBox())!;
        expect(go.height).toBeGreaterThanOrEqual(54);
        expect(go.y + go.height).toBeLessThanOrEqual(viewport.height);
        for (const name of ["Kapat"]) expect((await page.getByRole("button", { name }).boundingBox())!.height).toBeGreaterThanOrEqual(44);
        for (const radio of await page.getByRole("radio").all()) expect((await radio.boundingBox())!.height).toBeGreaterThanOrEqual(44);
        expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
        if (viewport.width === 390) {
          await saveCard(page, `paylasim-${stem}-hikaye`);
          if (stem === "seri") await page.screenshot({ path: `test-results/paylasim-pencere-${viewport.width}.png` });
        }
        await page.getByRole("radio", { name: /Gönderi/ }).click();
        await expect.poll(() => natural(page)).toEqual({ width: 1080, height: 1350 });
        const post = (await page.locator(".cx-share-sheet").boundingBox())!;
        expect(post.y + post.height).toBeLessThanOrEqual(viewport.height + 1);
        if (viewport.width === 390) await saveCard(page, `paylasim-${stem}-gonderi`);
        await page.getByRole("button", { name: "Kapat" }).click();
        await expect(dialog).toHaveCount(0);
        await expect(page.getByRole("button", { name: label })).toBeFocused();
      }
    });

    test("'Adımı göster' varsayılan kapalı; açılınca kart yeniden çizilir; Esc kapatır", async ({ page }) => {
      await open(page, "/e2e/paylasim");
      await page.getByRole("button", { name: "Seriyi paylaş" }).click();
      const toggle = page.getByRole("checkbox", { name: "Adımı göster" });
      await expect(toggle).not.toBeChecked();
      await expect(page.getByTestId("share-preview")).toBeVisible();
      const before = await page.getByTestId("share-preview").getAttribute("src");
      await page.locator(".cx-share-name").click();
      await expect(toggle).toBeChecked();
      await expect.poll(() => page.getByTestId("share-preview").getAttribute("src")).not.toBe(before);
      expect((await page.locator(".cx-share-name").boundingBox())!.height).toBeGreaterThanOrEqual(44);
      await page.keyboard.press("Escape");
      await expect(page.getByRole("dialog")).toHaveCount(0);
    });

    test("ad gösterilemiyorsa anahtar yok; veri yoksa kart sunulmaz", async ({ page }) => {
      await open(page, "/e2e/paylasim?ad=yok");
      await page.getByRole("button", { name: "Seviyeni paylaş" }).click();
      await expect(page.getByTestId("share-preview")).toBeVisible();
      await expect(page.getByRole("checkbox", { name: "Adımı göster" })).toHaveCount(0);
      await open(page, "/e2e/paylasim?veri=yok");
      await expect(page.getByTestId("share-empty")).toBeVisible();
      await expect(page.locator("[data-share-kind]")).toHaveCount(0);
    });
  });
}

test.describe("paylaşım kartı · web", () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test("tarayıcı dosya paylaşamıyorsa kart PNG olarak iner; ağ isteği yok", async ({ page }) => {
    const requests: string[] = [];
    page.on("request", (request) => {
      const url = new URL(request.url());
      if (url.pathname.startsWith("/api/")) requests.push(url.pathname);
    });
    await open(page, "/e2e/paylasim");
    await page.getByRole("button", { name: "Sonucunu paylaş" }).click();
    await expect(page.getByTestId("share-preview")).toBeVisible();
    await page.evaluate(() => {
      Object.defineProperty(navigator, "share", { value: undefined, configurable: true });
    });
    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: "Paylaş", exact: true }).click();
    expect((await download).suggestedFilename()).toBe("cortex-plus-sonuc-4-5-hikaye.png");
    await expect(page.getByRole("status")).toHaveText("Kart indirildi.");
    expect(requests).toEqual([]);
  });
});
