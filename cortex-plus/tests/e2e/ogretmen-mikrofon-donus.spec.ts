import { expect, test } from "@playwright/test";

// Konuşma başlamadan önceki iki cihaz hatası ve kullanıcının fikrini değiştirmesi.
// Bu senaryolarda ücretli bir oturum isteği dahi oluşmamalı.
for (const [width, height, problem] of [
  [320, 568, "NotFoundError"],
  [390, 844, "NotAllowedError"],
  [360, 740, "write"],
] as const) {
  test(`Öğretmene yazıyla devam · ${width} px · ${problem}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.addInitScript((name) => {
      window.localStorage.setItem("cortex-gamification-v1", "1");
      Object.defineProperty(navigator, "mediaDevices", {
        configurable: true,
        value: {
          getUserMedia: async () => {
            document.body.dataset.micTries = String(Number(document.body.dataset.micTries || 0) + 1);
            throw new DOMException("Mikrofon açılamadı", name);
          },
        },
      });
    }, problem);
    let sessions = 0;
    await page.route("**/api/tutor/realtime-session**", (route) => {
      sessions++;
      return route.abort();
    });
    await page.goto("/e2e/ana-ekran?ogretmen=v2&durum=karsilama&plan=plus");
    await page.getByRole("button", { name: "Konuş", exact: true }).click();
    const preview = page.getByRole("dialog", { name: "Sesli öğretmen" });
    await expect(preview.getByText("Mikrofon kapalı")).toBeVisible();
    if (problem !== "write") {
      await preview.getByRole("button", { name: "Konuşmaya başla" }).click();
      const message = page.getByText(problem === "NotFoundError" ? /Mikrofon bulunamadı/ : /Mikrofon izni verilmedi/);
      await expect(message).toBeVisible();
      await page.getByRole("button", { name: "Yeniden dene" }).click();
      await expect(page.locator("body")).toHaveAttribute("data-mic-tries", "2");
      await expect(message).toBeVisible();
    }
    const write = page.getByRole("button", { name: "Yazıyla devam et" });
    await expect(write).toBeInViewport({ ratio: 0.99 });
    expect((await write.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await write.click();
    await expect(preview).toHaveCount(0);
    await expect(page.locator("section.cx-rv")).toHaveCount(0);
    const composer = page.getByPlaceholder("Sorunu yaz, fotoğraf veya PDF ekle...");
    await expect(composer).toBeFocused();
    await page.keyboard.type("Bir ornek daha");
    await expect(composer).toHaveValue("Bir ornek daha");
    await expect(page.getByRole("button", { name: "Gönder", exact: true })).toBeVisible();
    expect(await page.locator("body").getAttribute("data-mic-tries")).toBe(problem === "write" ? null : "2");
    expect(sessions).toBe(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  });
}
