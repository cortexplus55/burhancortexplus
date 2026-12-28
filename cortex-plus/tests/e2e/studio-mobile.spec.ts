import { test, expect } from "@playwright/test";
import { studioChoices, type StudioScreenId } from "../../src/lib/studio-screen";

const native = "Mozilla/5.0 (Linux; Android 15; Pixel 8; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/141.0 Mobile Safari/537.36 CortexPlusApp/1 (android)";
const samples = [
  ["ana-ekran?durum=hazirlik", 1], ["ana-ekran?durum=iki", 3], ["arti", 69],
] as const;

test.use({ userAgent: native, isMobile: true, hasTouch: true });

for (const [width, height] of [[360,800], [390,844]]) {
  test(`Studio II · ana ekran ve araç seçimi · ${width} @public`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.addInitScript(() => {
      localStorage.setItem("CapacitorStorage.cp.native.onboarding.v1", "1");
      localStorage.setItem("cp.native.onboarding.done", "1");
      localStorage.setItem("cortex-gamification-v1", "1");
    });
    for (const [target, id] of samples) {
      await page.goto("/e2e/mobil/" + target);
      const view = page.locator(`[data-cp-screen="${id}"]`).first();
      await expect(view).toBeVisible();
      await expect(view).toHaveAttribute("data-cp-design", studioChoices[id]);
      await page.evaluate(() => document.fonts.ready);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
      const visibleScreens = await page.locator("[data-cp-screen]:visible").evaluateAll(nodes =>
        nodes.map(node => [node.getAttribute("data-cp-screen"), node.getAttribute("data-cp-design")]));
      for (const [screen, choice] of visibleScreens) {
        expect(choice).toBe(studioChoices[Number(screen) as StudioScreenId]);
      }
      if (id === 1) {
        await expect(view.locator(".v2-focus-art .v2-gem")).toBeVisible();
        await expect(view.locator(".cxm-continue")).toHaveCount(1);
        await expect(view.locator(".cxm-focus-title")).toHaveText("Mayoz bölünme");
        await expect(view.locator(".v2-path strong")).toHaveText("%34");
        await expect(view.locator(".cxm-strip")).toHaveCount(0);
      } else if (id === 3) {
        // Some imported records have daysLeft but no calendar date.
        const subjects = view.locator(".cxm-strip button");
        await expect(subjects).toHaveCount(2);
        for (const subject of await subjects.all()) await expect(subject).toHaveText(/\S/);
        await subjects.first().click();
        await expect(view.locator(".cxm-focus-title")).toContainText("Matematik");
      }
    }
  });
}

test("K073 · telefonda sistem temasını izler, elle seçim yeniden açılışta korunur @public", async ({ page }) => {
  await page.emulateMedia({ colorScheme:"light" });
  await page.goto("/e2e/mobil/ana-ekran?durum=hazirlik");
  const html = page.locator("html");
  await expect(html).toHaveClass(/\blight\b/);
  await expect(page.locator(".cxm-continue")).toBeVisible();
  await page.emulateMedia({ colorScheme:"dark" });
  await expect(html).toHaveClass(/\bdark\b/);
  await page.evaluate(() => localStorage.setItem("theme","light"));
  await page.reload();
  await expect(html).toHaveClass(/\blight\b/);
  await expect(page.locator(".cxm-continue")).toBeVisible();
});

test("K073 · ilk açılış ve ücretsiz örneğin içeriği aynı ekranda temaya uyar @public", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.goto("/kayit");
  const intro = page.locator('.cpfr[data-cp-screen="98"]');
  await expect(intro).toBeVisible();
  const ink = (selector: string) => page.locator(selector).evaluate(el => getComputedStyle(el).color);
  await expect.poll(() => ink(".cpfr")).toBe("rgb(32, 29, 57)");
  await page.emulateMedia({ colorScheme: "dark" });
  await expect.poll(() => ink(".cpfr")).toBe("rgb(251, 250, 255)");
  await intro.getByRole("button", { name: /Örnek ders/ }).first().click();
  const sheet = '.cpfr .sheet[data-sheet="preview"]';
  await expect(page.locator(sheet)).toBeVisible();
  await expect.poll(() => ink(sheet)).toBe("rgb(251, 250, 255)");
  await page.emulateMedia({ colorScheme: "light" });
  await expect.poll(() => ink(sheet)).toBe("rgb(32, 29, 57)");
  await expect(page.locator(sheet).getByRole("button", { name: "Hesabı göster" })).toBeVisible();
});
