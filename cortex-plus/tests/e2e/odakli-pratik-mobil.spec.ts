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

for (const [width, height] of [[320, 568], [360, 740], [390, 844], [740, 360]]) {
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
    if (width > height) {
      // 32 px kalan gövdede yanıt okunamıyor, araç çubuğu da alt menüyü kapatıyordu.
      const view = await chat.evaluate(el => {
        const rect = (selector: string) => el.querySelector(selector)!.getBoundingClientRect();
        const thread = rect(".cp-exam-thread");
        const last = [...el.querySelectorAll(".cp-exam-msg-body")].at(-1)!.getBoundingClientRect();
        const nav = document.querySelector(".cp-sor-bottomnav")!.getBoundingClientRect();
        return {
          readable: thread.height >= 88 && last.top >= thread.top && last.bottom <= thread.bottom,
          clear: rect(".cp-sor-composer-zone").bottom <= nav.top,
        };
      });
      expect(view).toEqual({ readable: true, clear: true });
    }
    const tools = chat.locator(".cp-sor-composer-tools");
    await expect(tools.getByRole("button", { name: "Araçlar", exact: true })).toBeVisible();
    await expect(tools.getByRole("button", { name: "Ruh hali ve ayarlar" })).toBeVisible();
    // click() kendiliğinden yana kaydırabilir. Dokunma merkezlerini önce mevcut konumda denetle.
    expect(await tools.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
    const covered = await chat.locator(".cp-sor-composer-toolbar button:visible").evaluateAll(buttons =>
      buttons.filter(button => {
        const box = button.getBoundingClientRect();
        const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
        return Math.min(box.width, box.height) < 43.5 || !button.contains(hit);
      }).map(button => button.getAttribute("aria-label") ?? button.textContent));
    expect(covered).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
  });
}

test("Hazırlık · kısa telefonda açma düğmesi ve adım kısayolu ilk görünümde erişilir @public", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.addInitScript(() => {
    localStorage.setItem("cp.native.onboarding.done", "1");
    localStorage.setItem("CapacitorStorage.cp.native.onboarding.v1", "1");
    localStorage.setItem("cortex-gamification-v1", "1");
  });
  await page.goto("/e2e/hazirlik-sekmeler?sor=1");
  const open = page.locator(".cp-path-next-actions .cp-exam-continue--primary");
  const jump = page.getByRole("button", { name: "Sıradaki etkinliğe git" });
  await expect(jump).toBeVisible();
  await expect(open).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  for (const button of [open, jump]) {
    // click() kaydırabileceği için önce görünür alanı kaydırmadan ölç.
    await expect.poll(() => button.evaluate((el) => {
      const r = el.getBoundingClientRect();
      return window.scrollY === 0 && r.top >= 0 && r.bottom <= innerHeight && r.height >= 44 &&
        [r.top + 5, r.top + r.height / 2, r.bottom - 5].every((y) =>
          el.contains(document.elementFromPoint(r.left + r.width / 2, y)));
    })).toBe(true);
    await button.click({ trial: true });
  }
});

test("Yatay ders · kısa içerikte zemin telefonun alt kenarına ulaşır @public", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await page.goto("/e2e/gorsel-sahne?mod=video&sahne=1&arketip=ARCHITECTURE_SPATIAL_BLUEPRINT");
  await page.getByRole("button", { name: /Yatay \(16:9\)/ }).click();
  const player = page.locator(".cp-video-page");
  await expect(player.locator(".cp-video-reel svg[data-mode='16:9']")).toBeVisible();
  const dims = await player.evaluate((el) => {
    const reel = el.querySelector(".cp-video-reel")!.getBoundingClientRect();
    const caption = el.querySelector(".cp-video-caption")!.getBoundingClientRect();
    return { fill: el.getBoundingClientRect().bottom >= innerHeight, ratio: reel.width / reel.height, gap: caption.top - reel.bottom };
  });
  expect(dims.fill).toBe(true);
  expect(dims.ratio).toBeCloseTo(16 / 9, 2);
  expect(dims.gap).toBeGreaterThanOrEqual(-1);
});
