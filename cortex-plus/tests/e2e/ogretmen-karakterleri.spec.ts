import { expect, test, type Page } from "@playwright/test";

/*
  Öğretmen karakterleri (10 Aralık 2026, PR-3).
  - İlk açılışın 10. adımı (yalnız uygulamada): üç kart yatay şeritte, varsayılan Bilge ortada; dokunma ve kaydırma
    seçer; örnek cevap yazılır; "Sesini dinle" kendiliğinden çalmaz. Hareket azaltmada örnek anında.
  - Ayarlar → "Öğretmenin" satırı (web'de ve uygulamada): pencere, seçim hesaba gider, Esc kapatır, odak satıra döner.
  - Ses örnekleri statik dosya olarak sunulur.
*/

const APP_ANDROID =
  "Mozilla/5.0 (Linux; Android 15; Pixel 8; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/141.0 Mobile Safari/537.36 CortexPlusApp/1 (android)";

async function noHorizontalOverflow(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
}

async function firstRunStep(page: Page, step: number, act: () => Promise<void>, timeout = 20_000) {
  const flow = page.locator(".cpfr");
  await expect(async () => {
    if ((await flow.getAttribute("data-step")) !== String(step)) await act();
    await expect(flow).toHaveAttribute("data-step", String(step), { timeout: 2_500 });
  }).toPass({ timeout });
}

/** 10. adıma (öğretmen karakteri) kadar yürür. */
async function walkToCharacterStep(page: Page) {
  const flow = page.locator(".cpfr");
  await page.addStyleTag({ content: "nextjs-portal { display: none !important; }" });
  const button = (name: string | RegExp) => flow.getByRole("button", { name }).first();
  const next = () => flow.locator(".bot .cta").click({ timeout: 2_000 });
  const skip = () => button(/^Atla$/).click({ timeout: 2_000 });
  await firstRunStep(page, 1, () => button("25 Kredi Hediye · Hemen Başla").click({ timeout: 2_000 }));
  await flow.getByLabel("Adın").fill("Deniz");
  await firstRunStep(page, 2, next);
  await button(/Lise & Yazılı/).click();
  await firstRunStep(page, 3, next);
  await button(/12\. sınıf/).click();
  await firstRunStep(page, 4, next);
  for (const step of [5, 6]) await firstRunStep(page, step, skip);
  await firstRunStep(page, 7, next);
  await firstRunStep(page, 8, async () => {
    await button("Hedefimi kilitle").focus();
    await page.keyboard.press("Enter");
  });
  await firstRunStep(page, 9, next);
}

for (const size of [
  { width: 360, height: 800 },
  { width: 390, height: 844 },
]) {
  test.describe(`ilk açılışın 10. adımı (${size.width}×${size.height})`, () => {
    test.use({ userAgent: APP_ANDROID, viewport: size, hasTouch: true, isMobile: true });

    test("üç karakter, varsayılan Bilge ortada; dokunma ve kaydırma seçer; dinle düğmesi yalnız basınca çalar", async ({ page }, testInfo) => {
      test.setTimeout(120_000);
      await page.addInitScript(() => {
        const played: string[] = [];
        (window as unknown as { __played: string[] }).__played = played;
        HTMLMediaElement.prototype.play = function play(this: HTMLMediaElement) {
          played.push(this.src);
          return Promise.resolve();
        };
        HTMLMediaElement.prototype.pause = function pause() {};
      });
      await page.goto("/kayit");
      await expect(page.locator(".cpfr")).toHaveAttribute("data-step", "0", { timeout: 30_000 });
      await walkToCharacterStep(page);
      const flow = page.locator(".cpfr");
      await expect(flow.getByRole("heading", { level: 1 })).toContainText(/Öğretmenin\s+nasıl biri\s+olsun\?/);
      const group = flow.getByRole("radiogroup", { name: "Öğretmenin" });
      await expect(group.getByRole("radio")).toHaveCount(3);
      const bilge = group.getByRole("radio", { name: /^Bilge/ });
      await expect(bilge).toHaveAttribute("aria-checked", "true");
      // Seçili kart şeridin ortasında.
      const centered = await page.evaluate(() => {
        const track = document.querySelector<HTMLElement>("[data-character-carousel]")!;
        const card = track.querySelector<HTMLElement>('[aria-checked="true"]')!;
        const t = track.getBoundingClientRect();
        const c = card.getBoundingClientRect();
        return Math.abs(c.left + c.width / 2 - (t.left + t.width / 2));
      });
      expect(centered).toBeLessThanOrEqual(24);
      await expect(flow.locator(".chx .bub.ai")).toContainText("Yavaş gidelim", { timeout: 10_000 });
      expect(await page.evaluate(() => (window as unknown as { __played: string[] }).__played)).toEqual([]);
      // Giriş hareketi bittikten sonra ölçülür (öğeler kısa bir ölçekle girer).
      for (const target of [bilge, flow.getByRole("button", { name: "Sesini dinle" })]) {
        await expect.poll(async () => (await target.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
      }
      await noHorizontalOverflow(page);
      await page.screenshot({ path: testInfo.outputPath(`karakter-adim-${size.width}.png`) });

      await group.getByRole("radio", { name: /^Duru/ }).click();
      await expect(group.getByRole("radio", { name: /^Duru/ })).toHaveAttribute("aria-checked", "true");
      await expect(flow.locator(".chx .bub.ai")).toContainText("fotokopi", { timeout: 10_000 });
      await flow.getByRole("button", { name: "Sesini dinle" }).click();
      await expect(flow.getByRole("button", { name: "Durdur" })).toHaveAttribute("aria-pressed", "true");
      expect(await page.evaluate(() => (window as unknown as { __played: string[] }).__played)).toEqual([
        expect.stringContaining("/ornek/ogretmen-duru.mp3"),
      ]);
      await page.screenshot({ path: testInfo.outputPath(`karakter-duru-${size.width}.png`) });

      // Parmakla kaydırma: şerit başa dönünce ortadaki kart (Aras) seçilir.
      await page.waitForTimeout(600);
      await page.evaluate(() => {
        const track = document.querySelector<HTMLElement>("[data-character-carousel]")!;
        track.scrollTo({ left: 0, behavior: "auto" });
        track.dispatchEvent(new Event("scroll"));
      });
      await expect(group.getByRole("radio", { name: /^Aras/ })).toHaveAttribute("aria-checked", "true");
      await noHorizontalOverflow(page);
    });

    test("hareket azaltmada örnek cevap anında yazılı", async ({ page }) => {
      test.setTimeout(120_000);
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.goto("/kayit");
      await expect(page.locator(".cpfr")).toHaveAttribute("data-step", "0", { timeout: 30_000 });
      await walkToCharacterStep(page);
      const flow = page.locator(".cpfr");
      await expect(flow.locator(".chx .bub.ai")).toContainText("Mayozu sonra birlikte açarız.", { timeout: 3_000 });
    });
  });
}

for (const [label, use] of [
  ["web 1280", { viewport: { width: 1280, height: 800 } }],
  ["uygulama 390", { userAgent: APP_ANDROID, viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }],
] as const) {
  test.describe(`Ayarlar → Öğretmenin (${label})`, () => {
    test.use(use);

    test("satır seçimi gösterir; pencerede seçim hesaba gider; Esc kapatır, odak satıra döner", async ({ page }, testInfo) => {
      const bodies: unknown[] = [];
      await page.route("**/api/teacher/character", async (route) => {
        bodies.push(route.request().postDataJSON());
        await route.fulfill({ json: { ok: true } });
      });
      await page.goto("/e2e/ogretmen-karakteri?karakter=aras");
      const row = page.getByRole("button", { name: /Öğretmenin/ });
      await expect(row).toContainText("Aras · Net ve öz");
      expect((await row.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      await row.click();
      const dialog = page.getByRole("dialog", { name: "Öğretmenin" });
      await expect(dialog).toBeVisible();
      await expect(dialog.getByRole("radio")).toHaveCount(3);
      for (const control of await dialog.locator(".cx-tcp-pick, .cx-tcp-listen, .cx-tcs-close").all()) {
        expect((await control.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      }
      await noHorizontalOverflow(page);
      await page.screenshot({ path: testInfo.outputPath(`ayarlar-ogretmenin-${label.replace(" ", "-")}.png`) });
      await dialog.getByRole("radio", { name: /^Duru/ }).click();
      await expect.poll(() => bodies).toEqual([{ character: "duru" }]);
      await page.keyboard.press("Escape");
      await expect(dialog).toHaveCount(0);
      await expect(row).toBeFocused();
      await expect(row).toContainText("Duru · Canlı ve neşeli");
    });
  });
}

test("ses örnekleri statik dosya olarak sunulur", async ({ request }) => {
  for (const id of ["aras", "bilge", "duru"]) {
    const response = await request.get(`/ornek/ogretmen-${id}.mp3`);
    expect(response.status(), id).toBe(200);
    expect(response.headers()["content-type"], id).toContain("audio/mpeg");
  }
});
