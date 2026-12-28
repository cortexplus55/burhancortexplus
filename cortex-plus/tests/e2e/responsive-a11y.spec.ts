import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { WELCOME_CTA } from "../../src/lib/credits/config";

test.describe("responsive layout", { tag: ["@public"] }, () => {
  test("landing page has no horizontal overflow on mobile", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(1);
  });

  test("landing primary action on mobile", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");
    await expect(page.getByRole("link", { name: WELCOME_CTA }).first()).toBeVisible();
  });

  test("pricing page loads on mobile without overflow blocker", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/fiyatlandirma");
    await expect(page.getByRole("heading", { level: 1 })).toContainText(
      "Fiyatlandırma",
    );

    /*
      E2E sunucusu sahte Supabase anahtarıyla kalkıyor; `plans` boş dönüyor ve
      sayfa bilerek "listelenemiyor" kutusunu çiziyor. Plus başlığı yalnızca
      paket kartları çizildiğinde var. Tutulması gereken söz veri değil:
      mobilde ziyaretçiye bir şeyin görünür çizilmesi ve yatay taşma olmaması.
    */
    await expect(
      page
        .getByRole("heading", { name: /Plus/i })
        .or(page.getByText("Paketler şu an listelenemiyor"))
        .first(),
    ).toBeVisible();

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(1);
  });

  // Alt menü bağlantıları eskiden 20 piksel yüksekliğindeydi, aralarında da
  // 8 piksel vardı; parmakla yanlış sayfaya gitmek kural oluyordu.
  test("footer links are tappable on mobile", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");

    const heights = await page.evaluate(() =>
      [...document.querySelectorAll("footer .mk-footer-links a")].map(
        (el) => el.getBoundingClientRect().height,
      ),
    );

    expect(heights.length).toBeGreaterThan(5);
    expect(Math.min(...heights)).toBeGreaterThanOrEqual(36);
  });
});

test.describe("accessibility basics", { tag: ["@public"] }, () => {
  test("document language is Turkish", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("html")).toHaveAttribute("lang", "tr");
  });

  test("exactly one level-one heading per page", async ({ page }) => {
    await page.goto("/ozellikler");
    await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
  });

  test("signup account step exposes accessible names", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "light" });
    await page.goto("/kayit");
    await page.getByRole("button", { name: "9. sınıf" }).click();
    await page.getByRole("button", { name: "YKS hazırlık" }).click();
    await page.getByRole("button", { name: "Devam" }).click();
    await page.getByRole("button", { name: /Adım Adım/ }).click();
    await page.getByRole("button", { name: "Devam" }).click();
    await expect(page.getByLabel("Ad soyad")).toBeVisible();
    await expect(page.getByLabel("E-posta", { exact: true })).toBeVisible();
    await expect(page.getByLabel("Şifre tekrar")).toBeVisible();
    await page.setViewportSize({ width: 320, height: 568 });
    const links = page.locator(".signup-account-panel .cp-legal-link");
    await expect(links).toHaveCount(2);
    await expect(page.locator("html")).toHaveClass(/\blight\b/);
    const audit = await new AxeBuilder({ page })
      .include('.signup-account-panel[data-cp-screen="105"]').withRules(["color-contrast"]).analyze();
    expect(audit.violations).toEqual([]);
    for (const link of await links.all()) {
      const box = (await link.boundingBox())!;
      expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
      expect(box.x + box.width).toBeLessThanOrEqual(320);
    }
  });

  test("120 · rozet bildiriminin Devam et düğmesi tek dokunuşla kapanır", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await page.addInitScript(() => {
      localStorage.setItem("cortex-badges-seen", "[]");
      localStorage.setItem("cortex-gamification-v1", "1");
      sessionStorage.setItem("cp:auto-layer:views", "1");
      sessionStorage.removeItem("cp:auto-layer:shown");
      sessionStorage.removeItem("cortex-badges-checked");
    });
    await page.route("**/api/rozetler", route => route.fulfill({ json: {
      streak: {}, total: 1, unlockedCount: 1, next: null, nextStreak: null,
      badges: [{ id: "roket", name: "İlk ders", task: "İlk dersini bitir", kind: "task", unlocked: true }],
    } }));
    await page.goto("/e2e/ana-ekran?mobil=1&hazirlik=1&rozet=1");
    const dismiss = page.locator(".cp-jr-unlock-dismiss");
    await expect(dismiss).toBeVisible();
    await expect.poll(async () => (await dismiss.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
    await dismiss.click();
    await expect(dismiss).toBeHidden();
  });

  for (const mode of ["light", "dark"] as const) {
    test(`K073 · geniş ekranda sınıf ve hedef kontrastı · ${mode}`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: mode });
      await page.setViewportSize({ width: 1280, height: 900 });
      await page.goto("/kayit");
      await expect(page.locator("html")).toHaveClass(new RegExp(`\\b${mode}\\b`));
      const grade = page.getByRole("button", { name: "9. sınıf", exact: true });
      await grade.click();
      await expect(grade).toHaveAttribute("aria-pressed", "true");
      await page.mouse.move(2, 2);
      const result = await new AxeBuilder({ page }).include(".signup-wizard").withRules(["color-contrast"]).analyze();
      expect(result.violations).toEqual([]);
    });
  }

  test("keyboard focus reaches the primary navigation", async ({ page }) => {
    await page.goto("/");
    await page.keyboard.press("Tab");
    const focused = await page.evaluate(() => document.activeElement?.tagName);
    expect(focused).toBe("A");
  });

  test("sign-in page exposes labelled email field", async ({ page }) => {
    await page.goto("/giris");
    await expect(page.getByLabel("E-posta")).toBeVisible();
  });
});

const PUBLIC_SCREENS = [
  "/",
  "/fiyatlandirma",
  "/ozellikler",
  "/giris",
  "/kayit",
] as const;

test.describe("design system responsive a11y", { tag: ["@public"] }, () => {
  for (const path of PUBLIC_SCREENS) {
    for (const width of [360, 1280] as const) {
      test(`${path} @ ${width}px: no overflow and no critical axe`, async ({ page }) => {
        await page.setViewportSize({ width, height: width === 360 ? 740 : 900 });
        await page.goto(path);
        await page.waitForLoadState("domcontentloaded");

        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth <= window.innerWidth + 1,
        );
        expect(overflow).toBe(true);

        const results = await new AxeBuilder({ page })
          .withTags(["wcag2a", "wcag2aa"])
          .analyze();
        const serious = results.violations.filter(
          (v) => v.impact === "critical" || v.impact === "serious",
        );
        expect(serious, JSON.stringify(serious, null, 2)).toEqual([]);

        await page.screenshot({
          path: `test-results/a11y${path === "/" ? "/home" : path}-${width}.png`,
          fullPage: true,
        });
      });
    }
  }
});
