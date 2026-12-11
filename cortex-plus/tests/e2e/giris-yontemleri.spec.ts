import { expect, test } from "@playwright/test";

/*
  Ayarlar → Giriş yöntemleri (10 Aralık 2026, G-3), fikstür `/e2e/ayarlar`: 360, 390 ve 1280 px'te yana taşma yok,
  düğmeler ve bağlantılar en az 44 px, "Kaldır" onay penceresi açar ve Escape kapatır, son yöntem notu.
*/

const SIZES = [
  { width: 360, height: 800 },
  { width: 390, height: 844 },
  { width: 1280, height: 900 },
];

for (const size of SIZES) {
  test.describe(`giriş yöntemleri ${size.width}px`, () => {
    test.use({ viewport: size });

    test("iki yöntem: Bağlı rozetleri, Bağla ve Kaldır; onay penceresi", async ({ page }, testInfo) => {
      await page.goto("/e2e/ayarlar?durum=iki");
      const card = page.getByTestId("sign-in-methods");
      await expect(card).toBeVisible();
      await expect(card.getByText("Bağlı")).toHaveCount(2);
      const targets = card.locator("button, a");
      for (let i = 0; i < (await targets.count()); i += 1) {
        const box = await targets.nth(i).boundingBox();
        expect(box?.height ?? 0, `dokunma ${i}`).toBeGreaterThanOrEqual(44);
      }
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(overflow).toBeLessThanOrEqual(0);
      await card.scrollIntoViewIfNeeded();
      await page.screenshot({ path: testInfo.outputPath(`giris-yontemleri-${size.width}.png`) });
      await page.getByRole("button", { name: "Google: Kaldır" }).click();
      await expect(page.getByText("Google bağlantısı kaldırılsın mı?")).toBeVisible();
      await expect(page.getByRole("button", { name: "Vazgeç" })).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(page.getByText("Google bağlantısı kaldırılsın mı?")).toBeHidden();
    });

    test("tek yöntem: gizli e-posta adıyla, son yöntem notu, Kaldır yok", async ({ page }) => {
      await page.goto("/e2e/ayarlar?durum=tek");
      const card = page.getByTestId("sign-in-methods");
      await expect(card.getByText("Apple ile gizlenen e-posta").first()).toBeVisible();
      await expect(card.getByText("Son giriş yöntemin; kaldırmak için önce başka bir yöntem bağla.")).toBeVisible();
      await expect(card.getByRole("button", { name: /Kaldır/ })).toHaveCount(0);
      await expect(card.getByRole("link", { name: "Şifre belirle" })).toBeVisible();
    });

    test("G-4: Bağla → kimlik doğrulama penceresi; kilit ve dönüş satırı", async ({ page }, testInfo) => {
      await page.route("**/api/auth/identity/link-start", (route) =>
        route.fulfill({
          status: 403,
          contentType: "application/json",
          body: JSON.stringify({ error: "reauth_required", methods: { password: true, code: true, emailHint: "el•••@example.com" } }),
        }),
      );
      await page.route("**/api/auth/identity/unlink", (route) =>
        route.fulfill({
          status: 409,
          contentType: "application/json",
          body: JSON.stringify({ error: "recent_link_lock", provider: "google", until: "2026-12-12T09:05:00Z" }),
        }),
      );
      await page.goto("/e2e/ayarlar?durum=iki");
      await page.getByRole("button", { name: "Apple: Bağla" }).click();
      await expect(page.getByText("Apple hesabını bağla")).toBeVisible();
      await page.getByRole("button", { name: "Devam et" }).click();
      const dialog = page.locator("[data-account-security-dialog]");
      await expect(dialog.getByText("Kimliğini doğrula")).toBeVisible();
      const field = dialog.getByLabel("Şifre", { exact: true });
      await expect(field).toBeFocused();
      const box = await dialog.boundingBox();
      expect((box?.x ?? -1) >= 0 && (box?.x ?? 0) + (box?.width ?? 0) <= size.width).toBe(true);
      for (const target of await dialog.locator(".cx-confirm-btn, input, .cx-acsec-link, .cx-acsec-eye").all()) {
        const rect = await target.boundingBox();
        expect(rect?.height ?? 0).toBeGreaterThanOrEqual(44);
      }
      await page.screenshot({ path: testInfo.outputPath(`dogrulama-${size.width}.png`) });
      await dialog.getByRole("button", { name: "Şifremi hatırlamıyorum, e-postama kod gönder" }).click();
      await expect(dialog.getByRole("button", { name: "Kodu gönder" })).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(dialog).toBeHidden();
      await expect(page.getByRole("button", { name: "Apple: Bağla" })).toBeFocused();

      await page.getByRole("button", { name: "Google: Kaldır" }).click();
      await page.getByRole("button", { name: "Bağlantıyı kaldır" }).click();
      await expect(page.getByText("Biraz beklemen gerekiyor")).toBeVisible();
      await page.getByRole("button", { name: "Tamam" }).click();

      await page.goto("/e2e/ayarlar?durum=iki&baglama=tamam&saglayici=apple");
      await expect(page.getByTestId("sign-in-methods-notice")).toContainText("Apple hesabın bağlandı");
      await expect(page).toHaveURL(/\/e2e\/ayarlar\?durum=iki#giris-yontemleri$/);
    });

    test("G-4: geçersiz 'Bu ben değilim' bağlantısı", async ({ page }) => {
      await page.goto("/hesap-guvenligi?t=gecersiz");
      await expect(page.locator("[data-account-undo='invalid']")).toBeVisible();
      await expect(page.locator("meta[name='robots']")).toHaveAttribute("content", /noindex/);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(overflow).toBeLessThanOrEqual(0);
    });

    test("bağlama kapalı: yalnız liste", async ({ page }) => {
      await page.goto("/e2e/ayarlar?durum=kapali");
      await expect(page.getByTestId("sign-in-methods").getByRole("button")).toHaveCount(0);
    });
  });
}
