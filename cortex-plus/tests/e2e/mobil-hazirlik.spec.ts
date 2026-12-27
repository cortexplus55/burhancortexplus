import { expect, test } from "@playwright/test";
import { ids, open } from "./mobil-hazirlik";
import { studioChoices } from "../../src/lib/studio-screen";

test.use({
  isMobile: true,
  hasTouch: true,
  userAgent: "Mozilla/5.0 (Linux; Android 15; wv) AppleWebKit/537.36 Chrome/133.0.0.0 Mobile Safari/537.36 CortexPlusApp/1 (android)",
});

for (const id of ids) {
  test(`Hazırlık ${id} · öğrenci görünümünde açılır ve dar ekrana sığar`, async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem("CapacitorStorage.cp.native.onboarding.v1", "1");
      localStorage.setItem("cp.native.onboarding.done", "1");
      localStorage.setItem("cortex-gamification-v1", "1");
    });
    await page.setViewportSize({ width: 360, height: 740 });
    const screen = await open(page, id);
    await expect(screen).toHaveAttribute("data-cp-design", studioChoices[id]);
    await expect(screen).toBeInViewport();
    if (id === 147) {
      const start = screen.getByRole("link", { name: /Tekrara başla/ });
      await expect(start).toHaveAttribute("href", /\/yeniden$/);
      await screen.getByRole("button", { name: "Karışık" }).click();
      await expect(start).toHaveAttribute("href", /\/yeniden\?sira=karisik$/);
    }
    for (const width of [360, 390, 320]) {
      await page.setViewportSize({ width, height: width === 320 ? 568 : width === 360 ? 740 : 844 });
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    }
  });
}

for (const width of [320, 390]) {
  test(`25, 27, 32 · kaydırınca işlemler menünün üzerinde dokunulabilir · ${width}px`, async ({ page }) => {
    await page.addInitScript(() => {
      for (const key of ["CapacitorStorage.cp.native.onboarding.v1", "cp.native.onboarding.done", "cortex-gamification-v1"]) {
        localStorage.setItem(key, "1");
      }
    });
    await page.setViewportSize({ width, height: width === 320 ? 568 : 844 });
    const reachable = async (selector: string) => {
      const controls = page.locator(selector);
      await expect(controls.first()).toBeVisible();
      for (const control of await controls.all()) {
        await control.evaluate((el) => el.scrollIntoView({ block: "center", behavior: "instant" }));
        await control.click({ trial: true });
      }
    };
    await page.goto("/e2e/mobil/sinavlar-liste?durum=bos");
    await reachable('[data-cp-screen="25"] nav[aria-label="Hazır hazırlıklar"] a:visible');
    await page.goto("/e2e/sihirbaz");
    await reachable('[data-cp-screen="27"] input[aria-label="Ders ara"]:visible');
    const screen = await open(page, 32);
    await screen.getByRole("button", { name: /Derse (başla|devam et)/ }).click();
    await expect(screen.getByText("Merdivenin uzunluğu", { exact: true })).toBeVisible();
    await reachable('[data-cp-screen="32"] button:visible, [data-cp-screen="32"] a:visible');
  });
}
