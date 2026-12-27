import { expect, test } from "@playwright/test";

test.use({
  isMobile: true,
  hasTouch: true,
  userAgent: "Mozilla/5.0 (Linux; Android 15; wv) AppleWebKit/537.36 Chrome/133.0.0.0 Mobile Safari/537.36 CortexPlusApp/1 (android)",
});

for (const [width, height] of [[320, 568], [360, 740], [390, 844], [411, 803], [430, 932]] as const) {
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
    const solution = card.locator(".er-solution");
    await expect(solution).toHaveCount(1);
    await expect(solution).toContainText("Sürekli teknolojik ilerleme");
    await expect(card.locator(".er-mine")).toContainText("Tasarruf oranının bir kez artması");
    await expect(card.getByText("Doğru yanıt")).toHaveCount(1);
    await expect(solution).toBeInViewport({ratio:1});
    await expect(card.locator(".er-mine")).toBeInViewport({ratio:1});
    await expect(card.getByText("Çoklu seçim", { exact:false })).toHaveCount(0);
    expect(await page.locator(".er-flow").evaluate(el => el.scrollHeight - el.clientHeight)).toBeLessThanOrEqual(1);
    const targets = card.locator(".er-actions button");
    await expect(targets).toHaveCount(2);
    for (const button of await targets.all()) {
      const bounds = await button.boundingBox();
      expect(bounds?.width).toBeGreaterThanOrEqual(44);
      expect(bounds?.height).toBeGreaterThanOrEqual(44);
    }
    const font = await card.locator(".er-reason p").evaluate(p => parseFloat(getComputedStyle(p).fontSize));
    expect(font).toBeGreaterThanOrEqual(15);
    await card.getByRole("button", { name:"Tüm şıklar" }).click();
    await expect(card.locator(".er-option")).toHaveCount(5);
    await expect(card.locator('.er-option[data-result="dogru"]')).toHaveCount(1);
    await expect(card.locator('.er-option[data-result="yanlis"]')).toHaveCount(1);
    await card.getByRole("button", { name:"Özete dön" }).click();
    await card.getByRole("button", { name:"Soru araçları" }).click();
    const tools = page.getByRole("dialog", {name:"Soru araçları"});
    await expect(tools).toBeVisible();
    await tools.getByTestId("qreport-trigger").click();
    const report = page.getByTestId("qreport-modal");
    await expect(report).toBeVisible();
    await report.getByRole("button", {name:"Vazgeç"}).click();
    await tools.getByRole("button", {name:"Araçları kapat"}).click();
    await expect(tools).toBeHidden();
    await expect(next).toBeInViewport({ ratio: 1 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBeLessThanOrEqual(height + 1);
    await next.click();
    await expect(card).toHaveCount(1);
    await expect(card.getByText("Yanlış · 0/10 puan")).toBeInViewport();
    await expect(card.getByText("bilmiyorum.")).toBeHidden();
    await card.getByText("Senin yanıtın").click();
    await expect(card.getByText("bilmiyorum.")).toBeVisible();
    await card.getByText("Puanlama ayrıntıları").click();
    await expect(card.getByText("Eksik kalanlar")).toBeVisible();
    await expect(card.locator(".cp-review-steps")).toHaveCount(0);
    await expect(next).toBeInViewport({ ratio: 1 });
    const grid = page.getByRole("button", { name: "Sorular", exact: true });
    await grid.click();
    const filter = page.getByRole("combobox", { name: "Soru filtresi" });
    await filter.selectOption("bos");
    await page.getByRole("button", { name: "Soru 3, Boş" }).click();
    await expect(card.getByText("Boş bıraktın.")).toBeVisible();
    await grid.click();
    await filter.selectOption("all");
    await page.getByRole("button", { name: "Soru 4, Doğru" }).click();
    await expect(card.getByText("Doğru cevabın")).toBeVisible();
    await expect(card.locator(".er-answer")).toHaveCount(1);
    await expect(page.locator(".er-footer a")).toBeInViewport({ ratio: 1 });
    await page.goto("/e2e/deneme-inceleme?eski=1");
    await expect(card).not.toContainText("Solow");
    await expect(card).toContainText("Nakit tutma");
    await grid.click();
    await expect(page.getByText(/1 soru iptal edildi/)).toBeVisible();
    await expect(page.locator(".er-numbers button")).toHaveCount(3);
  });
}
