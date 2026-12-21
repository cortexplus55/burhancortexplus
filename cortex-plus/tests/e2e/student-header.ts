import { expect, type Page } from "@playwright/test";

/** React iskeleti kaldırmadan önce asıl üst çubuğu gizli bir kapsayıcıda gönderir. */
export async function expectStudentHeader(page: Page, timeout?: number) {
  const shellHeader = page.locator(".cp-sor-root:not([data-shell-skeleton]) > header.cx-home-top");
  await expect(shellHeader).toHaveCount(1, { timeout });
  await expect(page.locator("[data-shell-skeleton]")).toHaveCount(0, { timeout });

  // Kalıcı ikinci bir üst çubuk, gizli olsa bile hatadır.
  const header = page.locator("header.cx-home-top");
  await expect(header).toHaveCount(1, { timeout });
  await expect(header).toBeVisible({ timeout });
}
