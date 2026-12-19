import { expect, test, type Page } from "@playwright/test";

/*
  Sor ekranı stres testi (30 Kasım 2026). Fikstürler veritabanısız; çözüm ve QR uçları sahte (`page.route`): model,
  kredi ve canlı API yok. 390 ve 1280 px, açık ve koyu tema.

  - Yazma alanının "Yanıt modu" ve "Ruh hali" menüleri gerçekten görünür (kaydırma kutusu kırpmıyor), Esc kapatır.
  - Yükleme penceresi QR gelince zıplamaz.
  - Soru Çöz: görünüm formda seçilir, çözüm gelince tanıtım başlığı kalkar, F5 çözümü geri getirir, "Yeni Soru Yükle"
    siler; yatay taşma yok.
  - Öğretmen v3: yanıt üretilirken eylem düğmesinde yalnız ■ var ("Konuş" yazısı yok).
*/

const SOLUTION = {
  readable: true,
  subject: "Matematik",
  question: "Bir sayının 3 katının 5 fazlası, aynı sayının 2 katının 17 eksiğine eşittir. Bu sayı kaçtır?",
  options: [
    { letter: "A", text: "−22" },
    { letter: "B", text: "−18" },
    { letter: "C", text: "−12" },
    { letter: "D", text: "12" },
    { letter: "E", text: "22" },
  ],
  kind: "mcq",
  intro: "Sayıya x diyip denklemi kuralım.",
  given: [],
  asked: "sayı",
  steps: [
    { title: "Denklemi kur", math: "$3x + 5 = 2x - 17$", say: "Söylenenleri sırayla denkleme çevirdik." },
    { title: "x'leri bir yanda topla", math: "$3x - 2x = -17 - 5$", say: "Terim karşıya geçince işareti değişir." },
    { title: "Sonuç", math: "$x = -22$", say: "Sol yanda yalnız x kaldığı için sağ yan sayının kendisidir; kontrol için 3·(−22)+5 = −61 ve 2·(−22)−17 = −61 eşit çıkar." },
  ],
  answer: { letter: "A", value: "−22", text: "Sayı −22'dir." },
  optionsWhy: [],
  trap: "17 eksiği yazarken işareti kaçırırsan −12 bulursun.",
  tip: "",
  check: "",
};

async function theme(page: Page, value: "dark" | "light") {
  await page.addInitScript((choice) => {
    try {
      window.localStorage.setItem("theme", choice);
    } catch {
      /* yok */
    }
  }, value);
}

const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

for (const mode of ["dark", "light"] as const) {
  for (const width of [390, 1280] as const) {
    const tag = `${mode}-${width}`;

    test(`yazma alanı menüleri görünür · ${tag}`, { tag: ["@public"] }, async ({ page }) => {
      await theme(page, mode);
      await page.setViewportSize({ width, height: 844 });
      await page.goto("/e2e/ana-ekran?durum=sohbet");
      const tools = page.locator(".cp-sor-composer-tools .cp-sor-tool");
      await expect(tools).toHaveCount(6, { timeout: 30_000 });
      for (const title of await tools.evaluateAll((els) => els.map((el) => el.getAttribute("title")))) {
        expect(title?.length ?? 0).toBeGreaterThan(3);
      }
      for (const [name, menu] of [
        ["Yanıt modu seç", "Yanıt modu"],
        ["Ruh hali ve ayarlar", "Bugünkü ruh hali"],
      ] as const) {
        await page.getByRole("button", { name }).click();
        const opened = page.getByRole("menu", { name: menu });
        await expect(opened).toBeVisible();
        const hit = await opened.evaluate((node) => {
          const box = node.getBoundingClientRect();
          const target = document.elementFromPoint(box.left + box.width / 2, box.top + Math.min(24, box.height / 2));
          return Boolean(target && node.contains(target)) && box.left >= 0 && box.right <= window.innerWidth;
        });
        expect(hit, `${menu} menüsü ekranda ve üstte`).toBe(true);
        await page.screenshot({ path: `test-results/sor-menu-${menu === "Yanıt modu" ? "mod" : "ruh"}-${tag}.png` });
        await page.keyboard.press("Escape");
        await expect(opened).toHaveCount(0);
      }
      expect(await overflow(page)).toBeLessThanOrEqual(1);
    });

    test(`yükleme penceresi QR gelince zıplamaz · ${tag}`, { tag: ["@public"] }, async ({ page }) => {
      await theme(page, mode);
      await page.setViewportSize({ width, height: 844 });
      await page.route("**/api/uploads/phone-session", async (route) => {
        await new Promise((done) => setTimeout(done, 1200));
        await route.fulfill({
          contentType: "application/json",
          body: JSON.stringify({
            uploadUrl: "https://example.test/yukle/ornek",
            qr: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
            token: "ornek",
          }),
        });
      });
      await page.route("**/api/uploads/phone-session/ornek", (route) =>
        route.fulfill({ contentType: "application/json", body: JSON.stringify({ ready: false }) }),
      );
      await page.goto("/e2e/ana-ekran?durum=sohbet&dialog=image_upload");
      const panel = page.locator(".cp-upload-panel");
      await expect(panel).toBeVisible({ timeout: 30_000 });
      await expect(page.locator('.cp-upload-qr-box[data-state="loading"]')).toBeVisible();
      const before = (await panel.boundingBox())!.height;
      await expect(page.locator(".cp-upload-qr img")).toBeVisible({ timeout: 10_000 });
      const after = (await panel.boundingBox())!.height;
      expect(Math.abs(after - before)).toBeLessThanOrEqual(1);
      const contrast = await page.evaluate(() => {
        const parse = (value: string) => (value.match(/[\d.]+/g) ?? []).map(Number);
        const lum = (rgb: number[]) => {
          const c = rgb.slice(0, 3).map((v) => {
            const s = v / 255;
            return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
          });
          return 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!;
        };
        const fg = lum(parse(getComputedStyle(document.querySelector("#cp-upload-title")!).color));
        const bg = lum(parse(getComputedStyle(document.querySelector(".cp-upload-panel")!).backgroundColor));
        const [hi, lo] = [Math.max(fg, bg), Math.min(fg, bg)];
        return (hi + 0.05) / (lo + 0.05);
      });
      expect(contrast).toBeGreaterThanOrEqual(4.5);
      await page.screenshot({ path: `test-results/sor-yukleme-${tag}.png` });
    });

    test(`Soru Çöz: form, çözüm, F5 · ${tag}`, { tag: ["@public"] }, async ({ page }) => {
      await theme(page, mode);
      await page.setViewportSize({ width, height: 844 });
      await page.route("**/api/ai/solve", (route) =>
        route.fulfill({
          status: 200,
          contentType: "application/x-ndjson",
          body: [
            { type: "stage", stage: "solving" },
            { type: "solution", solution: SOLUTION, status: "checked", ms: 7000, agreed: true },
            { type: "done", ms: 7000 },
          ]
            .map((event) => JSON.stringify(event))
            .join("\n") + "\n",
        }),
      );
      await page.goto("/e2e/ic-ekran?ekran=soru");
      await expect(page.locator(".cp-solver-hero")).toBeVisible({ timeout: 30_000 });
      const form = page.getByRole("radiogroup", { name: "Çözüm nasıl gelsin?" });
      await expect(form).toBeVisible();
      await form.getByRole("radio", { name: /Adım Adım/ }).click();
      const go = page.locator(".cp-solver-go");
      await expect(go).toBeDisabled();
      await page.screenshot({ path: `test-results/sor-coz-bos-${tag}.png`, fullPage: true });
      await page.fill("#cp-solver-text", "Bir sayının 3 katının 5 fazlası, 2 katının 17 eksiğine eşit. Sayı kaç?");
      await go.click();
      await expect(page.locator(".cp-solver-result")).toBeVisible({ timeout: 15_000 });
      await expect(page.locator(".cp-solver-hero")).toBeHidden();
      await expect(page.getByText("Çift Kontrollü Çözüm")).toBeVisible({ timeout: 15_000 });
      await expect(page.locator(".cp-solver-step h3")).toHaveCount(3);
      expect(await overflow(page)).toBeLessThanOrEqual(1);
      await page.screenshot({ path: `test-results/sor-coz-cozum-${tag}.png`, fullPage: true });

      await page.reload();
      await expect(page.locator(".cp-solver-result")).toBeVisible({ timeout: 30_000 });
      await expect(page.locator(".cp-solver-flow.lw-playing")).toHaveCount(0);
      await expect(page.locator(".cp-solver-hero")).toBeHidden();
      await page.getByRole("button", { name: /Yeni Soru Yükle/ }).click();
      await expect(page.locator(".cp-solver-input")).toBeVisible();
      await expect(page.getByRole("radio", { name: /Adım Adım/ })).toHaveAttribute("aria-checked", "true");
      expect(await page.evaluate(() => sessionStorage.getItem("cp:soru-coz:cozum"))).toBeNull();
    });
  }
}

for (const entry of ["yapıştır", "hızlı yaz"]) {
  test(`Öğretmen v3: yanıt üretilirken yalnız ■ (Konuş yazısı yok) · ${entry}`, { tag: ["@public"] }, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.route("**/api/teacher/conversations", (route) =>
      route.fulfill({ contentType: "application/json", body: JSON.stringify({ groups: [] }) }),
    );
    const submitted: string[] = [];
    await page.route("**/api/ai/chat", route => {
      submitted.push(route.request().postDataJSON().message);
      return new Promise<void>(() => {});
    });
    await page.goto("/e2e/ana-ekran?durum=sohbet&ogretmen=v2");
    await expect(page.locator(".cx-v3-thread")).toBeVisible({ timeout: 30_000 });
    const action = page.locator(".cx-v3-action");
    const box = page.locator(".cx-v3-input");
    if (entry === "yapıştır") await box.fill("Türev nedir?");
    else await box.pressSequentially("Türev nedir?");
    await box.press("Enter");
    // Önceki durumun değişmesini beklemeden, ekrandaki ilk düzenlenebilir anda Enter.
    await expect(action).toHaveAttribute("data-mode", "stop");
    await box.press("Enter");
    await expect(box).toHaveValue("");
    await expect.poll(() => submitted).toEqual(["Türev nedir?"]);
    await expect(action).not.toContainText("Konuş");
    expect(await action.locator(":scope > span").count()).toBe(1);
    await page.screenshot({ path: `test-results/sor-v3-durdur-390-${entry}.png` });
  });
}
