import { expect, test, type Page } from "@playwright/test";

/**
 * Son cila (PR B, 29 Kasım 2026), gerçek bileşenlerle, veritabanısız fikstürlerde. Telefonda (390×844, dokunmatik) ve
 * masaüstünde (1280 px):
 * A) "Hazırsın" ekranı: deneme cümlesi ve konu listesi bir kez; 1 ana düğme + en çok 2 ikincil, kalanı "Diğer seçenekler".
 * B) Sınav sabahı kâğıdı: kapsam satırı, tek kart tam genişlik, formül özetle bölüm arasında tekrar yok, tek ön ekli
 *    tuzak satırı, QR notu.
 * C) Kurulumun yapışkan "Devam et"i kaydırılan kartın üst kenarını kesmez; Canlı Defter araç şeridi üst çubuğa
 *    değmez ve altında ezilmez.
 */

const VIEWPORTS = [
  { name: "390", width: 390, height: 844, mobile: true },
  { name: "1280", width: 1280, height: 800, mobile: false },
] as const;

async function overflow(page: Page) {
  return page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
}

async function overlaps(page: Page, selector: string) {
  return page.evaluate((sel) => {
    const rects = Array.from(document.querySelectorAll<HTMLElement>(sel))
      .filter((el) => el.getBoundingClientRect().height > 0)
      .map((el) => ({ text: el.textContent?.trim() ?? "", rect: el.getBoundingClientRect() }));
    const out: string[] = [];
    for (let i = 0; i < rects.length; i += 1) {
      for (let j = i + 1; j < rects.length; j += 1) {
        const a = rects[i]!.rect;
        const b = rects[j]!.rect;
        if (Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1) {
          out.push(`${rects[i]!.text} × ${rects[j]!.text}`);
        }
      }
    }
    return out;
  }, selector);
}

const occurrences = (text: string, part: string) => text.split(part).length - 1;

/**
 * Görüntünün bir şeridinde hedef renkten (±6) ayrılan piksel sayısı. Görüntü aynı tarayıcıda boş bir sayfanın
 * tuvalinde çözülür (görüntü kütüphanesi gerekmez; boş sayfada içerik güvenlik kuralı yok).
 */
async function countOffPixels(
  page: Page,
  png: Buffer,
  strip: { x: number; y: number; width: number; height: number },
  target: number[],
): Promise<number> {
  const blank = await page.context().newPage();
  try {
    return await blank.evaluate(
      async ({ data, strip, target, viewportWidth }) => {
        const image = new Image();
        image.src = `data:image/png;base64,${data}`;
        await image.decode();
        const canvas = document.createElement("canvas");
        canvas.width = image.naturalWidth;
        canvas.height = image.naturalHeight;
        const context = canvas.getContext("2d")!;
        context.drawImage(image, 0, 0);
        const scale = image.naturalWidth / viewportWidth;
        const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
        let off = 0;
        for (let row = strip.y; row < strip.y + strip.height; row += 1) {
          for (let col = strip.x; col < strip.x + strip.width; col += 1) {
            const i = (Math.round(row * scale) * canvas.width + Math.round(col * scale)) * 4;
            const diff = Math.max(
              Math.abs(pixels[i]! - target[0]!),
              Math.abs(pixels[i + 1]! - target[1]!),
              Math.abs(pixels[i + 2]! - target[2]!),
            );
            if (diff > 6) off += 1;
          }
        }
        return off;
      },
      { data: png.toString("base64"), strip, target, viewportWidth: page.viewportSize()!.width },
    );
  } finally {
    await blank.close();
  }
}

for (const viewport of VIEWPORTS) {
  test.describe(`${viewport.name} px`, () => {
    test.use({ viewport: { width: viewport.width, height: viewport.height }, hasTouch: viewport.mobile, isMobile: viewport.mobile });

    // Temiz tarayıcıda çıkan "Serini başlattın!" penceresi sayfayı karartıp ölçümü bozmasın (ana-ekran-kokpit ile aynı).
    test.beforeEach(async ({ page }) => {
      await page.addInitScript(() => {
        try {
          window.localStorage.setItem("cortex-gamification-v1", "1");
        } catch {
          /* yok */
        }
      });
    });

    test("A) Hazırsın: tekrar yok, tek baskın düğme, kalanı Diğer seçenekler'de", async ({ page }) => {
      await page.goto("/e2e/hazirsin");
      const report = page.locator(".cp-report");
      await expect(report).toBeVisible({ timeout: 30_000 });
      const text = (await report.textContent()) ?? "";
      expect(occurrences(text, "Yazılı denemede %92 aldın; hedefin %75.")).toBe(1);
      expect(text).not.toContain("Yazılı deneme skoru");
      for (const topic of ["Birinci bölüm", "İkinci bölüm", "Altıncı bölüm"]) expect(occurrences(text, topic)).toBe(1);
      await expect(report.locator(".cp-report-map, .cp-report-chip")).toHaveCount(0);

      const bar = page.getByTestId("report-actions");
      const primary = bar.locator(".cp-report-btn--primary");
      await expect(primary).toHaveCount(1);
      await expect(primary).toHaveText("Devam et");
      const secondary = bar.locator(".cp-report-secondary > .cp-report-btn");
      expect(await secondary.count()).toBeLessThanOrEqual(2);
      const more = page.getByTestId("report-more");
      await expect(more).toBeVisible();
      await expect(more).not.toHaveAttribute("open", "");
      for (const button of await bar.locator(".cp-report-btn").all()) {
        expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      }
      // Ana düğme ikincillerden belirgin: tam genişlik, eylem renginde dolu zemin; ikinciller zayıf dolgu (beyaz değil).
      const colors = await page.evaluate(() => {
        const bg = (selector: string) => getComputedStyle(document.querySelector(selector)!).backgroundColor;
        return {
          primary: bg(".cp-report-bar > .cp-report-btn--primary"),
          secondary: bg(".cp-report-secondary > .cp-report-btn"),
          summary: bg(".cp-report-more > summary"),
          badge: getComputedStyle(document.querySelector(".cp-report-group .cp-badge--emerald")!).color,
        };
      });
      expect(colors.secondary).not.toBe("rgb(255, 255, 255)");
      expect(colors.summary).not.toBe("rgb(255, 255, 255)");
      expect(colors.primary).not.toBe(colors.secondary);
      // Rozet metni kendi tonunda (açık rozet zemininde soluk metin değil).
      expect(colors.badge).toBe("rgb(6, 95, 70)");
      const primaryBox = (await primary.boundingBox())!;
      const barBox = (await bar.boundingBox())!;
      expect(primaryBox.width).toBeGreaterThanOrEqual(barBox.width - 2);
      expect(await overlaps(page, ".cp-report-bar .cp-report-btn")).toEqual([]);
      expect(await overflow(page)).toBeLessThanOrEqual(0);
      await bar.scrollIntoViewIfNeeded();
      await page.screenshot({ path: `test-results/cila-hazirsin-${viewport.name}.png`, fullPage: true });

      await more.locator("summary").click();
      await expect(more).toHaveAttribute("open", "");
      const items = more.locator(".cp-result-more-item");
      expect(await items.count()).toBeGreaterThan(0);
      for (const item of await items.all()) {
        await expect(item).toBeVisible();
        expect((await item.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      }
      expect(await overflow(page)).toBeLessThanOrEqual(0);
      await more.scrollIntoViewIfNeeded();
      await page.screenshot({ path: `test-results/cila-hazirsin-diger-${viewport.name}.png` });
    });

    test("B) Sınav sabahı kâğıdı: kapsam, tek kart tam genişlik, tekrar yok, tek ön ek, QR notu", async ({ page }) => {
      await page.goto("/e2e/sinav-sabahi?tek=1");
      const sheet = page.locator("article.cp-cram-sheet");
      await expect(sheet.locator("#cram-title")).toBeVisible({ timeout: 30_000 });
      await expect(page.getByTestId("cram-coverage")).toHaveText(
        "1 / 6 konudan derlendi · Diğer konuları işledikçe özetin otomatik genişler",
      );

      for (const view of ["dark", "paper"] as const) {
        if (view === "paper") await sheet.getByRole("button", { name: /A4 Kağıt Önizlemesi/ }).click();
        await expect(sheet).toHaveAttribute("data-view", view);
        const list = (await sheet.locator(".cp-cram-formula-list").boundingBox())!;
        const card = (await sheet.locator(".cp-cram-formula").first().boundingBox())!;
        expect(await sheet.locator(".cp-cram-formula").count()).toBe(1);
        expect(card.width).toBeGreaterThanOrEqual(list.width - 2);
        const body = (await sheet.locator(".cp-cram-body").boundingBox())!;
        const section = (await sheet.locator(".cp-cram-body > .cp-cram-section").first().boundingBox())!;
        expect(await sheet.locator(".cp-cram-body > .cp-cram-section").count()).toBe(1);
        expect(section.width).toBeGreaterThanOrEqual(body.width - 2);
        expect(await overflow(page)).toBeLessThanOrEqual(0);
        await page.screenshot({ path: `test-results/cila-sabah-${view}-${viewport.name}.png`, fullPage: true });
      }

      const bodyText = (await sheet.locator(".cp-cram-body").textContent()) ?? "";
      // Formül özette; konu bölümünde ikinci kez yok.
      expect(bodyText).not.toContain("Birinci bağıntı");
      expect(await sheet.locator(".cp-cram-formulas").textContent()).toContain("Birinci bağıntı");
      // Tuzak satırı: tek ön ek, ikinci şahıs.
      expect(bodyText).toContain("Sakın A ile B'nin aynı büyüklük olduğunu sanma · Doğrusu: A, B ile C'nin çarpımıdır.");
      expect(bodyText).not.toContain("Sık yapılan hata");
      expect(bodyText).not.toMatch(/Sakın\s*:/u);
      expect(bodyText).not.toContain("Öğrenci");
      await expect(sheet.locator(".cp-cram-sign-cta")).toHaveCount(0);
      await sheet.getByLabel("PDF’ye hazırlık davetini ekle").check();
      await expect(sheet.locator(".cp-cram-sign-cta")).toHaveText(
        "Bu özetin interaktif testlerini ve çalışma yolunu telefonunda açmak için QR kodu okut.",
      );
    });

    test("C) Kurulum 4/10: kaydırılan kart yapışkan Devam et'in çevresinde kesik görünmez", async ({ page }) => {
      await page.goto("/e2e/sihirbaz?adim=material&belge=1");
      const cta = page.locator(".apw .apw-step > .apw-cta");
      await expect(cta).toBeVisible({ timeout: 30_000 });
      await expect(page.locator(".apw-materials")).toBeVisible();
      // Adımın giriş hareketi (0,24 sn saydamlık) bitmeden ölçülmez: geçiş sırasında taban da yarı saydamdır.
      await page.locator(".apw .apw-step").evaluate((el) => Promise.all(el.getAnimations().map((animation) => animation.finished)));
      const pageBg = await page.evaluate(() => {
        const hex = getComputedStyle(document.querySelector(".apw")!).getPropertyValue("--apw-page").trim();
        const probe = document.createElement("div");
        probe.style.color = hex;
        document.body.appendChild(probe);
        const rgb = getComputedStyle(probe).color.match(/\d+/g)!.map(Number);
        probe.remove();
        return rgb.slice(0, 3);
      });

      const maxScroll = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
      let sampled = 0;
      for (let y = 0; y <= maxScroll; y += 45) {
        await page.evaluate((top) => window.scrollTo(0, top), y);
        await page.waitForTimeout(40);
        const box = (await cta.boundingBox())!;
        const strip = { x: Math.round(box.x) + 2, y: Math.round(box.y) - 12, width: Math.round(box.width) - 4, height: 10 };
        // Yalnız bir içerik kutusu bu şeridin arkasındayken ölç (yoksa şeridin boş görünmesi bir şey kanıtlamaz).
        const covered = await page.evaluate(
          ({ top, bottom }) =>
            Array.from(document.querySelectorAll<HTMLElement>(".apw-step > :not(.apw-cta):not(input)")).some((el) => {
              const rect = el.getBoundingClientRect();
              return rect.height > 0 && rect.top < bottom && rect.bottom > top;
            }),
          { top: strip.y, bottom: strip.y + strip.height },
        );
        if (!covered) continue;
        // Görünür alanın görüntüsünden şeridin satırları okunur (koordinatlar görünür alana göre).
        const off = await countOffPixels(page, await page.screenshot(), strip, pageBg);
        expect(off, `kaydırma ${y}: düğmenin üstündeki şeritte içerik görünüyor`).toBe(0);
        sampled += 1;
        if (sampled === 1) await page.screenshot({ path: `test-results/cila-kurulum-${viewport.name}.png` });
      }
      expect(sampled).toBeGreaterThanOrEqual(2);
      expect(await overflow(page)).toBeLessThanOrEqual(0);
    });

    test("C) Canlı Defter: araç şeridi üst çubuğa değmez, kaydırınca opak çubuğun altında kalır", async ({ page }) => {
      await page.goto("/e2e/canli-defter");
      await expect(page.locator(".als")).toBeVisible({ timeout: 30_000 });
      await page.getByRole("button", { name: "Derse başla" }).click();
      const controls = page.locator(".lw-controls");
      await expect(controls).toBeVisible();
      const top = page.locator(".als.als-live .als-top");
      await page.evaluate(() => window.scrollTo(0, 0));
      const gap = (await controls.boundingBox())!.y - ((await top.boundingBox())!.y + (await top.boundingBox())!.height);
      // Sayfa en üstündeyken: araç şeridinin ilk satırı çubuktan en az 8 px aşağıda ("Ders özeti" satırı dahil).
      const firstRow = await page.evaluate(() => {
        const bar = document.querySelector(".als.als-live .als-top")!.getBoundingClientRect();
        const rows = Array.from(document.querySelectorAll<HTMLElement>(".als.als-live > *"))
          .filter((el) => !el.classList.contains("als-top") && el.getBoundingClientRect().height > 0)
          .map((el) => el.getBoundingClientRect().top);
        return { barBottom: bar.bottom, first: rows.length ? Math.min(...rows) : null };
      });
      expect(gap).toBeGreaterThanOrEqual(8);
      expect(firstRow.first).not.toBeNull();
      expect(firstRow.first! - firstRow.barBottom).toBeGreaterThanOrEqual(8);
      await page.screenshot({ path: `test-results/cila-defter-ust-${viewport.name}.png` });

      // Çubuk opak: arkasındaki içerik içinden görünmez; altında yumuşak geçiş var.
      const style = await top.evaluate((el) => {
        const bg = getComputedStyle(el).backgroundColor;
        const after = getComputedStyle(el, "::after");
        return { bg, afterHeight: parseFloat(after.height), afterContent: after.content };
      });
      expect(style.bg).not.toMatch(/rgba\([^)]*,\s*0(?:\.\d+)?\)$/u);
      expect(style.afterHeight).toBeGreaterThan(0);

      // Kaydırırken: araç şeridi çubuğun altına girdiği an çubuk onu örter (üstte görünen çubuktur). Önce metnin
      // tamamı açılır (yazım sürerken kalem sayfayı kendisi kaydırır; ölçüm karışmasın).
      await page.getByRole("button", { name: "Hepsini göster" }).click();
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.waitForTimeout(80);
      const barBox = (await top.boundingBox())!;
      const controlsBox = (await controls.boundingBox())!;
      // Çubuk yapışınca en üste (0) iner: şeridin ortası çubuğun alt kenarına gelecek kadar kaydır.
      const scrollBy = controlsBox.y - barBox.height + controlsBox.height / 2;
      await page.evaluate((dy) => window.scrollBy(0, dy), scrollBy);
      await page.waitForTimeout(80);
      const hit = await page.evaluate(() => {
        const bar = document.querySelector(".als.als-live .als-top")!.getBoundingClientRect();
        const strip = document.querySelector(".lw-controls")!.getBoundingClientRect();
        const x = strip.left + strip.width / 2;
        const y = bar.bottom - 3;
        const el = document.elementFromPoint(x, y);
        return { insideBar: Boolean(el?.closest(".als-top")), underStrip: strip.top < bar.bottom };
      });
      expect(hit.underStrip).toBe(true);
      expect(hit.insideBar).toBe(true);
      expect(await overflow(page)).toBeLessThanOrEqual(0);
      await page.screenshot({ path: `test-results/cila-defter-kaydir-${viewport.name}.png` });
    });
  });
}
