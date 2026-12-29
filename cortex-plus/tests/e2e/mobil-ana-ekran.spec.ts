import path from "node:path";
import { expect, test, type Page } from "@playwright/test";

/*
  Mobil ana ekran ve gezinme (10 Aralık 2026, PR-4B; T-1 ile son hâli). Uygulama kimliğiyle (html.cx-native) ana ekran:
  selam üst çubukta, sınav şeridi, Genel Hazırlık halkası, iki tonlu başlık, tek "Devam et", dört çip, soru çubuğu; alt
  çubukta dört simge sekme ve 62 px "+". Yeni öğrencide ilk ekran. Web'de ana ekran bugünkü gibi; masaüstünde "Başla"
  aynı eylem listesini açar. Yazı tipleri web'de hiç indirilmez.
*/

const APP_ANDROID =
  "Mozilla/5.0 (Linux; Android 15; Pixel 8; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/141.0 Mobile Safari/537.36 CortexPlusApp/1 (android)";
const ONBOARDING_STORAGE = "CapacitorStorage.cp.native.onboarding.v1";
const HOME = "/e2e/ana-ekran?mobil=1&hazirlik=1&plan=plus";

async function prepare(page: Page) {
  await page.addInitScript((key) => {
    window.localStorage.setItem(key, "1");
    // Senkron yansı: yoksa karar beklenirken açılış örtüsü (#050506) bir an çizilir, görüntü kara çıkar.
    window.localStorage.setItem("cp.native.onboarding.done", "1");
    window.localStorage.setItem("cortex-gamification-v1", "1");
  }, ONBOARDING_STORAGE);
}

async function shot(page: Page, name: string, outputPath: (name: string) => string) {
  const dir = process.env.GALERI_KLASOR;
  await page.screenshot({ path: dir ? path.join(dir, `${name}.png`) : outputPath(`${name}.png`) });
}

async function ready(page: Page) {
  await expect(page.locator("[data-mobile-home]")).toBeVisible({ timeout: 30_000 });
  await expect(page.locator("[data-native-onboarding-cover]")).toHaveCount(0, { timeout: 30_000 });
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  await page.waitForTimeout(800);
}

/** Mobil yazı tiplerinin dosya adresleri (@font-face kuralları; next/font aile adı "__Plus_Jakarta_Sans_…"). */
async function mobileFontUrls(page: Page) {
  return page.evaluate(() => {
    const urls: string[] = [];
    for (const sheet of [...document.styleSheets]) {
      let rules: CSSRuleList;
      try {
        rules = sheet.cssRules;
      } catch {
        continue;
      }
      for (const rule of [...rules]) {
        if (!(rule instanceof CSSFontFaceRule)) continue;
        if (!/Jakarta|Plex|Newsreader|Caveat/i.test(rule.style.getPropertyValue("font-family"))) continue;
        for (const match of rule.style.getPropertyValue("src").matchAll(/url\(["']?([^"')]+)["']?\)/g)) {
          urls.push(new URL(match[1], location.href).pathname);
        }
      }
    }
    return urls;
  });
}

/** next/font aile adları ("__Plus_Jakarta_Sans_…"); yüklenmiş olanlar. */
async function loadedMobileFonts(page: Page) {
  return page.evaluate(() =>
    [...document.fonts].filter((font) => /Jakarta|Plex|Newsreader|Caveat/i.test(font.family) && font.status === "loaded").map((font) => font.family),
  );
}

const RING_SIZE: Record<string, number> = { "360x800": 184, "375x667": 132, "390x844": 212 };

test.describe("Sohbet geçmişi olan çok dersli ana ekran", () => {
  test.use({ userAgent: APP_ANDROID, isMobile: true, hasTouch: true });

  test("Geçmiş satırı varken ilk açılışta Devam et Bilge çubuğunun üstünde kalır", async ({ page }) => {
    await prepare(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(HOME + "&ogretmen=v2");
    await ready(page);
    await expect(page.getByRole("button", { name: "Geçmiş", exact: true })).toBeVisible();
    for (const [width, height] of [[390, 844], [360, 800], [430, 932], [375, 667]]) {
      await page.setViewportSize({ width, height });
      await expect.poll(() => page.evaluate(() => {
        const button = document.querySelector(".cxm-continue")!.getBoundingClientRect();
        const bar = document.querySelector(".cxm-askbar")!.getBoundingClientRect();
        return bar.top - button.bottom;
      }), { message: `${width} × ${height}` }).toBeGreaterThanOrEqual(8);
      const ring = page.locator(".cxm-ring");
      const inset = await ring.evaluate(el => {
        const label = el.querySelector(".cxm-ring-center")!.getBoundingClientRect();
        const circle = el.getBoundingClientRect();
        return Math.min(label.left - circle.left, circle.right - label.right);
      });
      expect(inset, `Hazırlık yazısı halkanın içinde, ${width} × ${height}`).toBeGreaterThanOrEqual(10);
    }
  });
});

for (const size of [
  { width: 360, height: 800 },
  { width: 375, height: 667 },
  { width: 390, height: 844 },
] as const) {
  for (const scheme of ["dark", "light"] as const) {
    test.describe(`uygulamada ana ekran ${size.width}×${size.height} ${scheme}`, () => {
      test.use({ userAgent: APP_ANDROID, viewport: size, hasTouch: true, isMobile: true, colorScheme: scheme });

      test("şerit, halka, iki tonlu başlık, sabit satırlar, tek Devam et, soru çubuğu; taşma ve binme yok", async ({ page }, testInfo) => {
        await prepare(page);
        await page.goto(HOME);
        await ready(page);
        await expect(page.locator("html")).toHaveClass(/cx-native/);
        if (scheme === "light") await page.evaluate(() => document.documentElement.classList.remove("dark"));
        await expect(page.locator(".cx-home-greeting")).toHaveText("Merhaba Öğrenci");
        await expect(page.locator(".cx-home-top .cx-home-logo")).toBeHidden();
        const strip = page.getByRole("navigation", { name: "Sınavların" });
        await expect(strip.getByRole("button")).toHaveCount(3);
        await expect(strip.getByRole("button", { pressed: true })).toHaveAttribute("aria-label", /35 gün/);
        await expect(strip.getByRole("link", { name: "Yeni sınav hazırlığı" })).toBeVisible();
        await expect(page.getByRole("img", { name: "Hazırlık yüzde 41" })).toBeVisible();
        await expect(page.locator(".cxm-focus-muted")).toHaveText("Hücre");
        // P4 (12 Aralık 2026): çipler kalktı; halkanın altında üç sabit satır.
        await expect(page.getByRole("navigation", { name: "Hızlı eylemler" })).toHaveCount(0);
        await expect(page.locator(".cxm-fact")).toHaveCount(3);
        await expect(page.locator(".cxm-continue")).toHaveCount(1);
        // Çoklu hazırlıkta tarih, üç bilgi kutusu ve gezinme seçilen temayı paylaşır.
        const home = page.locator('.cxm-home[data-cp-screen="3"]');
        await expect(home).toHaveCSS("background-image", "none");
        await expect(home).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
        await expect(home.locator(".cxm-ring-pct")).toHaveCSS("background-image", /linear-gradient/);
        const surface = await strip.getByRole("button", { pressed: false }).first()
          .evaluate(el => getComputedStyle(el).backgroundColor);
        expect(surface).not.toBe("rgba(0, 0, 0, 0)");
        for (const fact of await home.locator(".cxm-fact").all()) {
          await expect(fact).toHaveCSS("background-color", surface);
        }
        await expect(page.locator(".cp-sor-composer-zone")).toBeHidden();
        const nav = page.locator(".cp-sor-bottomnav");
        await expect(nav.locator(".cp-sor-bottomnav-link")).toHaveCount(4);
        const ring = await page.locator(".cxm-ring").boundingBox();
        expect(Math.round(ring!.width)).toBe(RING_SIZE[`${size.width}x${size.height}`]);
        await page.evaluate(() => {
          const scroller = document.querySelector(".cxm-home")?.closest<HTMLElement>("[data-chat-scroll], .cp-sor-thread, main") ?? document.scrollingElement;
          scroller?.scrollTo({ top: 1e6 });
          window.scrollTo({ top: 1e6 });
        });
        await page.waitForTimeout(300);
        // Sayfa 80 px'ten fazla kaydıysa soru çubuğu yuvarlağa iner (11 Aralık 2026, `sor-cubugu-kaydirma.spec.ts`).
        // Açık düzeni ölçmek için 20 px yukarı kaydırılır: 12 px histerezisi aşar, çubuk yeniden açılır.
        await page.waitForTimeout(400);
        if (await page.locator(".cxm-askbar[data-collapsed]").count()) {
          await page.evaluate(() => window.scrollBy({ top: -20, behavior: "instant" }));
          await expect(page.locator(".cxm-askbar[data-collapsed]")).toHaveCount(0);
          await page.waitForTimeout(650);
        }
        const result = await page.evaluate(() => {
          const box = (selector: string) => document.querySelector(selector)!.getBoundingClientRect();
          const ask = box(".cxm-askbar");
          const tray = box(".cp-sor-bottomnav-tray");
          const plus = box(".cp-sor-bottomnav-plus");
          const order = [".cxm-strip", ".cxm-ring", ".cxm-focus-label", ".cxm-focus-title", ".cxm-facts", ".cxm-focus-step", ".cxm-continue"].map(box);
          const stacked = order.every((rect, index) => index === 0 || rect.top >= order[index - 1].bottom - 0.5);
          const small = [...document.querySelectorAll<HTMLElement>(".cxm-continue, .cxm-strip-box, .cxm-askbar-main, .cxm-askbar-mic, .cp-sor-bottomnav-link, .cp-sor-bottomnav-plus")]
            .map((node) => node.getBoundingClientRect())
            .filter((rect) => rect.height < 44 || rect.width < 44);
          return {
            overflow: document.documentElement.scrollWidth - window.innerWidth,
            gap: Math.round(Math.min(tray.top, plus.top) - ask.bottom),
            chipsAboveAsk: order[order.length - 1].bottom <= ask.top + 0.5,
            stacked,
            plus: [Math.round(plus.width), Math.round(plus.height)],
            ask: Math.round(ask.height),
            small: small.length,
          };
        });
        expect(result.overflow).toBeLessThanOrEqual(0);
        expect(result.gap).toBeGreaterThanOrEqual(10);
        expect(result.chipsAboveAsk).toBe(true);
        expect(result.stacked).toBe(true);
        expect(result.plus).toEqual([62, 62]);
        expect(result.ask).toBe(54);
        expect(result.small).toBe(0);
        await shot(page, `ana-ekran-${scheme}-${size.width}x${size.height}`, (name) => testInfo.outputPath(name));
      });

      test("yeni öğrencinin ilk ekranı: taşma yok, düğmeler 52 px, satırlar 68 px", async ({ page }, testInfo) => {
        await prepare(page);
        await page.goto("/e2e/ana-ekran?mobil=1&plan=plus");
        await expect(page.locator("[data-mobile-first-screen]")).toBeVisible({ timeout: 30_000 });
        if (scheme === "light") await page.evaluate(() => document.documentElement.classList.remove("dark"));
        await expect(page.getByRole("heading", { name: "İlk dersini birlikte kuralım." })).toBeVisible();
        const result = await page.evaluate(() => ({
          overflow: document.documentElement.scrollWidth - window.innerWidth,
          buttons: [...document.querySelectorAll<HTMLElement>(".cxm-first-pick, .cxm-first-camera")].map((node) => Math.round(node.getBoundingClientRect().height)),
          rows: [...document.querySelectorAll<HTMLElement>(".cxm-first-row")].map((node) => Math.round(node.getBoundingClientRect().height)),
          // Düğme yazısı tek satırda ve düğmeye sığar (360 px'te "Fotoğraf çek" iki satıra kırılıyordu).
          oneLine: [...document.querySelectorAll<HTMLElement>(".cxm-first-pick, .cxm-first-camera")].map((node) => {
            const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
            let wraps = false;
            for (let text = walker.nextNode(); text; text = walker.nextNode()) {
              if (!text.textContent?.trim()) continue;
              const range = document.createRange();
              range.selectNodeContents(text);
              // Kırılan yazı düğümü birden çok satır kutusu verir.
              if ([...range.getClientRects()].filter((rect) => rect.width > 0).length > 1) wraps = true;
            }
            return !wraps && node.scrollWidth <= node.clientWidth;
          }),
        }));
        expect(result.overflow).toBeLessThanOrEqual(0);
        expect(result.buttons).toEqual([52, 52]);
        expect(result.oneLine).toEqual([true, true]);
        expect(result.rows.every((height) => height >= 68)).toBe(true);
        await shot(page, `ilk-ekran-${scheme}-${size.width}x${size.height}`, (name) => testInfo.outputPath(name));
      });
    });
  }
}

test.describe("uygulamada ana ekranın davranışı", () => {
  test.use({ userAgent: APP_ANDROID, viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, colorScheme: "dark" });

  test("soru çubuğu öğretmenin ilk sözünü açar; ana ekran kalkar, yazma alanı görünür", async ({ page }) => {
    await prepare(page);
    await page.goto(HOME);
    await ready(page);
    await page.getByRole("button", { name: "Bilge'ye sor ya da konuş" }).click();
    await expect(page.locator(".cp-teacher-greeting")).toContainText("Bugün ne çalışmak istersin?");
    await expect(page.locator("[data-mobile-home]")).toHaveCount(0);
    await expect(page.locator(".cp-sor-composer-zone")).toBeVisible();
  });

  test("sesli konuş: sesli görüşme dinlemiyorsa yazılı sohbet açılır", async ({ page }) => {
    await prepare(page);
    await page.goto(HOME);
    await ready(page);
    await page.getByRole("button", { name: "Sesli konuş" }).click();
    await expect(page.locator(".cp-teacher-greeting")).toContainText("Bugün ne çalışmak istersin?");
  });

  test("+ sayfası: Kamera aynı dokunuşta dosya seçiciyi açar; Soru yaz ilk sözü açar; Esc ve odak dönüşü", async ({ page }) => {
    await prepare(page);
    await page.goto(HOME);
    await ready(page);
    const plus = page.getByRole("button", { name: "Yeni" });
    await plus.click();
    const sheet = page.getByRole("dialog", { name: "Ne yapmak istersin?" });
    await expect(sheet).toBeVisible();
    await expect(sheet.getByRole("link", { name: /Sınav Radyosu/ })).toContainText("0 Kredi");
    const chooser = page.waitForEvent("filechooser", { timeout: 5_000 });
    await sheet.getByRole("link", { name: /Kamera/ }).click();
    expect((await chooser).isMultiple()).toBe(false);
    await expect(sheet).toBeHidden();
    await expect(page).toHaveURL(/\/e2e\/ana-ekran/);
    await plus.click();
    await expect(sheet).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(sheet).toBeHidden();
    await expect(plus).toBeFocused();
    await plus.click();
    await sheet.getByRole("link", { name: /Soru yaz/ }).click();
    await expect(page.locator(".cp-teacher-greeting")).toContainText("Bugün ne çalışmak istersin?");
  });

  test("sınav şeridinde seçim hazırlığı değiştirir ve hatırlanır (çerez)", async ({ page }) => {
    await prepare(page);
    await page.goto(HOME);
    await ready(page);
    const strip = page.getByRole("navigation", { name: "Sınavların" });
    await strip.getByRole("button", { name: /127 gün/ }).click();
    await expect(strip.getByRole("button", { name: /127 gün/ })).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator(".cxm-focus-title")).toContainText("Fizik");
    expect(await page.evaluate(() => document.cookie)).toContain("cp_focus_prep=fizik");
    await strip.getByRole("button", { name: "İng." }).click();
    await expect(page.locator(".cxm-focus-title")).toContainText("Okuma");
  });

  test("yazı tipleri uygulamada yüklenir; ana ekranın açılışında düzen kayması ≤ 0,02", async ({ page }) => {
    await prepare(page);
    await page.addInitScript(() => {
      (window as unknown as { __cls: number }).__cls = 0;
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries() as (PerformanceEntry & { value: number; hadRecentInput: boolean })[]) {
          if (!entry.hadRecentInput) (window as unknown as { __cls: number }).__cls += entry.value;
        }
      }).observe({ type: "layout-shift", buffered: true });
    });
    await page.goto(HOME);
    await ready(page);
    // Yazı tipi dosyası derlemede indirilir; geliştirme sunucusu indiremezse yalnız yedek adı taşır (yerel ölçüm).
    const family = await page.evaluate(() => getComputedStyle(document.querySelector(".cxm-focus-title")!).fontFamily);
    expect(family).toMatch(/Jakarta/i);
    const cls = await page.evaluate(() => (window as unknown as { __cls: number }).__cls);
    expect(cls).toBeLessThanOrEqual(0.02);
  });
});

test.describe("web'de", () => {
  test.use({ colorScheme: "dark" });

  test("telefon: ana ekran bugünkü gibi, alt çubuk dört öğe ve +; mobil yazı tipleri indirilmez", async ({ page }, testInfo) => {
    await prepare(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/e2e/ana-ekran?hazirlik=1&plan=plus");
    await expect(page.locator(".cx-home-stage")).toBeVisible({ timeout: 30_000 });
    await expect(page.locator("[data-mobile-home]")).toHaveCount(0);
    await expect(page.locator(".cp-sor-bottomnav .cp-sor-bottomnav-link")).toHaveCount(4);
    await expect(page.getByRole("button", { name: "Yeni" })).toBeVisible();
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    expect(await loadedMobileFonts(page)).toEqual([]);
    await shot(page, "web-ana-ekran-390", (name) => testInfo.outputPath(name));
  });

  test("masaüstü 1280: iki sekme ve Kütüphane; Başla eylem listesini sağ üstte açar, Esc odağı Başla'ya döndürür", async ({ page }, testInfo) => {
    await prepare(page);
    await page.setViewportSize({ width: 1280, height: 860 });
    await page.goto("/e2e/ana-ekran?hazirlik=1&plan=plus");
    await expect(page.locator("header.cx-home-top")).toBeVisible({ timeout: 30_000 });
    await expect(page.locator("header.cx-home-top .cx-home-tab")).toHaveCount(2);
    const start = page.locator("header.cx-home-top .cx-home-start");
    await start.click();
    const sheet = page.getByRole("dialog", { name: "Ne yapmak istersin?" });
    await expect(sheet).toBeVisible();
    const box = (await sheet.boundingBox())!;
    expect(box.x + box.width).toBeGreaterThan(1280 - 40);
    expect(box.y).toBeLessThan(120);
    await page.waitForTimeout(400);
    await shot(page, "masaustu-basla-1280", (name) => testInfo.outputPath(name));
    await page.keyboard.press("Escape");
    await expect(sheet).toBeHidden();
    await expect(start).toBeFocused();
    expect(await loadedMobileFonts(page)).toEqual([]);
  });

  for (const url of ["/", "/e2e/ana-ekran?hazirlik=1&plan=plus"]) {
    test(`${url}: mobil yazı tiplerinin hiçbir dosyası istenmez`, async ({ page }) => {
      const requested: string[] = [];
      page.on("request", (request) => requested.push(new URL(request.url()).pathname));
      await prepare(page);
      await page.goto(url);
      await page.waitForLoadState("load");
      await page.evaluate(() => document.fonts.ready.then(() => undefined));
      await page.waitForTimeout(800);
      const files = await mobileFontUrls(page);
      expect(files.length).toBeGreaterThan(0);
      expect(requested.filter((item) => files.includes(item))).toEqual([]);
      expect(await loadedMobileFonts(page)).toEqual([]);
    });
  }
});

for (const [width, height] of [[320, 568], [360, 640], [360, 800], [390, 844], [430, 932]]) {
  test.describe(`ilk derse erişim ${width}×${height}`, () => {
    test.use({ userAgent: APP_ANDROID, viewport: { width, height }, hasTouch: true, isMobile: true, colorScheme: "dark" });

    for (const general of [true, false]) {
      test(`${general ? "genel" : "sınav"} başlangıcında soru çubuğu ilk eylemleri örtmez`, async ({ page }) => {
        await prepare(page);
        await page.goto(`/e2e/ana-ekran?mobil=1&ogretmen=v2${general ? "&hedef=genel" : ""}`);
        await ready(page);
        const first = page.locator("[data-mobile-first-screen]");
        await expect(first).toBeVisible();
        const controls = first.locator(":scope > .cxm-first-row, .cxm-first-actions button");
        await expect(controls).toHaveCount(general ? 3 : 2);
        const blocked = await controls.evaluateAll((nodes) => {
          const bar = document.querySelector(".cxm-askbar")!.getBoundingClientRect();
          return nodes.filter((node) => {
            const r = node.getBoundingClientRect();
            const hit = document.elementFromPoint(r.left + r.width / 2, r.bottom - 2);
            return r.top < 0 || r.bottom > bar.top || r.width < 44 || r.height < 44 ||
              node.scrollWidth > node.clientWidth || !node.contains(hit);
          }).map((node) => node.textContent);
        });
        expect(blocked).toEqual([]);
        if (general) {
          await expect(first).not.toContainText(/YKS|Müfredat/i);
          await expect(controls.first()).toContainText("Konunu yaz");
          await controls.first().tap();
          await expect(page.locator("[data-mobile-home]")).toHaveCount(0);
          const message = page.locator(".cx-v3[data-welcome]").getByRole("textbox", { name: "Mesajın" });
          await expect(message).toBeInViewport();
          const sent: Record<string, unknown>[] = [];
          await page.route("**/api/ai/chat", async (route) => {
            sent.push(route.request().postDataJSON());
            await route.fulfill({ contentType: "text/plain; charset=utf-8", body: "Bitkiler ışık enerjisiyle besin üretir." });
          });
          await message.fill("Fotosentez");
          await page.locator(".cx-v3[data-welcome]").getByRole("button", { name: "Gönder" }).tap();
          await expect(page.getByText("Bitkiler ışık enerjisiyle besin üretir.").first()).toBeVisible();
          expect(sent).toHaveLength(1);
          expect(sent[0].message).toBe("Fotosentez");
          expect(sent[0]).not.toHaveProperty("welcomeAnswer");
          expect(sent[0]).not.toHaveProperty("contextPrepId");
        } else {
          await expect(first.getByRole("link", { name: /müfredat/i })).toBeVisible();
        }
      });
    }
  });
}
