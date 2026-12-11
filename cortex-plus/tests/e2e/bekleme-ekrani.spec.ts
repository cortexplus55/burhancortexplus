import { expect, test, type Page } from "@playwright/test";

/*
  Yol adımının bekleme ekranı (10 Aralık 2026, T-2): uygulamada (360×800, 390×844) tam ekran, masaüstünde kart. Üstte
  44 px kapat ve mono "DERS · 5 KREDİ"; başlık "Dersin *hazırlanıyor.*"; alt satır "{adım} · notunun N sayfasından";
  92 px kurdele halka ve üç aşama GERÇEK aşama kaydından (yoklama yanıtı değişince ilerler; zamanla ilerlemez); dipte
  iade satırı. Sunucu yanıtları kesilir; model ve veritabanı yok.
*/

const APP_ANDROID =
  "Mozilla/5.0 (Linux; Android 15; Pixel 8; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/141.0 Mobile Safari/537.36 CortexPlusApp/1 (android)";

async function stub(page: Page, stage: { current: number }) {
  await page.route("**/api/learning/exam-prep/wait-stage**", (route) =>
    route.fulfill({ json: { stage: stage.current, pages: 12, documentFree: false } }),
  );
  await page.route("**/api/learning/exam-prep/review**", (route) => route.fulfill({ json: { items: [] } }));
}

async function measure(page: Page) {
  return page.evaluate(() => {
    const box = (selector: string) => {
      const rect = document.querySelector(selector)?.getBoundingClientRect();
      return rect ? { x: Math.round(rect.x), y: Math.round(rect.y), w: Math.round(rect.width), h: Math.round(rect.height) } : null;
    };
    const card = document.querySelector("[data-node-wait]");
    return {
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      card: box("[data-node-wait]"),
      position: card ? getComputedStyle(card).position : null,
      close: box(".gw-node-close"),
      // Halka döner: dönmüş karenin kutusu değil, düzen ölçüsü (dönüşsüz).
      ring: (() => {
        const ring = document.querySelector<HTMLElement>(".gw-node-ring");
        return ring ? { w: ring.offsetWidth, h: ring.offsetHeight } : null;
      })(),
      states: [...document.querySelectorAll<HTMLElement>(".gw-node-stage")].map((item) => item.dataset.state),
      // Aşama adları kırpılmaz (390 px'te etkin aşamanın adı süre tahmini yüzünden "Öğretmen d…" oluyordu).
      clipped: [...document.querySelectorAll<HTMLElement>(".gw-node-stage-label")].filter((label) => label.scrollWidth > label.clientWidth + 1).length,
      em: (() => {
        const em = document.querySelector(".gw-node-title em");
        return em ? getComputedStyle(em).fontStyle : null;
      })(),
    };
  });
}

for (const size of [
  { width: 360, height: 800 },
  { width: 390, height: 844 },
]) {
  test.describe(`uygulamada bekleme ekranı ${size.width}×${size.height}`, () => {
    test.use({ userAgent: APP_ANDROID, viewport: size, hasTouch: true, isMobile: true, colorScheme: "dark" });

    test("tam ekran; başlık, alt satır, gerçek aşamalar, 44 px kapat, 92 px halka, iade satırı; taşma yok", async ({ page }, testInfo) => {
      const stage = { current: 1 };
      await stub(page, stage);
      await page.goto("/e2e/bekleme");
      await expect(page.getByRole("heading", { name: "Dersin hazırlanıyor." })).toBeVisible();
      await expect(page.getByText("DERS · 5 KREDİ")).toBeVisible();
      await expect(page.getByText("Hücre bölünmesi · notunun 12 sayfasından")).toBeVisible();
      await expect(page.getByText("Ders açılmazsa kredin kendiliğinden iade edilir.")).toBeVisible();
      await expect.poll(async () => (await measure(page)).states).toEqual(["done", "active", "pending"]);
      const first = await measure(page);
      expect(first.overflow).toBeLessThanOrEqual(1);
      expect(first.position).toBe("fixed");
      expect(first.card).toMatchObject({ x: 0, y: 0, w: size.width });
      expect(first.close!.w).toBeGreaterThanOrEqual(44);
      expect(first.close!.h).toBeGreaterThanOrEqual(44);
      expect(first.ring).toMatchObject({ w: 92, h: 92 });
      expect(first.em).toBe("italic");
      expect(first.clipped).toBe(0);
      await expect(page.getByTestId("generation-estimate")).toBeVisible();
      await page.screenshot({ path: testInfo.outputPath(`bekleme-ekrani-${size.width}x${size.height}-asama2.png`) });

      // Sunucu ilk ekranın açıldığını yazınca üçüncü aşama etkin olur (zamanla değil, kayıtla).
      stage.current = 2;
      await expect.poll(async () => (await measure(page)).states, { timeout: 6000 }).toEqual(["done", "done", "active"]);
      await page.screenshot({ path: testInfo.outputPath(`bekleme-ekrani-${size.width}x${size.height}-asama3.png`) });
    });
  });
}

test.describe("masaüstünde bekleme ekranı", () => {
  test.use({ viewport: { width: 1280, height: 800 }, colorScheme: "dark" });

  test("kart olarak, aynı metinlerle; aşama kaydı yokken ilk aşamada kalır", async ({ page }) => {
    const stage = { current: 0 };
    await stub(page, stage);
    await page.goto("/e2e/bekleme");
    await expect(page.getByRole("heading", { name: "Dersin hazırlanıyor." })).toBeVisible();
    await expect(page.getByText("DERS · 5 KREDİ")).toBeVisible();
    await expect.poll(async () => (await measure(page)).states).toEqual(["active", "pending", "pending"]);
    const m = await measure(page);
    expect(m.position).not.toBe("fixed");
    expect(m.overflow).toBeLessThanOrEqual(1);
  });
});
