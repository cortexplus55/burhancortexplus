import { expect, test } from "@playwright/test";

test.use({
  viewport: { width: 320, height: 568 },
  userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 CortexPlusApp/1 (ios)",
  isMobile: true,
  hasTouch: true,
  colorScheme: "dark",
});

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("cp.native.onboarding.done", "1");
    localStorage.setItem("CapacitorStorage.cp.native.onboarding.v1", "1");
    localStorage.setItem("cp.native.first-run.v2", "1");
    localStorage.setItem("CapacitorStorage.cp.native.first-run.v2", "1");
    localStorage.setItem("cortex-gamification-v1", "1");
  });
  await page.route(/\/api\//, (route) =>
    route.request().url().includes("/api/e2e/")
      ? route.fallback()
      : route.fulfill({ status: 404, json: { error: "e2e", code: "not_found" } }),
  );
});

const targets = [
  ["ana-ekran", ".cp-tutor-mode-pill", 3],
  ["ana-ekran?hazirlik=1", ".cx-slim-field", 1],
  ["liste-suzgec", ".cx-list-search input", 1],
  ["mobil/sinavlar-liste?durum=bos", ".cp-exam-active-footer .cp-exam-continue", 1],
  ["oyunlastirma", ".cp-feedback-switch", 3],
  ["podcast-oynatici", ".cp-pod-x, .cp-pod-track input[type=range]", 2],
] as const;

for (const [route, selector, count] of targets) {
  test(`Ders kontrolleri 320 px ekranda en az 44 × 44 px · ${route}`, async ({ page }) => {
    await page.goto(`/e2e/${route}`);
    const controls = page.locator(selector).filter({ visible: true });
    await expect(controls).toHaveCount(count);
    if (route === "oyunlastirma") {
      await expect(page.getByRole("switch", { name: /Başarı kutlamaları/ })).toBeVisible();
    }
    for (const control of await controls.all()) {
      const box = await control.boundingBox();
      expect(box?.height).toBeGreaterThanOrEqual(44);
      expect(box?.width).toBeGreaterThanOrEqual(44);
    }
    if (route === "podcast-oynatici") {
      const range = page.getByRole("slider", { name: "Ses konumu" });
      await expect(range).toHaveCSS("background-size", "100% 2px");
      const track = await range.boundingBox();
      const play = await page.locator(".cp-pod-play").boundingBox();
      const time = await page.locator(".cp-pod-time").boundingBox();
      expect(track!.y).toBeGreaterThanOrEqual(play!.y + play!.height);
      expect(track!.y + track!.height).toBeLessThanOrEqual(time!.y);
    }
  });
}

test("Üstteki adım kısayolu ve Araçlar, güvenli alan değişince de çakışmaz", async ({ page }) => {
  await page.goto("/e2e/hazirlik-sekmeler");
  const jump = page.getByRole("button", { name: "Sıradaki etkinliğe git" });
  const tools = page.getByTestId("prep-tools-open");
  await expect(jump).toBeVisible();
  await expect(tools).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  const session = await page.context().newCDPSession(page);
  for (const bottom of [0, 34]) {
    try {
      await session.send("Emulation.setSafeAreaInsetsOverride", { insets: { bottom } });
    } catch (error) {
      // Older Chromium builds cannot emulate env(). Constrain the visible area
      // by the same amount and exercise both targets on that shorter viewport.
      if (!/setSafeAreaInsetsOverride.*(wasn.t found|not found|not supported)/i.test(String(error))) throw error;
      await page.setViewportSize({ width: 320, height: 568 - bottom });
    }
    await expect.poll(async () => {
      const a = await jump.boundingBox();
      const b = await tools.boundingBox();
      if (!a || !b) return false;
      return a.x >= 0 && a.x + a.width < b.x && b.x + b.width <= 320 &&
        Math.abs(a.y - b.y) < 2 && a.y >= 0 && a.y + a.height <= 568 - bottom &&
        Math.min(a.height, a.width, b.height, b.width) >= 44;
    }).toBe(true);
    await jump.click({ trial: true });
    await tools.click({ trial: true });
  }
  await jump.click();
  await expect(page.locator(".cp-exam-trail-item.is-current").first()).toBeInViewport();
});
