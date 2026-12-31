import { expect, test, type Page } from "@playwright/test";

/*
  Sor ekranı orkestrasyonu (30 Kasım 2026): üretim derlemesinde, 390 ve 1280 px, açık ve koyu tema.
  - Günlük ruh hali baloncuğu: dört seçenek, ekranın içinde, seçimden sonra kapanır.
  - Alt çubuk ilk mesajdan önce ve sonra aynı üç parça: "+", yazı, tek eylem; ruh hali ve araç simgeleri yok.
  - Sohbet: geçmiş paneli kapalı başlar, saat simgesi yok ("Geçmiş", "Yeni soru"); yanıt altında Sesli oku + Kopyala + ···;
    "N sn düşündü" yok. Hiçbir parça üst üste binmez, sayfa yana kaymaz.
*/

const PH = "Sorunu yaz, fotoğraf veya PDF ekle...";

async function stubSide(page: Page) {
  await page.route("**/api/teacher/conversations", (route) => route.fulfill({ contentType: "application/json", body: JSON.stringify({ groups: [] }) }));
  await page.route("**/api/teacher/start-cards", (route) => route.fulfill({ status: 404, body: "{}" }));
  await page.route("**/api/student/mood", (route) => route.fulfill({ contentType: "application/json", body: JSON.stringify({ ok: true }) }));
}

async function setTheme(page: Page, theme: "dark" | "light") {
  await page.addInitScript((value) => {
    try {
      window.localStorage.setItem("theme", value);
    } catch {
      /* yok */
    }
  }, theme);
}

const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

async function box(page: Page, selector: string) {
  const rect = await page.locator(selector).first().boundingBox();
  if (!rect) throw new Error(`${selector} görünmüyor`);
  return { ...rect, right: rect.x + rect.width, bottom: rect.y + rect.height };
}

/** Öğenin ortasındaki en üstteki öğe kendisi (ya da içi) mi: başka bir şey üstüne binmiyor. */
async function onTop(page: Page, selector: string) {
  return page.locator(selector).first().evaluate((node) => {
    const rect = node.getBoundingClientRect();
    const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
    return Boolean(hit && (hit === node || node.contains(hit)));
  });
}

/** Açılış animasyonu bitsin (görüntü yarı saydam ara kareden alınmasın). */
async function settled(page: Page, selector: string) {
  await page.locator(selector).first().evaluate((node) => Promise.all(node.getAnimations({ subtree: true }).map((animation) => animation.finished)));
}

async function smallestTarget(page: Page, selector: string) {
  return page.locator(selector).first().evaluate((root) => {
    const sizes = [...root.querySelectorAll("button, a")]
      .filter((node) => (node as HTMLElement).offsetParent !== null)
      .map((node) => node.getBoundingClientRect())
      .map((rect) => Math.min(rect.width, rect.height));
    return sizes.length ? Math.min(...sizes) : Infinity;
  });
}

for (const size of [
  { width: 390, height: 844 },
  { width: 1280, height: 800 },
] as const) {
  const phone = size.width < 768;
  for (const theme of ["dark", "light"] as const) {
    test.describe(`Sor ekranı · ${size.width}px · ${theme === "dark" ? "koyu" : "açık"}`, () => {
      test.use({ viewport: size });

      test("ana ekran: ruh hali baloncuğu bir kez, sade üç parçalı kapsül", { tag: ["@public"] }, async ({ page }) => {
        await setTheme(page, theme);
        await stubSide(page);
        await page.goto("/e2e/ana-ekran?ogretmen=v2&hazirlik=1&ruh=1");
        // P1 (12 Aralık 2026): ana ekranın üstüne açılmaz; sohbetin başında satır içi hap.
        await expect(page.getByPlaceholder(PH)).toBeVisible({ timeout: 30_000 });
        await expect(page.getByRole("region", { name: "Günlük ruh hali" })).toHaveCount(0);
        // Sohbetin başı (öğretmenin ilk sözü) açılınca hap görünür.
        await page.goto("/e2e/ana-ekran?ogretmen=v2&hazirlik=1&ruh=1&durum=karsilama");
        const bubble = page.getByRole("region", { name: "Günlük ruh hali" });
        await expect(bubble).toBeVisible({ timeout: 30_000 });
        expect(await bubble.evaluate((el) => getComputedStyle(el).position)).toBe("static");
        await expect(bubble.getByRole("heading", { name: "Merhaba Öğrenci, bugün nasıl hissediyorsun?" })).toBeVisible();
        await expect(bubble.getByRole("button")).toHaveCount(5);
        // Girişteki translateY sırasında Chromium 44px kutuyu 43.9999847
        // ölçebiliyor. Önce gerçek CSS boyutunu, animasyon bittiğinde de
        // dönüştürülmüş kutuyu ve her düğmenin dokunma merkezini denetle.
        const targets = bubble.getByRole("button");
        const minimum = await targets.evaluateAll(buttons => Math.min(...buttons.flatMap(button => {
          const style = getComputedStyle(button);
          return [parseFloat(style.width), parseFloat(style.height)];
        })));
        expect(minimum).toBeGreaterThanOrEqual(phone ? 44 : 40);
        await settled(page, ".cx-mood-bubble");
        const bubbleBox = await box(page, ".cx-mood-bubble");
        expect(bubbleBox.x).toBeGreaterThanOrEqual(0);
        expect(bubbleBox.right).toBeLessThanOrEqual(size.width);
        expect(await smallestTarget(page, ".cx-mood-bubble")).toBeGreaterThanOrEqual(phone ? 44 : 40);
        const reachable = await targets.evaluateAll(buttons => buttons.filter(button => {
          const rect = button.getBoundingClientRect();
          const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
          return hit && button.contains(hit);
        }).length);
        expect(reachable).toBe(5);
        await page.screenshot({ path: `test-results/sor-ruh-hali-${size.width}-${theme}.png` });

        // Kapsül: "+", yazı alanı ve tek eylem; eski araç satırı ve ruh hali simgesi yok.
        const capsule = page.locator(".cx-v3-capsule");
        await expect(capsule).toBeVisible();
        await expect(page.getByPlaceholder(PH)).toBeVisible();
        await expect(capsule.getByRole("button")).toHaveCount(2);
        await expect(page.locator(".cp-sor-composer-tools")).toHaveCount(0);
        await expect(page.getByRole("button", { name: "Ruh hali ve ayarlar" })).toHaveCount(0);
        const capsuleBox = await box(page, ".cx-v3-capsule");
        expect(capsuleBox.x).toBeGreaterThanOrEqual(0);
        expect(capsuleBox.right).toBeLessThanOrEqual(size.width);
        expect(capsuleBox.bottom).toBeLessThanOrEqual(size.height);
        expect(await overflow(page)).toBeLessThanOrEqual(0);

        await bubble.getByRole("button", { name: /Normal/ }).click();
        await expect(page.getByText("Güzel, her zamanki tempomuzla başlıyoruz.")).toBeVisible();
        await expect(bubble).toBeHidden({ timeout: 4000 });
        expect(await onTop(page, ".cx-v3-capsule .cx-v3-input")).toBe(true);
        await page.screenshot({ path: `test-results/sor-ana-ekran-${size.width}-${theme}.png` });

        // "+" menüsü ekranın içinde açılır, dokunma ≥ 44 px.
        await page.getByRole("button", { name: "Ekle ve araçlar" }).click();
        const menu = page.getByRole("menu", { name: "Ekle ve araçlar" });
        await expect(menu).toBeVisible();
        const menuBox = await box(page, ".cx-v3-plus-menu");
        expect(menuBox.x).toBeGreaterThanOrEqual(0);
        expect(menuBox.right).toBeLessThanOrEqual(size.width);
        expect(menuBox.y).toBeGreaterThanOrEqual(0);
        expect(await smallestTarget(page, ".cx-v3-plus-menu")).toBeGreaterThanOrEqual(44);
        await settled(page, ".cx-v3-plus-menu");
        await page.screenshot({ path: `test-results/sor-arti-menu-${size.width}-${theme}.png` });
        await page.keyboard.press("Escape");
        await expect(menu).toBeHidden();

        // Ertesi açılışta baloncuk yok (bugün cevaplandı).
        await page.goto("/e2e/ana-ekran?ogretmen=v2&hazirlik=1&ruh=1&durum=karsilama");
        await expect(page.getByPlaceholder(PH)).toBeVisible({ timeout: 30_000 });
        await expect(page.getByRole("region", { name: "Günlük ruh hali" })).toHaveCount(0);
      });

      test("sohbet: geçmiş kapalı, yazılı Geçmiş ve Yeni soru, iki işlem + ···, düşündü yok", { tag: ["@public"] }, async ({ page }) => {
        await setTheme(page, theme);
        await stubSide(page);
        await page.goto("/e2e/ana-ekran?ogretmen=v2&durum=sohbet");
        await expect(page.locator(".cx-v3-thread")).toBeVisible({ timeout: 30_000 });
        const bar = page.locator(".cx-v3-bar");
        await expect(bar.getByRole("button", { name: "Sohbet geçmişi" })).toHaveText("Geçmiş");
        await expect(bar.getByRole("button", { name: /Yeni soru/ })).toBeVisible();
        await expect(page.getByRole("complementary", { name: "Sohbet geçmişi" })).toBeHidden();
        await expect(page.getByPlaceholder(PH)).toBeVisible();
        await expect(page.locator(".cx-v3-capsule").getByRole("button")).toHaveCount(2);
        const acts = page.locator(".cx-v3-acts").last().getByRole("button");
        await expect(acts).toHaveCount(3);
        expect(await page.locator(".cx-v3").innerText()).not.toMatch(/sn düşündü/);
        expect(await smallestTarget(page, ".cx-v3-bar")).toBeGreaterThanOrEqual(phone ? 44 : 40);
        const barBox = await box(page, ".cx-v3-bar");
        const capsuleBox = await box(page, ".cx-v3-capsule");
        expect(capsuleBox.y).toBeGreaterThan(barBox.bottom);
        expect(await onTop(page, ".cx-v3-capsule .cx-v3-input")).toBe(true);
        expect(await overflow(page)).toBeLessThanOrEqual(0);
        await page.screenshot({ path: `test-results/sor-sohbet-${size.width}-${theme}.png` });
      });
    });
  }
}
