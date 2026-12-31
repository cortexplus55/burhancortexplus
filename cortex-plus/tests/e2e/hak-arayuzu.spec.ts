import { expect, test, type Page } from "@playwright/test";

/*
  Hak arayüzü (Faz 3B, 14 Kasım 2026; Merkezi Kredi ile 4 Aralık 2026'da yeniden yazıldı): ana ekran fikstüründe
  (/ogretmen, veritabanısız) kredi kapısı ve pencereleri. Paket bazlı kilit, ücretsiz sayaç ("Ücretsiz ders",
  "3 mesaj kaldı", "Kalan haklar") ve "Plus gerekli" penceresi yok; tek koşul kredinin yetmesi.
  - ücretsiz (25 Kredi Hediye): ⚡ 25 Kredi, eski hak işaretleri yok, sonraki adım kilitsiz;
  - Plus %90: Kullanım satırından %90 penceresi, kalan kredi doğru ("60 Kredi kaldı");
  - kredisi biten Plus: kilitli adım → "Yetersiz Kredi" (gereken / bakiye / eksik), Esc kapatır, odak döner;
  - klavye: Enter açar, Tab pencerede döner;
  - sohbette kredi biterse (402 INSUFFICIENT_CREDITS): "Yetersiz Kredi", yazılan metin silinmez;
  - Sınav Haftası, Sigma ve Kurucu: işaret ve teklif yok.
*/

const WIDTHS = [
  { width: 1280, height: 800 },
  { width: 390, height: 844 },
] as const;

async function open(page: Page, query: string) {
  // Plus hesabında ilk ziyaretteki seri penceresi tıklamaları örtmesin (ana-ekran-kokpit.spec.ts ile aynı ön ayar).
  await page.addInitScript(() => window.localStorage.setItem("cortex-gamification-v1", "1"));
  // Pencerenin kredi okuması fikstürde ağa çıkmasın: cüzdan ucu sabit cevap.
  await page.route("**/api/credits/wallet**", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: false }) }),
  );
  await page.goto(`/e2e/ana-ekran?${query}`);
  await expect(page.locator(".cp-sor-root")).toBeVisible();
}

async function noOverflow(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
}

for (const size of WIDTHS) {
  test.describe(`hak arayüzü ${size.width} px`, () => {
    test.use({ viewport: size });

    test("ücretsiz (25 Kredi Hediye): ⚡ 25 Kredi; eski hak işaretleri ve kilit yok", async ({ page }) => {
      await open(page, "hazirlik=1&hak=taze");
      // Sayı ve "Kredi" ayrı öğede; ekran okuyucu adı tam cümle.
      await expect(page.locator(".cx-home-credits")).toHaveAttribute("aria-label", /^Kredi: 25 Kredi\./);
      await expect(page.getByText("Ücretsiz ders", { exact: true })).toHaveCount(0);
      await expect(page.getByText(/\d mesaj kaldı/)).toHaveCount(0);
      await expect(page.getByRole("region", { name: "Kalan haklar" })).toHaveCount(0);
      await expect(page.locator(".cx-gate-lock")).toHaveCount(0);
      await expect(page.getByText(/PLUS|Plus gerekli/)).toHaveCount(0);
      await noOverflow(page);
    });

    test("ilk dersi bitmiş ücretsiz: sonraki adım kilitsiz, pencere açmaz, bağlantı aynen", async ({ page }) => {
      await open(page, "hazirlik=1&hak=kullanildi");
      const next = page.locator(".cx-cockpit-next");
      await expect(next).not.toHaveAttribute("aria-haspopup", /.+/);
      await expect(next).not.toHaveAttribute("data-gate", "locked");
      await expect(next).not.toContainText("PLUS");
      const box = await next.boundingBox();
      expect(box!.height).toBeGreaterThanOrEqual(size.width < 768 ? 44 : 40);
      await next.click();
      await expect(page).toHaveURL(/tiklandi=1/);
      await expect(page.getByRole("dialog")).toHaveCount(0);
    });

    test("kredisi biten Plus: kilitli adım → Yetersiz Kredi (gereken, bakiye, eksik); Esc kapatır, odak geri döner", async ({ page }) => {
      await open(page, "plan=plus&kota=100&hazirlik=1");
      const next = page.locator(".cx-cockpit-next");
      await expect(next).toHaveAttribute("aria-haspopup", "dialog");
      await expect(next).toHaveAttribute("data-gate", "locked");
      // Paket kilidi değil kredi: kilitte "PLUS" yazmaz.
      await expect(next).not.toContainText("PLUS");
      await next.click();
      const dialog = page.getByRole("dialog", { name: "Yetersiz Kredi" });
      await expect(dialog).toBeVisible();
      await expect(dialog.getByTestId("credit-shortfall")).toContainText("Bakiyen");
      await expect(dialog.getByTestId("credit-shortfall")).toContainText("Gereken");
      await expect(dialog.getByTestId("credit-shortfall")).toContainText("Eksik");
      const free = dialog.getByText("Ücretsiz çalışmaya devam et", { exact: true });
      const buy = dialog.getByText("Kredi al", { exact: true });
      await expect(dialog.getByRole("link", { name: /200 Ek Kredi/ })).toBeHidden();
      await free.click();
      await expect(dialog.getByRole("link", { name: "Yanlış defterim", exact: true })).toBeVisible();
      await expect(dialog.getByRole("link", { name: "Yanlış defterim", exact: true })).toHaveAttribute("href", "/yanlislarim");
      await expect(dialog.getByRole("link", { name: "Ders notlarım", exact: true })).toHaveAttribute("href", "/dokumanlar");
      await buy.click();
      await expect(dialog.getByRole("link", { name: "Yanlış defterim", exact: true })).toBeHidden();
      await expect(dialog.getByRole("link", { name: /200 Ek Kredi/ })).toBeVisible();
      await expect(dialog).not.toContainText(/Plus'ta|Plus gerekli/);
      expect(page.url()).not.toContain("tiklandi=1");
      await noOverflow(page);
      await page.keyboard.press("Escape");
      await expect(dialog).toBeHidden();
      await expect(next).toBeFocused();
    });

    test("klavye: Enter açar, Tab pencerede döner", async ({ page }) => {
      await open(page, "plan=plus&kota=100&hazirlik=1");
      const next = page.locator(".cx-cockpit-next");
      await next.focus();
      await page.keyboard.press("Enter");
      const dialog = page.getByRole("dialog", { name: "Yetersiz Kredi" });
      await expect(dialog).toBeVisible();
      await expect(dialog.getByRole("button", { name: "Kapat" })).toBeFocused();
      for (let i = 0; i < 8; i += 1) await page.keyboard.press("Tab");
      const inside = await page.evaluate(() => Boolean(document.activeElement?.closest("[role=dialog]")));
      expect(inside).toBe(true);
    });

    test("sohbette kredi biterse: gönder → Yetersiz Kredi, yazılan metin silinmez", async ({ page }) => {
      await page.route("**/api/ai/chat", (route) =>
        route.fulfill({
          status: 402,
          contentType: "application/json",
          body: JSON.stringify({ error: "Bu iş için kredin yetmiyor.", code: "INSUFFICIENT_CREDITS", required: 1, available: 0, deficit: 1 }),
        }),
      );
      await open(page, "durum=sohbet&hak=bitti");
      const field = page.getByPlaceholder("Sor, konuş veya dosya gönder");
      await field.fill("Türevin geometrik anlamı nedir?");
      await page.getByRole("button", { name: "Gönder" }).click();
      const dialog = page.getByRole("dialog", { name: "Yetersiz Kredi" });
      await expect(dialog).toBeVisible();
      await expect(dialog.getByTestId("credit-shortfall")).toContainText("Eksik");
      await dialog.getByText("Kredi al", { exact: true }).click();
      await dialog.getByRole("button", { name: "Vazgeç" }).click();
      await expect(dialog).toBeHidden();
      await expect(field).toHaveValue("Türevin geometrik anlamı nedir?");
    });

    const mobile = size.width < 768;
    const quotaTitle = mobile
      ? "Plus %90: mobil profil sekmesi ve profil sayfasında kalan kredi"
      : "Plus %90: Kullanım satırından %90 penceresi, kalan kredi doğru";
    test(quotaTitle, async ({ page }) => {
      await open(page, "plan=plus&kota=90&hazirlik=1");
      if (mobile) {
        const tab = page.locator("[data-bottom-nav]").getByRole("link", { name: /^Profil, Plus/ });
        await expect(tab).toBeVisible();
        await expect(tab).toHaveAttribute("href", "/profil");
        // /profil oturum gerektirir. Aynı profil kartını ve bakiyeyi veritabanısız fikstürde aç.
        await page.goto("/e2e/profil?plan=plus&kota=90");
        await expect(page.locator(".cp-sor-root")).toBeVisible();
        await noOverflow(page);
      } else {
        await page.getByRole("button", { name: /^Profil/ }).click();
      }
      const usage = page.getByRole("button", { name: /Bu ay %90/ });
      // Yan panel ilk açılışta derlenir; satırın gelmesini bekle (14 Kasım 2026, kararsız koşu).
      await expect(usage).toBeVisible({ timeout: 20_000 });
      await expect(usage).toContainText("12 Aralık'ta sıfırlanır · Planın aktif");
      await usage.click();
      const dialog = page.getByRole("dialog", { name: "Aylık limitine yaklaşıyorsun" });
      await expect(dialog).toBeVisible();
      await expect(dialog).toContainText("%90");
      // 4 Aralık 2026: pencere kalan krediyi yazar (önce işin kaç kez yapılabileceğini kredi diye yazıyordu: "%98 · 12").
      await expect(dialog).toContainText("60 Kredi kaldı");
      await expect(dialog.locator(".cx-brand")).toHaveAttribute("href", /plan=sigma/);
      await noOverflow(page);
      await page.keyboard.press("Escape");
      await expect(dialog).toBeHidden();
      await expect(usage).toBeFocused();
      if (!mobile) {
        await expect(page.locator(".cx-pp-panel")).toBeVisible();
        await page.keyboard.press("Escape");
        await expect(page.locator(".cx-pp-panel")).toBeHidden();
        await expect(page.getByRole("button", { name: /^Profil/ })).toBeFocused();
      }
    });

    test("Sınav Haftası, Sigma ve Kurucu: işaret ve teklif yok", async ({ page }) => {
      for (const plan of ["hafta", "sigma", "kurucu"]) {
        await open(page, `plan=${plan}&hazirlik=1`);
        await expect(page.locator(".cx-gate-lock")).toHaveCount(0);
        await expect(page.getByText("Ücretsiz ders", { exact: true })).toHaveCount(0);
        await expect(page.getByRole("region", { name: "Kalan haklar" })).toHaveCount(0);
      }
      if (size.width >= 768) {
        await open(page, "plan=hafta&hazirlik=1");
        await expect(page.locator(".cx-plan-label").first()).toContainText(/Plus · \d+ gün/);
      }
    });
  });
}
