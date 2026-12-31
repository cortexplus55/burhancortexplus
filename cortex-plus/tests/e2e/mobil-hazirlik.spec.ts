import { expect, test } from "@playwright/test";
import { ids, open, openPrepPage, type PrepScreen } from "./mobil-hazirlik";
import { studioChoices } from "../../src/lib/studio-screen";

test.use({
  isMobile: true,
  hasTouch: true,
  userAgent: "Mozilla/5.0 (Linux; Android 15; wv) AppleWebKit/537.36 Chrome/133.0.0.0 Mobile Safari/537.36 CortexPlusApp/1 (android)",
});

// Uzayan içerik kaydırılabilir. Bu düğmeler ise ilk görünümde, menüye değmeden çalışmalı.
const initialActions: Partial<Record<PrepScreen, string>> = {
  30: ".exam-topic-submit",
  32: ".exam-study-plan button",
  40: ".exam-settings-next",
  42: ".er-header .er-grid-toggle, .er-footer .er-primary",
  58: '[aria-labelledby="psearch-results"] li:first-child .cp-exam-discover-cta',
  59: ".cp-exam-school-picker > .cp-exam-discover-cta",
  61: ".cp-exam-node-result a.cp-exam-continue",
  63: ".cp-duel-actions button",
};

// İlk deneme zaman aşımına uğrarsa yeniden denemenin izi tek başına yeterli olmaz.
// Yalnız bu yerel örneğin hedef ve konum bilgileri. Soru, yanıt ve oturum metni yok.
type IntroWindow = Window & { prep61?: unknown[] };
test.afterEach(async ({ page }, info) => {
  if (info.status === info.expectedStatus || !info.title.startsWith("Hazırlık 61 ·")) return;
  const events = await page.evaluate(() => (window as IntroWindow).prep61).catch(() => null);
  console.warn("Hazırlık 61 · dokunuşlar", JSON.stringify(events));
});

function initPrep(id: number) {
  localStorage.setItem("CapacitorStorage.cp.native.onboarding.v1", "1");
  localStorage.setItem("cp.native.onboarding.done", "1");
  localStorage.setItem("cortex-gamification-v1", "1");
  if (id !== 61) return;
  const events: unknown[] = [];
  (window as IntroWindow).prep61 = events;
  function record(e: MouseEvent) {
    const root = document.querySelector('[data-cp-screen="61"] [data-cp-screen="37"]');
    const button = root?.querySelector<HTMLButtonElement>(".cp-quiz-action-bar button");
    if (!button || events.length >= 36) return;
    const box = button.getBoundingClientRect();
    events.push({
      ms: Math.round(e.timeStamp), event: e.type, target: e.target instanceof Element ? e.target.tagName : null,
      question: root?.querySelector("span")?.textContent?.match(/^Soru (\d+) \//)?.[1],
      feedback: !!root?.querySelector(".cp-quiz-feedback"),
      y: e.clientY, scrollY, top: box.top, bottom: box.bottom, disabled: button.disabled,
      hit: e.target instanceof Element && button.contains(e.target), focus: document.activeElement === button,
    });
  }
  document.addEventListener("pointerdown", record, true);
  document.addEventListener("pointerup", record, true);
  document.addEventListener("click", record, true);
}

for (const id of ids) {
  test(`Hazırlık ${id} · öğrenci görünümünde açılır ve dar ekrana sığar`, async ({ page }) => {
    await page.addInitScript(initPrep, id);
    await page.setViewportSize({ width: 360, height: 740 });
    const screen = await open(page, id);
    await expect(screen).toHaveAttribute("data-cp-design", studioChoices[id]);
    await expect(screen).toBeInViewport();
    if (id === 147) {
      const start = screen.getByRole("link", { name: /Tekrara başla/ });
      await expect(start).toHaveAttribute("href", /\/yeniden$/);
      await screen.getByRole("button", { name: "Karışık" }).click();
      await expect(start).toHaveAttribute("href", /\/yeniden\?sira=karisik$/);
    }
    for (const width of [360, 390, 320]) {
      await page.setViewportSize({ width, height: width === 320 ? 568 : width === 360 ? 740 : 844 });
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
      const selector = initialActions[id];
      if (selector) {
        const actions = screen.locator(selector);
        await expect(actions.first()).toBeVisible();
        await expect.poll(() => actions.evaluateAll((nodes) => {
          const tray = document.querySelector(".cp-sor-bottomnav-tray");
          const edge = tray?.getBoundingClientRect().top ?? innerHeight;
          return nodes.length > 0 && nodes.every((node) => {
            const box = node.getBoundingClientRect();
            const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
            return box.top >= 0 && box.bottom + 4 <= edge && node.contains(hit);
          });
        }), { message: `${id} · ${width}px · ana işlem kaydırmadan ve menünün üstünde erişilebilir` }).toBe(true);
      }
    }
  });
}

for (const width of [320, 390]) {
  test(`25, 27, 32 · kaydırınca işlemler menünün üzerinde dokunulabilir · ${width}px`, async ({ page }) => {
    await page.addInitScript(() => {
      for (const key of ["CapacitorStorage.cp.native.onboarding.v1", "cp.native.onboarding.done", "cortex-gamification-v1"]) {
        localStorage.setItem(key, "1");
      }
    });
    await page.setViewportSize({ width, height: width === 320 ? 568 : 844 });
    const reachable = async (selector: string) => {
      const controls = page.locator(selector);
      await expect(controls.first()).toBeVisible();
      for (const control of await controls.all()) {
        await control.evaluate((el) => el.scrollIntoView({ block: "center", behavior: "instant" }));
        await control.click({ trial: true });
      }
    };
    await page.goto("/e2e/mobil/sinavlar-liste?durum=bos");
    await reachable('[data-cp-screen="25"] nav[aria-label="Hazır hazırlıklar"] a:visible');
    await page.goto("/e2e/sihirbaz");
    await reachable('[data-cp-screen="27"] input[aria-label="Ders ara"]:visible');
    const screen = await open(page, 32);
    await screen.getByRole("button", { name: /Derse (başla|devam et)/ }).click();
    await expect(screen.getByText("Merdivenin uzunluğu", { exact: true })).toBeVisible();
    await reachable('[data-cp-screen="32"] button:visible, [data-cp-screen="32"] a:visible');
  });
}

test("Hazırlık 61 · açıklamanın son satırı açıkta, ilk dokunuş ikinci soruya geçer", async ({ page }) => {
  await page.addInitScript(initPrep, 61);
  await page.setViewportSize({ width: 360, height: 740 });
  await openPrepPage(page, 61);
  const play = page.locator('[data-cp-screen="61"] [data-cp-screen="37"]');
  const first = play.locator("button[data-cx-option]").first();
  await first.evaluate(el => el.scrollIntoView({ block: "center", behavior: "instant" }));
  await first.tap();
  await play.getByRole("button", { name: "Kontrol et" }).tap();

  // Locator.tap() önce düğmeyi kendisi kaydırır. Öğrencinin gördüğü konumu doğrudan kullan.
  const point = await play.evaluate(root => {
    const card = root.querySelector(".cp-quiz-feedback")!.getBoundingClientRect();
    const action = root.querySelector(".cp-quiz-action-bar button")!;
    const box = action.getBoundingClientRect();
    const x = box.left + box.width / 2, y = box.top + box.height / 2;
    return { x, y, gap: box.top - card.bottom, height: box.height, hit: action.contains(document.elementFromPoint(x, y)) };
  });
  expect(point.gap).toBeGreaterThanOrEqual(28);
  expect(point.height).toBeGreaterThanOrEqual(44);
  expect(point.hit).toBe(true);
  await page.touchscreen.tap(point.x, point.y);
  await expect(play.getByText("Soru 2 / 3", { exact: true })).toBeVisible();
});
