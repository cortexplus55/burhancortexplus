import { expect, test, type Page } from "@playwright/test";
import { studioChoices } from "../../src/lib/studio-screen";

test.use({
  userAgent: "Mozilla/5.0 (Linux; Android 15; Pixel 8; wv) AppleWebKit/537.36 Chrome/141.0 Mobile Safari/537.36 CortexPlusApp/1 (android)",
  hasTouch: true,
  isMobile: true,
  viewport: { width: 360, height: 800 },
});

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.addInitScript(() => {
    localStorage.setItem("CapacitorStorage.cp.native.onboarding.v1", "1");
    localStorage.setItem("cp.native.onboarding.done", "1");
    localStorage.setItem("cortex-gamification-v1", "1");
  });
});

const screens = [
  [1, "/e2e/mobil/ana-ekran?durum=hazirlik", ".cxm-continue"],
  [2, "/e2e/mobil/ana-ekran?durum=bos", ".cxm-first-pick, .cxm-first-camera, .cxm-first-row"],
  [3, "/e2e/mobil/ana-ekran?durum=iki", ".cxm-continue"],
  [4, "/e2e/ana-ekran?mobil=1&hedef=genel&ogretmen=v2", ".cxm-first-pick, .cxm-first-camera, .cxm-first-row"],
] as const;

// Exercise rotation on a mounted page. An action must be completely above
// both bars and receive taps even when the browser is still resizing.
async function measure(page: Page, selector: string) {
  return page.evaluate((selector) => {
    const bar = document.querySelector(".cxm-askbar")!.getBoundingClientRect();
    const nav = document.querySelector(".cp-sor-bottomnav")?.getBoundingClientRect();
    const hasNav = !!nav?.width && !!nav.height;
    const limit = hasNav ? Math.min(bar.top, nav.top) : bar.top;
    const actions = Array.from(document.querySelectorAll(selector));
    return {
      widthFits: document.documentElement.scrollWidth <= innerWidth,
      heightFits: document.documentElement.scrollHeight <= innerHeight + 1,
      separate: !hasNav || bar.bottom <= nav.top || bar.right <= nav.left,
      barFits: bar.width > 0 && bar.left >= 0 && bar.right <= innerWidth && bar.bottom <= innerHeight,
      reachable: actions.length > 0 && actions.every((action) => {
        const r = action.getBoundingClientRect();
        return r.top >= 0 && r.bottom <= limit && r.height >= 44 && r.width >= 44 &&
          action.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2));
      }),
    };
  }, selector);
}

for (const [id, path, actions] of screens) {
  test(`Studio II • ekran ${id} boyut ve yön değiştirince ana eylemler erişilebilir @public`, async ({ page }) => {
    await page.goto(path);
    const screen = page.locator(`[data-cp-screen="${id}"]`).first();
    await expect(screen).toBeVisible();
    await expect(page.locator(".cxm-askbar")).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    for (const [width, height] of [[360, 800], [740, 360], [320, 568], [390, 844], [844, 390], [932, 430], [430, 932]]) {
      await page.setViewportSize({ width, height });
      await expect(screen).toHaveAttribute("data-cp-design", studioChoices[id]);
      if (width < 768) await expect(page.locator(".cp-sor-bottomnav")).toBeVisible();
      await expect.poll(() => measure(page, actions), { message: `${width} × ${height}` }).toEqual({
        widthFits: true, heightFits: true, separate: true, barFits: true, reachable: true,
      });
    }
  });
}

test("Studio II • klavye kapandığında Bilge ve gezinme geri gelir @public", async ({ page }) => {
  await page.goto(screens[0][1]);
  const bars = page.locator(".cxm-askbar:visible, .cp-sor-bottomnav:visible");
  await expect(bars).toHaveCount(2);
  // NativeBootstrap normally receives this state from Capacitor.
  await page.evaluate(() => document.documentElement.classList.add("cx-keyboard-open"));
  await expect(bars).toHaveCount(0);
  await page.evaluate(() => document.documentElement.classList.remove("cx-keyboard-open"));
  await expect(bars).toHaveCount(2);
});

test("Studio II • büyük metinde uzun başlık ve devam düğmesi kaybolmaz @public", async ({ page }) => {
  await page.goto(screens[0][1]);
  const title = page.locator(".cxm-focus-title");
  await expect(title).toBeVisible();
  await page.setViewportSize({ width: 320, height: 568 });
  await title.evaluate(el => {
    document.documentElement.style.fontSize = "150%";
    el.textContent = "Makroekonomik göstergeler ve politikalar • Para, LM ve maliye politikası etkileşimi";
  });
  await expect.poll(() => title.evaluate(el =>
    el.scrollHeight <= el.clientHeight + 2 && document.documentElement.scrollWidth <= innerWidth,
  )).toBe(true);
  await page.locator(".cxm-continue").click({ trial: true });
});

test("Studio II • yatay denemede dört kısa şık da alt çubuğun üstünde @public", async ({ page }) => {
  await page.setViewportSize({ width: 740, height: 360 });
  await page.goto("/e2e/deneme");
  const options = page.locator('[data-cp-screen="41"] .mock-exam-card button[data-cx-option]');
  await expect(options).toHaveCount(4);
  await page.evaluate(() => document.fonts.ready);
  await expect.poll(() => options.evaluateAll(nodes => {
    const footer = document.querySelector(".mock-exam-footer")!.getBoundingClientRect();
    return nodes.every(el => {
      const r = el.getBoundingClientRect();
      return r.height >= 44 && r.bottom <= footer.top &&
        el.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2));
    });
  })).toBe(true);
});

test("Studio II • yatay ekranda eğitmene yanıt alanı konuşmayla birlikte sığar @public", async ({ page }) => {
  await page.setViewportSize({ width: 740, height: 360 });
  await page.goto("/e2e/kurulum");
  const coach = page.locator('[data-cp-screen="38"]').first();
  await expect(coach).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  await coach.evaluate(el => el.scrollIntoView({ block: "center", behavior: "instant" }));
  await expect(coach.locator(".cp-coach-head")).toBeInViewport({ ratio: 1 });
  await expect(coach.locator(".cp-exam-coach-form")).toBeInViewport({ ratio: 1 });
});

test("Studio II • hazırlık kartında sil ve devam et ayrı dokunma alanları @public", async ({ page }) => {
  await page.goto("/e2e/liste-suzgec?ekran=hazirliklar");
  await page.getByRole("tab", { name: /Geçmiş/ }).click();
  const card = page.locator('[data-cp-screen="57"] .cp-prep-card').filter({ hasText: "Üçüncü hazırlık" });
  const remove = card.getByRole("button", { name: /Hazırlığı sil/ });
  const resume = card.getByRole("link", { name: "Devam et" });
  for (const [width, height] of [[320, 568], [740, 360], [390, 844]]) {
    await page.setViewportSize({ width, height });
    await resume.tap({ trial: true });
    await remove.tap({ trial: true });
  }
  await remove.tap();
  await expect(page.getByText("Hazırlık silinsin mi?", { exact: true })).toBeVisible();
  await expect(page).toHaveURL(/liste-suzgec/);
});

test("Studio II • iki satırlık kaynak notu Bilge açıkken hazırlık eylemlerini itmez @public", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto("/e2e/hazirlik-sekmeler?sor=1");
  const note = page.locator(".cp-prep-aside .cp-exam-source-note");
  await expect(note).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  await note.evaluate(el => { el.style.maxWidth = "62%"; });
  await expect.poll(() => note.evaluate(el =>
    el.clientHeight > parseFloat(getComputedStyle(el).lineHeight) * 1.5,
  )).toBe(true);
  const jump = page.getByRole("button", { name: "Sıradaki etkinliğe git" });
  const open = page.locator(".cp-path-next-actions .cp-exam-continue--primary");
  await expect(jump).toBeVisible();
  await open.tap({ trial: true });
  await expect.poll(() => open.evaluate(el => {
    const r = el.getBoundingClientRect();
    const bar = document.querySelector(".cxm-askbar")!.getBoundingClientRect();
    return scrollY === 0 && r.bottom <= bar.top && r.height >= 44 && el.scrollWidth <= el.clientWidth;
  })).toBe(true);
  await jump.tap();
  await expect(jump).toHaveCount(0);
  await expect(page.locator(".cp-exam-trail-item.is-current button").first()).toBeInViewport({ ratio: 0.5 });
});
