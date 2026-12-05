import { expect, test } from "@playwright/test";

/*
  Günlük görevler ve seri ateşi (5 Aralık 2026). Ana ekranın seri düğmesi Seri penceresini açar; pencerenin başında
  "Bugünün görevleri" kartı. Bugün çalışılmadıysa alev sönük; ödül alınınca (yıldız olayı) seri yeniden okunur, alev
  yanar. Telefonda (375) ve masaüstünde, iki temada: taşma yok, bağlantılar 44 px, ödül düğmesi 48 px, yazılar okunur.
  Bütün API cevapları test içinde kesilir.
*/

const DAYS = ["2026-11-30", "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05", "2026-12-06"];
const WEEK = ["Pzt", "Sal", "Çar", "Per", "Cum", "Cmt", "Paz"].map((label, i) => ({
  iso: DAYS[i]!,
  label,
  active: i < 4,
  isToday: i === 4,
}));

const task = (id: string, title: string, done: boolean, extra: Record<string, unknown> = {}) => ({
  id,
  title,
  hint: "Bir ders, test ya da kart destesi bitir",
  done,
  href: "/deneme-sinavlari",
  action: "Yoluna git",
  ...extra,
});

function quest(done: boolean, claimed = false) {
  const tasks = [
    task("activity", "Bir etkinlik bitir", true),
    task("review", "Günü gelen tekrarı bitir", done, { hint: "3 soru seni bekliyor", href: "/deneme-sinavlari/x/tekrar", action: "Tekrara git" }),
    task("goal", "Günlük 50 yıldız", done, { hint: "Ders, test ve tekrarla topla", progress: done ? "50 / 50" : "30 / 50", action: "Yıldız topla" }),
  ];
  const doneCount = tasks.filter((t) => t.done).length;
  return { day: "2026-12-04", tasks, doneCount, allDone: doneCount === 3, claimed, reward: 20 };
}

function contrastOf(fg: string, bg: string) {
  const parse = (value: string) => (value.match(/[\d.]+/g) ?? []).slice(0, 3).map(Number);
  const lum = ([r, g, b]: number[]) => {
    const ch = (c: number) => {
      const v = c / 255;
      return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    };
    return 0.2126 * ch(r!) + 0.7152 * ch(g!) + 0.0722 * ch(b!);
  };
  const a = lum(parse(fg));
  const b = lum(parse(bg));
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

for (const size of [{ width: 375, height: 812 }, { width: 1280, height: 860 }]) {
  for (const tema of ["koyu", "acik"] as const) {
    test(`günlük görevler ${size.width} px ${tema}: kart, ödül, alev`, { tag: ["@public"] }, async ({ page }) => {
      await page.setViewportSize(size);
      const theme = tema === "acik" ? "light" : "dark";
      await page.addInitScript((value) => {
        window.localStorage.setItem("theme", value);
        window.localStorage.setItem("cortex-gamification-v1", "1");
      }, theme);

      let active = false;
      let questReads = 0;
      let claims = 0;
      await page.route("**/api/streak**", (route) =>
        route.fulfill({ json: { streak: 4, activeToday: active, freezeRemaining: 0, freezeUsedThisWeek: false } }),
      );
      await page.route("**/api/rozetler**", (route) =>
        route.fulfill({
          json: { streak: { current: 4, longest: 6, week: WEEK }, badges: [], unlockedCount: 0, next: null, nextStreak: null },
        }),
      );
      await page.route("**/api/stars**", (route) => route.fulfill({ json: { me: { today: 70, week: 210, all: 210 } } }));
      await page.route("**/api/gunluk-gorev**", (route) => {
        if (route.request().method() === "POST") {
          claims += 1;
          active = true;
          return route.fulfill({ json: { quest: quest(true, true), stars: 20 } });
        }
        questReads += 1;
        return route.fulfill({ json: { quest: quest(questReads > 1) } });
      });

      await page.goto("/e2e/ana-ekran?hazirlik=1");
      await expect(page.locator("html")).toHaveClass(new RegExp(theme));
      const flame = page.locator("button.cx-home-streak");
      // Bugün çalışılmadı: alev sönük ve ekran okuyucu bunu duyar.
      await expect(flame).toHaveAttribute("data-lit", "false");
      await expect(flame).toHaveAccessibleName(/bugün henüz çalışmadın/);

      // 1) Yarım gün: bir görev bitti, öbürlerinin bağlantısı var, ödül düğmesi yok.
      await flame.click();
      const dialog = page.getByRole("dialog", { name: "Seri ve rozetler" });
      const card = dialog.locator(".cp-quest");
      await expect(card.getByRole("heading", { name: "Bugünün görevleri" })).toBeVisible();
      await expect(card.getByText("1 / 3")).toBeVisible();
      const go = card.getByRole("link", { name: "Tekrara git" });
      await expect(go).toBeVisible();
      // Alt piksel yuvarlaması (43,99998) dokunma alanını küçültmez.
      expect(Math.round((await go.boundingBox())!.height)).toBeGreaterThanOrEqual(44);
      await expect(card.getByRole("button", { name: /Ödülü al/ })).toHaveCount(0);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow).toBeLessThanOrEqual(1);
      const box = (await card.boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(size.width + 1);
      // Görev başlığı ve alt satır kartın zeminine karşı okunur (WCAG 4,5:1).
      const colors = await card.evaluate((node) => {
        const row = node.querySelector(".cp-quest-task")!;
        return {
          title: getComputedStyle(row.querySelector("strong")!).color,
          hint: getComputedStyle(row.querySelector(".cp-quest-text > span")!).color,
          bg: getComputedStyle(row).backgroundColor,
        };
      });
      expect(contrastOf(colors.title, colors.bg)).toBeGreaterThanOrEqual(4.5);
      expect(contrastOf(colors.hint, colors.bg)).toBeGreaterThanOrEqual(4.5);
      await page.screenshot({ path: test.info().outputPath(`gunluk-gorev-${size.width}-${tema}-yarim.png`) });
      await dialog.getByRole("button", { name: "Kapat" }).click();
      await expect(dialog).toHaveCount(0);

      // 2) Üç görev bitti: tek ana düğme, alınca "tamam" satırı ve alev yanar.
      await flame.click();
      const claim = card.getByRole("button", { name: "Ödülü al · +20 yıldız" });
      await expect(claim).toBeVisible();
      expect(Math.round((await claim.boundingBox())!.height)).toBeGreaterThanOrEqual(48);
      await claim.click();
      await expect(card.getByText(/Bugünün görevleri tamam/)).toBeVisible();
      expect(claims).toBe(1);
      await expect(flame).toHaveAttribute("data-lit", "true");
      await page.screenshot({ path: test.info().outputPath(`gunluk-gorev-${size.width}-${tema}-tamam.png`) });
    });
  }
}
