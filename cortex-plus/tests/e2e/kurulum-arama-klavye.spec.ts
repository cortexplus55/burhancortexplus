import { expect, test } from "@playwright/test";

test.use({
  userAgent: "Mozilla/5.0 (Linux; Android 15; Pixel 8; wv) AppleWebKit/537.36 Chrome/141.0 Mobile Safari/537.36 CortexPlusApp/1 (android)",
  hasTouch: true, isMobile: true,
});

test("027 · ders arama alanı alt menünün ve klavyenin üstünde çalışır @public", async ({page}) => {
  test.setTimeout(90_000);
  await page.emulateMedia({reducedMotion:"reduce"});
  await page.addInitScript(() => {
    localStorage.setItem("CapacitorStorage.cp.native.onboarding.v1", "1");
    localStorage.setItem("cp.native.onboarding.done", "1");
    localStorage.setItem("cortex-gamification-v1", "1");
  });
  await page.goto("/e2e/sihirbaz?adim=subject&ui=v2");
  const input = page.locator('[data-cp-screen="27"] .apw-search');
  await expect(input).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  const visible = () => input.evaluate(el => {
    const r = el.getBoundingClientRect();
    const nav = document.querySelector(".cp-sor-bottomnav")?.getBoundingClientRect();
    const bottom = nav?.height ? Math.min(innerHeight, nav.top) : innerHeight;
    return r.top >= 0 && r.bottom <= bottom + 1 && r.left >= 0 && r.right <= innerWidth + 1 &&
      el.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2));
  });
  for (const [width,height] of [[320,568],[360,800],[375,667],[390,844],[411,803],[430,932],[740,360]] as const) {
    await test.step(width + " × " + height, async () => {
      await page.setViewportSize({width,height});
      await input.evaluate(el => el.scrollIntoView({block:"center",behavior:"instant"}));
      await expect.poll(visible).toBe(true);
      await input.tap();
      await page.evaluate(() => document.documentElement.classList.add("cx-keyboard-open"));
      await page.setViewportSize({width,height:Math.max(250,height - 270)});
      await expect.poll(visible).toBe(true);
      await input.fill("Fizik");
      await expect(input).toBeFocused();
      await expect.poll(visible).toBe(true);
      await input.blur();
      await page.evaluate(() => document.documentElement.classList.remove("cx-keyboard-open"));
    });
  }
  await input.press("Enter");
  await expect(input).toHaveCount(0);
});
