import { expect, test, type Page } from "@playwright/test";

/**
 * "Tahtada anlat" (11 Aralık 2026), örnek ekran `/e2e/tahta?konu=…` (beş konu: hücre, Newton'un 2. yasası, fotosentez,
 * türev, Türkiye iklim tipleri). Veritabanısız ve sessiz; ses yerine altyazı süresi. Denetlenen: 360 / 390 / 430 px'te
 * yana taşma yok, ekranda ham "$", ters bölü, "^", "_" yok; duraklat/sürdür, hız, altyazı kapat, Baştan oynat,
 * "Sıra sende" (doğru · yanlış → ipucu → ikinci hak · iki yanlış → doğrusu), hareket azaltmada çizim anında; tahta,
 * ders ya da model ucuna istek yok.
 */

const SAMPLES = ["hucre", "newton", "fotosentez", "turev", "iklim"] as const;
const WIDTHS = [360, 390, 430] as const;

async function open(page: Page, konu: string) {
  await page.goto(`/e2e/tahta?konu=${konu}`);
  await expect(page.locator(".cx-board")).toBeVisible({ timeout: 30_000 });
  // İstemci hazır: tahta ölçeklendi (`data-scroll` yalnız tarayıcıda yazılır). Önce basılan düğme boşa gider.
  await expect(page.locator(".cx-board-viewport[data-scroll]")).toBeAttached({ timeout: 30_000 });
}

async function overflow(page: Page) {
  return page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
}

/** Ekranda görünen yazılar (SVG yazıları dahil). */
async function visibleText(page: Page) {
  return page.evaluate(() => (document.querySelector(".cx-board")?.textContent ?? "").replace(/\s+/g, " "));
}

async function faster(page: Page) {
  const speed = page.locator("[data-board-speed]");
  await speed.click();
  await speed.click();
  await expect(speed).toHaveText("1,5×");
}

async function untilAsk(page: Page) {
  await faster(page);
  await expect(page.locator("[data-board-ask]")).toBeVisible({ timeout: 90_000 });
}

for (const width of WIDTHS) {
  test.describe(`${width} px`, () => {
    test.use({ viewport: { width, height: 800 }, hasTouch: true, isMobile: true });

    for (const konu of SAMPLES) {
      test(`${konu}: taşma ve ham simge yok; Hepsini göster sonrası da`, async ({ page }) => {
        const calls: string[] = [];
        page.on("request", (request) => {
          if (/\/api\/(learning|ai|tutor)\//.test(request.url())) calls.push(request.url());
        });
        await open(page, konu);
        await page.waitForTimeout(1500);
        const progress = page.getByRole("progressbar", { name: "Anlatım adımı" });
        await expect(progress).toBeVisible();
        await expect(page.getByText("Sessiz örnek")).toBeVisible();
        if (process.env.CALL_SHOTS_DIR && konu === "hucre") {
          await page.screenshot({ path: process.env.CALL_SHOTS_DIR + "/tahta-" + width + "-ilk.png", style: "nextjs-portal { display: none !important; }" });
        }
        expect(await overflow(page)).toBeLessThanOrEqual(0);
        expect(await visibleText(page)).not.toMatch(/[$\\^]|\*\*|==|[A-Za-z]_[A-Za-z0-9]/);
        // U4 (17 Aralık 2026): "Hepsini göster" menüde değil, kontrol satırında.
        await page.locator("[data-board-show-all]").click();
        await expect(page.locator(".cx-board")).toHaveAttribute("data-status", "ended");
        expect(await overflow(page)).toBeLessThanOrEqual(0);
        expect(await visibleText(page)).not.toMatch(/[$\\^]|\*\*|==|[A-Za-z]_[A-Za-z0-9]/);
        // Tahta yatayda alana sığar; dikeyde ya sığar ya da (okunur ölçekte sığmıyorsa) tahta alanı kayar. Alt bölüm
        // büyüyünce tahta yumuşak geçişle yeniden ölçeklenir; geçiş bitince ölçülür.
        await expect
          .poll(() =>
            page.evaluate(() => {
              const viewport = document.querySelector<HTMLElement>(".cx-board-viewport")!;
              const view = viewport.getBoundingClientRect();
              const stage = document.querySelector(".cx-board-stage")!.getBoundingClientRect();
              const horizontal = stage.left >= view.left - 1 && stage.right <= view.right + 1;
              const fits = stage.top >= view.top - 1 && stage.bottom <= view.bottom + 1;
              const scrolls = viewport.dataset.scroll === "y" && viewport.scrollHeight > viewport.clientHeight;
              return horizontal && (fits || scrolls);
            }),
          )
          .toBe(true);
        expect(await progress.evaluate((el: HTMLProgressElement) => el.value === el.max)).toBe(true);
        if (process.env.CALL_SHOTS_DIR && konu === "hucre") {
          await page.screenshot({ path: process.env.CALL_SHOTS_DIR + "/tahta-" + width + "-son.png", style: "nextjs-portal { display: none !important; }" });
        }
        expect(calls).toEqual([]);
      });
    }
  });
}

/** Ekranda en küçük yazı (px): tahta içindeki yazı tahtanın ölçeğiyle çarpılır. */
async function smallestText(page: Page) {
  return page.evaluate(() => {
    const board = document.querySelector(".cx-board")!;
    const stage = document.querySelector(".cx-board-stage")!;
    const scale = stage.getBoundingClientRect().width / 1000;
    const walker = document.createTreeWalker(board, NodeFilter.SHOW_TEXT);
    let min = Infinity;
    let where = "";
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (!node.textContent?.trim()) continue;
      const el = node.parentElement!;
      if (el.closest(".katex-mathml, [hidden]")) continue;
      const style = getComputedStyle(el);
      if (style.display === "none" || style.visibility === "hidden") continue;
      const px = parseFloat(style.fontSize) * (stage.contains(el) ? scale : 1);
      if (px < min) {
        min = px;
        where = `${el.className.toString()} "${node.textContent.trim().slice(0, 24)}"`;
      }
    }
    return { min, where };
  });
}

test.describe("360 × 640: hiçbir yazı 11 px'in altına inmez", () => {
  test.use({ viewport: { width: 360, height: 640 }, hasTouch: true, isMobile: true });

  for (const konu of SAMPLES) {
    test(`${konu}`, async ({ page }) => {
      await open(page, konu);
      await page.waitForTimeout(1200);
      const early = await smallestText(page);
      expect(early.min, early.where).toBeGreaterThanOrEqual(10.95);
      // U4 (17 Aralık 2026): "Hepsini göster" menüde değil, kontrol satırında.
      await page.locator("[data-board-show-all]").click();
      await expect(page.locator(".cx-board")).toHaveAttribute("data-status", "ended");
      await page.waitForTimeout(600);
      const done = await smallestText(page);
      expect(done.min, done.where).toBeGreaterThanOrEqual(10.95);
      expect(await overflow(page)).toBeLessThanOrEqual(0);
    });
  }
});

test.describe("kontroller ve Sıra sende (390 px)", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test("duraklat ve sürdür; altyazı kapat; Baştan oynat", async ({ page }) => {
    await open(page, "newton");
    const play = page.locator("[data-board-play]");
    await expect(play).toHaveAttribute("aria-label", "Duraklat");
    await play.click();
    await expect(play).toHaveAttribute("aria-label", "Oynat");
    const caption = await page.locator("[data-board-caption]").textContent();
    await page.waitForTimeout(4000);
    expect(await page.locator("[data-board-caption]").textContent()).toBe(caption);
    await play.click();
    await expect(play).toHaveAttribute("aria-label", "Duraklat");

    await page.locator("[data-board-cc]").click();
    await expect(page.locator("[data-board-caption]")).toBeHidden();
    await page.locator("[data-board-cc]").click();
    await expect(page.locator("[data-board-caption]")).toBeVisible();

    // U4 (17 Aralık 2026): "Hepsini göster" menüde değil, kontrol satırında.
    await page.locator("[data-board-show-all]").click();
    await expect(page.locator(".cx-board")).toHaveAttribute("data-status", "ended");
    await page.locator("[data-board-more]").click();
    await page.locator("[data-board-replay]").click();
    await expect(page.locator(".cx-board")).toHaveAttribute("data-status", "playing");
  });

  test("doğru cevap: yeşil yazılır, ders sürer ve biter; takip sorusu girilir", async ({ page }) => {
    await open(page, "turev");
    await untilAsk(page);
    await expect(page.getByText("Yukarıdan bir cevap seç")).toBeVisible();
    await page.locator(".cx-board-option").nth(0).click();
    await expect(page.locator("[data-board-ask]")).toBeHidden();
    await expect(page.locator('[data-board-el$="-pick"][data-color="green"]')).toBeVisible();
    await expect(page.locator(".cx-board")).toHaveAttribute("data-status", "ended", { timeout: 90_000 });
    await expect(page.locator("[data-board-caption]")).toHaveText("Şimdi beni kendi ders notlarınla dene");
    await expect(page.getByLabel("Şimdi beni kendi ders notlarınla dene")).toBeVisible();
  });

  test("yanlış → ipucu ve ikinci hak; iki yanlış → doğrusu yeşil", async ({ page }) => {
    await open(page, "hucre");
    await untilAsk(page);
    const options = page.locator(".cx-board-option");
    await options.nth(1).click();
    await expect(page.locator('[data-board-el$="-hint"]')).toBeVisible({ timeout: 20_000 });
    await expect(page.locator("[data-board-ask]")).toBeVisible();
    await expect(options.nth(1)).toBeDisabled();
    await options.nth(2).click();
    await expect(page.locator("[data-board-ask]")).toBeHidden();
    await expect(page.locator('[data-board-el$="-answer"][data-color="green"]')).toBeVisible({ timeout: 20_000 });
    expect(await overflow(page)).toBeLessThanOrEqual(0);
  });

  test("yanlış → ikinci hakta doğru", async ({ page }) => {
    await open(page, "fotosentez");
    await untilAsk(page);
    const options = page.locator(".cx-board-option");
    await options.nth(2).click();
    await expect(page.locator('[data-board-el$="-hint"]')).toBeVisible({ timeout: 20_000 });
    await options.nth(0).click();
    await expect(page.locator("[data-board-ask]")).toBeHidden();
    await expect(page.locator('[data-board-el$="-r2-pick"][data-color="green"]')).toBeVisible({ timeout: 20_000 });
  });
});

test.describe("hareket azaltma", () => {
  test.use({ viewport: { width: 390, height: 844 }, contextOptions: { reducedMotion: "reduce" } });

  test("ilk vuruşun öğeleri anında tam çizili, kalem gizli", async ({ page }) => {
    await open(page, "iklim");
    // İlk vuruşun yazıları (üstteki soru ve büyük başlık) oynatıcı kurulur kurulmaz tam çizili; kalem saati yok.
    await expect
      .poll(() =>
        page.evaluate(() =>
          Array.from(document.querySelectorAll('[data-board-el][data-role="question"], [data-board-el][data-role="title"]')).map((el) =>
            el.getAttribute("data-done"),
          ),
        ),
      )
      .toEqual(["1", "1"]);
    await expect(page.locator(".cx-board-pen")).toBeHidden();
  });
});
