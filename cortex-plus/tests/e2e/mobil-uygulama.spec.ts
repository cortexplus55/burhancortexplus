import { expect, test, type Page } from "@playwright/test";

/*
  Mobil uygulama, Aşama 1 (26 Kasım 2026): sitenin uygulama içindeki hâli, uygulamanın tarayıcı kimliğiyle
  ("CortexPlusApp/1 (android|ios)"). Köprü yokken eklentiler web yedekleriyle çalışır (tercihler localStorage'da).
  - İlk açılış akışı yalnız uygulamada, bir kez; seviye seçimi profile yazılır; telefonda taşma yok, dokunma ≥ 44 px.
  - Bağlantı kopunca üstte "Bağlantı koptu — tekrar dene", gelince kalkar.
  - Girişte Google düğmesi yerine uygulama notu; "Tarayıcıda aç" şeridi yok.
  - iOS'ta görünüm alanı viewport-fit=cover alır; tarayıcıda hiçbir şey değişmez.
*/

const APP_ANDROID =
  "Mozilla/5.0 (Linux; Android 15; Pixel 8; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/141.0 Mobile Safari/537.36 CortexPlusApp/1 (android)";
const APP_IOS =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 CortexPlusApp/1 (ios)";
const ONBOARDING_STORAGE = "CapacitorStorage.cp.native.onboarding.v1";

async function mockOnboardingApi(page: Page, saved: unknown[]) {
  await page.route("**/api/app/onboarding", async (route) => {
    if (route.request().method() === "POST") {
      saved.push(route.request().postDataJSON());
      await route.fulfill({ json: { ok: true } });
      return;
    }
    await route.fulfill({ json: { gradeLevel: null, learningGoal: null, firstName: "Deniz", voiceTutor: false } });
  });
}

async function noHorizontalOverflow(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
}

async function smallTargets(page: Page, selector: string) {
  return page.evaluate((sel) => {
    return [...document.querySelectorAll<HTMLElement>(sel)]
      .filter((node) => node.offsetParent !== null)
      .map((node) => ({ text: node.textContent?.trim() ?? "", height: node.getBoundingClientRect().height }))
      .filter((item) => item.height < 44);
  }, selector);
}

test.describe("uygulama içinde (Android)", () => {
  test.use({ userAgent: APP_ANDROID, viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test("ilk açılış: seviye → ilk adım → bildirim; bir kez", async ({ page }) => {
    const saved: unknown[] = [];
    await mockOnboardingApi(page, saved);
    await page.goto("/e2e/ana-ekran");
    await expect(page.locator("html")).toHaveClass(/cx-native/);
    const dialog = page.getByRole("dialog", { name: "Hangi sınava hazırlanıyorsun?" });
    await expect(dialog).toBeVisible({ timeout: 30_000 });
    await expect(dialog.getByText("Hoş geldin Deniz!")).toBeVisible();
    await noHorizontalOverflow(page);
    expect(await smallTargets(page, ".cx-nob button")).toEqual([]);

    await dialog.getByRole("radio", { name: /Lise \/ YKS/ }).click();
    await dialog.getByRole("radio", { name: "11. sınıf · YKS" }).click();
    await dialog.getByRole("button", { name: "Devam et" }).click();
    await expect(page.getByRole("heading", { name: "İlk adımı şimdi at" })).toBeVisible();
    expect(saved).toEqual([{ group: "lise", choice: "11" }]);
    // Ses bu öğrenciye açık değil: yazılı öğretmen seçeneği.
    await expect(page.getByText("Öğretmenine sor", { exact: true })).toBeVisible();
    await noHorizontalOverflow(page);

    await page.getByRole("button", { name: "Bu adımı geç" }).click();
    await expect(page.getByRole("heading", { name: "Hatırlatmaları açalım mı?" })).toBeVisible();
    await expect(page.getByText("Gece 22:00 ile sabah 08:00 arası hatırlatma göndermeyiz.")).toBeVisible();
    expect(await smallTargets(page, ".cx-nob button")).toEqual([]);
    await page.getByRole("button", { name: "Şimdi değil" }).click();
    await expect(page.locator("[data-native-onboarding]")).toHaveCount(0);
    expect(await page.evaluate((key) => window.localStorage.getItem(key), ONBOARDING_STORAGE)).toBe("1");

    await page.reload();
    await expect(page.locator("html")).toHaveClass(/cx-native/);
    await page.waitForTimeout(1500);
    await expect(page.locator("[data-native-onboarding]")).toHaveCount(0);
  });

  test("bağlantı kopunca çubuk çıkar, gelince kalkar", async ({ page, context }) => {
    await page.addInitScript((key) => window.localStorage.setItem(key, "1"), ONBOARDING_STORAGE);
    await page.goto("/e2e/ana-ekran");
    await expect(page.locator("html")).toHaveClass(/cx-native/);
    await page.waitForTimeout(800);
    await context.setOffline(true);
    const bar = page.locator("[data-offline-bar]");
    await expect(bar).toBeVisible();
    await expect(bar).toContainText("Bağlantı koptu — tekrar dene");
    const retry = bar.getByRole("button", { name: "Tekrar dene" });
    // Çubuk giriş hareketiyle ve yazı tipi yüklenirken yerleşir; ölçü yerleşince alınır (şart aynı: 44 px).
    await expect.poll(async () => (await retry.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
    await noHorizontalOverflow(page);
    await context.setOffline(false);
    await expect(bar).toHaveCount(0);
  });

  test("girişte Google yerine uygulama notu; tarayıcıda aç şeridi yok", async ({ page }) => {
    // Misafir karşılaması (4 Aralık 2026) bu testin konusu değil.
    await page.addInitScript(() => window.localStorage.setItem("cp.native.guest-intro.v1", "1"));
    await page.goto("/giris");
    await expect(page.getByText("Uygulamada e-posta ve şifrenle giriş yapılıyor.", { exact: false })).toBeVisible({
      timeout: 30_000,
    });
    await expect(page.getByRole("link", { name: "Şifremi unuttum" }).first()).toBeVisible();
    await expect(page.getByRole("button", { name: /Google/ })).toHaveCount(0);
    await expect(page.getByText("Tarayıcıda Aç", { exact: false })).toHaveCount(0);
  });
});

/*
  İlk açılış akışı (v2: 6 Aralık 2026; 12 adım: 10 Aralık 2026). Adım `data-step`ten okunur, plan adımının iki yüzü
  (kuruluyor / hazır) `data-phase`ten; geçiş sürerken gelen dokunuş yok sayıldığı için her ilerleme adım değişene kadar
  yeniden denenir.
*/
async function firstRunStep(page: Page, step: number, act: () => Promise<void>, timeout = 20_000) {
  const flow = page.locator(".cpfr");
  await expect(async () => {
    if ((await flow.getAttribute("data-step")) !== String(step)) await act();
    await expect(flow).toHaveAttribute("data-step", String(step), { timeout: 2_500 });
  }).toPass({ timeout });
}

/**
 * Kayıt sayfasında yaş ve iki okumalı onay. Okuma penceresi akışın üstünde görünür olmalı (uygulamada akış açıkken
 * arkadaki sayfa gizlenir; pencere bu kuraldan muaf).
 */
async function giveSignupConsent(page: Page) {
  const sheet = page.locator(".cpfr").getByRole("dialog", { name: "Planını kaydet" });
  await sheet.getByRole("radio", { name: "18 yaşında ya da büyüğüm" }).check();
  for (const name of [/KVKK Aydınlatma Metni'ni okudum/, /Kullanım Koşulları'nı okudum/]) {
    await sheet.getByRole("checkbox", { name }).click();
    const reader = page.locator(".cp-legal-dialog");
    await expect(reader).toBeVisible();
    const box = await reader.boundingBox();
    expect(box!.height).toBeGreaterThan(200);
    await reader.locator(".cp-legal-dialog-body").evaluate((node) => {
      node.scrollTop = node.scrollHeight;
    });
    await reader.getByRole("button", { name: "Okudum, onaylıyorum" }).click();
    await expect(reader).toHaveCount(0);
    await expect(sheet.getByRole("checkbox", { name })).toHaveAttribute("aria-checked", "true");
  }
}

async function walkFirstRunToReady(page: Page) {
  const flow = page.locator(".cpfr");
  // Geliştirme sunucusunun sol alttaki göstergesi "Atla" düğmesinin üstüne biner; üretim derlemesinde yoktur.
  await page.addStyleTag({ content: "nextjs-portal { display: none !important; }" });
  const button = (name: string | RegExp) => flow.getByRole("button", { name }).first();
  const next = () => flow.locator(".bot .cta").click({ timeout: 2_000 });
  const skip = () => button(/^Atla$/).click({ timeout: 2_000 });
  await firstRunStep(page, 1, () => button("25 Kredi Hediye · Hemen Başla").click({ timeout: 2_000 }));
  await flow.getByLabel("Adın").fill("Deniz");
  // Tanışma ara ekranı yok: ad ekranından doğrudan hedefe.
  await firstRunStep(page, 2, next);
  await button(/Lise & Yazılı/).click();
  await firstRunStep(page, 3, next);
  await button(/12\. sınıf/).click();
  await firstRunStep(page, 4, next);
  // Sınava kalan + dersler ve hocanın kuralı atlanabilir.
  for (const step of [5, 6]) await firstRunStep(page, step, skip);
  await firstRunStep(page, 7, next);
  // Parmakla kaydırılır; klavye ve ekran okuyucu tek basışla kilitler.
  await firstRunStep(page, 8, async () => {
    await button("Hedefimi kilitle").focus();
    await page.keyboard.press("Enter");
  });
  await firstRunStep(page, 9, next);
  await firstRunStep(page, 10, next);
  await firstRunStep(page, 11, skip);
  // Plan kuruluyor (~6 sn), sonra kurdele perdesiyle plan kartı.
  await expect(flow).toHaveAttribute("data-phase", "plan", { timeout: 20_000 });
  await expect(flow.getByRole("heading", { name: /Deniz, planın\s+hazır/ })).toBeVisible();
}

test.describe("ilk açılış akışı v2 (Android, 6 Aralık 2026)", () => {
  test.use({ userAgent: APP_ANDROID, viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test("karşılama → sorular → plan → kayıt sayfanın içinde: onaylar, eksik vurgusu, e-postayla hesap isteği", async ({ page }) => {
    test.setTimeout(150_000);
    await page.goto("/kayit");
    const flow = page.locator(".cpfr");
    await expect(flow).toHaveAttribute("data-step", "0", { timeout: 30_000 });
    await expect(flow.getByRole("heading", { name: /Notunu yükle/ })).toBeVisible();
    for (const name of ["25 Kredi Hediye · Hemen Başla", /Giriş yap/]) {
      const box = await flow.getByRole("button", { name }).first().boundingBox();
      expect(box!.height, String(name)).toBeGreaterThanOrEqual(44);
    }
    await noHorizontalOverflow(page);
    await walkFirstRunToReady(page);
    await noHorizontalOverflow(page);
    expect(await flow.evaluate((node) => node.scrollLeft)).toBe(0);
    await flow.getByRole("button", { name: "Planımı kaydet" }).click();
    // Kayıt sayfası (10 Aralık 2026, PR-2): başlık, profil satırı, yaş ve iki okumalı onay, giriş düğmeleri. Apple /
    // Google yalnız MOBILE_NATIVE_OAUTH açıkken; e-posta her zaman. Kayıt sihirbazı açılmaz.
    const sheet = flow.getByRole("dialog", { name: "Planını kaydet" });
    await expect(sheet.getByRole("heading", { name: /Çalışma planını\s+kaydet/ })).toBeVisible();
    const create = sheet.getByRole("button", { name: "E-posta ile devam et" });
    await expect(create).toBeVisible();
    expect((await create.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await create.click();
    // Onaysız: kayıt görünümü açılmaz, yaş satırı vurgulanır.
    await expect(sheet.locator('[data-row="age"]')).toHaveAttribute("data-missing", "true");
    await expect(sheet.getByRole("button", { name: "Hesabımı aç" })).toHaveCount(0);
    await giveSignupConsent(page);
    await expect(sheet.locator("[data-missing]")).toHaveCount(0);
    await create.click();
    const requests: Record<string, unknown>[] = [];
    await page.route("**/api/auth/signup", async (route) => {
      requests.push(route.request().postDataJSON());
      await route.fulfill({ status: 409, json: { error: "Bu e-postayla daha önce hesap açılmış." } });
    });
    await sheet.getByLabel("E-posta").fill("deniz@example.com");
    await sheet.getByLabel("Şifre", { exact: true }).fill("Guclu1234");
    await sheet.getByRole("button", { name: "Hesabımı aç" }).click();
    await expect(sheet.getByRole("alert")).toHaveText("Bu e-postayla daha önce hesap açılmış.");
    expect(requests).toHaveLength(1);
    expect(requests[0]).toMatchObject({
      email: "deniz@example.com",
      fullName: "Deniz",
      gradeLevel: "12. sınıf",
      learningGoal: "Okul sınavları",
      termsAccepted: true,
      kvkkAccepted: true,
      ageConfirmed: true,
    });
    // Sayfa açık kalır; kayıt sihirbazına gidilmedi.
    await expect(flow).toHaveCount(1);
    expect(new URL(page.url()).pathname).toBe("/kayit");
    await noHorizontalOverflow(page);
  });

  test("hareket azaltmada akış anında ilerler; örnek ders girişsiz açılır, veli ödeme satırı görünmez", async ({ page }) => {
    test.setTimeout(120_000);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/kayit");
    const flow = page.locator(".cpfr");
    await expect(flow).toHaveAttribute("data-step", "0", { timeout: 30_000 });
    await walkFirstRunToReady(page);
    const sample = flow.getByRole("button", { name: "Kaydetmeden önce örnek dersi incele" });
    expect((await sample.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await sample.click();
    await expect(page).toHaveURL(/\/ornek/, { timeout: 30_000 });
    await expect(page.getByTestId("advantage-compact")).toBeVisible({ timeout: 30_000 });
    const veli = page.locator("[data-testid=advantage-compact] [data-web-only]");
    expect(await veli.count()).toBeGreaterThan(0);
    await expect(veli.first()).toBeHidden();
    await page.goto("/kayit");
    await page.waitForLoadState("domcontentloaded");
    await expect(page.locator(".cpfr")).toHaveCount(0);
  });

  test("karşılamadan \"Giriş yap\": e-posta girişi sayfanın içinde; şifremi unuttum çıkar ve akış bir daha açılmaz", async ({ page }) => {
    await page.goto("/kayit");
    const flow = page.locator(".cpfr");
    await expect(flow).toHaveAttribute("data-step", "0", { timeout: 30_000 });
    await page.addStyleTag({ content: "nextjs-portal { display: none !important; }" });
    await flow.getByRole("button", { name: /Giriş yap/ }).click();
    const sheet = flow.getByRole("dialog", { name: "Giriş yap" });
    await expect(sheet.getByRole("heading", { name: /Tekrar\s+hoş\s+geldin/ })).toBeVisible();
    await sheet.getByRole("button", { name: "E-posta ile devam et" }).click();
    // Web giriş sayfasına düşmez (10 Aralık 2026, PR-1).
    await expect(sheet.getByRole("heading", { name: /E-postanla\s+giriş\s+yap/ })).toBeVisible();
    await expect(page).toHaveURL(/\/kayit/);
    await sheet.getByRole("button", { name: "Şifremi unuttum" }).click();
    await expect(page).toHaveURL(/\/sifremi-unuttum/, { timeout: 30_000 });
    await expect(page.locator(".cpfr")).toHaveCount(0);
  });

  test("uygulamada davet kodu kayda taşınır", async ({ page }) => {
    await page.addInitScript(() => window.localStorage.setItem("cp.native.guest-intro.v1", "1"));
    await page.goto("/?ref=DAVET42&utm_source=afis");
    await expect(page).toHaveURL(/\/kayit\?ref=DAVET42$/);
  });
});

/*
  Açılış ve giriş kırıkları (10 Aralık 2026, PR-1; Android ekran kaydından): ana düğme ilk boyamadan en geç 600 ms
  sonra; "Giriş yap" sayfası tek konumda, arka plan kilitli, kapanınca düğme yerinde; e-posta girişi uygulama
  görünümünde ve klavye açılınca düğme görünür; çerez bandı uygulamada yok; hesabı olan öğrenciye eski karşılama
  yok; bildirim adımı izin asılı kalsa da kapanır.
*/
const FIRST_RUN_SEEN = "cp.native.first-run.v2";

/** Akış ve ana düğme ilk görüldükleri anı (performance.now) kaydeder. */
async function watchFirstPaint(page: Page) {
  await page.addInitScript(() => {
    const marks = { flow: 0, cta: 0, link: 0 };
    (window as unknown as { __cpfrMarks: typeof marks }).__cpfrMarks = marks;
    const visible = (node: Element | null) => {
      if (!node) return false;
      const box = node.getBoundingClientRect();
      if (box.width < 1 || box.height < 1) return false;
      const style = getComputedStyle(node);
      return style.visibility !== "hidden" && Number(style.opacity) > 0.95 && !(node as HTMLButtonElement).disabled;
    };
    const tick = () => {
      const now = performance.now();
      if (!marks.flow && document.querySelector(".cpfr")) marks.flow = now;
      if (!marks.cta && visible(document.querySelector(".cpfr .bot .cta"))) marks.cta = now;
      if (!marks.link && visible(document.querySelector(".cpfr .bot .lk"))) marks.link = now;
      if (!marks.cta || !marks.link) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
}

for (const size of [
  { width: 360, height: 800 },
  { width: 390, height: 844 },
]) {
  test.describe(`açılış ve giriş kırıkları (${size.width}×${size.height})`, () => {
    test.use({ userAgent: APP_ANDROID, viewport: size, hasTouch: true, isMobile: true });

    test("ana düğme ve 'Giriş yap' ilk boyamadan en geç 600 ms sonra görünür", async ({ page }) => {
      await watchFirstPaint(page);
      await page.goto("/kayit");
      const flow = page.locator(".cpfr");
      await expect(flow).toHaveAttribute("data-step", "0", { timeout: 30_000 });
      await expect(flow.locator(".bot .cta")).toBeVisible();
      const marks = await page.evaluate(() => (window as unknown as { __cpfrMarks: { flow: number; cta: number; link: number } }).__cpfrMarks);
      expect(marks.flow).toBeGreaterThan(0);
      expect(marks.cta - marks.flow).toBeLessThanOrEqual(600);
      expect(marks.link - marks.flow).toBeLessThanOrEqual(600);
      // Akışın altındaki kayıt sayfası çizilmez (ekran kartı bütçesi).
      expect(await page.locator("body > main, body > div:not(.cpfr)").evaluateAll((nodes) => nodes.filter((node) => getComputedStyle(node).visibility !== "hidden").length)).toBe(0);
    });

    test("'Giriş yap' sayfası altta, tek hareketle açılır; arka plan kilitli; kapanınca ana düğme yerinde", async ({ page }) => {
      await page.goto("/kayit");
      const flow = page.locator(".cpfr");
      await expect(flow).toHaveAttribute("data-step", "0", { timeout: 30_000 });
      await page.addStyleTag({ content: "nextjs-portal { display: none !important; }" });
      const opener = flow.getByRole("button", { name: /Giriş yap/ });
      await opener.click();
      const sheet = flow.getByRole("dialog", { name: "Giriş yap" });
      await expect(sheet).toBeVisible();
      await page.waitForTimeout(500);
      const box = (await sheet.boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(size.width + 0.5);
      expect(Math.abs(box.x - (size.width - box.x - box.width))).toBeLessThanOrEqual(1);
      expect(box.y + box.height).toBeGreaterThan(size.height - 40);
      // Sayfa her şeyin üstünde; arka plan etkileşime kapalı.
      const topmost = await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.closest(".sheet") !== null, { x: box.x + box.width / 2, y: box.y + 30 });
      expect(topmost).toBe(true);
      for (const part of [".st", ".bot"]) expect(await flow.locator(part).first().getAttribute("inert")).not.toBeNull();
      await noHorizontalOverflow(page);
      await page.keyboard.press("Escape");
      await expect(sheet).toHaveCount(0);
      await expect(flow.locator(".scrim")).toHaveCount(0);
      await expect(flow.locator(".bot .cta")).toBeVisible();
      expect(await flow.locator(".bot").getAttribute("inert")).toBeNull();
      await expect(opener).toBeFocused();
      // İkinci açılış da aynı yerde.
      await opener.click();
      await expect(sheet).toBeVisible();
      await page.waitForTimeout(500);
      const again = (await sheet.boundingBox())!;
      expect(Math.abs(again.x - box.x)).toBeLessThanOrEqual(1);
      expect(Math.abs(again.y - box.y)).toBeLessThanOrEqual(1);
    });

    test("e-posta girişi uygulama görünümünde; klavye açılınca alan ve düğme görünür", async ({ page }) => {
      await page.goto("/kayit");
      const flow = page.locator(".cpfr");
      await expect(flow).toHaveAttribute("data-step", "0", { timeout: 30_000 });
      await page.addStyleTag({ content: "nextjs-portal { display: none !important; }" });
      await flow.getByRole("button", { name: /Giriş yap/ }).click();
      await flow.getByRole("button", { name: "E-posta ile devam et" }).click();
      const sheet = flow.getByRole("dialog", { name: "Giriş yap" });
      const email = sheet.getByRole("textbox", { name: "E-posta" });
      await expect(email).toBeFocused();
      await email.fill("ogrenci@example.com");
      await sheet.getByLabel("Şifre", { exact: true }).fill("Sifre1234!");
      // Android klavyesi: görünüm küçülür (resizes-content).
      await page.setViewportSize({ width: size.width, height: Math.round(size.height * 0.55) });
      await page.waitForTimeout(400);
      const submit = sheet.getByRole("button", { name: "Giriş yap" });
      const button = (await submit.boundingBox())!;
      expect(button.y).toBeGreaterThanOrEqual(0);
      expect(button.y + button.height).toBeLessThanOrEqual(Math.round(size.height * 0.55));
      await expect(page).toHaveURL(/\/kayit/);
      await expect(page.getByText("Ücretsiz dene")).toHaveCount(0);
    });

    test("kayıt sayfası: onaylar sayfanın içinde, eksik satır görünür, kayıt görünümünde klavyede düğme görünür", async ({ page }, testInfo) => {
      test.setTimeout(150_000);
      await page.goto("/kayit");
      await expect(page.locator(".cpfr")).toHaveAttribute("data-step", "0", { timeout: 30_000 });
      await walkFirstRunToReady(page);
      const flow = page.locator(".cpfr");
      await flow.getByRole("button", { name: "Planımı kaydet" }).click();
      const sheet = flow.getByRole("dialog", { name: "Planını kaydet" });
      await expect(sheet).toBeVisible();
      await page.waitForTimeout(500);
      await page.screenshot({ path: testInfo.outputPath(`kayit-sayfasi-${size.width}.png`) });
      await sheet.getByRole("button", { name: "E-posta ile devam et" }).click();
      const missing = sheet.locator('[data-row="age"]');
      await expect(missing).toHaveAttribute("data-missing", "true");
      // Vurgulanan satır görünür alanda (sayfa oraya kayar).
      await expect(missing).toBeInViewport();
      await expect(sheet.getByRole("alert")).toBeVisible();
      await page.screenshot({ path: testInfo.outputPath(`kayit-eksik-${size.width}.png`) });
      // Dokunma hedefleri: yaş seçenekleri, onay satırları, düğmeler.
      expect(await smallTargets(page, ".cpfr .sheet button.sb, .cpfr .sheet .cp-age-choice, .cpfr .sheet .cp-legal-row")).toEqual([]);
      await giveSignupConsent(page);
      await page.screenshot({ path: testInfo.outputPath(`kayit-onaylandi-${size.width}.png`) });
      await sheet.getByRole("button", { name: "E-posta ile devam et" }).click();
      const email = sheet.getByLabel("E-posta");
      await expect(email).toBeVisible();
      await email.focus();
      // Klavye: görünür alan küçülür, sayfa onun üstüne çıkar; düğme görünür kalır.
      await page.setViewportSize({ width: size.width, height: Math.round(size.height * 0.55) });
      await page.evaluate(() => window.visualViewport?.dispatchEvent(new Event("resize")));
      await expect(sheet.getByRole("button", { name: "Hesabımı aç" })).toBeInViewport();
      await page.screenshot({ path: testInfo.outputPath(`kayit-eposta-klavye-${size.width}.png`) });
      await page.setViewportSize(size);
      await noHorizontalOverflow(page);
    });

    test("çerez bandı uygulamada yok, analitik yüklenmez; giriş sayfasında pazarlama başlığı yok", async ({ browser }) => {
      // Tercih çerezi olmayan temiz tarayıcı: web'de bant burada çıkardı.
      const context = await browser.newContext({ userAgent: APP_ANDROID, viewport: size, hasTouch: true, isMobile: true, storageState: { cookies: [], origins: [] } });
      const page = await context.newPage();
      const analytics: string[] = [];
      page.on("request", (request) => {
        if (/posthog/i.test(request.url())) analytics.push(request.url());
      });
      await page.addInitScript((key) => window.localStorage.setItem(key, "1"), FIRST_RUN_SEEN);
      await page.goto("/giris");
      await expect(page.getByRole("heading", { name: "Tekrar hoş geldin" })).toBeVisible({ timeout: 30_000 });
      await page.waitForTimeout(1500);
      await expect(page.locator("[data-cookie-banner]")).toHaveCount(0);
      await expect(page.getByRole("link", { name: "Ücretsiz dene" })).toBeHidden();
      await expect(page.getByRole("link", { name: "Ana sayfaya dön" })).toBeHidden();
      await noHorizontalOverflow(page);
      await page.goto("/kayit");
      await page.waitForTimeout(1500);
      await expect(page.locator("[data-cookie-banner]")).toHaveCount(0);
      expect(analytics).toEqual([]);
      await context.close();
    });

    test("hazırlığı olan hesapta eski karşılama açılmaz", async ({ page }) => {
      await page.route("**/api/app/onboarding", (route) =>
        route.fulfill({ json: { gradeLevel: null, learningGoal: null, firstName: "Deniz", voiceTutor: false, hasPrep: true, verified: true } }),
      );
      await page.goto("/e2e/ana-ekran");
      await expect(page.locator("html")).toHaveClass(/cx-native/);
      await expect(page.locator(".cp-sor-root").first()).toBeVisible({ timeout: 30_000 });
      await page.waitForTimeout(1500);
      await expect(page.getByText("Hangi sınava hazırlanıyorsun?")).toHaveCount(0);
      await expect(page.locator("[data-native-onboarding]")).toHaveCount(0);
      await expect(page.locator("[data-native-onboarding-cover]")).toHaveCount(0);
    });

    test("bildirim izni asılı kalsa da 'Şimdi değil' kapatır; cevap gelmezse akış kendiliğinden kapanır", async ({ page }) => {
      // Köprü taklidi: bildirim izni "sorulabilir", izin isteği ve kayıt hiç cevap vermez.
      await page.addInitScript(() => {
        (window as unknown as { Capacitor: unknown }).Capacitor = {
          PluginHeaders: [
            {
              name: "PushNotifications",
              methods: ["checkPermissions", "requestPermissions", "register"].map((name) => ({ name, rtype: "promise" })),
            },
          ],
          nativePromise: (plugin: string, method: string) =>
            plugin === "PushNotifications" && method === "checkPermissions" ? Promise.resolve({ receive: "prompt" }) : new Promise(() => undefined),
        };
      });
      await page.route("**/api/app/onboarding", (route) =>
        route.fulfill({ json: { gradeLevel: "12. sınıf", learningGoal: "YKS hazırlık", firstName: "Deniz", voiceTutor: false, hasPrep: true, verified: true } }),
      );
      await page.goto("/e2e/ana-ekran");
      const dialog = page.locator("[data-native-onboarding]");
      await expect(dialog.getByRole("heading", { name: "Hatırlatmaları açalım mı?" })).toBeVisible({ timeout: 30_000 });
      // Hesabı tanıdığımız öğrenciye seviye sorulmaz.
      await expect(page.getByText("Hangi sınava hazırlanıyorsun?")).toHaveCount(0);
      await dialog.getByRole("button", { name: "Bildirimleri aç" }).click();
      const notNow = dialog.getByRole("button", { name: "Şimdi değil" });
      await expect(notNow).toBeEnabled();
      await notNow.click();
      await expect(dialog).toHaveCount(0);

      // Aynı cihazda yeniden: bu kez izin cevapsız kalır, en geç ~3 sn'de akış kapanır.
      await page.evaluate(() => {
        window.localStorage.removeItem("CapacitorStorage.cp.native.onboarding.v1");
        window.localStorage.removeItem("cp.native.onboarding.done");
      });
      await page.reload();
      await expect(dialog.getByRole("heading", { name: "Hatırlatmaları açalım mı?" })).toBeVisible({ timeout: 30_000 });
      await dialog.getByRole("button", { name: "Bildirimleri aç" }).click();
      await expect(dialog).toHaveCount(0, { timeout: 6_000 });
    });
  });
}

test.describe("uygulama içinde (iOS)", () => {
  test.use({ userAgent: APP_IOS, viewport: { width: 390, height: 844 } });

  test("alt güvenli alan için viewport-fit=cover", async ({ page }) => {
    await page.addInitScript((key) => window.localStorage.setItem(key, "1"), ONBOARDING_STORAGE);
    await page.goto("/e2e/ana-ekran");
    await expect(page.locator("html")).toHaveAttribute("data-native-platform", "ios");
    // Üretim derlemesinde iki görünüm alanı etiketi olabiliyor: hepsi düzeltilmiş olmalı.
    await page.waitForLoadState("load");
    const contents = await page
      .locator('meta[name="viewport"]')
      .evaluateAll((metas) => metas.map((meta) => meta.getAttribute("content") ?? ""));
    expect(contents.length).toBeGreaterThan(0);
    for (const content of contents) expect(content).toContain("viewport-fit=cover");
  });
});

test.describe("tarayıcıda (web)", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("giriş sayfasında pazarlama kabuğu ve çerez bandı bugünkü gibi", async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, storageState: { cookies: [], origins: [] } });
    const page = await context.newPage();
    await page.goto("/giris");
    await expect(page.getByRole("heading", { name: "Tekrar hoş geldin" })).toBeVisible({ timeout: 30_000 });
    await expect(page.getByRole("link", { name: "Ücretsiz dene" })).toBeVisible();
    await expect(page.locator("[data-cookie-banner]")).toBeVisible({ timeout: 10_000 });
    await context.close();
  });

  test("açılış akışı, uygulama sınıfı ve viewport değişikliği yok", async ({ page }) => {
    await page.goto("/e2e/ana-ekran");
    await expect(page.locator(".cp-sor-root").first()).toBeVisible({ timeout: 30_000 });
    await page.waitForTimeout(1200);
    await expect(page.locator("[data-native-onboarding]")).toHaveCount(0);
    await expect(page.locator("html")).not.toHaveClass(/cx-native/);
    const contents = await page
      .locator('meta[name="viewport"]')
      .evaluateAll((metas) => metas.map((meta) => meta.getAttribute("content") ?? ""));
    for (const content of contents) expect(content).not.toContain("viewport-fit");
  });
});

for (const [width, height, userAgent, motion] of [
  [320, 568, APP_IOS, "no-preference"],
  [320, 568, APP_IOS, "reduce"],
  [360, 640, APP_ANDROID, "no-preference"],
  [375, 667, APP_IOS, "reduce"],
] as const) {
  test.describe(`kısa telefon (${width}×${height}, ${motion})`, () => {
    test.use({ userAgent, viewport: { width, height }, hasTouch: true, isMobile: true, contextOptions: { reducedMotion: motion } });

    test("karşılama başlığı ve açıklaması ilk ekrana tam sığar", async ({ page }) => {
      await page.goto("/kayit");
      const flow = page.locator(".cpfr");
      await expect(flow).toHaveAttribute("data-step", "0", { timeout: 30_000 });
      await expect(flow.getByRole("heading", { name: /Notunu yükle/ })).toBeVisible();
      await page.evaluate(() => document.fonts.ready.then(() => true));
      await expect(flow.locator(".scr .h1")).toBeInViewport({ ratio: 1 });
      await expect(flow.locator(".scr .sub")).toBeInViewport({ ratio: 1 });
      const title = (await flow.locator(".h1").boundingBox())!;
      const card = (await flow.locator(".gc").last().boundingBox())!;
      expect(card.y + card.height).toBeLessThanOrEqual(title.y);
      for (const target of [flow.locator(".bot .cta"), flow.locator(".bot .lk"), flow.locator(".fr-preview-link")]) {
        await expect(target).toBeInViewport({ ratio: 1 });
        expect((await target.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      }
      await noHorizontalOverflow(page);
    });
  });
}
