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
    for (const width of [360, 390, 320]) {
      await page.setViewportSize({ width, height: width === 320 ? 568 : width === 360 ? 740 : 844 });
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    }
  });
}
