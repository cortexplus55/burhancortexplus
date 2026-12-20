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
  ["oyunlastirma", ".cp-feedback-switch", 2],
  ["podcast-oynatici", ".cp-pod-x, .cp-pod-track input[type=range]", 2],
] as const;

for (const [route, selector, count] of targets) {
  test(`Ders kontrolleri 320 px ekranda en az 44 × 44 px · ${route}`, async ({ page }) => {
    await page.goto(`/e2e/${route}`);
    const controls = page.locator(selector).filter({ visible: true });
    await expect(controls).toHaveCount(count);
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

test("Sıradaki etkinliğe git düğmesi cihazın alt boşluğu kadar yükselir", async ({ page }) => {
  await page.goto("/e2e/hazirlik-sekmeler");
  const jump = page.getByRole("button", { name: "Sıradaki etkinliğe git" });
  await expect(jump).toBeVisible();
  const bottom = () => jump.evaluate((node) => parseFloat(getComputedStyle(node).bottom));
  const baseline = await bottom();
  const session = await page.context().newCDPSession(page);
  await session.send("Emulation.setSafeAreaInsetsOverride", { insets: { bottom: 34 } });
  await expect.poll(bottom).toBeCloseTo(baseline + 34);
});
