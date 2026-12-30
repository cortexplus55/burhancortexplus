import { expect, test } from "@playwright/test";

/**
 * Paket J denetimi (31 Ekim 2026): yedi akış, veritabanısız. Sayfalar `/e2e/*` fikstürleri (yalnız E2E_FIXTURE=1),
 * ağ uçları `page.route` ile taklit edilir. Konuya özgü içerik yok.
 */

const json = (body: unknown, status = 200) => ({ status, contentType: "application/json", body: JSON.stringify(body) });

test.describe("Paket J akışları", { tag: ["@public"] }, () => {
  test("3 adımlı kayıt: seviye → anlatım → hesap; sunucu kaydı ve /kayit/tamamla", async ({ page }) => {
    let signupBody: Record<string, unknown> | null = null;
    await page.route("**/api/auth/signup", async (route) => {
      signupBody = route.request().postDataJSON();
      await route.fulfill(json({ ok: true }));
    });
    // Şifreyle giriş: Supabase taklidi (gerçek projeye istek gitmez).
    await page.route("**/auth/v1/token**", (route) =>
      route.fulfill(
        json({
          access_token: "e2e.e2e.e2e",
          token_type: "bearer",
          expires_in: 3600,
          expires_at: Math.floor(Date.now() / 1000) + 3600,
          refresh_token: "e2e-refresh",
          user: { id: "00000000-0000-4000-8000-0000000000e2", aud: "authenticated", email: "ogrenci@example.com", app_metadata: {}, user_metadata: {} },
        }),
      ),
    );
    const tamamla = page.waitForRequest((request) => request.url().includes("/kayit/tamamla"));

    await page.goto("/kayit");
    await expect(page.getByRole("heading", { name: "Hangi sınıftasın, hedefin ne?" })).toBeVisible();
    await page.locator(".signup-wizard .grid-cols-3 button").first().click();
    await page.locator(".signup-wizard .grid-cols-2 button").first().click();
    await page.getByRole("button", { name: "Devam" }).click();

    await expect(page.getByRole("heading", { name: "Öğretmenin nasıl anlatsın?" })).toBeVisible();
    await page.locator(".signup-wizard .space-y-3 button").first().click();
    await page.getByRole("button", { name: "Devam" }).click();

    await expect(page.getByRole("heading", { name: "Hesabını oluştur" })).toBeVisible();
    // Uyum paketi (7 Kasım 2026): yaş beyanı ve iki metin; her kutu metni açtırır, sonuna kadar okununca onaylanır.
    await page.getByRole("radio", { name: "18 yaşında ya da büyüğüm" }).check();
    for (const name of [/KVKK Aydınlatma Metni'ni okudum/, /Kullanım Koşulları'nı okudum/]) {
      await page.getByRole("checkbox", { name }).click();
      const dialog = page.getByRole("dialog");
      const confirm = dialog.getByRole("button", { name: "Okudum, onaylıyorum" });
      await dialog.locator(".cp-legal-dialog-body").evaluate((element) => element.scrollTo(0, element.scrollHeight));
      await expect(confirm).toBeEnabled();
      await confirm.click();
      await expect(page.getByRole("checkbox", { name })).toBeChecked();
    }
    await page.getByLabel("Ad soyad").fill("Deneme Öğrenci");
    await page.getByLabel("E-posta", { exact: true }).fill("ogrenci@example.com");
    await page.getByLabel("Şifre", { exact: true }).fill("Guclu1234");
    await page.getByLabel("Şifre tekrar").fill("Guclu1234");
    await page.getByRole("button", { name: "E-postayla hesabı oluştur" }).click();

    await tamamla;
    expect(signupBody).toMatchObject({ email: "ogrenci@example.com", fullName: "Deneme Öğrenci" });
    expect((signupBody as unknown as Record<string, unknown>).gradeLevel).toBeTruthy();
    expect((signupBody as unknown as Record<string, unknown>).tutorStyle).toBeTruthy();
    const evidence = (signupBody as unknown as { consentEvidence?: Record<string, { scrolledToEnd: boolean }> }).consentEvidence;
    expect(evidence?.kvkk_aydinlatma?.scrolledToEnd).toBe(true);
    expect(evidence?.kullanim_kosullari?.scrolledToEnd).toBe(true);
    expect((signupBody as unknown as { ageDeclaration?: unknown }).ageDeclaration).toEqual({ minor: false, guardianAck: false });
  });

  test("doğrulanmamış e-posta şeridi ve yeniden gönder düğmesi", async ({ page }) => {
    await page.goto("/e2e/paket-j");
    await expect(page.getByText("📩 Hesabını güvenceye almak için e-postanı doğrula.")).toBeVisible();
    await expect(page.locator(".cp-verify-bar-action")).toBeVisible();
  });

  // Merkezi Kredi (3 Aralık 2026): bileşen kapıları tek pencereyi ("Yetersiz Kredi") açar; paket kilidi dili yok.
  test("ücretsiz duvar: kapı tek pencereyi açar, Ek Kredi ve paketler; Plus'a yükselt yok", async ({ page }) => {
    await page.goto("/e2e/paket-j");
    await page.getByRole("button", { name: "2. konuyu aç" }).click();
    const wall = page.getByRole("dialog", { name: "Yetersiz Kredi" });
    await expect(wall).toBeVisible();
    const saved = wall.getByRole("link", { name: "Yanlış defterim", exact: true });
    const topup = wall.getByRole("link", { name: /200 Ek Kredi Al/ });
    await wall.locator("summary", { hasText: "Ücretsiz çalışmaya devam et" }).click();
    await expect(saved).toBeVisible();
    await expect(saved).toHaveAttribute("href", "/yanlislarim");
    await expect(topup).toBeHidden();
    await wall.locator("summary", { hasText: "Kredi al" }).click();
    await expect(saved).toBeHidden();
    await expect(topup).toBeVisible();
    await expect(wall.getByRole("link", { name: /600 Ek Kredi Al/ })).toBeVisible();
    await expect(wall.getByRole("link", { name: "Paketleri İncele" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Plus'a yükselt" })).toHaveCount(0);
  });

  test("ödeme dönüşü: bekliyor → onay gelince paket hazır", async ({ page }) => {
    let polls = 0;
    await page.route("**/api/payments/status**", (route) => {
      const orderId = "cp" + "a".repeat(28);
      expect(new URL(route.request().url()).searchParams.get("siparis")).toBe(orderId);
      polls += 1;
      return route.fulfill(json({
        plus: true, badge: "Plus",
        payment: { orderId, status: polls < 3 ? "pending" : "paid", forChild: false },
        purchase: { kind: "subscription", label: "Plus", credits: 600 },
      }));
    });
    await page.goto("/e2e/odeme");
    await expect(page.getByText(/Banka onayı bekleniyor/)).toBeVisible();
    await expect(page.getByText("Plus paketin hazır! 🎉")).toBeVisible({ timeout: 15_000 });
    expect(polls).toBeGreaterThanOrEqual(3);
  });

  test("deneme: yenilemeden sonra cevap ve soru yerinde", async ({ page }) => {
    const deadlineAt = new Date(Date.now() + 30 * 60_000).toISOString();
    await page.route("**/api/learning/exam/session**", (route) => {
      const url = route.request().url();
      if (url.includes("action=start")) {
        return route.fulfill(json({ startedAt: new Date().toISOString(), deadlineAt, timeLeftSec: 1800, answers: {}, flaggedIds: [], cursorIndex: 0, updatedAt: null }));
      }
      return route.fulfill(json({ ok: true }));
    });
    page.on("dialog", (dialog) => void dialog.accept());
    await page.goto("/e2e/deneme");
    await expect(page.getByText("1 / 20", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: /Seçenek 1 B/ }).click();
    await page.getByRole("button", { name: "Sonraki", exact: true }).click();
    await page.getByRole("button", { name: /Seçenek 2 C/ }).click();
    await page.getByRole("button", { name: "Sonraki", exact: true }).click();
    await expect(page.getByText("3 / 20", { exact: true })).toBeVisible();

    // Taslak tarayıcıya hemen yazılır; yenilemeden önce yazıldığını bekle (CI'ın geliştirme sunucusunda yenilenen sayfa
    // yeniden derlenir, ilk çizim 5 sn'yi aşabiliyordu: 14 Kasım 2026, kararsız koşu).
    await expect
      .poll(() => page.evaluate(() => Object.keys(localStorage).some((key) => key.startsWith("cp:exam-draft:") && localStorage.getItem(key)!.includes('"cursor":2'))))
      .toBe(true);
    await page.reload();
    await expect(page.getByText("3 / 20", { exact: true })).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText("2 / 20 yanıtlandı")).toBeVisible();
    await page.getByRole("button", { name: "Önceki", exact: true }).click().catch(() => undefined);
    await expect(page.getByRole("button", { name: /Seçenek 2 C/ })).toHaveAttribute("aria-pressed", "true");
  });

  test("soruda hata bildir: neden seç, gönder, yanıtı gör", async ({ page }) => {
    let sent: Record<string, unknown> | null = null;
    await page.route("**/api/learning/question-report", async (route) => {
      sent = route.request().postDataJSON();
      await route.fulfill(json({ verdict: "valid", message: "Haklısın, soru düzeltildi. Teşekkürler!" }));
    });
    await page.goto("/e2e/paket-j");
    await page.getByRole("button", { name: /Soruda Hata Bildir/ }).click();
    await page.getByRole("radio", { name: "Cevap anahtarı hatalı" }).click();
    await page.getByTestId("qreport-modal").getByRole("button", { name: "Bildir", exact: true }).click();
    await expect(page.getByText("Haklısın, soru düzeltildi. Teşekkürler!")).toBeVisible();
    expect(sent).toMatchObject({ source: "node", targetId: "e2e-attempt", questionRef: "0", reason: "key" });
  });

  test("ikiz soru: aç, seç, kontrol et", async ({ page }) => {
    await page.route("**/api/learning/twin-question", async (route) => {
      const body = route.request().postDataJSON() as { action: string; answer?: string };
      if (body.action === "create") {
        return route.fulfill(json({ token: "e2e-token", question: { text: "İkiz madde: doğru seçenek hangisi?", options: ["Birinci", "İkinci", "Üçüncü"], multi: false } }));
      }
      return route.fulfill(json({ correct: body.answer === "İkinci", correctOptions: ["İkinci"], explanation: null, message: "Doğru! +5 ⭐" }));
    });
    await page.goto("/e2e/paket-j");
    await page.getByRole("button", { name: /Yanlışın İkiziyle Anında Telafi Et/ }).click();
    await expect(page.getByText("İkiz madde: doğru seçenek hangisi?")).toBeVisible();
    await page.getByRole("radio", { name: /İkinci/ }).click();
    await page.getByRole("button", { name: "Kontrol et" }).click();
    await expect(page.getByText("Doğru! +5 ⭐")).toBeVisible();
  });

  test("sınav sabahı kâğıdı: konu başlıkları ve zayıf noktalar", async ({ page }) => {
    await page.goto("/e2e/paket-j");
    const sheet = page.locator("article").filter({ has: page.locator("#cram-title") });
    await expect(sheet.locator("#cram-title")).toBeVisible();
    await expect(sheet).toContainText("Birinci konu");
    await expect(sheet).toContainText("İkinci konunun sınavda sorulan maddesi");
    await expect(sheet).toContainText("Sık karıştırdığın ifade");
  });

  test("beklemesiz kilit: rozetli adım kartı tek pencereyi anında açar, üretim isteği yok", async ({ page }) => {
    const nodeRequests: string[] = [];
    page.on("request", (request) => {
      if (request.url().includes("/api/learning/exam-prep/node")) nodeRequests.push(request.url());
    });
    await page.goto("/e2e/paket-j");
    const done = page.getByRole("region", { name: "Kilit bitti" });
    await expect(done.getByTestId("path-plan-lock")).toBeVisible();
    await done.getByRole("button", { name: /Kilitli adım \(1\. konu bitti\)/ }).click();
    // Merkezi Kredi (3 Aralık 2026): kilit tek pencereyi açar; "Plus'a geç" dili yok.
    const wall = page.getByRole("dialog", { name: "Yetersiz Kredi" });
    await expect(wall).toBeVisible();
    await expect(page.getByText(/Plus'a Geç|Plus'ta/)).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(wall).toHaveCount(0);
    await page.getByRole("region", { name: "Kilit sürüyor" }).getByRole("button", { name: /1\. konu sürüyor/ }).click();
    await expect(page.getByRole("dialog", { name: "Yetersiz Kredi" })).toBeVisible();
    expect(nodeRequests).toEqual([]);
  });

  test("başlangıç kıyası: ilk günün ortalaması sade Türkçe; puanlı etkinlik yoksa sayı uydurulmaz", async ({ page }) => {
    await page.goto("/e2e/paket-j");
    const first = page.getByRole("region", { name: "Sonuç ilk gün" });
    await expect(first).toContainText("🎓 Başlangıç: %60 → Sınav Notu: 85 (+25 Puan Artış!)");
    await expect(first).toContainText("Başlangıç: bu hazırlıkta çalıştığın ilk günün ortalaması.");
    const none = page.getByRole("region", { name: "Sonuç yok" });
    await expect(none).toContainText("🎓 Sınav Notu: 72");
    await expect(none).toContainText("puanlı bir etkinlik çözülmediği için");
    await expect(none).not.toContainText("Başlangıç: %");
  });
});
