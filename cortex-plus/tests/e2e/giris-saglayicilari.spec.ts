import { expect, test, type Locator, type Page } from "@playwright/test";

/*
  Google ve Apple ile giriş / kayıt (10 Aralık 2026, G-1). Supabase'in ayar ucu e2e'de yok: giriş fikstürü
  (`/e2e/giris?saglayici=google,apple`) açık sağlayıcıları, uygulamanın ilk açılış akışı `/api/mobile/config` cevabını
  (sahte) okur. Gerçek Google / Apple sayfaları burada açılmaz.
*/

const APP_ANDROID =
  "Mozilla/5.0 (Linux; Android 15; Pixel 8; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/141.0 Mobile Safari/537.36 CortexPlusApp/1 (android)";
const APP_IOS =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 CortexPlusApp/1 (ios)";
const INSTAGRAM =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 337.0.3.23.54 (iPhone14,5; iOS 17_5; tr_TR; tr; scale=3.00; 1170x2532; 615215290)";

async function noHorizontalOverflow(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
}

async function providerButtons(page: Page) {
  const group = page.getByTestId("social-sign-in");
  await expect(group).toBeVisible({ timeout: 30_000 });
  const buttons = group.locator("button[data-provider]");
  const list = await buttons.evaluateAll((nodes) =>
    nodes.map((node) => {
      const box = node.getBoundingClientRect();
      return { provider: node.getAttribute("data-provider"), text: node.textContent?.trim(), width: Math.round(box.width), height: box.height };
    }),
  );
  return list;
}

for (const size of [
  { width: 360, height: 800 },
  { width: 390, height: 844 },
  { width: 1280, height: 800 },
]) {
  test.describe(`web giriş (${size.width}px)`, () => {
    test.use({ viewport: size });

    test("iki sağlayıcı açıkken Google sonra Apple; aynı ölçüde, en az 48 px; taşma yok", async ({ page }) => {
      await page.goto("/e2e/giris?saglayici=google,apple");
      const buttons = await providerButtons(page);
      expect(buttons.map((button) => [button.provider, button.text])).toEqual([
        ["google", "Google ile devam et"],
        ["apple", "Apple ile devam et"],
      ]);
      for (const button of buttons) expect(button.height).toBeGreaterThanOrEqual(48);
      expect(buttons[0].width).toBe(buttons[1].width);
      expect(buttons[0].height).toBe(buttons[1].height);
      await expect(page.getByText("Google ya da Apple ile devam ederek")).toBeVisible();
      await noHorizontalOverflow(page);
      await page.screenshot({ path: `test-results/giris-saglayicilari-web-${size.width}.png`, fullPage: true });
    });
  });
}

test.describe("web giriş: sağlayıcı ayarı", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("ayar bilinmiyorsa Google bugünkü gibi, Apple yok; ikisi de kapalıysa düğme yok", async ({ page }) => {
    await page.goto("/e2e/giris");
    const buttons = await providerButtons(page);
    expect(buttons.map((button) => button.provider)).toEqual(["google"]);
    await page.goto("/e2e/giris?saglayici=");
    await expect(page.getByRole("button", { name: "Giriş yap" })).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId("social-sign-in")).toHaveCount(0);
    await expect(page.getByText("E-postanla giriş yap.")).toBeVisible();
  });
});

test.describe("Instagram tarayıcısı", () => {
  test.use({ userAgent: INSTAGRAM, viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test("Google yok (not), Apple var", async ({ page }) => {
    await page.goto("/e2e/giris?saglayici=google,apple");
    // Giriş sayfası durağan: sunucu tarayıcıyı tanımaz, Google'ı tarayıcı sayfayı çalıştırınca (hidrasyon) kaldırır.
    // O ana kadar düğmeler bir şey yapmaz; son durumu bekle.
    await expect
      .poll(async () => (await providerButtons(page)).map((button) => button.provider), { timeout: 15_000 })
      .toEqual(["apple"]);
    await expect(page.getByRole("note")).toContainText("Instagram uygulamasının tarayıcısındasın");
    await noHorizontalOverflow(page);
  });
});

/**
 * Giriş penceresi 0,38 sn'de aşağıdan kayarak ve belirerek açılır (PR-1). Ölçüm ve ekran görüntüsü ancak animasyon
 * bitince: önce çekilen görüntüde pencere yarı saydam görünür, alttaki düğmeler içinden seçilir (11 Aralık 2026'da
 * iOS görüntüsünde oldu; katman sırası doğruydu).
 */
async function waitSheetSettled(sheet: Locator) {
  await expect
    .poll(
      () =>
        sheet.evaluate((node) => {
          const style = getComputedStyle(node);
          const running = node.getAnimations().some((animation) => animation.playState === "running");
          return !running && style.opacity === "1" && (style.transform === "none" || style.transform === "matrix(1, 0, 0, 1, 0, 0)");
        }),
      { timeout: 5_000 },
    )
    .toBe(true);
}

/** Pencere açıkken alttaki düğmeler ("25 Kredi Hediye", "Giriş yap") üstte değil: ortalarındaki en üst öğe pencere ya da karartma. */
async function bottomButtonsCovered(page: Page) {
  const rows = await page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>(".cpfr .bot button")]
      .filter((node) => node.getBoundingClientRect().height > 0)
      .map((node) => {
        const box = node.getBoundingClientRect();
        const top = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
        return { text: node.textContent?.trim(), covered: Boolean(top && !node.contains(top) && top.closest(".sheet, .scrim")) };
      }),
  );
  expect(rows.length).toBeGreaterThan(0);
  for (const row of rows) expect(row, String(row.text)).toMatchObject({ covered: true });
}

/** Uygulama köprüsü taklidi: eklentinin güvenli pencere yöntemi var (`nativePluginHasMethod`). */
async function fakeBridge(page: Page) {
  await page.addInitScript(() => {
    (window as unknown as { Capacitor: unknown }).Capacitor = {
      PluginHeaders: [{ name: "CortexDevice", methods: [{ name: "startAuthSession", rtype: "promise" }] }],
    };
  });
}

async function mockMobileConfig(page: Page, providers: { google: boolean; apple: boolean }) {
  await page.route("**/api/mobile/config**", (route) =>
    route.fulfill({
      json: {
        platform: "android",
        status: "ok",
        minSupportedVersion: "1.0.0",
        latestVersion: "1.0.0",
        storeUrl: null,
        storeBillingLive: false,
        revenueCatApiKey: null,
        maintenanceMode: { active: false, message: null },
        nativeOAuth: true,
        providers,
      },
    }),
  );
}

for (const size of [
  { width: 360, height: 800 },
  { width: 390, height: 844 },
]) {
  test.describe(`uygulama ilk açılış (Android ${size.width}px)`, () => {
    test.use({ userAgent: APP_ANDROID, viewport: size, hasTouch: true, isMobile: true });

    test("'Giriş yap' sayfası: Google, Apple, E-posta; üçü aynı ölçü, en az 48 px", async ({ page }) => {
      await fakeBridge(page);
      await mockMobileConfig(page, { google: true, apple: true });
      await page.goto("/kayit");
      const flow = page.locator(".cpfr");
      await expect(flow).toHaveAttribute("data-step", "0", { timeout: 30_000 });
      await page.addStyleTag({ content: "nextjs-portal { display: none !important; }" });
      await flow.getByRole("button", { name: /Giriş yap/ }).click();
      const sheet = flow.getByRole("dialog", { name: "Giriş yap" });
      await expect(sheet.getByRole("button", { name: "Google ile devam et" })).toBeVisible();
      await waitSheetSettled(sheet);
      await bottomButtonsCovered(page);
      const rows = await sheet.locator("button.sb").evaluateAll((nodes) =>
        nodes.map((node) => {
          const box = node.getBoundingClientRect();
          return { text: node.textContent?.trim(), width: Math.round(box.width), height: box.height, className: node.className };
        }),
      );
      expect(rows.map((row) => row.text)).toEqual(["Google ile devam et", "Apple ile devam et", "E-posta ile devam et"]);
      for (const row of rows) {
        expect(row.height).toBeGreaterThanOrEqual(48);
        expect(row.width).toBe(rows[0].width);
      }
      await noHorizontalOverflow(page);
      await page.screenshot({ path: `test-results/giris-saglayicilari-android-${size.width}.png` });
    });
  });
}

test.describe("uygulama ilk açılış (iOS 390px)", () => {
  test.use({ userAgent: APP_IOS, viewport: { width: 390, height: 844 } });

  test("Apple önce; Apple Supabase'de kapalıysa Google da çizilmez", async ({ page }) => {
    await fakeBridge(page);
    await mockMobileConfig(page, { google: true, apple: true });
    await page.goto("/kayit");
    const flow = page.locator(".cpfr");
    await expect(flow).toHaveAttribute("data-step", "0", { timeout: 30_000 });
    await flow.getByRole("button", { name: /Giriş yap/ }).click();
    const sheet = flow.getByRole("dialog", { name: "Giriş yap" });
    await expect(sheet.getByRole("button", { name: "Apple ile devam et" })).toBeVisible();
    await waitSheetSettled(sheet);
    const rows = await sheet.locator("button.sb").evaluateAll((nodes) =>
      nodes.map((node) => {
        const box = node.getBoundingClientRect();
        return { text: node.textContent?.trim(), width: Math.round(box.width), height: box.height };
      }),
    );
    expect(rows.map((row) => row.text)).toEqual(["Apple ile devam et", "Google ile devam et", "E-posta ile devam et"]);
    for (const row of rows) {
      expect(row.height).toBeGreaterThanOrEqual(48);
      expect(row.width).toBe(rows[0].width);
    }
    await bottomButtonsCovered(page);
    await noHorizontalOverflow(page);
    await page.screenshot({ path: "test-results/giris-saglayicilari-ios-390.png" });

    await page.unroute("**/api/mobile/config**");
    await mockMobileConfig(page, { google: true, apple: false });
    await page.reload();
    await expect(flow).toHaveAttribute("data-step", "0", { timeout: 30_000 });
    await flow.getByRole("button", { name: /Giriş yap/ }).click();
    await expect(sheet.getByRole("button", { name: "E-posta ile devam et" })).toBeVisible();
    await waitSheetSettled(sheet);
    expect(await sheet.locator("button.sb").evaluateAll((nodes) => nodes.map((node) => node.textContent?.trim()))).toEqual([
      "E-posta ile devam et",
    ]);
  });
});
