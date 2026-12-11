import { expect, test, type Page } from "@playwright/test";

/*
  Bekleme oyunu (5 Aralık 2026): içerik yazılırken bekleme kartında kayıtlı tekrar soruları oynar. Telefonda (375) ve
  masaüstünde taşma yok, dokunma ≥ 44 px, ısıtma kartları oyun görününce kapanır, cevap sunucuya `practice` ile gider.
  Sunucu yanıtları kesilir; model ve veritabanı yok.
*/

const ITEMS = [
  { id: "a", mode: "choice", prompt: "Hangisi bir sera gazıdır?", options: ["Argon", "Karbondioksit", "Azot"], multi: false, topicLabel: "Atmosfer", sourceLabel: "Test sorusu", reasonLabel: null },
  { id: "b", mode: "choice", prompt: "Ozon tabakası nerededir?", options: ["Troposfer", "Stratosfer", "Mezosfer"], multi: false, topicLabel: "Atmosfer", sourceLabel: "Test sorusu", reasonLabel: null },
];

async function stub(page: Page, posts: Record<string, unknown>[]) {
  await page.route("**/api/learning/exam-prep/wait-stage**", (route) => route.fulfill({ json: { stage: 1, pages: 12, documentFree: false } }));
  await page.route("**/api/learning/exam-prep/review**", async (route) => {
    const request = route.request();
    if (request.method() === "GET") return route.fulfill({ json: { items: ITEMS } });
    posts.push(request.postDataJSON() as Record<string, unknown>);
    return route.fulfill({
      json: { ok: true, correct: true, mode: "choice", correctAnswers: ["Karbondioksit"], explanation: "CO₂ ısıyı tutar.", step: 0, dueOn: "2026-12-06", status: "active", line: "Doğru.", remaining: 1 },
    });
  });
}

for (const size of [{ width: 375, height: 667 }, { width: 1280, height: 800 }]) {
  test(`bekleme oyunu ${size.width} px: 3 sn sonra açılır, ısıtma kapanır, taşma yok, cevap practice ile gider`, { tag: ["@public"] }, async ({ page }) => {
    await page.setViewportSize(size);
    const posts: Record<string, unknown>[] = [];
    await stub(page, posts);
    await page.goto("/e2e/bekleme");
    // 10 Aralık 2026 (T-2): yol adımının bekleme ekranı "Dersin *hazırlanıyor.*".
    await expect(page.getByRole("heading", { name: "Dersin hazırlanıyor." })).toBeVisible();
    // İlk 3 sn'de oyun yok.
    await expect(page.locator(".cp-review--embedded")).toHaveCount(0);
    const game = page.locator(".gw-review .cp-review--embedded");
    await expect(game).toBeVisible({ timeout: 8000 });
    await expect(game.getByText("Hangisi bir sera gazıdır?")).toBeVisible();
    await expect(page.getByRole("button", { name: /Hızlı Zihin Isıtma/ })).toHaveAttribute("aria-expanded", "false");

    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(1);
    for (const button of await game.getByRole("radio").all()) {
      expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(43.5);
    }

    await game.getByRole("radio", { name: /Karbondioksit/ }).click();
    const check = game.getByRole("button", { name: "Kontrol et" });
    expect((await check.boundingBox())!.height).toBeGreaterThanOrEqual(43.5);
    await check.click();
    await expect(game.getByText("Doğru.")).toBeVisible();
    expect(posts).toHaveLength(1);
    expect(posts[0]).toMatchObject({ itemId: "a", pick: "Karbondioksit", practice: true });

    await page.screenshot({ path: test.info().outputPath(`bekleme-${size.width}.png`) });
    const after = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(after).toBeLessThanOrEqual(1);
  });
}
