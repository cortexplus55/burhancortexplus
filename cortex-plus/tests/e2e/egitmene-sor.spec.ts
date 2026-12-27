import { expect, test, type Locator, type Page } from "@playwright/test";

/*
  "Eğitmene Sor" çekmecesi (29 Kasım 2026). Gerçek oturum ekranı, sahte ağ (/e2e/egitmene-sor). Telefonda alttan sayfa,
  masaüstünde sağda yan panel; sohbet soruya bağlı, kapatıp açınca kalır; × tam ortalı; D/Y klavye ipucu telefonda yok.
  Ekran görüntüleri: test-results/egitmene-sor-*.png
*/

const PHONE = { width: 390, height: 844 };
const DESKTOP = { width: 1280, height: 900 };

async function noOverflow(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
}

/** Çizimin merkezi düğmenin merkezinde (en çok 1 px kayma). */
async function expectCentered(button: Locator) {
  const box = (await button.boundingBox())!;
  const icon = (await button.locator("svg").boundingBox())!;
  expect(Math.abs(icon.x + icon.width / 2 - (box.x + box.width / 2))).toBeLessThanOrEqual(1);
  expect(Math.abs(icon.y + icon.height / 2 - (box.y + box.height / 2))).toBeLessThanOrEqual(1);
}

/** Açılış animasyonu bitsin (ölçüm ortasına denk gelmesin). */
async function settle(page: Page) {
  await page.waitForFunction(() =>
    document.getAnimations().every((animation) => animation.playState !== "running" || !(animation.effect as KeyframeEffect | null)?.target?.closest?.(".cp-coach-layer")),
  );
}

function drawer(page: Page) {
  return page.getByRole("dialog", { name: /Eğitmen • Soru/ });
}

test.describe("Eğitmene Sor · telefon", { tag: ["@public"] }, () => {
  test.use({ viewport: PHONE, hasTouch: true, isMobile: true });

  test("sabit kart yok; düğme İşlem Tahtası'nın yanında; alttan sayfa açılır, sohbet soruya bağlı kalır", async ({ page }) => {
    await page.goto("/e2e/egitmene-sor");
    const ask = page.getByRole("button", { name: "Eğitmene Sor" });
    const scratch = page.getByRole("button", { name: "İşlem Tahtası" });
    await expect(ask).toBeVisible();
    // Sayfanın altındaki sabit eğitmen kartı yok (kapalı çekmece ekranda değil).
    await expect(page.locator(".cp-exam-coach")).toBeHidden();
    await expect(page.getByRole("button", { name: "Bilmiyorum, sen anlat" })).toBeHidden();
    const askBox = (await ask.boundingBox())!;
    const scratchBox = (await scratch.boundingBox())!;
    expect(Math.abs(askBox.y - scratchBox.y)).toBeLessThanOrEqual(2);
    expect(askBox.x).toBeGreaterThan(scratchBox.x + scratchBox.width);
    expect(askBox.height).toBeGreaterThanOrEqual(44);
    await expectCentered(page.getByRole("button", { name: "Etkinliği kapat" }));
    await noOverflow(page);
    await page.screenshot({ path: "test-results/egitmene-sor-kapali-telefon.png" });

    await ask.tap();
    const sheet = drawer(page);
    await expect(sheet).toBeVisible();
    await expect(sheet).toHaveAttribute("aria-modal", "true");
    await settle(page);
    await expect(sheet.getByRole("heading")).toHaveText("Eğitmen • Soru 1");
    const sheetBox = (await sheet.boundingBox())!;
    expect(Math.round(sheetBox.y + sheetBox.height)).toBeGreaterThanOrEqual(PHONE.height - 1);
    expect(sheetBox.width).toBeGreaterThanOrEqual(PHONE.width - 1);
    await expect(page.locator(".cp-coach-handle")).toBeVisible();
    const close = sheet.getByRole("button", { name: "Eğitmeni kapat" });
    expect((await close.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await expectCentered(close);

    await sheet.getByRole("button", { name: "Bilmiyorum, sen anlat" }).tap();
    await expect(sheet.getByText("Bu soru yerleşik yaşamı yokluyor.", { exact: false })).toBeVisible();
    // Yazma alanı ekranda ve sayfanın içinde.
    const composer = (await sheet.getByRole("textbox", { name: "Eğitmene yaz" }).boundingBox())!;
    expect(composer.y + composer.height).toBeLessThanOrEqual(PHONE.height);
    await page.waitForTimeout(300);
    await page.screenshot({ path: "test-results/egitmene-sor-acik-telefon.png" });

    // Dışarı dokunuş kapatır; sohbet kalır, düğmede nokta var; odak düğmeye döner.
    await page.getByTestId("coach-scrim").click({ position: { x: 20, y: 40 } });
    await expect(sheet).toBeHidden();
    await expect(ask).toHaveAttribute("data-active", "true");
    await expect(ask).toBeFocused();
    await ask.tap();
    await expect(sheet.getByText("Bu soru yerleşik yaşamı yokluyor.", { exact: false })).toBeVisible();

    // Escape kapatır.
    await page.keyboard.press("Escape");
    await expect(sheet).toBeHidden();

    // Sonraki soru: o sorunun konuşması boş, başlık güncellenir.
    await page.getByRole("button", { name: /Yerleşik yaşamın/ }).tap();
    await page.getByRole("button", { name: "Kontrol et" }).tap();
    await page.getByRole("button", { name: "Devam et" }).tap();
    await expect(page.getByText("Yazının bulunmasının doğrudan sonucu hangisidir?")).toBeVisible();
    await expect(ask).not.toHaveAttribute("data-active", "true");
    await ask.tap();
    await expect(sheet.getByRole("heading")).toHaveText("Eğitmen • Soru 2");
    await expect(sheet.getByText("Bu soru yerleşik yaşamı yokluyor.", { exact: false })).toHaveCount(0);
    await sheet.getByRole("button", { name: "Bir ipucu ver" }).tap();
    await expect(sheet.getByText("anahtar ifadeye", { exact: false })).toBeVisible();
    // Modele yalnız bu sorunun konuşması gider.
    const calls = await page.evaluate(() => window.__coachCalls ?? []);
    expect(calls).toHaveLength(2);
    expect(calls[1]!.itemText).toContain("Yazının bulunmasının");
    expect(calls[1]!.messages).toHaveLength(1);
    await noOverflow(page);
  });

  test("Doğru / Yanlış: klavye ipucu telefonda yok, düğme İşlem Tahtası'nın yanında", async ({ page }) => {
    await page.goto("/e2e/egitmene-sor?tur=dy");
    await expect(page.getByRole("button", { name: "Eğitmene Sor" })).toBeVisible();
    await expect(page.getByText(/Dokun ya da klavyede/)).toBeHidden();
    await noOverflow(page);
    await page.screenshot({ path: "test-results/egitmene-sor-dy-telefon.png" });
  });
});

test.describe("Eğitmene Sor · tablet", { tag: ["@public"] }, () => {
  test.use({ viewport: { width: 768, height: 1024 }, hasTouch: true });

  test("alttan sayfa ortada, taşma yok", async ({ page }) => {
    await page.goto("/e2e/egitmene-sor");
    await page.getByRole("button", { name: "Eğitmene Sor" }).tap();
    const sheet = drawer(page);
    await expect(sheet).toHaveAttribute("aria-modal", "true");
    await settle(page);
    const box = (await sheet.boundingBox())!;
    expect(Math.abs(box.x + box.width / 2 - 384)).toBeLessThanOrEqual(1);
    expect(Math.round(box.y + box.height)).toBeGreaterThanOrEqual(1023);
    await noOverflow(page);
    await page.screenshot({ path: "test-results/egitmene-sor-acik-tablet.png" });
  });
});

test.describe("Eğitmene Sor · masaüstü", { tag: ["@public"] }, () => {
  test.use({ viewport: DESKTOP });

  test("sağda yan panel; soru açık ve tıklanabilir kalır; × ortalı", async ({ page }) => {
    await page.goto("/e2e/egitmene-sor");
    const ask = page.getByRole("button", { name: "Eğitmene Sor" });
    await expect(ask).toBeVisible();
    await expect(page.locator(".cp-exam-coach")).toBeHidden();
    await expectCentered(page.getByRole("button", { name: "Etkinliği kapat" }));
    await page.screenshot({ path: "test-results/egitmene-sor-kapali-masaustu.png" });

    await ask.click();
    const panel = drawer(page);
    await expect(panel).toBeVisible();
    await expect(panel).toHaveAttribute("aria-modal", "false");
    await settle(page);
    const box = (await panel.boundingBox())!;
    expect(Math.round(box.x + box.width)).toBe(DESKTOP.width);
    expect(Math.round(box.height)).toBeGreaterThanOrEqual(DESKTOP.height - 1);
    await expect(page.getByTestId("coach-scrim")).toHaveCount(0);
    // Soru panelin solunda: şıklar örtülmez.
    const option = page.getByRole("button", { name: /Yerleşik yaşamın/ });
    const optionBox = (await option.boundingBox())!;
    expect(optionBox.x + optionBox.width).toBeLessThanOrEqual(box.x);
    await expectCentered(panel.getByRole("button", { name: "Eğitmeni kapat" }));

    await panel.getByRole("button", { name: "Örnekle anlat" }).click();
    await expect(panel.getByText("Bu soru yerleşik yaşamı yokluyor.", { exact: false })).toBeVisible();
    await panel.getByRole("textbox", { name: "Eğitmene yaz" }).fill("Neden mülkiyet güçlendi?");
    await panel.getByRole("textbox", { name: "Eğitmene yaz" }).press("Enter");
    await expect(panel.getByText("Neden mülkiyet güçlendi?")).toBeVisible();
    await expect(panel.locator(".cp-exam-coach-msg--assistant")).toHaveCount(2);
    // Panel açıkken soru cevaplanabilir.
    await option.click();
    await expect(option).toHaveAttribute("data-cx-option", "selected");
    await noOverflow(page);
    await page.screenshot({ path: "test-results/egitmene-sor-acik-masaustu.png" });

    await panel.getByRole("button", { name: "Eğitmeni kapat" }).click();
    await expect(panel).toBeHidden();
    await expect(ask).toBeFocused();
    await expect(ask).toHaveAttribute("data-active", "true");
    await ask.click();
    await expect(panel.locator(".cp-exam-coach-msg--assistant")).toHaveCount(2);
  });

  test("Doğru / Yanlış: klavye ipucu masaüstünde görünür", async ({ page }) => {
    await page.goto("/e2e/egitmene-sor?tur=dy");
    await expect(page.getByText(/Dokun ya da klavyede/)).toBeVisible();
    await expect(page.getByRole("button", { name: "Eğitmene Sor" })).toBeVisible();
  });
});

test.describe("Eğitmen paneli · kısa ekran", { tag: ["@public"] }, () => {
  test.use({ viewport: { width: 320, height: 568 }, hasTouch: true, isMobile: true });
  test("uzun yanıtta ilk adım görünür, üç kısayol ve yazma alanı sabit kalır", async ({ page }) => {
    await page.goto("/e2e/egitmene-sor");
    await page.getByRole("button", { name: "Eğitmene Sor" }).click();
    const sheet = drawer(page);
    await settle(page);
    await page.evaluate(() => {
      const saved = window.fetch;
      window.fetch = (input, init) => String(input).includes("/exam-prep/coach")
        ? Promise.resolve(Response.json({ reply: "İlk adım.\n\n" + "Bu örnekte tarımın sonuçlarını düşün. ".repeat(25) }))
        : saved(input, init);
    });
    await sheet.getByRole("button", { name: "Bilmiyorum, sen anlat" }).click();
    await expect(sheet.getByText("İlk adım.")).toBeInViewport({ ratio: 1 });
    const chips = sheet.locator(".cp-exam-coach-chip");
    await expect(chips).toHaveCount(3);
    const rows = await chips.evaluateAll(nodes => nodes.map(node => Math.round(node.getBoundingClientRect().top)));
    expect(new Set(rows).size).toBe(1);
    await expect(sheet.getByRole("textbox", { name: "Eğitmene yaz" })).toBeInViewport({ ratio: 1 });
    await noOverflow(page);
  });
});
