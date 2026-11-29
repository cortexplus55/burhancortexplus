import { expect, test, type Page } from "@playwright/test";

/*
  Hazırlık sayfası sekmeleri (29 Kasım 2026). İlk ekran: başlık, özet, sekmeler ve çalışma yolu. Kişisel program ve
  analiz kendi sekmelerinde; pekiştirme önerisinde müfredat kodu yok, ilk 5 satır; veri yokken tek yönlendirme kartı.
  Fikstür: /e2e/hazirlik-sekmeler (?veri=yok, ?kontrol=1). Ekran görüntüleri test-results/hazirlik-sekmeler-*.png.
*/

const VIEWPORTS = [
  { name: "telefon", width: 390, height: 844 },
  { name: "masaustu", width: 1280, height: 900 },
] as const;

const TABS = [
  { key: "yol", name: "Çalışma Yolu" },
  { key: "program", name: "Kişisel Program" },
  { key: "analiz", name: "Analiz & Pekiştirme" },
] as const;

async function noOverflow(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
}

for (const viewport of VIEWPORTS) {
  test.describe(`Hazırlık sekmeleri · ${viewport.name}`, { tag: ["@public"] }, () => {
    test.use({ viewport: { width: viewport.width, height: viewport.height } });

    test("varsayılan Çalışma Yolu; sekmeler panelleri değiştirir; ekran görüntüleri", async ({ page }) => {
      await page.goto("/e2e/hazirlik-sekmeler");
      const tabs = page.getByRole("tab");
      await expect(tabs).toHaveCount(4);
      await expect(page.getByRole("tab", { name: "Çalışma Yolu" })).toHaveAttribute("aria-selected", "true");
      // İlk ekranda analiz ve program yok; yol var.
      await expect(page.getByTestId("mastery-map")).toHaveCount(0);
      await expect(page.getByTestId("personal-plan")).toHaveCount(0);
      await expect(page.locator(".cp-path-next")).toBeVisible();

      for (const tab of TABS) {
        const button = page.getByRole("tab", { name: tab.name });
        await button.click();
        await expect(button).toHaveAttribute("aria-selected", "true");
        const box = await button.boundingBox();
        expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
        if (tab.key === "program") await expect(page.getByTestId("personal-plan")).toBeVisible();
        if (tab.key === "analiz") await expect(page.getByTestId("mastery-map")).toBeVisible();
        await page.evaluate(() => window.scrollTo(0, 0));
        await noOverflow(page);
        await page.screenshot({ path: `test-results/hazirlik-sekmeler-${tab.key}-${viewport.name}.png` });
        // Sekmenin içeriği (telefonda kahraman kartının altında başlar).
        await page.evaluate(() => {
          const panel = document.getElementById("cp-prep-panel");
          if (panel) window.scrollTo(0, panel.getBoundingClientRect().top + window.scrollY - 72);
        });
        await page.screenshot({ path: `test-results/hazirlik-sekmeler-${tab.key}-icerik-${viewport.name}.png` });
      }
    });

    test("analizde kod yok; ilk 5 öneri, kalanı 'Tüm önerileri gör (N)'", async ({ page }) => {
      await page.goto("/e2e/hazirlik-sekmeler");
      await page.getByRole("tab", { name: "Analiz & Pekiştirme" }).click();
      const panel = page.getByTestId("prep-panel-analiz");
      await expect(panel).toBeVisible();
      await expect(panel).not.toContainText(/KPSS\.GC/);
      const rows = page.getByTestId("mm-weak-new-test");
      await expect(rows).toHaveCount(5);
      for (const button of await rows.all()) {
        await expect(button).toHaveText("Çalış");
        expect((await button.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(40);
      }
      const more = page.getByTestId("mm-weak-more");
      await expect(more).toHaveText(/^Tüm önerileri gör \(\d+\)$/);
      const total = Number(((await more.textContent()) ?? "").match(/\((\d+)\)/)?.[1]);
      expect(total).toBeGreaterThan(5);
      await more.click();
      await expect(rows).toHaveCount(total);
      await expect(panel).not.toContainText(/KPSS\.GC/);
      // Haritada açılan ünitenin kazanımları da kodsuz.
      await page.getByTestId("mm-unit").first().getByRole("button").first().click();
      await expect(page.getByTestId("mm-outcomes").first()).toBeVisible();
      await expect(panel).not.toContainText(/KPSS\.GC/);
      await noOverflow(page);
    });

    test("veri yokken tek yönlendirme kartı; 'Seviyeyi ölç' kontrolü başlatır", async ({ page }) => {
      await page.goto("/e2e/hazirlik-sekmeler?veri=yok&kontrol=1");
      await page.getByRole("tab", { name: "Analiz & Pekiştirme" }).click();
      const empty = page.getByTestId("analysis-empty");
      await expect(empty).toContainText("İlk 3 soruluk seviye kontrolünü veya bir konu testini tamamla");
      await expect(page.getByTestId("mm-unit")).toHaveCount(0);
      await page.screenshot({ path: `test-results/hazirlik-sekmeler-analiz-bos-${viewport.name}.png` });
      await page.getByTestId("analysis-measure").click();
      await expect(page.getByTestId("level-runner")).toBeVisible();
      await noOverflow(page);
    });

    test("veri yok ve kontrol yokken 'Seviyeyi ölç' Çalışma Yolu'na döner", async ({ page }) => {
      await page.goto("/e2e/hazirlik-sekmeler?veri=yok");
      await page.getByRole("tab", { name: "Analiz & Pekiştirme" }).click();
      await page.getByTestId("analysis-measure").click();
      await expect(page.getByRole("tab", { name: "Çalışma Yolu" })).toHaveAttribute("aria-selected", "true");
      await expect(page.locator(".cp-path-next")).toBeVisible();
    });

    test("sayfa sonundaki içerik 'Devam et' kartının altında kalmaz", async ({ page }) => {
      await page.goto("/e2e/hazirlik-sekmeler");
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      const card = await page.locator(".cp-path-next").boundingBox();
      expect(card).not.toBeNull();
      const lastBottom = await page.evaluate(() => {
        const items = Array.from(document.querySelectorAll(".cp-prep-layout li, .cp-prep-layout button, .cp-prep-layout a"))
          .filter((el) => !el.closest(".cp-path-next") && (el as HTMLElement).offsetParent !== null);
        return Math.max(...items.map((el) => el.getBoundingClientRect().bottom));
      });
      // 29 Kasım 2026: kart her genişlikte akışta, yolun başında; sayfa sonuna kaydırınca son öğe kartın altında,
      // kart ekranda değil (sabit katman yok).
      expect(await page.locator(".cp-path-next").evaluate((node) => getComputedStyle(node).position)).toBe("static");
      expect(lastBottom).toBeGreaterThan(card!.y + card!.height);
      await noOverflow(page);
    });
  });
}
