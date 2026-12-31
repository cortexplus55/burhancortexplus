import { test, expect, type Locator } from "@playwright/test";
import { studioChoices, type StudioScreenId } from "../../src/lib/studio-screen";

const native = "Mozilla/5.0 (Linux; Android 15; Pixel 8; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/141.0 Mobile Safari/537.36 CortexPlusApp/1 (android)";
const samples = [
  ["ana-ekran?durum=hazirlik", 1], ["ana-ekran?durum=iki", 3], ["arti", 69],
] as const;

test.use({ userAgent: native, isMobile: true, hasTouch: true });

async function expectReadable(targets: Locator, width: number) {
  await expect(targets.first()).toBeVisible();
  const scores = await targets.evaluateAll(nodes => {
    const luminance = (rgb: string) => {
      const [r, g, b] = rgb.match(/\d+/g)!.map(value => {
        const c = Number(value) / 255;
        return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    return nodes.map(node => {
      const style = getComputedStyle(node);
      let bg = style.backgroundColor;
      for (let parent = node.parentElement; parent && bg === "rgba(0, 0, 0, 0)"; parent = parent.parentElement) {
        bg = getComputedStyle(parent).backgroundColor;
      }
      const a = luminance(style.color);
      const b = luminance(bg);
      return { label: node.textContent, opacity: style.opacity, ratio: (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05) };
    });
  });
  for (const score of scores) {
    expect(score.ratio, `${width}px · ${score.label}`).toBeGreaterThanOrEqual(4.5);
    expect(score.opacity).toBe("1");
  }
}

for (const colorScheme of ["dark", "light"] as const) {
  test(`028–029 · müfredat adımları ve sohbet bağlantısının karşıtlığı · ${colorScheme} @public`, async ({ page }) => {
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    await page.setViewportSize({ width: 360, height: 800 });
    await page.addInitScript(() => {
      localStorage.setItem("CapacitorStorage.cp.native.onboarding.v1", "1");
      localStorage.setItem("cp.native.onboarding.done", "1");
    });
    for (const id of [28, 29]) {
      if (id === 29) await page.route("**/api/curriculum", route => route.fulfill({ status: 503, json: {} }));
      await page.goto("/e2e/mufredat");
      await expect(page.locator("html")).toHaveClass(new RegExp(`\\b${colorScheme}\\b`));
      const panel = page.locator(`[data-cp-screen="${id}"].ocp`);
      await expect(panel.locator(id === 28 ? ".ocp-num" : ".ocp-alert").first()).toBeVisible();
      await expect(panel.locator(".ocp-missing")).toBeVisible();
      for (const width of [360, 390]) {
        await page.setViewportSize({ width, height: 844 });
        await expectReadable(panel.locator(".ocp-num, .ocp-missing"), width);
      }
    }
  });

  test(`023, 041, 050 · büyütülmüş radar, deneme ve sonuç karşıtlığı · ${colorScheme} @public`, async ({ page }) => {
    test.setTimeout(60_000);
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    await page.setViewportSize({ width: 360, height: 800 });
    await page.addInitScript(() => {
      localStorage.setItem("CapacitorStorage.cp.native.onboarding.v1", "1");
      localStorage.setItem("cp.native.onboarding.done", "1");
    });
    await page.route("**/api/learning/exam/session?action=start", route => route.fulfill({ status: 400, json: {} }));
    for (const [id, route] of [[23, "ic-ekran"], [41, "deneme"], [50, "sadelestirme"]] as const) {
      await page.goto("/e2e/" + route);
      const panel = page.locator(`[data-cp-screen="${id}"]`);
      await expect(panel).toBeVisible();
      await page.evaluate(() => document.fonts.ready);
      if (id === 50) {
        await expectReadable(panel.locator(".cp-result-hero > *"), 360);
        continue;
      }
      if (id === 41) await expectReadable(panel.locator(".mock-exam-save-error"), 360);
      await page.evaluate(() => document.documentElement.style.setProperty("font-size", "200%", "important"));
      await expect(page.locator("html")).toHaveCSS("font-size", "32px");
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
      const area = id === 23 ? panel : panel.locator(".mock-exam-topbar");
      expect(await area.evaluate(node => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(1);
    }
  });
}

for (const [width, height] of [[360,800], [390,844]]) {
  test(`Studio II · ana ekran ve araç seçimi · ${width} @public`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.addInitScript(() => {
      localStorage.setItem("CapacitorStorage.cp.native.onboarding.v1", "1");
      localStorage.setItem("cp.native.onboarding.done", "1");
      localStorage.setItem("cortex-gamification-v1", "1");
    });
    for (const [target, id] of samples) {
      await page.goto("/e2e/mobil/" + target);
      const view = page.locator(`[data-cp-screen="${id}"]`).first();
      await expect(view).toBeVisible();
      await expect(view).toHaveAttribute("data-cp-design", studioChoices[id]);
      await page.evaluate(() => document.fonts.ready);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
      const visibleScreens = await page.locator("[data-cp-screen]:visible").evaluateAll(nodes =>
        nodes.map(node => [node.getAttribute("data-cp-screen"), node.getAttribute("data-cp-design")]));
      for (const [screen, choice] of visibleScreens) {
        expect(choice).toBe(studioChoices[Number(screen) as StudioScreenId]);
      }
      if (id === 1) {
        await expect(view.locator(".v2-focus-art .v2-gem")).toBeVisible();
        await expect(view.locator(".cxm-continue")).toHaveCount(1);
        await expect(view.locator(".cxm-focus-title")).toHaveText("Mayoz bölünme");
        await expect(view.locator(".v2-path strong")).toHaveText("%34");
        await expect(view.locator(".cxm-strip")).toHaveCount(0);
      } else if (id === 3) {
        // Some imported records have daysLeft but no calendar date.
        const subjects = view.locator(".cxm-strip button");
        await expect(subjects).toHaveCount(2);
        for (const subject of await subjects.all()) await expect(subject).toHaveText(/\S/);
        await subjects.first().click();
        await expect(view.locator(".cxm-focus-title")).toContainText("Matematik");
      }
    }
  });
}

test("K073 · telefonda sistem temasını izler, elle seçim yeniden açılışta korunur @public", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => {
    localStorage.setItem("CapacitorStorage.cp.native.onboarding.v1", "1");
    localStorage.setItem("cp.native.onboarding.done", "1");
  });
  await page.emulateMedia({ colorScheme:"light" });
  const home = "/e2e/mobil/ana-ekran?durum=hazirlik";
  const settings = "/e2e/mobil-hesap?ekran=122";
  const preference = (name: string) => page.getByRole("radiogroup", { name: "Görünüm" }).getByRole("radio", { name, exact: true });
  await page.goto(home);
  const html = page.locator("html");
  await expect(html).toHaveClass(/\blight\b/);
  await expect(page.locator(".cxm-continue")).toBeVisible();
  await page.emulateMedia({ colorScheme:"dark" });
  await expect(html).toHaveClass(/\bdark\b/);
  await page.goto(settings);
  await expect(preference("Sistem")).toBeChecked();
  await preference("Açık").tap();
  await expect(preference("Açık")).toBeChecked();
  await expect(html).toHaveClass(/\blight\b/);
  await page.goto(home);
  await page.reload();
  await expect(html).toHaveClass(/\blight\b/);
  await expect(page.locator(".cxm-continue")).toBeVisible();
  await page.goto(settings);
  await expect(preference("Açık")).toBeChecked();
  await preference("Koyu").tap();
  await expect(preference("Koyu")).toBeChecked();
  await page.emulateMedia({ colorScheme: "light" });
  await page.reload();
  await expect(preference("Koyu")).toBeChecked();
  await expect(html).toHaveClass(/\bdark\b/);
  await preference("Sistem").tap();
  await expect(preference("Sistem")).toBeChecked();
  await expect(html).toHaveClass(/\blight\b/);
  await page.emulateMedia({ colorScheme: "dark" });
  await expect(html).toHaveClass(/\bdark\b/);
});

test("K073 · ilk açılış ve ücretsiz örneğin içeriği aynı ekranda temaya uyar @public", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.goto("/kayit");
  const intro = page.locator('.cpfr[data-cp-screen="98"]');
  await expect(intro).toBeVisible();
  const ink = (selector: string) => page.locator(selector).evaluate(el => getComputedStyle(el).color);
  await expect.poll(() => ink(".cpfr")).toBe("rgb(32, 29, 57)");
  await page.emulateMedia({ colorScheme: "dark" });
  await expect.poll(() => ink(".cpfr")).toBe("rgb(251, 250, 255)");
  await intro.getByRole("button", { name: /Örnek ders/ }).first().click();
  const sheet = '.cpfr .sheet[data-sheet="preview"]';
  await expect(page.locator(sheet)).toBeVisible();
  await expect.poll(() => ink(sheet)).toBe("rgb(251, 250, 255)");
  await page.emulateMedia({ colorScheme: "light" });
  await expect.poll(() => ink(sheet)).toBe("rgb(32, 29, 57)");
  await expect(page.locator(sheet).getByRole("button", { name: "Hesabı göster" })).toBeVisible();
});
