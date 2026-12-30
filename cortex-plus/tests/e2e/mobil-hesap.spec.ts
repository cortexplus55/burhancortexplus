import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { studioChoices } from "../../src/lib/studio-screen";

type AccountScreen = 122 | 124 | 125 | 127 | 128 | 136 | 139 | 140 | 148;

test.use({
  userAgent: "Mozilla/5.0 (Linux; Android 15; Pixel 8; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/141.0 Mobile Safari/537.36 CortexPlusApp/1 (android)",
  isMobile: true,
  hasTouch: true,
});

async function openScreen(page: Page, id: AccountScreen) {
  await page.addInitScript(() => {
    localStorage.setItem("CapacitorStorage.cp.native.onboarding.v1", "1");
    localStorage.setItem("cp.native.onboarding.done", "1");
    localStorage.setItem("cortex-gamification-v1", "1");
  });
  const response = await page.goto(id === 124 ? "/e2e/bildirim-cani?ekran=tercihler" : `/e2e/mobil-hesap?ekran=${id}`);
  expect(response?.status()).toBe(200);
  const root = page.locator(`main [data-cp-screen="${id}"]`).first();
  await expect(root).toBeVisible();
  await expect(root).toHaveAttribute("data-cp-design", studioChoices[id]);
  await page.evaluate(() => document.fonts.ready);
  return root;
}

async function checkWidth(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
  const clipped = await page.locator('main [data-cp-screen] :is(button,a,summary):visible').evaluateAll((controls) =>
    controls.filter((control) => {
      const { left, right } = control.getBoundingClientRect();
      return left < -1 || right > window.innerWidth + 1 || control.scrollWidth > control.clientWidth + 1;
    }).map((control) => control.textContent),
  );
  expect(clipped).toEqual([]);
}

for (const [width, height] of [[320, 640], [390, 844]]) {
  test.describe(`Hesap ve destek · ${width} px`, { tag: "@public" }, () => {
    test.use({ viewport: { width, height } });

    test("122 · Bas konuş varsayılandır, kullanıcı tercihi saklanır", async ({ page }) => {
      const root = await openScreen(page, 122);
      const toggle = root.getByRole("switch", { name: "Sürekli dinleme" });
      await expect(toggle).toBeEnabled();
      await expect(toggle).not.toBeChecked();
      await expect(root.locator("#ses h2")).toHaveText("Bas konuş");
      const label = root.locator("#ses label");
      expect((await label.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      await label.tap();
      await expect(root.locator("#ses h2")).toHaveText("Eller serbest");
      await page.reload();
      await expect(toggle).toBeChecked();
      await toggle.click();
      await expect(root.locator("#ses h2")).toHaveText("Bas konuş");
      await checkWidth(page);
    });

    test("122 · açık temada e-posta izni ve açıklaması okunabilir", async ({ page }) => {
      await page.emulateMedia({ colorScheme: "light" });
      const root = await openScreen(page, 122);
      await expect(page.locator("html")).toHaveClass(/\blight\b/);
      await expect(root.locator("#bildirimler p.text-muted-foreground")).toHaveCount(2);
      const audit = await new AxeBuilder({ page }).include("#bildirimler").withRules(["color-contrast"]).analyze();
      expect(audit.violations).toEqual([]);
    });

    test("125 · Gizlilik belgeleri ve veri talebi aynı bölümden erişilir", async ({ page }) => {
      const root = await openScreen(page, 125);
      await root.scrollIntoViewIfNeeded();
      await expect(root.getByRole("heading", { name: "Metinler ve verilerin" })).toBeVisible();
      const links = root.locator(".cp-set-row");
      await expect(links).toHaveCount(6);
      for (const href of ["/gizlilik", "/kvkk", "/kullanim-kosullari", "/cerez-politikasi", "/destek?konu=kvkk", "#hesabi-sil"]) {
        await expect(root.locator(`a[href="${href}"]`)).toBeVisible();
      }
      await checkWidth(page);
      await root.locator('a[href="#hesabi-sil"]').click();
      await expect(page).toHaveURL(/#hesabi-sil$/);
      await expect(page.locator("#hesabi-sil")).toBeInViewport();
    });

    test("127 · Geri dönüş ve kalıcı silme ayrı eylemlerdir", async ({ page }) => {
      const root = await openScreen(page, 127);
      const back = root.getByRole("link", { name: "Vazgeç" });
      const remove = root.getByRole("button", { name: "Kalıcı olarak sil" });
      await expect(back).toHaveAttribute("href", "/");
      await expect(remove).toBeVisible();
      await expect(root).toContainText("Bu işlem geri alınamaz.");
      expect((await back.boundingBox())!.y + (await back.boundingBox())!.height).toBeLessThanOrEqual((await remove.boundingBox())!.y);
      await checkWidth(page);
    });

    test("128 · Hızlı konu seçimi öğrencinin yazdığı metni korur", async ({ page }) => {
      const root = await openScreen(page, 128);
      await root.getByRole("button", { name: "Ses", exact: true }).click();
      await expect(root.locator("#support-category")).toHaveValue("teknik");
      await expect(root.locator("#support-subject")).toHaveValue("Sesli öğretmen");
      await expect(root.locator("#support-subject")).toBeHidden();
      await root.getByRole("button", { name: /Konuyu düzenle/ }).click();
      await expect(root.locator("#support-subject")).toBeVisible();
      await root.locator("#support-subject").fill("Kendi konum");
      await root.locator("#support-message").fill("Bilge’nin sesi gelmiyor.");
      await root.getByRole("button", { name: "Ders", exact: true }).click();
      await expect(root.locator("#support-subject")).toHaveValue("Kendi konum");
      await expect(root.locator("#support-message")).toHaveValue("Bilge’nin sesi gelmiyor.");
      await expect(root.getByRole("button", { name: "Gönder" })).toBeEnabled();
      await checkWidth(page);
    });

    test("136 · Ödeme sayfası bekleyen banka yanıtını gösterir", async ({ page }) => {
      const orderId = "cp" + "a".repeat(28);
      await page.route("**/api/payments/status**", (route) => {
        expect(new URL(route.request().url()).searchParams.get("siparis")).toBe(orderId);
        return route.fulfill({
          json: {
            plus: false, plan: null, badge: null,
            payment: { orderId, status: "pending", forChild: false },
            purchase: { kind: "subscription", label: "Plus", credits: 600 },
          },
        });
      });
      const root = await openScreen(page, 136);
      await expect(root).toHaveAttribute("data-phase", "waiting");
      await expect(root.getByRole("heading", { name: "Banka onayı bekleniyor" })).toBeVisible();
      await checkWidth(page);
    });

    test("139 · Tutar ve sözleşme aynı işlemde bulunur", async ({ page }) => {
      const row = (await openScreen(page, 139)).locator(".v2-payment-entry");
      await expect(row).toContainText("₺349");
      await expect(row).toContainText("Tamamlandı");
      await expect(row.getByRole("link", { name: "Sözleşme örneği" })).toHaveAttribute("href", "/odemeler/sozlesme/CP-1212");
      await checkWidth(page);
    });

    test("140 · Grup oluşturma açılıp kapandığında katılım kodu korunur", async ({ page }) => {
      const root = await openScreen(page, 140);
      const join = root.getByRole("button", { name: "Gruba katıl" });
      await expect(join).toBeDisabled();
      await root.locator("#join-code").fill("a1b2c3");
      await expect(join).toBeEnabled();
      await root.locator("summary").click();
      await expect(root.locator("#class-name")).toBeVisible();
      await checkWidth(page);
      await root.locator("summary").click();
      await expect(root.locator("#class-name")).toBeHidden();
      await expect(root.locator("#join-code")).toHaveValue("A1B2C3");
      await expect(root.locator(".v2-code-cells > span")).toHaveCount(6);
      await expect(root.locator(".v2-code-cells")).toBeVisible();
      await root.locator("#join-code").fill("abcdef012345");
      await expect(root.locator("#join-code")).toHaveValue("ABCDEF012345");
      await expect(root.locator(".v2-code-cells")).toBeHidden();
      await checkWidth(page);
    });

    test("144 · Kütüphane dört bölüme ve mevcut kayıtlara açılır", async ({ page }) => {
      await openScreen(page, 122);
      await expect(page.locator("#ses input")).toBeEnabled();
      await page.locator("[data-bottom-nav]").getByRole("button", { name: "Kütüphane" }).click();
      const dialog = page.getByRole("dialog", { name: "Kütüphane" });
      await expect(dialog.locator(".cx-lib-panel")).toHaveAttribute("data-cp-design", studioChoices[144]);
      const sections = dialog.getByRole("navigation", { name: "Bölümler" });
      await expect(sections).toBeVisible();
      await expect(sections.getByRole("link")).toHaveCount(4);
      for (const [label, href] of [["Dersler", "/ogretmen"], ["Takvim", "/takvimim"], ["Stüdyo", "/araclar"], ["Profil", "/profil"]]) {
        const link = sections.getByRole("link", { name: new RegExp(label) });
        await expect(link).toHaveAttribute("href", href);
        expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      }
      await expect(dialog.getByRole("link", { name: "Belgelerim" })).toBeVisible();
      const close = dialog.getByRole("button", { name: "Kapat" });
      const box = (await close.boundingBox())!;
      expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
      await close.tap();
      await expect(dialog).toBeHidden();
    });

    test("148 · QR koduna ve davet adresine paylaşmadan erişilir", async ({ page }) => {
      const root = await openScreen(page, 148);
      const qr = root.getByRole("img", { name: "Davet QR kodu" });
      await expect(root.getByRole("button", { name: /Daveti paylaş|Bağlantıyı kopyala/ })).toBeVisible();
      await expect(qr).toBeHidden();
      await root.locator("summary").click();
      await expect(qr).toBeVisible();
      await qr.evaluate((image: HTMLImageElement) => image.decode());
      await expect(root.locator("details")).toContainText("A1B2C3");
      await checkWidth(page);
      await root.locator("summary").click();
      await expect(qr).toBeHidden();
    });
  });
}

for (const [width, height] of [[320, 568], [390, 844]]) {
  test(`124 · ${width} px · Saatler ve toplu kapatma alt menüye takılmaz`, { tag: "@public" }, async ({ page }) => {
    await page.setViewportSize({ width, height });
    const root = await openScreen(page, 124);
    const slots = root.locator(".cx-np-slot");
    await expect(slots).toHaveCount(4);
    const rows = await slots.evaluateAll((buttons) => buttons.map((button) => button.getBoundingClientRect().top));
    expect(new Set(rows).size).toBe(1);
    const allOff = root.getByRole("button", { name: "Hepsini kapat" });
    if (height < 800) await allOff.evaluate((button) => button.scrollIntoView({ block: "center" }));
    await expect(allOff).toBeInViewport({ ratio: 1 });
    const nav = await page.locator("[data-bottom-nav]").boundingBox();
    const action = await allOff.boundingBox();
    expect(action!.y + action!.height).toBeLessThan(nav!.y);
    await allOff.click({ trial: true });
    await checkWidth(page);
  });
}

test("140 · 320 × 568 · Grup kurma formu açıkken alt düğmeye erişilir", { tag: "@public" }, async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  const root = await openScreen(page, 140);
  const summary = root.locator("summary");
  const nav = await page.locator("[data-bottom-nav]").boundingBox();
  const box = await summary.boundingBox();
  expect(box!.y + box!.height).toBeLessThan(nav!.y);
  await summary.click();
  await root.locator("#class-name").fill("Çalışma grubu");
  const submit = root.getByRole("button", { name: "Grubu kur" });
  await submit.evaluate((button) => button.scrollIntoView({ block: "center" }));
  await expect(submit).toBeInViewport({ ratio: 1 });
  await submit.click({ trial: true });
  await summary.click();
  await expect(root.locator("#class-name")).toBeHidden();
  await checkWidth(page);
});

test("115, 127, 136, 141 · büyük yazıda görünüm cihazdan geniş olmamalı", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  for (const route of ["/e2e/ilk-adim", "/e2e/mobil-hesap?ekran=127", "/e2e/mobil-hesap?ekran=136", "/e2e/sinif-paylas"]) {
    await page.goto(route);
    await expect(page.locator("[data-cp-screen]").first()).toBeVisible();
    const widths = await page.evaluate(async () => {
      document.documentElement.style.setProperty("font-size", "200%", "important");
      await document.fonts.ready;
      await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
      return [window.innerWidth, document.documentElement.scrollWidth];
    });
    expect(widths, route).toEqual([360, 360]);
  }
});

test("129 · dar ekranda sayılar kullanım adındaki harfleri alt satıra itmez", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/e2e/kullanim");
  const entry = page.getByTestId("usage-breakdown").getByText("Öğretmenle sohbet");
  await expect(entry).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  expect(await entry.evaluate(node => {
    const range = document.createRange();
    range.selectNodeContents(node);
    const top = node.getBoundingClientRect().top;
    const count = node.nextElementSibling!.getBoundingClientRect();
    return range.getClientRects().length === 1 && count.top > top;
  })).toBe(true);
});

test("122 · hesap silme açıklamasındaki bağlantının dokunma alanı tam görünür @public", async ({ page }) => {
  test.setTimeout(60_000);
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    await page.setViewportSize({ width: 360, height: 800 });
    const root = await openScreen(page, 122);
    const link = root.getByRole("link", { name: "Hesap silme sayfasından" });
    for (const [width, height] of [[360,800], [390,844], [430,932]]) {
      await page.setViewportSize({ width, height });
      for (const [scale, expected] of [["", "16px"], ["125%", "20px"], ["200%", "32px"]]) {
        await page.evaluate(value => { document.documentElement.style.fontSize = value; }, scale);
        // fonts.ready yazı boyutu geçişini beklemez. Geçiş sırasında kaydırmak,
        // ana alan uzadığında bağlantıyı görünümün dışında bırakıyordu.
        await page.waitForFunction(
          size => getComputedStyle(document.documentElement).fontSize === size &&
            !document.getAnimations().some(a => a instanceof CSSTransition && a.transitionProperty === "font-size"),
          expected,
        );
        await page.evaluate(() => document.fonts.ready);
        await link.evaluate(el => el.scrollIntoView({ block: "center", behavior: "instant" }));
        await expect(link).toBeInViewport({ ratio: 1 });
        const box = await link.boundingBox();
        expect(Math.min(box!.width, box!.height)).toBeGreaterThanOrEqual(44);
        await link.click({ trial: true });
        await checkWidth(page);
      }
    }
  }
});
