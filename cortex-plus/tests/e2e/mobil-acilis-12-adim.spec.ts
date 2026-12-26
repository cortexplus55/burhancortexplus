import { expect, test, type Page, type TestInfo } from "@playwright/test";

/*
  Mobil ilk açılış, 12 adım (10 Aralık 2026). Uygulama kimliğiyle 375 × 667 ve 390 × 844'te akış baştan sona yürünür;
  her adımda: ekran yana taşmaz, ana düğme ekranda, dokunulan öğeler en az 44 px. Sınav & dersler ekranı tek ekranda;
  karşılama başlığı açık kâğıt üzerinde koyu tonda. Her adımın görüntüsü test çıktısına eklenir.
*/

const APP_IOS =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 CortexPlusApp/1 (ios)";

async function stepIs(page: Page, step: number, act: () => Promise<void>) {
  const flow = page.locator(".cpfr");
  await expect(async () => {
    if ((await flow.getAttribute("data-step")) !== String(step)) await act();
    await expect(flow).toHaveAttribute("data-step", String(step), { timeout: 2_500 });
  }).toPass({ timeout: 20_000 });
}

/** Adım ekranı yana taşmıyor, ana düğme görünür alanda, görünen düğmeler en az 44 px. */
async function checkScreen(page: Page, info: TestInfo, label: string) {
  // Giriş animasyonları (en uzunu ~1,2 sn) otursun.
  await page.waitForTimeout(1300);
  const report = await page.evaluate(() => {
    const width = window.innerWidth;
    const height = window.innerHeight;
    const scr = document.querySelector<HTMLElement>(".cpfr .st .scr");
    const wide = scr ? scr.scrollWidth - scr.clientWidth : 0;
    // Bilerek yana kayan şerit (10. adımın karakter kartları, 10 Aralık 2026): kartlar kaydırma için ekranın
    // kenarından taşar; şeridin kendisi ekrana sığmalı (aşağıda), içindeki kartlar sayılmaz.
    const carousel = document.querySelector<HTMLElement>("[data-character-carousel]");
    const outside = [...document.querySelectorAll<HTMLElement>(".cpfr .st *, .cpfr .bot *, .cpfr .top *")]
      .filter((node) => node.offsetParent !== null && !carousel?.contains(node))
      .map((node) => ({ node, box: node.getBoundingClientRect() }))
      .filter(({ box }) => box.width > 0 && (box.left < -0.5 || box.right > width + 0.5))
      .map(({ node }) => `${node.tagName}.${node.className}`);
    const small = [...document.querySelectorAll<HTMLElement>(".cpfr button")]
      .filter((node) => node.offsetParent !== null && !node.closest(".sheet"))
      .map((node) => {
        const box = node.getBoundingClientRect();
        // Görünür ölçüsü küçük ama dokunma alanı genişletilmiş düğmeler: ".hit" ::after (−4 px), ".tc" ::before (−5 px).
        const pad = node.classList.contains("hit") ? 8 : node.classList.contains("tc") ? 10 : 0;
        return { text: (node.getAttribute("aria-label") || node.textContent || "").trim().slice(0, 30), height: box.height + pad };
      })
      .filter((item) => item.height < 44);
    const cta = document.querySelector<HTMLElement>(".cpfr .bot .cta");
    const ctaBottom = cta ? cta.getBoundingClientRect().bottom : 0;
    if (carousel) {
      const box = carousel.getBoundingClientRect();
      if (box.left < -0.5 || box.right > width + 0.5) outside.push("şerit ekrana sığmıyor");
    }
    return { wide, outside, small, ctaBottom, height };
  });
  await info.attach(label, { body: await page.screenshot(), contentType: "image/png" });
  expect(report.wide, `${label}: ekran yana kayıyor`).toBeLessThanOrEqual(1);
  expect(report.outside, `${label}: taşan öğe`).toEqual([]);
  expect(report.small, `${label}: 44 px altı düğme`).toEqual([]);
  if (report.ctaBottom) expect(report.ctaBottom, `${label}: ana düğme ekranda`).toBeLessThanOrEqual(report.height);
}

test.describe("küçük telefonda hedef seçimi", () => {
  test.use({ userAgent: APP_IOS, viewport: { width: 320, height: 568 }, hasTouch: true, isMobile: true });

  test("beş hedef kaydırmadan görünür, genel öğrenme doğrudan onayları açar", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/kayit");
    const flow = page.locator(".cpfr");
    await expect(flow).toHaveAttribute("data-step", "0", { timeout: 30_000 });
    await page.addStyleTag({ content: "nextjs-portal { display: none !important; } .cpfr { --fr-top: 31px; }" });
    await stepIs(page, 1, () => flow.locator(".bot .cta").tap());
    await flow.getByLabel("Adın").fill("Deniz");
    await stepIs(page, 2, () => flow.getByLabel("Adın").press("Enter"));
    await page.evaluate(() => document.fonts.ready);
    const options = flow.locator(".goal-options button");
    await expect(options).toHaveCount(5);
    for (const option of await options.all()) await expect(option).toBeInViewport({ ratio: 1 });
    await flow.getByRole("button", { name: /Bir konu öğrenmek istiyorum/ }).tap();
    await flow.locator(".bot .cta").tap();
    const sheet = flow.getByRole("dialog", { name: "Öğrenmeye başla" });
    await expect(sheet).toBeVisible();
    await expect(sheet.locator('[data-row="grade"]')).toHaveCount(0);
    await expect(sheet.locator('[data-row="age"]')).toBeVisible();
    // Yaş simgesinin etrafındaki kart da dokunmayı kabul etmeli.
    const choices = sheet.locator(".cp-age-choice");
    expect(await choices.count()).toBeGreaterThanOrEqual(2);
    for (const choice of await choices.all()) {
      const box = await choice.boundingBox();
      expect(box!.width).toBeGreaterThanOrEqual(44);
      expect(box!.height).toBeGreaterThanOrEqual(44);
    }
    const adult = choices.filter({ hasText: "18 yaşında ya da büyüğüm" });
    await adult.locator("span").tap();
    await expect(adult.locator("input")).toBeChecked();
  });
});

for (const viewport of [
  { width: 375, height: 667 },
  { width: 390, height: 844 },
]) {
  test.describe(`ilk açılış 12 adım (${viewport.width} px)`, () => {
    test.use({ userAgent: APP_IOS, viewport, hasTouch: true, isMobile: true });

    test("baştan sona: her adımda taşma yok, düğmeler ≥ 44 px", async ({ page }, info) => {
      test.setTimeout(180_000);
      await page.goto("/kayit");
      const flow = page.locator(".cpfr");
      await expect(flow).toHaveAttribute("data-step", "0", { timeout: 30_000 });
      await page.addStyleTag({ content: "nextjs-portal { display: none !important; }" });
      const button = (name: string | RegExp) => flow.getByRole("button", { name }).first();
      const next = () => flow.locator(".bot .cta").click({ timeout: 2_000 });

      // 1 · Karşılama: kredi modeli çağrısı; seçilen C düzeninde koyu başlık ve açık zemin.
      await expect(button("25 Kredi Hediye · Hemen Başla")).toBeVisible();
      const dim = await flow.locator(".h1 .g").first().evaluate((node) => getComputedStyle(node).color);
      await expect(flow).toHaveAttribute("data-cp-screen", "98");
      await expect(flow).toHaveAttribute("data-cp-design", "C");
      await expect(flow).toHaveCSS("background-color", "rgb(245, 245, 251)");
      expect(dim).toBe("rgb(32, 29, 57)");
      await checkScreen(page, info, "01-karsilama");

      await stepIs(page, 1, () => button("25 Kredi Hediye · Hemen Başla").click({ timeout: 2_000 }));
      await flow.getByLabel("Adın").fill("Deniz");
      await expect(flow.getByText(/Merhaba Deniz, tanıştığımıza sevindim/)).toBeVisible();
      await checkScreen(page, info, "02-ad");

      await stepIs(page, 2, next);
      await button(/YKS & LGS/).click();
      await checkScreen(page, info, "03-hedef");

      await stepIs(page, 3, next);
      await button(/^TYT$/).click();
      await checkScreen(page, info, "04-sinav");

      await stepIs(page, 4, next);
      await button("1–3 ay içinde").click();
      await button("Fizik").click();
      await button("Kimya").click();
      await expect(flow.locator(".bot .cta")).toContainText("Devam · 2 ders");
      await expect(flow.getByText("60", { exact: true })).toBeVisible();
      await checkScreen(page, info, "05-sinav-ve-dersler");

      await stepIs(page, 5, next);
      await button(/50 N/).click();
      await expect(flow.getByText("Sıradan çözümler · 49 N")).toBeVisible();
      await checkScreen(page, info, "06-hocanin-kurali");

      await stepIs(page, 6, next);
      await checkScreen(page, info, "07-gunluk-sure");

      await stepIs(page, 7, next);
      await checkScreen(page, info, "08-hedefi-kilitle");

      await stepIs(page, 8, async () => {
        await button("Hedefimi kilitle").focus();
        await page.keyboard.press("Enter");
      });
      await expect(flow.getByText("Hatırlatma 19:00 · bildirimlere izin verirsen gelir.")).toBeVisible();
      await checkScreen(page, info, "09-calisma-zamani");

      await stepIs(page, 9, next);
      await checkScreen(page, info, "10-ogretmen");

      await stepIs(page, 10, next);
      await button(/Hazır müfredattan seç/).click();
      await expect(flow.getByText("Seçimini saklarız. Hesabın açılıp doğrulanınca ilk dersin bununla başlar.")).toBeVisible();
      await checkScreen(page, info, "11-ilk-adim");

      await stepIs(page, 11, next);
      await expect(flow).toHaveAttribute("data-phase", "build");
      await expect(flow).toHaveAttribute("data-phase", "plan", { timeout: 20_000 });
      await expect(flow.locator('[data-first-step="hazir"]')).toContainText("Hesabın doğrulanınca başlar");
      await expect(button("Kaydetmeden önce örnek dersi incele")).toBeVisible();
      await checkScreen(page, info, "12-plan-hazir");

      // Hesap açılmadan hiçbir şey saklanmaz bile; "Planımı kaydet" ilk adımı saklar.
      expect(await page.evaluate(() => window.localStorage.getItem("cp.native.first-run.start.v1"))).toBeNull();
      await button("Planımı kaydet").click();
      const sheet = flow.getByRole("dialog", { name: "Planını kaydet" });
      await expect(sheet).toContainText("Hesabın doğrulanınca 25 Kredi Hediye yüklenir.");
      await expect(sheet).not.toContainText(/kart istemiyoruz/i);
      await info.attach("13-planini-kaydet", { body: await page.screenshot(), contentType: "image/png" });
      // 10 Aralık 2026 (PR-2): kayıt sayfanın içinde biter. TYT sınıfı söylemediği için tek soru (sınıf), yaş ve iki
      // okumalı onay verilmeden hiçbir şey saklanmaz; verilince ilk adım saklanır ve e-postayla kayıt görünümü açılır.
      await sheet.getByRole("button", { name: "E-posta ile devam et" }).click();
      expect(await page.evaluate(() => window.localStorage.getItem("cp.native.first-run.start.v1"))).toBeNull();
      await sheet.getByRole("radio", { name: "12. sınıf" }).check();
      await sheet.getByRole("radio", { name: "18 yaşında ya da büyüğüm" }).check();
      for (const name of [/KVKK Aydınlatma Metni'ni okudum/, /Kullanım Koşulları'nı okudum/]) {
        await sheet.getByRole("checkbox", { name }).click();
        const reader = page.locator(".cp-legal-dialog");
        await expect(reader).toBeVisible();
        await reader.locator(".cp-legal-dialog-body").evaluate((node) => {
          node.scrollTop = node.scrollHeight;
        });
        await reader.getByRole("button", { name: "Okudum, onaylıyorum" }).click();
        await expect(reader).toHaveCount(0);
      }
      await sheet.getByRole("button", { name: "E-posta ile devam et" }).click();
      await expect(flow.getByRole("button", { name: "Hesabımı aç" })).toBeVisible();
      // İlk adım hesabı açma düğmesiyle saklanır (sunucu cevabı burada taklit; hesap açılmaz).
      expect(await page.evaluate(() => window.localStorage.getItem("cp.native.first-run.start.v1"))).toBeNull();
      await page.route("**/api/auth/signup", (route) => route.fulfill({ status: 409, json: { error: "Bu e-postayla daha önce hesap açılmış." } }));
      await sheet.getByLabel("E-posta").fill("deniz@example.com");
      await sheet.getByLabel("Şifre", { exact: true }).fill("Guclu1234");
      await sheet.getByRole("button", { name: "Hesabımı aç" }).click();
      await expect(sheet.getByRole("alert")).toHaveText("Bu e-postayla daha önce hesap açılmış.");
      const saved = await page.evaluate(() => JSON.parse(window.localStorage.getItem("cp.native.first-run.start.v1") ?? "null"));
      expect(saved).toMatchObject({ source: "hazir" });
    });
  });
}
