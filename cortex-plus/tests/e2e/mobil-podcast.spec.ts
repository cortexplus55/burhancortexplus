import { expect, test } from "@playwright/test";

test.use({
  isMobile: true,
  hasTouch: true,
  userAgent: "Mozilla/5.0 (Linux; Android 15; wv) AppleWebKit/537.36 Chrome/133.0.0.0 Mobile Safari/537.36 CortexPlusApp/1 (android)",
});

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    for (const key of ["CapacitorStorage.cp.native.onboarding.v1", "cp.native.onboarding.done", "cortex-gamification-v1"]) {
      localStorage.setItem(key, "1");
    }
    // Ses üretimi yapmadan gerçek oynatıcıda hazır durumu, bölüm ve satır atlamasını ölç.
    HTMLMediaElement.prototype.play = async () => {};
  });
  await page.route("https://podcast.example.invalid/**", (route) => route.abort());
  await page.route("**/api/learning/podcast/audio", async (route) => {
    const payload = route.request().postDataJSON() as { chapters: { lines: { speaker: string; text: string }[] }[] };
    const lines = payload.chapters[0]!.lines.map(({ speaker, text }, index) => ({
      speaker, text, chapterIndex: 0, durationMs: 8000, url: `https://podcast.example.invalid/${index}.wav`,
    }));
    await route.fulfill({ contentType: "application/x-ndjson", body: JSON.stringify({ type: "done", lines }) + "\n" });
  });
});

for (const [width, height] of [[320, 568], [360, 740], [390, 844], [430, 932], [568, 320], [844, 390]]) {
  test(`Podcast · ${width} × ${height} · uzun başlıklar ve 44 satır ana oynatıcıyı uzatmaz`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto("/e2e/podcast-oynatici?ekran=uzun");
    const player = page.locator(".cx-pod");
    await expect(player.getByRole("button", { name: "Duraklat" })).toBeVisible();
    await expect(player.locator(".cp-pod-state")).toHaveCount(0);
    await page.evaluate(() => document.fonts.ready);
    await expect(player.locator(".cp-pod-line-meter")).toHaveText("1 / 44");
    await expect(player.locator(".cp-pod-line-jump")).toHaveCount(0);
    const measure = () => player.evaluate((root) => {
      const body = root.querySelector(".cp-pod-body")!;
      const doc = document.documentElement;
      return {
        pageX: doc.scrollWidth - innerWidth,
        pageY: doc.scrollHeight - innerHeight,
        playerY: body.scrollHeight - body.clientHeight,
        clipped: [...root.querySelectorAll<HTMLElement>("button:not(:disabled),input")].filter((el) => {
          const r = el.getBoundingClientRect();
          if (!r.width || !r.height) return false;
          const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
          return !el.contains(hit) || r.top < 0 || r.bottom > innerHeight + 1 || r.left < 0 || r.right > innerWidth + 1;
        }).map((el) => el.className),
      };
    });
    await expect.poll(measure).toEqual({ pageX: 0, pageY: 0, playerY: 0, clipped: [] });
    await player.getByRole("button", { name: /^Bölümler/ }).click();
    const chapters = player.getByRole("navigation", { name: "Bölümler" });
    await expect(chapters.getByRole("button")).toHaveCount(6);
    await chapters.getByRole("button", { name: /Uzun Dönem Phillips/ }).click();
    await expect(player.locator(".cp-pod-current")).toContainText("Uzun Dönem Phillips");
    await expect(player.locator(".cp-pod-line-meter")).toHaveText("9 / 44");
    await expect.poll(measure).toEqual({ pageX: 0, pageY: 0, playerY: 0, clipped: [] });
    await player.getByRole("button", { name: "Tam transkript" }).click();
    await expect(player).toHaveAttribute("data-cp-screen", "91");
    await expect(player).toHaveAttribute("data-cp-design", "C");
    const transcriptLayout = () => player.evaluate(root => {
      const body = root.querySelector<HTMLElement>(".cp-pod-body")!;
      const block = body.getBoundingClientRect();
      const dock = root.querySelector(".cp-pod-dock")!.getBoundingClientRect();
      const header = root.querySelector(".cp-pod-top")!.getBoundingClientRect();
      return {
        fits: block.height > 0 && body.scrollWidth <= body.clientWidth + 1 && dock.bottom <= innerHeight + 1,
        clear: header.bottom <= block.top + 1 &&
          (block.bottom <= dock.top + 1 || block.right <= dock.left + 1),
        excerpt: Boolean(root.querySelector(".cp-pod-excerpt")),
      };
    });
    await expect.poll(transcriptLayout).toEqual({fits:true, clear:true, excerpt:false});
    const lines = player.locator(".cp-pod-line-jump");
    await expect(lines).toHaveCount(44);
    await lines.last().click();
    await expect.poll(transcriptLayout).toEqual({fits:true, clear:true, excerpt:false});
    await player.getByRole("button", { name: "Oynatıcıya dön" }).click();
    await expect(player.locator(".cp-pod-line-meter")).toHaveText("44 / 44");
    await player.getByRole("button", { name: "Podcast seçenekleri" }).click();
    await expect(player.getByRole("button", { name: "İndir", exact: true })).toBeVisible();
    await expect(player.getByTestId("sinav-radyosu-link")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(player.getByTestId("sinav-radyosu-link")).toBeHidden();
    await expect(player.locator(".cp-pod-line-meter")).toHaveText("44 / 44");
  });
}
