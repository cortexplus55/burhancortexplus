import { expect, test } from "@playwright/test";
import { studioChoices } from "../../src/lib/studio-screen";

test.use({
  isMobile: true,
  hasTouch: true,
  userAgent: "Mozilla/5.0 (Linux; Android 15; wv) AppleWebKit/537.36 Chrome/133.0.0.0 Mobile Safari/537.36 CortexPlusApp/1 (android)",
});

for (const [width, height] of [[320,568],[360,740],[390,844],[430,932]]) {
  test(`Kayıtlı sesli ders · defteri aç ve görüşme özetine dön · ${width} @public`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.addInitScript(() => {
      for (const key of ["CapacitorStorage.cp.native.onboarding.v1", "cp.native.onboarding.done", "cortex-gamification-v1"]) {
        localStorage.setItem(key, "1");
      }
    });
    await page.goto("/e2e/ana-ekran?ogretmen=v2&durum=sesli-defter&plan=plus&yuz=1&mobil=1");
    const book = page.locator(".cx-v3 .cx-lesson-book");
    const heading = book.locator("summary");
    await expect(book).toHaveJSProperty("open", false);
    await heading.click();
    await expect(book).toHaveJSProperty("open", true);
    await expect(book).toHaveAttribute("data-cp-design", studioChoices[145]);
    await expect(book.locator("li")).toHaveCount(2);
    await expect(book.locator("li").last()).toContainText("6√2");
    const resume = book.getByRole("button", { name: "Sesli derse devam et" });
    await expect(resume).toBeVisible();
    if (height < 700) {
      const earlier = book.getByRole("button", { name: "Önceki adımlar (1)" });
      await expect(book.locator("li").first()).toBeHidden();
      await earlier.click();
      await expect(book.locator("li").first()).toBeVisible();
      await book.getByRole("button", { name: "Son adıma dön" }).click();
      await expect(book.locator("li").first()).toBeHidden();
      await book.evaluate(el => el.scrollIntoView({ block: "center", behavior: "instant" }));
      await expect(resume).toBeInViewport({ ratio: 0.98 });
    }
    await resume.click({ trial: true });
    await heading.click();
    await expect(book).toHaveJSProperty("open", false);
    await expect(resume).toBeHidden();
    await heading.click();
    await expect(book).toHaveJSProperty("open", true);
    await expect(resume).toBeVisible();
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    await page.locator('.cx-v3 [aria-label="Geri"]').first().click();
    const recap = page.getByTestId("teacher-v3-recap");
    await expect(recap).toBeInViewport();
    await expect(recap).toHaveAttribute("data-cp-design", studioChoices[146]);
    await expect(recap.locator("li").first()).toContainText("72");
    await expect(recap.getByRole("button", { name: "Tekrar desteme ekle" })).toBeEnabled();
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    await recap.getByRole("button", { name: "Kapat" }).click();
    await expect(recap).toBeHidden();
  });
}
