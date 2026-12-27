import { expect, test } from "@playwright/test";

test.use({
  isMobile: true,
  hasTouch: true,
  userAgent: "Mozilla/5.0 (Linux; Android 15; wv) AppleWebKit/537.36 Chrome/133.0.0.0 Mobile Safari/537.36 CortexPlusApp/1 (android)",
});

for (const [width, height] of [[320, 568], [360, 740], [390, 844], [430, 932]] as const) {
  test(`Deneme inceleme · ${width} · tek soru, sabit gezinme ve soru haritası`, async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem("CapacitorStorage.cp.native.onboarding.v1", "1");
      localStorage.setItem("cp.native.onboarding.done", "1");
      localStorage.setItem("cortex-gamification-v1", "1");
    });
    await page.setViewportSize({ width, height });
    await page.goto("/e2e/deneme-inceleme");
    const card = page.locator(".er-card");
    const next = page.getByRole("button", { name: "Sonraki soru" });
    await expect(card).toHaveCount(1);
    await expect(card.getByText("Çoklu seçim · 2 doğru seçenek")).toBeVisible();
    await expect(card.locator('.er-pair [data-result="dogru"] .er-answer-line')).toHaveCount(2);
    await expect(next).toBeInViewport({ ratio: 1 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBeLessThanOrEqual(height + 1);
    await next.click();
    await expect(card).toHaveCount(1);
    await expect(card.getByText("Yanlış · 0/10 puan")).toBeInViewport();
    await expect(card.getByText("bilmiyorum.")).toBeVisible();
    await card.getByText("Puanlama ayrıntıları").click();
    await expect(card.getByText("Eksik kalanlar")).toBeVisible();
    await expect(card.locator(".cp-review-steps")).toHaveCount(0);
    await expect(next).toBeInViewport({ ratio: 1 });
    const filter = page.getByRole("combobox", { name: "Soru filtresi" });
    await filter.selectOption("bos");
    await expect(card.getByText("Boş bıraktın.")).toBeVisible();
    await filter.selectOption("all");
    await page.getByRole("button", { name: "Sorular", exact: true }).click();
    await page.getByRole("button", { name: "Soru 4, Doğru" }).click();
    await expect(card.getByText("Doğru cevabın")).toBeVisible();
    await expect(card.locator(".er-answer")).toHaveCount(1);
    await expect(page.locator(".er-footer a")).toBeInViewport({ ratio: 1 });
  });
}
