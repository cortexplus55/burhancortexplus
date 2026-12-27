import { expect, test } from "@playwright/test";

test.use({
  userAgent: "Mozilla/5.0 (Linux; Android 15; wv) AppleWebKit/537.36 Chrome/133.0.0.0 Mobile Safari/537.36 CortexPlusApp/1 (android)",
  isMobile: true,
  hasTouch: true,
});

for (const [width, height] of [[320, 568], [360, 740], [390, 844], [411, 803], [430, 932]]) {
  test(`Odaklı pratik · başlık, öneri ve başlatma birlikte · ${width} @public`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto("/e2e/kurulum?tekrar=hedefli");
    const root = page.locator(".cp-exam-node");
    const offer = root.getByTestId("targeted-first");
    const close = root.getByRole("button", { name: "Etkinliği kapat" });
    const action = root.locator(".cp-exam-setup-card > button.cp-exam-continue--primary");
    await expect(root.getByRole("heading", { name: "Odaklı pratik" })).toBeVisible();
    await expect(offer.getByRole("link")).toHaveAttribute("href", /fixture-prep/);
    await expect(close).toHaveCount(1);
    await expect(root.getByRole("radio")).toHaveCount(3);
    await page.evaluate(() => document.fonts.ready);
    const sizes = await root.evaluate((el) => {
      const rect = (selector: string) => el.querySelector(selector)!.getBoundingClientRect();
      const title = rect("h1"), exit = rect(".cp-session-close");
      const chips = [...el.querySelectorAll(".cp-diff-option")].map((x) => x.getBoundingClientRect());
      const btn = rect(".cp-exam-continue--primary");
      return {
        overflow: document.documentElement.scrollWidth - innerWidth,
        closeOffset: Math.abs((title.top + title.bottom - exit.top - exit.bottom) / 2),
        offerBottom: rect(".cp-setup-review").bottom,
        levelsTop: rect(".cp-diff").top,
        rowHeight: Math.max(...chips.map((x) => x.bottom)) - Math.min(...chips.map((x) => x.top)),
        hitSize: Math.min(exit.width, exit.height, btn.height, ...chips.map((x) => x.height)),
        btnBottom: btn.bottom,
      };
    });
    expect(sizes.overflow).toBeLessThanOrEqual(1);
    expect(sizes.closeOffset).toBeLessThanOrEqual(2);
    expect(sizes.levelsTop - sizes.offerBottom).toBeGreaterThanOrEqual(8);
    expect(sizes.rowHeight).toBeLessThanOrEqual(64);
    expect(sizes.hitSize).toBeGreaterThanOrEqual(44);
    if (width >= 360) expect(sizes.btnBottom).toBeLessThanOrEqual(height);
    await root.getByRole("radio", { name: /Kolay/ }).click();
    await expect(root.locator(".v2-difficulty-note")).toContainText("Bu kavramın tanımı");
    await expect(root.locator(".cp-diff-hint:visible")).toHaveCount(0);
    await expect(root.locator(".v2-difficulty-note small:visible")).toHaveText("Tanım ve temel ayrım");
    await root.getByRole("radio", { name: /Kolay/ }).press("ArrowRight");
    await expect(root.getByRole("radio", { name: /Orta/ })).toBeChecked();
    await expect(root.locator(".v2-difficulty-note")).toContainText("İki örneği");
    await action.click({ trial: true });
    await close.click({ trial: true });
  });
}

test("Odaklı pratik · atlama ve önerisiz açılış @public", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  for (const offer of ["atla", "yok"]) {
    await page.goto("/e2e/kurulum?tekrar=" + offer);
    await expect(page.getByRole("radiogroup")).toBeVisible();
    await expect(page.getByTestId("learned-skip")).toHaveCount(offer === "atla" ? 1 : 0);
    await expect(page.getByTestId("targeted-first")).toHaveCount(0);
    await page.locator(".cp-exam-setup-card > button.cp-exam-continue--primary").click({ trial: true });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
  }
});

test("Dar telefonda uzun konu adı işlemleri gizlemez @public", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto("/e2e/kurulum?tekrar=hedefli");
  const topic = page.locator(".cp-setup-topic");
  await expect(topic).toBeVisible();
  await topic.evaluate((el) => {
    el.textContent = "Para Politikası ve Uluslararası Finansal Piyasaların Karşılaştırılması • " + "Makroekonomi".repeat(5);
  });
  await page.locator(".cp-setup-review").click({ trial: true });
  await page.locator(".cp-exam-setup-card > button.cp-exam-continue--primary").click({ trial: true });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
});

test("Yanlışlar Defteri kısa içerikte de sayfayı doldurur @public", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/e2e/ic-ekran?ekran=defter");
  const notebook = page.locator('.cp-sor-main > [data-cp-screen="45"]');
  await expect(notebook).toBeVisible();
  expect(await notebook.evaluate((el) => el.getBoundingClientRect().bottom)).toBeGreaterThanOrEqual(840);
  await notebook.getByRole("link", { name: "İlk testini çöz" }).click({ trial: true });
});

for (const [width, height] of [[320, 568], [360, 740], [390, 844]]) {
  test(`Sınav sohbeti · son yanıtı yazma kutusu kapatmaz · ${width} @public`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto("/e2e/ic-ekran?ekran=sinav-sohbet");
    const chat = page.locator('[data-cp-screen="62"]');
    const actions = chat.locator(".cp-msg-actions").last();
    await expect(actions).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    await expect.poll(() => chat.evaluate((el) => {
      const thread = el.querySelector(".cp-exam-thread")!;
      thread.scrollTop = thread.scrollHeight;
      const last = [...thread.querySelectorAll(".cp-msg-actions")].at(-1)!;
      const controls = last.getBoundingClientRect();
      const composer = el.querySelector(".cp-sor-composer-zone")!.getBoundingClientRect();
      const gap = composer.top - controls.bottom;
      return controls.top >= thread.getBoundingClientRect().top && gap >= 8 && gap <= 64;
    })).toBe(true);
    await actions.getByRole("button").last().click({ trial: true });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
  });
}
