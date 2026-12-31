import { expect, test } from "@playwright/test";

const IOS = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 CortexPlusApp/1 (ios)";
const ANDROID = "Mozilla/5.0 (Linux; Android 15; Pixel 8; wv) AppleWebKit/537.36 Chrome/141.0 Mobile Safari/537.36 CortexPlusApp/1 (android)";

for (const [width, height] of [[320, 568], [360, 800], [390, 844], [430, 932]] as const) {
  test.describe(`Mobil hazırlık · ${width} px`, () => {
    test.use({
      viewport: { width, height }, userAgent: width === 360 ? ANDROID : IOS,
      hasTouch: true, isMobile: true, colorScheme: "dark",
    });

    test("sınavlar menünün üstünde, ders adları tam ve son ders seçilebilir", { tag: "@public" }, async ({ page }) => {
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.addInitScript(() => {
        localStorage.setItem("cp.native.onboarding.done", "1");
        localStorage.setItem("CapacitorStorage.cp.native.onboarding.v1", "1");
        localStorage.setItem("cp.native.first-run.v2", "1");
        localStorage.setItem("CapacitorStorage.cp.native.first-run.v2", "1");
        localStorage.setItem("cortex-gamification-v1", "1");
      });
      await page.route("**/api/learning/exam-prep/draft", (route) => route.fulfill({ json: { draft: null } }));
      await page.goto("/e2e/sihirbaz");
      const nav = page.locator(".cp-sor-bottomnav");
      const tracks = page.getByRole("group", { name: "Sınav türü" });
      const labels = page.locator(".apw-subject-name");
      await expect(nav).toBeVisible();
      const toggle = page.getByRole("button", { name: /Sınav türünü değiştir, YKS/ });
      await expect(toggle).toHaveAttribute("aria-expanded", "false");
      await expect(tracks).toBeHidden();
      const search = page.getByRole("textbox", { name: "Ders ara" });
      const proceed = page.getByRole("button", { name: "Devam et", exact: true });
      await expect(search).toBeInViewport();
      await expect(proceed).toBeDisabled();
      expect((await proceed.boundingBox())!.y + (await proceed.boundingBox())!.height).toBeLessThanOrEqual((await nav.boundingBox())!.y);
      await toggle.tap();
      await expect(tracks.getByRole("button")).toHaveCount(11);
      await expect(labels.last()).toHaveText("Bilgisayar");
      await page.evaluate(() => document.fonts.ready.then(() => undefined));
      const top = (await nav.boundingBox())!.y;
      const hidden = await tracks.getByRole("button").evaluateAll((buttons, limit) =>
        buttons.filter((button) => {
          const { bottom, height, width, x, y } = button.getBoundingClientRect();
          return height < 44 || width < 44 || bottom > limit || !button.contains(document.elementFromPoint(x + width / 2, y + height / 2));
        }).map((button) => button.textContent), top);
      expect(hidden).toEqual([]);
      const split = await labels.evaluateAll((nodes) => nodes.filter((node) => {
        const line = Number.parseFloat(getComputedStyle(node).lineHeight);
        return node.getBoundingClientRect().height > line + 1 || node.scrollWidth > node.clientWidth + 1;
      }).map((node) => node.textContent));
      expect(split).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
      await expect(tracks.getByRole("button", { name: "YKS (TYT+AYT)" })).toHaveAttribute("aria-pressed", "true");
      await tracks.getByRole("button", { name: "DUS", exact: true }).tap();
      await expect(tracks).toBeHidden();
      await expect(page.getByRole("button", { name: /Sınav türünü değiştir, DUS/ })).toBeFocused();
      await expect(page.getByTestId("official-setup-entry")).toHaveAttribute("href", /sinav=dus$/);
      await page.getByRole("button", { name: "Bilgisayar", exact: true }).tap();
      await expect(page.getByRole("heading", { name: "Sınav ne zaman?" })).toBeInViewport();
      const next = page.locator(".apw-when > .apw-cta");
      await expect(next).toBeInViewport();
      expect(await next.evaluate((node) => node.getBoundingClientRect().bottom)).toBeLessThanOrEqual((await nav.boundingBox())!.y);
      const day = page.locator(".apw-date-tile");
      await expect(day).toBeVisible();
      expect(await day.evaluate((node) => getComputedStyle(node).color === getComputedStyle(node).backgroundColor)).toBe(false);
    });
  });
}

test.describe("Hazırlık adları ve büyük yazı", () => {
  test.use({ userAgent: ANDROID, isMobile: true, hasTouch: true });
  for (const [id, path, selector] of [
    [27, "/e2e/sihirbaz", ".apw-phase-label"],
    [31, "/e2e/hazirlik-sekmeler", ".cp-path-section-copy strong"],
  ] as const) {
    test(`${id} · aşama ve konu adları kesilmeden görünür @public`, async ({ page }) => {
      test.setTimeout(60_000);
      await page.addInitScript(() => {
        for (const key of ["cp.native.onboarding.done","CapacitorStorage.cp.native.onboarding.v1","cortex-gamification-v1"]) {
          localStorage.setItem(key,"1");
        }
      });
      await page.setViewportSize({width:360,height:800});
      await page.emulateMedia({colorScheme:"light",reducedMotion:"reduce"});
      await page.goto(path);
      const labels = page.locator(`[data-cp-screen="${id}"] ${selector}:visible`);
      await expect(labels.first()).toBeVisible();
      await page.evaluate(() => document.fonts.ready);
      for (const colorScheme of ["light","dark"] as const) {
        await page.emulateMedia({ colorScheme });
        for (const scale of [125,100]) {
          await page.evaluate(size => document.documentElement.style.setProperty("font-size",size+"%","important"),scale);
          await expect(page.locator("html")).toHaveCSS("font-size",scale===100?"16px":"20px");
          for (const [width,height] of [[360,800],[390,844],[430,932],[320,640]]) {
            await page.setViewportSize({width,height});
            await expect.poll(() => labels.evaluateAll(nodes => nodes.length ? nodes
              .filter(node => node.scrollWidth > node.clientWidth + 1 || node.scrollHeight > node.clientHeight + 1)
              .map(node => node.textContent) : ["eksik"])).toEqual([]);
            expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
          }
        }
      }
    });
  }
});
