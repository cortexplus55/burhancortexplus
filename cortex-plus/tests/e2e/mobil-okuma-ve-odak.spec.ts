import { expect, test, type Locator, type Page } from "@playwright/test";
import { open } from "./mobil-hazirlik";

test.use({
  userAgent: "Mozilla/5.0 (Linux; Android 15; wv) AppleWebKit/537.36 Chrome/133.0.0.0 Mobile Safari/537.36 CortexPlusApp/1 (android)",
  isMobile: true, hasTouch: true,
  viewport: { width: 320, height: 568 },
});

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.addInitScript(() => {
    for (const key of ["CapacitorStorage.cp.native.onboarding.v1", "cp.native.onboarding.done", "cortex-gamification-v1"]) {
      localStorage.setItem(key, "1");
    }
  });
});

async function enlarge(page: Page) {
  await page.evaluate(async () => {
    document.documentElement.style.setProperty("font-size", "200%", "important");
    await document.fonts.ready;
    void document.body.offsetWidth;
    await Promise.allSettled(document.getAnimations().filter(a => a instanceof CSSTransition &&
      ["font-size", "transform"].includes(a.transitionProperty)).map(a => a.finished));
  });
  await expect(page.locator("html")).toHaveCSS("font-size", "32px");
}

async function reach(target: Locator) {
  await target.evaluate(node => node.scrollIntoView({ block: "center", inline: "center", behavior: "instant" }));
  await expect(target).toBeInViewport({ ratio: 1 });
  await expect.poll(() => target.evaluate(node => {
    const { x, y, width, height } = node.getBoundingClientRect();
    return Math.min(width, height) >= 44 && node.contains(document.elementFromPoint(x + width / 2, y + height / 2));
  })).toBe(true);
  await target.click({ trial: true });
}

async function readable(target: Locator) {
  await expect(target).toBeVisible();
  await expect.poll(() => target.evaluate(node =>
    node.scrollWidth <= node.clientWidth + 1 && node.scrollHeight <= node.clientHeight + 1,
  )).toBe(true);
}

test("@public 005 · büyük yazıda ilk adım ve üç öğretim seçeneğine ulaşılır", async ({ page }) => {
  await page.goto("/e2e/ana-ekran");
  const view = page.locator('.cp-sor-view[data-cp-screen="5"]');
  await page.evaluate(() => document.fonts.ready);
  await reach(view.locator(".cp-sor-start"));
  await page.evaluate(() => document.documentElement.style.setProperty("font-size", "125%", "important"));
  await expect(page.locator("html")).toHaveCSS("font-size", "20px");
  await reach(view.locator(".cp-sor-start"));
  await enlarge(page);
  await reach(view.locator(".cp-sor-start"));
  await reach(view.locator(".cp-first-step-hide"));
  const modes = view.locator(".cp-tutor-mode-pill");
  await expect(modes).toHaveCount(3);
  for (const mode of await modes.all()) await reach(mode);
});

// Her ölçüde ilk açılışı ayrı tut. Önceki deneme tıklaması ve kaydırması
// bir sonraki telefonun eylem düğmesine taşınmamalı.
for (const [width, height] of [[320, 568], [360, 800], [390, 844], [430, 932]]) {
  test(`@public 031 · ${width} px · konu adı ve iki işlemin kredi tutarı birlikte okunur`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto("/e2e/hazirlik-sekmeler");
    await enlarge(page);
    const next = page.locator(".cp-path-next");
    const paid = next.getByRole("link", { name: /Aç .*4 Kredi/ });
    const skip = next.getByRole("button", { name: /Atla .*0 Kredi/ });
    await readable(next.locator(".cp-path-next-title"));
    for (const action of [paid, skip]) {
      await readable(action);
      await reach(action);
    }
    const jump = page.locator(".cp-path-jump");
    await expect(jump).toBeVisible();
    await expect.poll(() => page.evaluate(() => {
      const jump = document.querySelector(".cp-path-jump")!.getBoundingClientRect();
      const tools = document.querySelector(".cp-prep-tools-open")!.getBoundingClientRect();
      return jump.right <= tools.left || jump.bottom <= tools.top;
    })).toBe(true);
  });
}

test("@public 041 · kayıt hatası ve büyük yazı son seçeneği kapatmaz", async ({ page }) => {
  await page.route("**/api/learning/exam/session**", route => route.fulfill({ status: 404, json: {} }));
  await page.goto("/e2e/deneme");
  await enlarge(page);
  await page.locator(".mock-exam-card button[data-cx-option]").first().click();
  await expect(page.locator(".mock-exam-save-error")).toBeVisible();
  const last = page.locator(".mock-exam-card button[data-cx-option]").last();
  await reach(last);
  expect((await last.boundingBox())!.y + (await last.boundingBox())!.height)
    .toBeLessThanOrEqual((await page.locator(".mock-exam-footer").boundingBox())!.y);
});

test("@public 042 · klavye kadar daralan alanda incelemeden Bilge’ye ve aynı yanıta dönüş", async ({ page }) => {
  const reply = "Dik kenarların karelerini topladığında hipotenüsün karesini elde edersin.";
  let messages = 0;
  await page.route("**/api/learning/exam-prep/coach", route => {
    messages++;
    return route.fulfill({ json: { reply, creditsUsed: 0 } });
  });
  await open(page, 42);
  await enlarge(page);
  const question = page.getByRole("article", { name: "Soru 1" });
  await expect(question.getByRole("status")).toContainText("Yanlış");
  await question.getByRole("button", { name: "Bilge’ye sor" }).click();
  const board = page.getByRole("region", { name: "Bilge’nin tahtası" });
  await expect(board).toContainText("Senin yanıtın");
  await expect(board).toContainText("Doğru yanıt");
  const ask = board.getByRole("button", { name: "Bilge ile tahtada çalış" });
  await ask.click();
  const panel = page.locator("dialog.er-teacher");
  const input = panel.getByRole("textbox", { name: "Eğitmene yaz" });
  await input.fill("Neden kareleri topladıktan sonra karekök alıyoruz? Yanıldığım adımı açıklar mısın?");
  await page.setViewportSize({ width: 320, height: 334 });
  await input.evaluate(e => e.scrollIntoView({ block: "center", behavior: "instant" }));
  await page.keyboard.press("Tab");
  const send = panel.getByRole("button", { name: "Gönder" });
  await expect(send).toBeFocused();
  await reach(send);
  await send.click();
  await expect(panel).toContainText(reply);
  await page.setViewportSize({ width: 320, height: 568 });
  await panel.getByRole("button", { name: "İncelemeye dön" }).click();
  await expect(ask).toBeFocused();
  expect(messages).toBe(1);
});

test("@public 144 · Kütüphane odağı alt menüye kaçmaz ve açan düğmeye geri döner", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("cp:ses-titresim", JSON.stringify({ sound: false, haptics: false }));
    Object.defineProperty(navigator, "hardwareConcurrency", { value: 2 });
  });
  await page.goto("/e2e/mobil-hesap?ekran=122");
  await enlarge(page);
  const opener = page.locator("[data-bottom-nav]").getByRole("button", { name: "Kütüphane" });
  await opener.focus();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog", { name: "Kütüphane" });
  const close = dialog.getByRole("button", { name: "Kapat" });
  await expect(close).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(dialog.getByRole("link").last()).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(close).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(opener).toBeFocused();
  await opener.tap();
  await expect(close).toBeFocused();
  await close.tap();
  await expect(opener).toBeFocused();
});
