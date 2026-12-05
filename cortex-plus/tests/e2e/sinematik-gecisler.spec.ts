import { expect, test, type Page } from "@playwright/test";

/*
  Sinematik geçişler (5 Aralık 2026). Sekme geçişi tarayıcının görünüm geçişiyle: yeni ekran yönüne göre kayarak gelir,
  aktif sekme hapı süzülür, çubuklar yerinde durur; bitince adres ve içerik yeni sekme. "Hareketi azalt"ta geçiş hiç
  başlamaz, gezinme bugünkü gibi. Ders adımı ve test sorusu yönünden kayarak girer; kayarken sayfa yana taşmaz.
  Geçişin ortası ekran görüntüsüyle saklanır (animasyonlar duraklatılarak).
*/

type VtWindow = Window & {
  __vtLast?: { ready: Promise<void>; finished: Promise<void> };
  __vtDirs?: string[];
};

async function watchTransitions(page: Page) {
  await page.addInitScript(() => {
    const proto = Document.prototype as unknown as { startViewTransition?: (cb: () => unknown) => unknown };
    const original = proto.startViewTransition;
    (window as VtWindow).__vtDirs = [];
    if (typeof original === "function") {
      proto.startViewTransition = function (this: Document, cb: () => unknown) {
        // Yön işareti geçiş başlamadan yazılır; o an okunur.
        (window as VtWindow).__vtDirs!.push(this.documentElement.dataset.vt ?? "");
        const transition = original.call(this, cb);
        (window as VtWindow).__vtLast = transition as VtWindow["__vtLast"];
        return transition;
      };
    }
  });
}

/** Geçişin animasyonlarını ortada durdurur; adları döner. */
async function pauseMidway(page: Page) {
  return page.evaluate(async () => {
    const transition = (window as VtWindow).__vtLast;
    if (!transition) return [];
    await transition.ready;
    const running = document.getAnimations().filter((animation) =>
      String((animation.effect as KeyframeEffect | null)?.pseudoElement ?? "").startsWith("::view-transition"),
    );
    for (const animation of running) {
      animation.pause();
      animation.currentTime = 140;
    }
    return running.map((animation) => ({
      pseudo: String((animation.effect as KeyframeEffect).pseudoElement),
      name: (animation as CSSAnimation).animationName ?? "",
    }));
  });
}

async function resume(page: Page) {
  await page.evaluate(async () => {
    for (const animation of document.getAnimations()) {
      if (String((animation.effect as KeyframeEffect | null)?.pseudoElement ?? "").startsWith("::view-transition")) animation.play();
    }
    await (window as VtWindow).__vtLast?.finished.catch(() => undefined);
  });
}

for (const size of [{ width: 375, height: 760 }, { width: 1280, height: 800 }]) {
  for (const tema of ["koyu", "acik"] as const) {
    test(`sekme geçişi ${size.width} px ${tema}: yön, süzülen hap, çubuklar yerinde`, { tag: ["@public"] }, async ({ page }) => {
      await page.setViewportSize(size);
      const theme = tema === "acik" ? "light" : "dark";
      await page.addInitScript((value) => window.localStorage.setItem("theme", value), theme);
      await watchTransitions(page);
      await page.goto("/e2e/gecis/bir");
      await expect(page.getByRole("heading", { name: "Birinci ekran" })).toBeVisible();
      const tab = (name: string) => page.getByRole("link", { name }).filter({ visible: true }).first();
      const pill = size.width < 768 ? "cx-tab-bottom" : "cx-tab-top";

      // İleri: sağdan gelir, hap süzülür.
      await tab("İkinci").click();
      const forward = await pauseMidway(page);
      expect(forward.find((row) => row.pseudo === "::view-transition-new(root)")?.name).toBe("cx-vt-from-right");
      expect(forward.some((row) => row.pseudo === `::view-transition-group(${pill})`)).toBe(true);
      // Çubuklar yerinde: kendi grupları hareketsiz.
      expect(forward.some((row) => row.pseudo.startsWith("::view-transition-group(cx-top)"))).toBe(false);
      await page.screenshot({ path: test.info().outputPath(`gecis-${size.width}-${tema}-orta.png`) });
      await resume(page);
      await expect(page).toHaveURL(/\/e2e\/gecis\/iki$/);
      await expect(page.getByRole("heading", { name: "İkinci ekran" })).toBeVisible();
      await expect(page.locator("html")).not.toHaveAttribute("data-vt");
      await expect(tab("İkinci")).toHaveAttribute("aria-current", "page");

      // Geri: soldan gelir.
      await tab("Birinci").click();
      const back = await pauseMidway(page);
      expect(back.find((row) => row.pseudo === "::view-transition-new(root)")?.name).toBe("cx-vt-from-left");
      await resume(page);
      await expect(page.getByRole("heading", { name: "Birinci ekran" })).toBeVisible();
      expect(await page.evaluate(() => (window as VtWindow).__vtDirs)).toEqual(["forward", "back"]);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow).toBeLessThanOrEqual(1);
    });
  }
}

test("hareketi azalt: geçiş başlamaz, gezinme bugünkü gibi", { tag: ["@public"] }, async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await watchTransitions(page);
  await page.goto("/e2e/gecis/bir");
  await page.getByRole("link", { name: "Üçüncü" }).filter({ visible: true }).first().click();
  await expect(page.getByRole("heading", { name: "Üçüncü ekran" })).toBeVisible();
  expect(await page.evaluate(() => Boolean((window as VtWindow).__vtLast))).toBe(false);
  expect(await page.evaluate(() => (window as VtWindow).__vtDirs)).toEqual([]);
});

test("ders adımı yönünden kayarak gelir, sayfa yana taşmaz", { tag: ["@public"] }, async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 760 });
  await page.goto("/e2e/canli-defter?durum=baslanmis&gecis=1");
  const content = page.locator(".als-step-content");
  await expect(content).toBeVisible();
  await page.getByRole("button", { name: /Devam et/ }).first().click();
  const moving = await content.evaluate((node) =>
    node.getAnimations().map((animation) => {
      const frames = (animation.effect as KeyframeEffect).getKeyframes();
      return { from: String(frames[0]?.transform ?? ""), opacity: Number(frames[0]?.opacity ?? 1) };
    }),
  );
  expect(moving.length).toBeGreaterThan(0);
  expect(moving[0]!.from).toContain("translateX(24px)");
  expect(moving[0]!.opacity).toBeGreaterThan(0.3);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(1);
  // Geri: soldan.
  await page.getByRole("button", { name: "Geri" }).first().click();
  const back = await content.evaluate((node) =>
    node.getAnimations().map((animation) => String((animation.effect as KeyframeEffect).getKeyframes()[0]?.transform ?? "")),
  );
  expect(back[0]).toContain("translateX(-24px)");
});

test("ders fikstürü geçiş istemezse hareket yok (tur ve ders sayfası bugünkü gibi)", { tag: ["@public"] }, async ({ page }) => {
  await page.goto("/e2e/canli-defter?durum=baslanmis");
  const content = page.locator(".als-step-content");
  await expect(content).toBeVisible();
  await page.getByRole("button", { name: /Devam et/ }).first().click();
  // Yalnız betikle başlatılan (Web Animations) hareketler sayılır; CSS geçişleri değil.
  const scripted = await content.evaluate(
    (node) => node.getAnimations().filter((a) => !(a instanceof CSSAnimation) && !(a instanceof CSSTransition)).length,
  );
  expect(scripted).toBe(0);
});
