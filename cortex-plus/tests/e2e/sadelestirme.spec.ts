import { expect, test, type Locator, type Page } from "@playwright/test";

/*
  Sadeleştirme (29 Kasım 2026, ürün sahibinin canlı kullanıcı testi): her ekranda tek baskın eylem, yardımcı araçlar tek
  menüde, sıfır üst üste binme. 390×844 (dokunmatik) ve 1280 px. Ekran görüntüleri test-results/sadelestirme-*.png.
*/

const VIEWPORTS = [
  { name: "telefon", viewport: { width: 390, height: 844 }, touch: true },
  { name: "masaustu", viewport: { width: 1280, height: 900 }, touch: false },
] as const;

type Box = { x: number; y: number; width: number; height: number };

function overlaps(a: Box, b: Box): boolean {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}

async function box(locator: Locator): Promise<Box> {
  const value = await locator.boundingBox();
  expect(value, "öğe ekranda").not.toBeNull();
  return value!;
}

async function noOverflow(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
}

/** Seri kutlama penceresi fikstürlerde düğmelerin üstüne biniyor; ilk açılışta görüldü say. */
async function quiet(page: Page) {
  await page.addInitScript(() => {
    try {
      localStorage.setItem("cortex-gamification-v1", "1");
    } catch {
      /* ignore */
    }
  });
}

for (const device of VIEWPORTS) {
  test.describe(`sadeleştirme · ${device.name}`, { tag: ["@public"] }, () => {
    test.use({ viewport: device.viewport, hasTouch: device.touch });
    test.beforeEach(async ({ page }) => quiet(page));

    test("kurulum 9/10: tek konuda odak adımı atlanır, 8/10'dan doğrudan 10/10", async ({ page }) => {
      await page.goto("/e2e/sihirbaz?adim=topics&konu=1");
      await expect(page.getByText("8 / 10")).toBeVisible();
      await page.locator(".apw-step > .apw-cta").last().click();
      await expect(page.getByText("10 / 10")).toBeVisible();
      await expect(page.getByRole("heading", { name: "En çok neye odaklanalım?" })).toHaveCount(0);
      // Geri plandan konulara (atlanan odak adımına değil).
      await page.getByRole("button", { name: "Geri" }).first().click();
      await expect(page.getByText("8 / 10")).toBeVisible();
    });

    test("kurulum 9/10: eşit odak ile bir konu aynı anda işaretli görünmez", async ({ page }) => {
      await page.goto("/e2e/sihirbaz?adim=focus");
      await expect(page.getByText("9 / 10")).toBeVisible();
      const group = page.getByRole("group", { name: "Odak konular" });
      const rows = group.getByRole("checkbox");
      await expect(rows.first()).toHaveAttribute("aria-checked", "true");
      for (let i = 1; i < (await rows.count()); i += 1) await expect(rows.nth(i)).toHaveAttribute("aria-checked", "false");
      await rows.nth(1).click();
      await expect(rows.first()).toHaveAttribute("aria-checked", "false");
      await expect(rows.nth(1)).toHaveAttribute("aria-checked", "true");
      await page.screenshot({ path: `test-results/sadelestirme-odak-${device.name}.png` });
    });

    test("kurulum 4/10: aynı anda tek ekleme paneli; devam düğmesi 'Belge olarak ekle'nin üstüne binmez", async ({ page }) => {
      await page.goto("/e2e/sihirbaz?adim=material");
      await expect(page.getByText("4 / 10")).toBeVisible();
      const phone = page.getByRole("button", { name: "Telefonundan yükle" });
      await phone.click();
      await expect(phone).toHaveAttribute("aria-expanded", "true");
      const paste = page.getByRole("button", { name: /Metin ya da konu listesi yapıştır/ });
      await paste.click();
      await expect(paste).toHaveAttribute("aria-expanded", "true");
      await expect(phone).toHaveAttribute("aria-expanded", "false");
      await expect(page.getByRole("button", { name: "Belge olarak ekle" })).toBeVisible();
      await page.getByRole("button", { name: /Web ya da ders bağlantısı ekle/ }).click();
      await expect(paste).toHaveAttribute("aria-expanded", "false");
      await expect(page.getByRole("button", { name: "Belge olarak ekle" })).toHaveCount(0);
      await paste.click();
      const add = page.getByRole("button", { name: "Belge olarak ekle" });
      await add.scrollIntoViewIfNeeded();
      const cta = page.locator(".apw-step > .apw-cta").last();
      expect(await cta.evaluate((node) => getComputedStyle(node).position)).toBe("static");
      expect(overlaps(await box(add), await box(cta))).toBe(false);
      await noOverflow(page);
      await page.screenshot({ path: `test-results/sadelestirme-materyal-${device.name}.png`, fullPage: true });
    });

    test("kurulum 10/10: tek tıklamada yola geçer; ikinci istek gitmez", async ({ page }) => {
      let creates = 0;
      await page.route("**/api/learning/exam-prep/create", async (route) => {
        creates += 1;
        await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ prepId: "e2e-prep-tek-tik" }) });
      });
      // Fikstürde oturum yok: yol sayfası yerine küçük bir sayfa döner (giriş yönlendirmesi ve derleme beklenmesin).
      await page.route("**/deneme-sinavlari/e2e-prep-tek-tik**", (route) =>
        route.fulfill({ status: 200, contentType: "text/html; charset=utf-8", body: "<!doctype html><title>Yol</title><h1>Çalışma yolu</h1>" }),
      );
      await page.goto("/e2e/sihirbaz?adim=plan");
      await expect(page.getByText("10 / 10")).toBeVisible();
      const start = page.getByRole("button", { name: "Hadi öğrenmeye başlayalım" });
      await expect(start).toBeEnabled();
      await start.click();
      await expect(page).toHaveURL(/\/deneme-sinavlari\/e2e-prep-tek-tik/, { timeout: 15_000 });
      await expect(page.getByRole("heading", { name: "Çalışma yolu" })).toBeVisible();
      expect(creates).toBe(1);
    });

    test("çalışma yolu: tek 'Araçlar', tek baskın 'Devam et'; sıradaki kartı her genişlikte yolun başında, başlıkların üstüne binmez", async ({ page }) => {
      await page.goto("/e2e/ic-ekran?ekran=yol");
      const toolbar = page.getByRole("toolbar", { name: "Hazırlık işlemleri" });
      await expect(toolbar.locator("a, button")).toHaveCount(1);
      await expect(toolbar.getByRole("button", { name: "Araçlar" })).toBeVisible();
      const brand = page.locator(".cp-prep-layout .cp-exam-continue--primary:visible");
      await expect(brand).toHaveCount(1);
      // Merkezi Kredi (3 Aralık 2026): etkin adım "Aç ({X} Kredi)" (yanında "Atla (0 Kredi)"); açılmışsa "Devam et".
      await expect(brand).toHaveText(/^(Aç \(\d+ Kredi\)|Devam et.*)$/);
      await expect(page.locator(".cp-prep-layout [data-testid=path-skip-step]:visible")).toHaveCount(1);
      const card = page.locator(".cp-path-next").first();
      // Her genişlikte akışta, yolun başında (29 Kasım 2026: telefonda da): hiçbir bölüm başlığıyla kesişmez ve
      // telefonda alt sekme çubuğunun üstünde ikinci bir sabit katman yok.
      expect(await card.evaluate((node) => getComputedStyle(node).position)).toBe("static");
      const cardBox = await box(card);
      for (const toggle of await page.locator(".cp-path-section-toggle").all()) {
        expect(overlaps(cardBox, await box(toggle))).toBe(false);
      }
      expect(cardBox.y + cardBox.height).toBeLessThanOrEqual((await box(page.locator(".cp-path-section").first())).y);
      // Kilitli bölümü aç: her adımın adı görünür.
      await page.locator(".cp-path-section-toggle", { hasText: "Kilitli" }).first().click();
      const titles = page.locator('[data-testid="path-node-title"]:visible');
      await expect(titles.first()).toBeVisible();
      for (const title of await titles.all()) expect(((await title.textContent()) ?? "").trim().length).toBeGreaterThan(2);
      await noOverflow(page);
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.screenshot({ path: `test-results/sadelestirme-yol-${device.name}.png` });
    });

    test("çalışma yolu: 'Araçlar' penceresi etiketli; alt menünün altında kalmaz", async ({ page }) => {
      await page.goto("/e2e/hazirlik-sekmeler");
      await page.getByRole("button", { name: "Araçlar" }).click();
      const dialog = page.getByRole("dialog");
      await expect(dialog).toBeVisible();
      for (const label of [/Düello/, /Sınav Sabahı Kağıdı/, /İkiz Sınav/, /Sınıfla Paylaş/, /öğretmene sor/, /Soru çöz/]) {
        await expect(dialog.getByText(label).first()).toBeVisible();
      }
      // Başlık kartla aynı sol kenarda; satırlarda tek SVG simge, emoji yok.
      const titleLeft = (await box(dialog.locator("#prep-sheet-title"))).x;
      const cardLeft = (await box(dialog.locator(".cp-prep-sheet-card"))).x;
      expect(Math.abs(titleLeft - cardLeft)).toBeLessThanOrEqual(2);
      const rows = await dialog.locator(".cp-prep-sheet-list a, .cp-prep-sheet-list button").evaluateAll((items) =>
        items.map((item) => ({ text: item.textContent ?? "", svgs: item.querySelectorAll("svg").length })),
      );
      for (const row of rows) {
        expect(row.text, row.text).not.toMatch(/\p{Extended_Pictographic}/u);
        expect(row.svgs, row.text).toBe(1);
      }
      const last = dialog.locator(".cp-prep-sheet-list li").last();
      await last.scrollIntoViewIfNeeded();
      const hit = await last.evaluate((node) => {
        const r = node.getBoundingClientRect();
        const el = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        return Boolean(el && node.contains(el));
      });
      expect(hit).toBe(true);
      await page.screenshot({ path: `test-results/sadelestirme-araclar-${device.name}.png` });
    });

    test("ders bitiş kartı: 1 ana düğme + 2 ikincil; diğerleri açılır listede", async ({ page }) => {
      await page.goto("/e2e/sadelestirme?ekran=bitis");
      const actions = page.getByTestId("result-actions");
      await expect(actions.locator(".cp-exam-continue--primary")).toHaveCount(1);
      await expect(actions.locator(".cp-exam-continue--primary")).toHaveText("Sıradaki adıma geç");
      await expect(page.locator(".cp-exam-continue--primary:visible")).toHaveCount(1);
      await expect(actions.getByRole("button", { name: "Dersi tekrarla" })).toBeVisible();
      const more = page.getByText("Diğer seçenekler").first();
      await expect(more).toBeVisible();
      await expect(page.getByRole("button", { name: "Farklı anlat" })).toBeHidden();
      for (const control of await actions.locator(":scope > .cp-exam-continue, .cp-result-secondary > *").all()) {
        expect((await box(control)).height).toBeLessThanOrEqual(60);
      }
      await page.screenshot({ path: `test-results/sadelestirme-bitis-${device.name}.png`, fullPage: true });
      await more.click();
      for (const label of ["Sınavla bitir", "Farklı anlat", "Eğitmeninden geri bildirim", "Şimdi dinle", "Arkadaşına meydan oku"]) {
        await expect(page.getByText(label, { exact: false }).first()).toBeVisible();
      }
      await noOverflow(page);
      await page.screenshot({ path: `test-results/sadelestirme-bitis-acik-${device.name}.png`, fullPage: true });
    });

    test("ders: 'Harika! Devam et' çubuğu 'Farklı anlat'ın üstüne binmez; bekleme noktaları ile 'Okuduklarımla bitir' ayrık", async ({ page }) => {
      test.setTimeout(60_000);
      await page.goto("/e2e/sadelestirme?ekran=ders");
      const begin = page.locator(".als-cta").first();
      await begin.click();
      await page.getByRole("button", { name: /5√2/ }).first().click();
      const bar = page.locator(".als-feedback");
      await expect(bar).toBeVisible();
      const reexplain = page.locator(".als-reexplain");
      await expect(reexplain).toBeVisible();
      await page.waitForTimeout(500);
      const barBox = await box(bar);
      const rowBox = await box(reexplain.getByRole("button").first());
      expect(overlaps(barBox, rowBox)).toBe(false);
      await page.screenshot({ path: `test-results/sadelestirme-ders-${device.name}.png` });
      await bar.getByRole("button").click();
      const finish = page.getByRole("button", { name: "Okuduklarımla bitir" });
      await expect(finish).toBeVisible({ timeout: 15_000 });
      const dots = await box(page.locator(".als-building-dots"));
      const finishBox = await box(finish);
      expect(overlaps(dots, finishBox)).toBe(false);
      expect(finishBox.height).toBeGreaterThanOrEqual(44);
      await page.screenshot({ path: `test-results/sadelestirme-bekleme-${device.name}.png` });
    });

    test("soru: 'Kontrol et' 'İki Şık Arasında Kaldım'ın üstüne binmez; sonraki soruda sayfa en üstte", async ({ page }) => {
      await page.goto("/e2e/sik-secimi?uzun=1");
      const chip = page.getByTestId("two-option-chip");
      await expect(chip).toBeVisible();
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      await page.waitForTimeout(300);
      const check = page.getByRole("button", { name: "Kontrol et" });
      expect(overlaps(await box(chip), await box(check))).toBe(false);
      await page.screenshot({ path: `test-results/sadelestirme-soru-${device.name}.png` });
      await page.getByRole("button", { name: /Yerleşik yaşamın/ }).click();
      await check.click();
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      await page.waitForTimeout(300);
      await page.getByRole("button", { name: "Devam et" }).click();
      const next = page.getByText("İlk kentlerin kurulmasında en etkili etken hangisidir?");
      await expect(next).toBeVisible();
      await expect.poll(() => page.evaluate(() => Math.round(window.scrollY))).toBe(0);
      await expect(next).toBeInViewport();
      await page.screenshot({ path: `test-results/sadelestirme-gecis-${device.name}.png` });
    });
  });
}
