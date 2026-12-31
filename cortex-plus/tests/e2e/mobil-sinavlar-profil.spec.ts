import path from "node:path";
import { expect, test, type Page } from "@playwright/test";

/*
  Mobil kalite paketi PR-5 (10 Aralık 2026): uygulamadaki Sınavlar listesi ve profil. Galeri fikstürleri
  (`/e2e/mobil/sinavlar-liste`, `/e2e/mobil/profil-mobil`, `/e2e/mobil/iskelet-pr5`) gerçek bileşenlerle, sabit
  "bugün" (2026-12-10) ve sabit örnek veriyle. 360, 390 ve 1280 px, iki tema: yana taşma yok, yazı ≥ 11 px,
  dokunma ≥ 44 px, yazı/zemin karşıtlığı ≥ 3, tek birincil düğme, sekme sayıları, haftalık gruplar, silme onayı,
  açılış düzen kayması ≤ 0,02. Web hâli: bugünkü liste ve profil değişmedi. Görüntüler `GALERI_KLASOR` verilirse oraya.
*/

const APP_ANDROID =
  "Mozilla/5.0 (Linux; Android 15; Pixel 8; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/141.0 Mobile Safari/537.36 CortexPlusApp/1 (android)";
const ONBOARDING_STORAGE = "CapacitorStorage.cp.native.onboarding.v1";

const SCREENS = [
  { key: "sinavlar-liste", url: "/e2e/mobil/sinavlar-liste" },
  { key: "sinavlar-bos", url: "/e2e/mobil/sinavlar-liste?durum=bos" },
  { key: "profil-mobil", url: "/e2e/mobil/profil-mobil" },
  { key: "profil-bos", url: "/e2e/mobil/profil-mobil?durum=bos" },
  { key: "iskelet-pr5", url: "/e2e/mobil/iskelet-pr5" },
] as const;

async function shot(page: Page, name: string, outputPath: (name: string) => string) {
  const dir = process.env.GALERI_KLASOR;
  await page.screenshot({ path: dir ? path.join(dir, `${name}.png`) : outputPath(`${name}.png`), fullPage: true });
}

async function prepare(page: Page) {
  await page.addInitScript((key) => {
    window.localStorage.setItem(key, "1");
    // Senkron yansı: yoksa karar beklenirken açılış örtüsü (#050506) bir an çizilir, görüntü kara çıkar.
    window.localStorage.setItem("cp.native.onboarding.done", "1");
    window.localStorage.setItem("cortex-gamification-v1", "1");
    // Açılış düzen kayması: sayfa ömrü boyunca toplanır.
    (window as unknown as { __cls: number }).__cls = 0;
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries() as PerformanceEntry[] & { value: number; hadRecentInput: boolean }[]) {
        if (!entry.hadRecentInput) (window as unknown as { __cls: number }).__cls += entry.value;
      }
    }).observe({ type: "layout-shift", buffered: true });
  }, ONBOARDING_STORAGE);
}

async function open(page: Page, url: string) {
  await page.goto(url);
  await expect(page.locator("html")).toHaveClass(/cx-native/);
  await expect(page.locator("[data-gallery]")).toBeVisible({ timeout: 30_000 });
  await expect(page.locator("[data-native-onboarding-cover]")).toHaveCount(0, { timeout: 30_000 });
  await page.waitForTimeout(1000);
}

async function measure(page: Page) {
  return page.evaluate(() => {
    const overflow = document.documentElement.scrollWidth - window.innerWidth;
    const scope = "[data-gallery] :is(.cxm-exams, .cxm-newprep, .cxm-profile)";
    const small = [...document.querySelectorAll<HTMLElement>(`${scope} *`)]
      .filter((node) => node.offsetParent !== null && !node.closest(".sr-only"))
      .filter((node) => [...node.childNodes].some((child) => child.nodeType === 3 && child.textContent?.trim()))
      .map((node) => ({ text: node.textContent?.trim().slice(0, 30) ?? "", size: parseFloat(getComputedStyle(node).fontSize) }))
      .filter((item) => item.size < 11);
    const targets = [
      ...document.querySelectorAll<HTMLElement>(
        "[data-gallery] :is(.cxm-exams-tab, .cxm-exam-go, .cxm-newprep-row, .cxm-profile-chip, .cxm-profile-credits, .cxm-profile-more, .cxm-exam-card-top button)",
      ),
    ]
      .filter((node) => node.offsetParent !== null)
      .map((node) => {
        const box = node.getBoundingClientRect();
        return { cls: node.className, text: node.textContent?.trim().slice(0, 20), width: box.width, height: box.height };
      })
      .filter((item) => item.height < 44 || item.width < 40);
    const rgb = (value: string) => {
      const nums = (value.match(/[\d.]+/g) ?? []).map(Number);
      return value.startsWith("color(") ? [nums[0] * 255, nums[1] * 255, nums[2] * 255, ...(nums.length > 3 ? [nums[3]] : [])] : nums;
    };
    const lum = ([r, g, b]: number[]) => {
      const f = (c: number) => ((c /= 255) <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
      return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
    };
    const lowContrast = [...document.querySelectorAll<HTMLElement>(`${scope} *`)]
      .filter((node) => node.offsetParent !== null && !node.closest("[aria-hidden='true'], .sr-only"))
      .filter((node) => [...node.childNodes].some((child) => child.nodeType === 3 && child.textContent?.trim()))
      .flatMap((node) => {
        const fg = rgb(getComputedStyle(node).color);
        if (fg.length > 3 && fg[3] === 0) return [];
        let el: HTMLElement | null = node;
        while (el) {
          const style = getComputedStyle(el);
          if (style.backgroundImage !== "none") return [];
          const bg = rgb(style.backgroundColor);
          if (bg.length === 3 || (bg.length > 3 && bg[3] > 0.6)) {
            const [a, b] = [lum(fg), lum(bg)].sort((x, y) => y - x);
            const ratio = (a + 0.05) / (b + 0.05);
            return ratio < 3 ? [{ text: node.textContent?.trim().slice(0, 30), ratio: Math.round(ratio * 100) / 100 }] : [];
          }
          el = el.parentElement;
        }
        return [];
      });
    const cls = (window as unknown as { __cls: number }).__cls ?? 0;
    return { overflow, small, targets, lowContrast, cls };
  });
}

for (const scheme of ["dark", "light"] as const) {
  for (const size of [
    { width: 360, height: 800 },
    { width: 390, height: 844 },
    { width: 1280, height: 860 },
  ]) {
    test.describe(`PR-5 galeri ${size.width} px ${scheme}`, () => {
      test.use({ userAgent: APP_ANDROID, viewport: size, hasTouch: true, isMobile: size.width < 768, colorScheme: scheme });
      test.beforeEach(async ({ page }) => prepare(page));

      for (const screen of SCREENS) {
        test(`${screen.key}: taşma, yazı, dokunma, karşıtlık, kayma`, async ({ page }, testInfo) => {
          await open(page, screen.url);
          const result = await measure(page);
          expect(result.overflow).toBeLessThanOrEqual(0);
          expect(result.small).toEqual([]);
          expect(result.targets).toEqual([]);
          expect(result.lowContrast).toEqual([]);
          if (screen.key !== "iskelet-pr5") expect(result.cls).toBeLessThanOrEqual(0.02);
          await shot(page, `${screen.key}-${size.width}-${scheme}`, (name) => testInfo.outputPath(name));
        });
      }
    });
  }
}

test.describe("PR-5 davranış (390 px, uygulama)", () => {
  test.use({ userAgent: APP_ANDROID, viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, colorScheme: "dark" });
  test.beforeEach(async ({ page }) => prepare(page));

  test("Sınavlar: sayılı sekmeler, haftalık gruplar, tarih sütunu, tek birincil düğme", async ({ page }) => {
    await open(page, "/e2e/mobil/sinavlar-liste");
    const tabs = page.getByRole("tab");
    await expect(tabs).toHaveText(["Yaklaşanlar 4", "Taslaklar 0", "Geçmiş 1"]);
    await expect(page.locator(".cxm-exam-row")).toHaveCount(1);
    await page.getByRole("button", { name: "Diğer hazırlıklar (3)" }).click();
    await expect(page.locator(".cxm-exams .cxm-exams-group-title")).toHaveText(["Bu hafta", "Gelecek hafta", "Daha sonra", "Tarih belli değil"]);
    const rows = page.locator(".cxm-exams-panel .cxm-exam-row");
    await expect(rows.locator(".cxm-exam-title")).toHaveText([
      "Biyoloji: Hücre bölünmeleri",
      "Fizik: Elektrik devreleri",
      "Tarih: Osmanlı Devleti'nin kuruluşu",
      "Matematik: Fonksiyonlar",
    ]);
    await expect(rows.first().locator(".cxm-exam-date")).toContainText("11");
    await expect(rows.first().locator(".cxm-exam-date")).toContainText("Ara");
    await expect(rows.first().locator(".cxm-exam-date")).toContainText("Yarın");
    await expect(rows.nth(1).locator(".cxm-exam-date-rel")).toHaveText("7 gün sonra");
    await expect(rows.nth(3).locator(".cxm-exam-date-rel")).toHaveText("Tarih yok");
    await expect(rows.first()).toContainText("%34 tamamlandı · Hedef %80");
    await expect(page.locator(".cxm-exam-go.is-primary")).toHaveCount(1);
    await expect(rows.first().locator(".cxm-exam-go")).toHaveClass(/is-primary/);
    await expect(rows.first().locator(".cxm-exam-go")).toHaveAttribute("href", "/deneme-sinavlari/p-soon/dugum/n2");
    // Durum rozeti yok: liste gerçek bir tahmin taşımıyor.
    await expect(page.getByText(/Yolunda|Geride/)).toHaveCount(0);

    await page.getByRole("tab", { name: "Geçmiş 1" }).click();
    const past = page.locator(".cxm-exams-panel .cxm-exam-row");
    await expect(past).toHaveCount(1);
    await expect(past.locator(".cxm-exam-date-rel")).toHaveText("9 gün önce");
    await expect(past.locator(".cxm-exam-go")).toHaveText("Aç");

    // "Yeni hazırlık başlat": bugünkü üç yol.
    await expect(page.getByRole("region", { name: "Yeni hazırlık başlat" })).toBeHidden();
    await page.getByRole("button", { name: "Yeni hazırlık" }).click();
    await expect(page.getByRole("dialog").getByRole("link", { name: "Okulum" })).toHaveAttribute("href", "/deneme-sinavlari/okulum");
    const newPrep = page.getByRole("region", { name: "Yeni hazırlık başlat" });
    await expect(newPrep.getByRole("link")).toHaveCount(3);
    await expect(newPrep.getByRole("link", { name: /Notunu yükle/ })).toHaveAttribute("href", "/deneme-sinavlari/olustur");
    await expect(newPrep.getByRole("link", { name: /Hazır müfredat/ })).toHaveAttribute("href", "/deneme-sinavlari/mufredat");
    await expect(newPrep.getByRole("link", { name: /Resmî sınav/ })).toHaveAttribute("href", "/deneme-sinavlari/resmi");
  });

  test("Sınavlar: hazırlığı silme onay penceresi açar, vazgeçince liste aynı", async ({ page }) => {
    await open(page, "/e2e/mobil/sinavlar-liste");
    await page.getByRole("button", { name: "Diğer hazırlıklar (3)" }).click();
    const first = page.locator(".cxm-exams-panel .cxm-exam-row").first();
    await first.locator(".cxm-exam-card-top button").click();
    const dialog = page.getByRole("alertdialog");
    await expect(dialog).toBeVisible();
    await dialog.getByRole("button", { name: "Vazgeç" }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page.locator(".cxm-exams-panel .cxm-exam-row")).toHaveCount(4);
  });

  test("Sınavlar: taslak sekmesi, Konuları gör ve onaylı Sil", async ({ page }) => {
    let deleted = false;
    await page.route("**/api/learning/exam-prep/draft", async (route) => {
      if (route.request().method() === "DELETE") {
        deleted = true;
        return route.fulfill({ status: 200, json: { ok: true } });
      }
      return route.fulfill({
        status: 200,
        json: { draft: { v: 1, updatedAt: new Date().toISOString(), step: "topics", subject: "Kimya", materials: [] } },
      });
    });
    await open(page, "/e2e/mobil/sinavlar-liste");
    await expect(page.getByRole("tab", { name: "Taslaklar 1" })).toBeVisible();
    await page.getByRole("tab", { name: "Taslaklar 1" }).click();
    const draft = page.locator(".cxm-exam-draft");
    await expect(draft.locator(".cxm-exam-title")).toHaveText("Kimya");
    await expect(draft.getByRole("link", { name: "Konuları gör" })).toHaveAttribute("href", "/deneme-sinavlari/olustur");
    await draft.getByRole("button", { name: "Sil" }).click();
    const dialog = page.getByRole("alertdialog");
    await expect(dialog).toContainText("Taslak silinsin mi?");
    await dialog.getByRole("button", { name: "Taslağı sil" }).click();
    await expect(page.getByText("Yarım bıraktığın bir kurulum yok.")).toBeVisible();
    await expect(page.getByRole("tab", { name: "Taslaklar 0" })).toBeVisible();
    expect(deleted).toBe(true);
  });

  test("Profil: kimlik ve kredi, günlük hedef, seviye, bu hafta; boş durumda hedef bloğu yok", async ({ page }) => {
    await open(page, "/e2e/mobil/profil-mobil");
    const profile = page.locator(".cxm-profile");
    await expect(profile.getByRole("heading", { level: 1 })).toHaveText("Öğrenci");
    await expect(profile.locator(".cxm-profile-credits")).toContainText("Kredi");
    await expect(profile.getByRole("heading", { name: "Günlük hedef" })).toBeVisible();
    await expect(profile.locator(".cxm-profile-goal-min")).toHaveText("45 dk");
    await expect(profile.locator(".cxm-profile-day.is-on")).toHaveCount(3);
    await expect(profile.getByRole("heading", { name: "Seviye 2" })).toBeVisible();
    await expect(profile.getByText("128 yıldız")).toBeVisible();
    await expect(profile.getByText("Son 7 günde 3 ders tamamladın")).toBeVisible();
    await expect(profile.locator(".cxm-profile-bar")).toHaveCount(7);
    await expect(profile.getByRole("link", { name: "Tüm istatistikler" })).toHaveAttribute("href", "/ilerleme");
    // Kimlik ve seri üstte bir kez: kartın başı ve sayaçları çizilmez, liste kalır.
    await expect(page.locator(".cx-pp-head")).toHaveCount(0);
    await expect(page.locator(".cx-pp-stats")).toHaveCount(0);
    await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
    await expect(page.locator(".cx-pp").getByRole("link", { name: /Ayarlar/ }).first()).toBeVisible();

    await open(page, "/e2e/mobil/profil-mobil?durum=bos");
    await expect(page.getByRole("heading", { name: "Günlük hedef" })).toHaveCount(0);
    await expect(page.getByText("Son 7 günde henüz bir ders tamamlamadın")).toBeVisible();
  });
});

test.describe("PR-5 web hâli değişmez", () => {
  test.use({ viewport: { width: 390, height: 844 }, colorScheme: "dark" });

  test("web Sınavlar bugünkü liste; web profil bugünkü kart", async ({ page }) => {
    await page.addInitScript(() => window.localStorage.setItem("cortex-gamification-v1", "1"));
    await page.goto("/e2e/ic-ekran?ekran=sinavlar");
    await expect(page.locator("html")).not.toHaveClass(/cx-native/);
    await expect(page.getByRole("tab", { name: "Yaklaşan" })).toBeVisible({ timeout: 30_000 });
    await expect(page.locator(".cxm-exams")).toHaveCount(0);
    await expect(page.locator(".cxm-newprep")).toHaveCount(0);

    await page.goto("/e2e/profil?plan=plus");
    await expect(page.locator(".cx-pp-head")).toBeVisible({ timeout: 30_000 });
    await expect(page.locator(".cxm-profile")).toHaveCount(0);
  });
});

test.describe("Hazırlıklar · kısa telefon", () => {
  test.use({ viewport: { width: 320, height: 568 }, isMobile: true, hasTouch: true, userAgent: APP_ANDROID });
  test("ilk eylem ve diğer hazırlıklar alt menüden önce biter", async ({ page }) => {
    await prepare(page);
    await open(page, "/e2e/mobil/sinavlar-liste");
    await expect(page.locator(".cxm-exam-go")).toBeInViewport({ ratio: 1 });
    const more = await page.getByRole("button", { name: "Diğer hazırlıklar (3)" }).boundingBox();
    const nav = await page.locator(".cp-sor-bottomnav").boundingBox();
    expect(more!.y + more!.height).toBeLessThanOrEqual(nav!.y);
    expect(await page.evaluate(() => document.documentElement.scrollHeight - innerHeight)).toBeLessThanOrEqual(1);
  });
});

test.describe("K071 · profil ve öğretmen hafızası", () => {
  test.use({ userAgent: APP_ANDROID, hasTouch: true, isMobile: true });
  for (const width of [320, 360, 390]) {
    test(`uzun isim ve büyük yazıda ayarlar erişilebilir · ${width}`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      await prepare(page);
      await open(page, "/e2e/mobil/profil-mobil?durum=uzun");
      await page.evaluate(() => document.documentElement.style.setProperty("font-size", "200%", "important"));
      const profile = page.locator(".cxm-profile");
      await expect(profile.getByRole("heading", { name: /Deniz Uzunsoy/ })).toBeVisible();
      await profile.getByRole("searchbox").fill("hafıza");
      const memory = profile.getByRole("link", { name: /Öğretmen hafızası/ });
      await expect(memory).toHaveAttribute("href", "/ayarlar#ogretmen-notlari");
      const settings = page.getByRole("navigation", { name: "Hesap" }).getByRole("link", { name: "Ayarlar" });
      for (const link of [memory, profile.getByRole("link", { name: "Tüm istatistikler" }), settings]) {
        await link.tap({ trial: true });
        await expect(link).toBeInViewport({ ratio: 0.98 });
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
    });
  }
});
