import path from "node:path";
import { expect, test, type Page } from "@playwright/test";

/*
  Mobil kalite paketi PR-6 (10 Aralık 2026): "Ne hakkında olsun?" akışı, öğretmen ekranının sade selamı ve bağlam
  şeridi, sohbetteki üretim kartı. Galeri fikstürleri gerçek bileşenlerle, sabit örnek veriyle; üretim kartının uçları
  testte yakalanır (model çağrısı yok). 360 ve 390 px: üç ekran, Android geri tuşu her ekranda bir geri, yana taşma
  yok, dokunma ≥ 44 px; üretim kartında aşama satırı iş kaydından ve "Yetersiz Kredi". Web hâli: "+" satırları bugünkü
  stüdyolara. Görüntüler `GALERI_KLASOR` verilirse oraya.
*/

const APP_ANDROID =
  "Mozilla/5.0 (Linux; Android 15; Pixel 8; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/141.0 Mobile Safari/537.36 CortexPlusApp/1 (android)";
const ONBOARDING_STORAGE = "CapacitorStorage.cp.native.onboarding.v1";

async function shot(page: Page, name: string, outputPath: (name: string) => string) {
  const dir = process.env.GALERI_KLASOR;
  await page.screenshot({ path: dir ? path.join(dir, `${name}.png`) : outputPath(`${name}.png`), fullPage: true });
}

async function prepare(page: Page) {
  await page.addInitScript((key) => {
    window.localStorage.setItem(key, "1");
    // Senkron yansı: yoksa karar beklenirken açılış örtüsü (#050506) bir an çizilir, görüntü kara çıkar.
    window.localStorage.setItem("cp.native.onboarding.done", "1");
    window.localStorage.setItem("cortex-gamification-v1", "1");
  }, ONBOARDING_STORAGE);
}

async function open(page: Page, url: string) {
  await page.goto(url);
  await expect(page.locator("[data-gallery]")).toBeVisible({ timeout: 30_000 });
  await expect(page.locator("[data-native-onboarding-cover]")).toHaveCount(0, { timeout: 30_000 });
}

async function checkLayout(page: Page, selector: string) {
  const report = await page.evaluate((scope) => {
    const overflow = document.documentElement.scrollWidth - window.innerWidth;
    const small = [...document.querySelectorAll<HTMLElement>(`${scope} button, ${scope} a`)]
      .filter((node) => node.offsetParent !== null && !node.hasAttribute("data-e2e-back"))
      .map((node) => {
        const box = node.getBoundingClientRect();
        return { text: node.textContent?.trim().slice(0, 24), width: box.width, height: box.height };
      })
      .filter((item) => item.height < 44 || item.width < 44);
    return { overflow, small };
  }, selector);
  expect(report.overflow, "yana taşma").toBeLessThanOrEqual(0);
  expect(report.small, "dokunma alanı").toEqual([]);
}

for (const size of [
  { width: 360, height: 800 },
  { width: 390, height: 844 },
]) {
  test.describe(`PR-6 akış ${size.width} px`, () => {
    test.use({ userAgent: APP_ANDROID, viewport: size, hasTouch: true, isMobile: true, colorScheme: "dark" });
    test.beforeEach(async ({ page }) => prepare(page));

    test("üç ekran, geri tuşu her ekranda bir geri, son düğme stüdyoyu seçimle açar", async ({ page }, testInfo) => {
      await open(page, "/e2e/mobil/uret-podcast");
      await expect(page.locator("html")).toHaveClass(/cx-native/);
      await expect(page.getByRole("heading", { name: "Ne hakkında olsun?" })).toBeVisible();
      await expect(page.getByRole("button", { name: "Fotoğraf çek" })).toBeVisible();
      await expect(page.getByRole("button", { name: "Konuyu yaz" })).toBeVisible();
      await checkLayout(page, ".cxm-flow");
      await shot(page, `pr6-${size.width}-1-kaynak`, (name) => testInfo.outputPath(name));

      await page.getByText("Biyoloji · Hücre Bölünmeleri").click();
      await expect(page.getByRole("heading", { name: "Hangi konu?" })).toBeVisible();
      await expect(page.getByRole("group", { name: "Süzgeç" })).toBeVisible();
      await page.getByRole("button", { name: "Zayıf" }).click();
      await expect(page.getByRole("checkbox")).toHaveCount(1);
      await page.getByRole("checkbox", { name: /Mitoz bölünme/ }).click();
      // Çoklu konu (10 Aralık 2026): Tümü süzgecine dönüp ikinci konu seçilir.
      await page.getByRole("button", { name: "Tümü" }).click();
      await page.getByRole("checkbox", { name: /Mayoz bölünme/ }).click();
      await expect(page.getByRole("button", { name: "Seçilenleri kullan (2)" })).toBeVisible();
      await checkLayout(page, ".cxm-flow");
      await shot(page, `pr6-${size.width}-2-konular`, (name) => testInfo.outputPath(name));

      await page.getByRole("button", { name: "Seçilenleri kullan (2)" }).click();
      await expect(page.getByRole("heading", { name: "Materyal" })).toBeVisible();
      await expect(page.locator(".cxm-flow-material")).toHaveCount(2);
      await expect(page.getByRole("button", { name: /Podcast oluştur · \d+ Kredi/ })).toBeVisible();
      await checkLayout(page, ".cxm-flow");
      await shot(page, `pr6-${size.width}-3-materyal`, (name) => testInfo.outputPath(name));

      // Android geri tuşu: materyal → konular → kaynak → sayfaya bırakır.
      const back = page.locator("[data-e2e-back]");
      await back.dispatchEvent("click");
      await expect(page.getByRole("heading", { name: "Hangi konu?" })).toBeVisible();
      await back.dispatchEvent("click");
      await expect(page.getByRole("heading", { name: "Ne hakkında olsun?" })).toBeVisible();
      await back.dispatchEvent("click");
      await expect(back).toHaveAttribute("data-passed", "1");

      // Yeniden ilerle, son düğme bugünkü stüdyoyu seçim ve kendiliğinden başlatmayla açar.
      await page.getByText("Biyoloji · Hücre Bölünmeleri").click();
      await page.getByRole("button", { name: "Hazırlığın tamamını kullan" }).click();
      const [request] = await Promise.all([
        page.waitForRequest((req) => req.url().includes("/studio/podcast") && req.url().includes("baslat=1")),
        page.getByRole("button", { name: /Podcast oluştur · \d+ Kredi/ }).click(),
      ]);
      expect(new URL(request.url()).searchParams.get("topic")).toBe("Biyoloji · Hücre Bölünmeleri");
    });

    test("iki konu: stüdyo isteği iki konuyu da taşır", async ({ page }) => {
      await open(page, "/e2e/mobil/uret-kartlar");
      await page.getByText("Biyoloji · Hücre Bölünmeleri").click();
      await page.getByRole("checkbox", { name: /Mitoz bölünme/ }).click();
      await page.getByRole("checkbox", { name: /Hücre döngüsü/ }).click();
      await page.getByRole("button", { name: "Seçilenleri kullan (2)" }).click();
      const [request] = await Promise.all([
        page.waitForRequest((req) => req.url().includes("/studio/flashcard") && req.url().includes("baslat=1")),
        page.getByRole("button", { name: /Kartları oluştur · \d+ Kredi/ }).click(),
      ]);
      expect(new URL(request.url()).searchParams.getAll("topics")).toEqual(["Mitoz bölünme", "Hücre döngüsü"]);
    });

    test("video: konu seçmeden devam yok; hazırlıksız boş durum", async ({ page }) => {
      await open(page, "/e2e/mobil/uret-video");
      await expect(page.getByRole("button", { name: "Fotoğraf çek" })).toHaveCount(0);
      await page.getByText("Biyoloji · Hücre Bölünmeleri").click();
      await expect(page.getByRole("button", { name: "Bir konu seç" })).toBeDisabled();
      await open(page, "/e2e/mobil/uret-kartlar?durum=bos");
      await expect(page.getByText("Henüz bir hazırlığın yok.")).toBeVisible();
      await checkLayout(page, ".cxm-flow");
    });

    test("öğretmen ekranı: sade selam ve bağlam şeridi", async ({ page }, testInfo) => {
      await open(page, "/e2e/mobil/ogretmen-bos");
      await expect(page.getByRole("heading", { name: "Selam Deniz!" })).toBeVisible();
      const strip = page.getByRole("button", { name: /Bağlam: Biyoloji/ });
      await expect(strip).toBeVisible();
      await page.waitForTimeout(1200);
      await shot(page, `pr6-${size.width}-ogretmen-bos`, (name) => testInfo.outputPath(name));
      await strip.click();
      const sheet = page.getByRole("dialog");
      await expect(sheet).toBeVisible();
      await expect(page.getByRole("radio", { name: /Biyoloji/ })).toHaveAttribute("aria-checked", "true");
      await page.waitForTimeout(600);
      await shot(page, `pr6-${size.width}-baglam-secici`, (name) => testInfo.outputPath(name));
      await page.getByRole("radio", { name: /Genel/ }).click();
      await expect(sheet).toBeHidden();
      await expect(page.locator("[data-selected-context]")).toHaveText("genel");
      await expect(page.getByRole("button", { name: /Bağlam: Genel/ })).toBeFocused();
    });
  });
}

test.describe("PR-6 üretim kartı (390 px, uygulama)", () => {
  test.use({ userAgent: APP_ANDROID, viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, colorScheme: "dark" });
  test.beforeEach(async ({ page }) => prepare(page));

  test("podcast: aşama iş kaydından, bitince Hazır · Aç (0 Kredi)", async ({ page }, testInfo) => {
    let done = false;
    // Son kaydedilen yol önce eşleşir: genel podcast ucu önce, durum ucu sonra.
    await page.route("**/api/learning/exam-prep/podcast**", (route) => {
      if (route.request().method() === "POST") return route.fulfill({ status: 202, json: { ok: true, pending: true, job: "j" } });
      return route.fulfill({ json: { ok: true, job: { status: done ? "done" : "running", startedAt: 1 } } });
    });
    await page.route("**/api/learning/exam-prep/podcast/status**", (route) =>
      route.fulfill({ json: { ok: true, status: done ? "ready" : "synthesizing_audio", errorCode: null } }),
    );
    await open(page, "/e2e/mobil/uretim-podcast");
    await page.getByRole("button", { name: /Oluştur · \d+ Kredi/ }).click();
    await expect(page.getByText("Ses hazırlanıyor")).toBeVisible();
    await shot(page, "pr6-uretim-asama", (name) => testInfo.outputPath(name));
    done = true;
    const ready = page.getByRole("link", { name: "Hazır · Aç (0 Kredi)" });
    await expect(ready).toBeVisible({ timeout: 10_000 });
    await expect(ready).toHaveAttribute("href", /\/podcast\?topicId=/);
    await shot(page, "pr6-uretim-hazir", (name) => testInfo.outputPath(name));
  });

  test("kredi yetmezse tek Yetersiz Kredi olayı, kart başa döner", async ({ page }) => {
    await page.route("**/api/learning/exam-prep/video**", (route) =>
      route.fulfill({ status: 402, json: { code: "INSUFFICIENT_CREDITS", required: 8, available: 2, deficit: 6 } }),
    );
    await open(page, "/e2e/mobil/uretim-video");
    await page.evaluate(() => {
      (window as unknown as { __credit: number }).__credit = 0;
      window.addEventListener("cp:insufficient-credits", () => {
        (window as unknown as { __credit: number }).__credit += 1;
      });
    });
    await page.getByRole("button", { name: /Oluştur · \d+ Kredi/ }).click();
    await expect.poll(() => page.evaluate(() => (window as unknown as { __credit: number }).__credit)).toBe(1);
    await expect(page.getByRole("button", { name: /Oluştur · \d+ Kredi/ })).toBeVisible();
  });
});

test.describe("PR-6 '+' sayfası: uygulamada akış, web'de bugünkü stüdyo", () => {
  test("web: üretim satırları stüdyolara gider", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await open(page, "/e2e/mobil/arti");
    await expect(page.locator("html")).not.toHaveClass(/cx-native/);
    await expect(page.locator("[data-plus-item='podcast']")).toHaveAttribute("href", /^\/studio\/podcast/);
    await expect(page.locator("[data-plus-item='quiz']")).toHaveAttribute("href", /\/studio\/quiz/);
  });

  test.describe("uygulama", () => {
    test.use({ userAgent: APP_ANDROID, viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    test.beforeEach(async ({ page }) => prepare(page));
    test("uygulama: üretim satırları akışı açar", async ({ page }) => {
      await open(page, "/e2e/mobil/arti");
      await expect(page.locator("[data-plus-item='podcast']")).toHaveAttribute("href", "/uret/podcast");
      await expect(page.locator("[data-plus-item='flashcard']")).toHaveAttribute("href", "/uret/kartlar");
      await expect(page.locator("[data-plus-item='sozlu']")).toHaveAttribute("href", "/uret/sozlu");
      await expect(page.locator("[data-plus-item='radyo']")).not.toHaveAttribute("href", /\/uret\//);
    });
  });
});

test.describe("dar ekranda öğretmenle sesli ve yazılı iletişim", () => {
  test.use({
    userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1 CortexPlusApp/1 (ios)",
    viewport: { width: 320, height: 568 }, isMobile: true, hasTouch: true, colorScheme: "dark",
  });

  test("öğretmen üst çubuğunda sayaçlar ve bildirim çanı dar ekranda kesilmez", async ({ page }) => {
    await prepare(page);
    await open(page, "/e2e/mobil/ogretmen");
    const header = page.locator("header.cx-home-top");
    const bell = header.locator(".cx-bell-btn");
    await expect(bell).toBeVisible({ timeout: 30_000 });
    await page.evaluate(async () => { await document.fonts.ready; });
    for (const width of [390, 380, 379, 360, 320]) {
      await page.setViewportSize({ width, height: 568 });
      // Kabuk taşmayı gizliyor. Sayfanın scrollWidth değeri ve toBeVisible tek başına yeterli değil.
      await expect.poll(() => header.evaluate((top) => {
        const logo = top.querySelector(".cx-home-logo")!;
        const streak = top.querySelector(".cx-home-streak")!;
        const credits = top.querySelector(".cx-home-credits")!;
        const button = top.querySelector(".cx-bell-btn")!;
        const values = [streak.querySelector("span")!, credits.querySelector(".cx-home-credits-num")!];
        const original = values.map(node => node.textContent);
        const fits = () => {
          const boxes = [logo, streak, credits, button].map(node => node.getBoundingClientRect());
          const ring = boxes[3];
          const hit = document.elementFromPoint(ring.right - 6, ring.top + ring.height / 2);
          return button.contains(hit) && ring.right + 4 <= document.documentElement.clientWidth &&
            boxes.every((box, i) => box.left >= 0 && box.width >= 44 && box.height >= 44 &&
              boxes.slice(0, i).every(other => other.right <= box.left || other.bottom <= box.top ||
                other.left >= box.right || other.top >= box.bottom));
        };
        if (!fits()) return "normal sayaçlar";
        try {
          values[0].textContent = "365";
          values[1].textContent = "1200";
          return fits() ? "tamam" : "uzun sayaçlar";
        } finally {
          values.forEach((node, i) => { node.textContent = original[i]; });
        }
      }), { message: `${width} px üst çubuk` }).toBe("tamam");
    }
    await bell.tap();
    await expect(bell).toHaveAttribute("aria-expanded", "true");
    await expect(page.locator(".cx-bell-panel")).toBeVisible();
  });

  test("Bilge karşılama ekranında hazırlık seçimi ve ilk mesaj aynı anda erişilebilir", async ({ page }) => {
    await prepare(page);
    await page.goto("/e2e/ana-ekran?ogretmen=v2&durum=karsilama&hazirlik=1&konus=1");
    await expect(page.locator("[data-native-onboarding-cover]")).toHaveCount(0, { timeout: 30_000 });
    const welcome = page.locator(".cx-v3[data-welcome]");
    const box = welcome.getByRole("textbox", { name: "Mesajın" });
    await expect(welcome.getByRole("heading", { name: /Selam/ })).toBeInViewport();
    await expect(welcome.locator(".cx-v3-ai-notice")).toBeInViewport({ ratio: 1 });
    await expect(welcome.getByRole("button", { name: /Bağlam:/ })).toBeInViewport({ ratio: 1 });
    await expect(welcome.getByRole("button", { name: "Konuş" })).toBeInViewport({ ratio: 1 });
    await expect(box).toBeInViewport({ ratio: 1 });
    await box.tap();
    await expect(box).toBeFocused();
    await box.fill("İlk konuyu anlatır mısın?");
    await expect(welcome.getByRole("button", { name: "Gönder" })).toBeInViewport({ ratio: 1 });
  });

  test("dosya ipucu dar ekranda kesilmez, yazı temizlenince konuşma düğmesi geri gelir", async ({ page }) => {
    await prepare(page);
    await open(page, "/e2e/mobil/ogretmen");
    const box = page.locator("textarea.cx-v3-input");
    const talk = page.locator('.cx-v3-action[data-mode="talk"]');
    await expect(talk).toBeVisible({ timeout: 30_000 });
    await expect(box).toHaveAttribute("placeholder", /fotoğraf.+PDF/);
    await page.evaluate(async () => { await document.fonts.ready; });
    for (const width of [430, 390, 360, 320]) {
      await page.setViewportSize({ width, height: 568 });
      await expect.poll(() => box.evaluate((input, maxLines) => {
        const style = getComputedStyle(input);
        const usable = input.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
        const height = input.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom);
        const ctx = document.createElement("canvas").getContext("2d")!;
        ctx.font = style.fontWeight + " " + style.fontSize + " " + style.fontFamily;
        return usable >= ctx.measureText("Sorunu yaz,").width && input.scrollHeight <= input.clientHeight + 1 &&
          height <= maxLines * parseFloat(style.lineHeight) + 1;
      }, width < 390 ? 3 : 2), { message: `${width} px dosya ipucu` }).toBe(true);
      await expect.poll(() => talk.evaluate(button => button.clientHeight >= 44 && button.scrollWidth <= button.clientWidth + 1)).toBe(true);
      await checkLayout(page, ".cx-v3-line");
    }
    await box.tap();
    await expect(box).toBeFocused();
    await box.fill("Başka bir örnek verir misin?");
    await expect(page.locator('.cx-v3-action[data-mode="send"]')).toBeVisible();
    await expect(box).toHaveValue("Başka bir örnek verir misin?");
    await box.fill("");
    await expect(talk).toBeVisible();
  });
});
