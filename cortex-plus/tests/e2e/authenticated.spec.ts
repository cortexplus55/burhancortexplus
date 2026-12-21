import { test, expect } from "@playwright/test";
import { expectStudentHeader } from "./student-header";

/**
 * Oturumlu smoke — `auth.setup.ts` + storageState.
 * Kimlik bilgisi yoksa setup boş state yazar; bu suite de atlanır.
 */
const hasAuthCreds = Boolean(
  process.env.E2E_USER_EMAIL?.trim() && process.env.E2E_USER_PASSWORD,
);
const isLive = Boolean(process.env.E2E_BASE_URL?.trim());
const hasRealSupabase =
  isLive ||
  (Boolean(process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY) &&
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY !== "sb-e2e-local-only");

test.describe("authenticated student hub", { tag: ["@auth"] }, () => {
  test.beforeEach(() => {
    test.skip(
      !hasAuthCreds || !hasRealSupabase,
      "E2E_USER_* veya gerçek Supabase anahtarı yok",
    );
  });

  test("kaydedilmiş oturumla /ogretmen paneli ve chrome yüklenir", async ({
    page,
  }) => {
    await page.goto("/ogretmen");

    await expect(page).toHaveURL(/\/ogretmen/);
    await expect(page).not.toHaveURL(/\/giris/);

    // 13 Kasım 2026 (kabuk): bütün öğrenci sayfalarında ana ekranın üst çubuğu.
    await expectStudentHeader(page);
    await expect(
      page.getByRole("link", { name: "Cortex Plus Ana Sayfa" }),
    ).toBeVisible();
    await expect(page.getByRole("navigation", { name: "Ana bölümler" })).toBeVisible();

    // Profil üst çubukta yalnız kapsülde (sekme tepsisinde iki sekme: Ana Sayfa, Sınavlar; 10 Aralık 2026'dan beri
    // araçlar "Başla"nın açtığı eylem listesinde).
    await expect(page.locator("header.cx-home-top .cx-home-tab")).toHaveCount(2);
    // Faz 2 (13 Kasım 2026): kapsülün adı planı söyler ("Profil, Ücretsiz plan", "Profil, Plus plan" …).
    const capsule = page.locator("header.cx-home-top .cx-capsule");
    await expect(capsule).toBeVisible();
    await expect(capsule).toHaveAttribute("aria-label", /^Profil, /);

    // 13 Kasım 2026: bulunulan sayfanın sekmesi cam hapla ve aria-current ile (gerçek rotalarda).
    const currentTab = page.locator('header.cx-home-top .cx-home-tab[aria-current="page"]');
    await expect(currentTab).toHaveCount(1);
    await expect(currentTab).toHaveText("Ana Sayfa");
    await expect(currentTab).toHaveClass(/cx-glass/);
    await page.goto("/deneme-sinavlari");
    await expectStudentHeader(page);
    await expect(currentTab).toHaveText("Sınavlar");
    await expect(currentTab).toHaveClass(/cx-glass/);
    await page.goto("/ogretmen");
    await expectStudentHeader(page);

    // Ücretsiz: Satın al; kurucu: Kurucu etiketi; abone: çip yok (kıyas ürünü gibi),
    // üst çubukta seri duruyor. Kredi sayısı hiçbir kademede yazılmıyor.
    const chromeCredit = page
      .getByRole("link", { name: /Satın al/ })
      .or(page.getByRole("link", { name: /Kurucu/ }))
      .or(page.locator("button.cx-home-streak"));
    await expect(chromeCredit.first()).toBeVisible();
    await expect(page.locator("a.cp-sor-credit-chip")).toHaveCount(0);
  });

  /*
    Sayfa geçişleri (4 Aralık 2026, ürün sahibinin kararları). Ölçüm: daha önce açılmış ekrana dönmek bile 1,1–1,9 sn
    sürüyordu. Şimdi: dokunulan sekme hemen seçili (iskelet), gerçek sayfa gelince iskelet kalkar; daha önce açılan
    ekrana dönüş önbellekten (iskeletsiz) gelir ve arkada tazelenir. Süreler günlüğe yazılır (yayından yayına izlenir).
  */
  test("sekmeye dokununca anında tepki, önbellekten dönüş, iskelet kalmaz", async ({ page }) => {
    test.setTimeout(90_000);
    const realTab = (name: string) =>
      page.locator('.cp-sor-root:not([data-shell-skeleton]) header.cx-home-top .cx-home-tab[aria-current="page"]', { hasText: name });
    const anyTab = (name: string) => page.locator('header.cx-home-top .cx-home-tab[aria-current="page"]', { hasText: name });
    const skeletonGone = async (label: string) => {
      await expect(page.locator("[data-shell-skeleton]"), `${label} iskelette kaldı`).toHaveCount(0, { timeout: 15_000 });
      await expect(page.locator('main[aria-busy="true"]'), `${label} içerik gelmedi`).toHaveCount(0, { timeout: 15_000 });
    };
    const tap = async (name: string) => {
      const started = Date.now();
      await page.locator("header.cx-home-top").getByRole("link", { name, exact: true }).click();
      await expect(anyTab(name)).toHaveCount(1, { timeout: 5_000 });
      const feedbackMs = Date.now() - started;
      await expect(realTab(name)).toHaveCount(1, { timeout: 15_000 });
      await skeletonGone(name);
      return { feedbackMs, pageMs: Date.now() - started };
    };

    await page.goto("/ogretmen");
    await expectStudentHeader(page);
    await skeletonGone("/ogretmen");
    const first = await tap("Sınavlar");
    const home = await tap("Ana Sayfa");
    const back = await tap("Sınavlar");
    test.info().annotations.push({
      type: "süre",
      description: `Sınavlar ilk: tepki ${first.feedbackMs} ms, sayfa ${first.pageMs} ms · Ana Sayfa: tepki ${home.feedbackMs} ms, sayfa ${home.pageMs} ms · Sınavlar dönüş: ${back.pageMs} ms`,
    });
    console.log("sayfa_gecisi", JSON.stringify({ first, home, back }));
    // Dokunuşa tepki bir saniyenin altında (iskelet ya da önbellek); önbellekten dönüş iskeletsiz ve hızlı.
    expect(first.feedbackMs).toBeLessThan(1_000);
    expect(home.feedbackMs).toBeLessThan(1_000);
    expect(back.pageMs).toBeLessThan(1_500);

    // 10 Aralık 2026 (PR-4B): "Başla" eylem listesini açar; "Tüm araçlar" Çalışma Stüdyosu'na götürür.
    await page.locator("header.cx-home-top .cx-home-start").click();
    const sheet = page.getByRole("dialog", { name: "Ne yapmak istersin?" });
    await expect(sheet).toBeVisible();
    await sheet.getByRole("link", { name: /Tüm araçlar/ }).click();
    await expect(page).toHaveURL(/\/araclar/);
    await skeletonGone("/araclar");
  });

  /*
    Telefon denetimi (18 Ekim 2026): giriş yapılmış ekranlar otomatik testte hiç telefon
    genişliğinde açılmıyordu; "Geri"li üst çubuk 456 px'e taşıyor, Belgelerim 418 px'e
    açılıyordu ve kimse görmedi. Burada hem sayfa hem üst çubuk 390 px'e sığmalı —
    üst çubuğu ayrıca ölçüyoruz, çünkü sohbet sayfasında kök kutu taşanı kırpıyor ve
    sayfa genişliği tek başına temiz görünüyor.
  */
  test("telefon genişliğinde oturumlu ekranlar ve üst çubuk yana taşmaz", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    /*
      Belgelerim sunucuda servis anahtarıyla çalışıyor (özellik bayrağı + öğretmen analizi).
      CI'ya servis anahtarı verilmiyor; o yüzden anahtar yoksa bu sayfa atlanır, yerelde
      (.env.local) ölçülür. Hata sayfası yana taşmadığı için genişlik tek başına yetmez:
      durum kodu ve üst çubuğun varlığı da aranır — 500 dönen sayfa sessizce geçmesin.
    */
    const needsServiceKey = new Set(["/dokumanlar"]);
    const screens = [
      "/ogretmen",
      "/deneme-sinavlari",
      "/deneme-sinavlari/ara",
      "/deneme-sinavlari/hazirliklarim",
      "/dokumanlar",
      "/profil",
      // Canlı duman testinde (8 Kasım 2026) öğrencinin öbür ana sayfaları da: her yayında açılıyor mu.
      ...(isLive
        ? ["/araclar", "/ilerleme", "/ayarlar", "/krediler", "/pay", "/soru-coz", "/yanlislarim", "/siniflar", "/deneme-sinavlari/mufredat", "/tekrar", "/sohbetler", "/destek"]
        : []),
    ].filter((path) => isLive || process.env.SUPABASE_SECRET_KEY || !needsServiceKey.has(path));
    /*
      Süre gezilen sayfa sayısına bağlı (10 Kasım 2026): canlı turda 18 sayfa tek testin varsayılan 30 sn'sine
      sığmıyordu (sayfa başına ~1,7 sn; 17. sayfada "Test timeout of 30000ms exceeded" ve duman testi her yayında
      kırmızıydı, üründe hata yokken). Sayfa başına 10 sn pay; tek sayfa 20 sn'de açılmazsa o sayfanın adıyla düşer.
    */
    test.setTimeout(30_000 + screens.length * 10_000);
    for (const path of screens) {
      const response = await page.goto(path, { waitUntil: "domcontentloaded", timeout: 20_000 });
      expect(response?.status() ?? 0, `${path} durum kodu`).toBeLessThan(400);
      /*
        Üst çubuk süreyle değil olayla beklenir: `/sohbetler`'in yükleme iskeleti var (bilinen üç istisnadan biri),
        içerik iskeletin ardından akar. İskelet ekrandayken bakan test "üst çubuk yok" diyordu. Çubuk 15 sn'de
        gelmezse sayfa gerçekten boş kalmıştır (Suspense hatası) ve test sayfanın adıyla düşer.
      */
      // 13 Kasım 2026 (kabuk): fiyat sayfası tam ekran odak görünümü; üst çubuk yerine tek cam kapat.
      const chromeSelector = path === "/pay" ? "a.cx-shell-close" : "header.cx-home-top";
      /*
        Anında iskelet (4 Aralık 2026) de aynı üst çubuğu çizer; "çubuk var" tek başına sayfanın geldiğini söylemez.
        4 Eylül 2026'da içerik gizli kutuda kalmış, ekranda yalnız iskelet durmuştu: iskelet 15 sn'de kalkmalı.
      */
      await expect(page.locator("[data-shell-skeleton]"), `${path} iskelette kaldı`).toHaveCount(0, { timeout: 15_000 });
      await expect(page.locator('main[aria-busy="true"]'), `${path} içerik gelmedi`).toHaveCount(0, { timeout: 15_000 });
      await expect(page.locator(chromeSelector), `${path} tek üst çubuk`).toHaveCount(1, { timeout: 15_000 });
      const fit = await page.evaluate((selector) => {
        const root = document.documentElement;
        const header = document.querySelector(selector);
        /*
          Fiyatın kapat düğmesi (a.cx-shell-close) 40 px görünür, dokunma alanı ::before ile 44 px; bu alan bilerek
          2 px taşar ve scrollWidth'e girer. Düğme için ölçü "ekranın dışına taşıyor mu" (13 Kasım'dan beri canlı
          duman testi bu yüzden kırmızıydı, üründe taşma yokken). Üst çubuk için eski ölçü aynen.
        */
        const offscreen = (el: Element) => {
          const rect = el.getBoundingClientRect();
          return Math.max(0, Math.ceil(rect.right - root.clientWidth), Math.ceil(-rect.left));
        };
        return {
          page: root.scrollWidth - root.clientWidth,
          hasHeader: Boolean(header),
          header: header ? (header.matches("a.cx-shell-close") ? offscreen(header) : header.scrollWidth - header.clientWidth) : 0,
        };
      }, chromeSelector);
      expect(fit.hasHeader, `${path} üst çubuk yok`).toBe(true);
      expect(fit.page, `${path} sayfa genişliği`).toBeLessThanOrEqual(1);
      expect(fit.header, `${path} üst çubuk`).toBeLessThanOrEqual(1);
    }
  });
  /*
    Uygulama kimliğiyle ikinci tur (11 Aralık 2026, L-9A): telefon uygulaması canlı siteyi kendi tarayıcı kimliğiyle
    (`CortexPlusApp`) açar; sunucu ana ekranı, Sınavlar'ı ve profili uygulamaya göre çizer. Aynı oturumla öğrencinin
    ana sayfaları uygulama kimliğiyle açılır: durum kodu, uygulama kabuğu (`html.cx-native`, alt çubuk), iskeletin
    kalkması ve yana taşma. Yalnız okur; açılış karşılaması bu cihazda görülmüş sayılır (oturumlu sayfanın kendisi
    ölçülür).
  */
  test("uygulama kimliğiyle oturumlu ekranlar açılır ve yana taşmaz", async ({ browser }, testInfo) => {
    const context = await browser.newContext({
      storageState: testInfo.project.use.storageState as string,
      userAgent:
        "Mozilla/5.0 (Linux; Android 15; Pixel 8; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/141.0 Mobile Safari/537.36 CortexPlusApp/1 (android)",
      viewport: { width: 390, height: 844 },
      hasTouch: true,
    });
    await context.addInitScript(() => {
      try {
        localStorage.setItem("cp.native.onboarding.done", "1");
        localStorage.setItem("CapacitorStorage.cp.native.onboarding.v1", "1");
        localStorage.setItem("cortex-gamification-v1", "1");
      } catch {
        // depo kapalı
      }
    });
    const page = await context.newPage();
    const screens = [
      "/ogretmen",
      "/deneme-sinavlari",
      "/profil",
      ...(isLive ? ["/araclar", "/ilerleme", "/ayarlar", "/krediler", "/soru-coz", "/yanlislarim", "/sohbetler"] : []),
    ];
    test.setTimeout(30_000 + screens.length * 10_000);
    for (const path of screens) {
      const response = await page.goto(path, { waitUntil: "domcontentloaded", timeout: 20_000 });
      expect(response?.status() ?? 0, `${path} durum kodu (uygulama)`).toBeLessThan(400);
      await expect(page.locator("html.cx-native"), `${path} uygulama kabuğu yok`).toHaveCount(1, { timeout: 15_000 });
      await expect(page.locator("nav.cp-sor-bottomnav").first(), `${path} alt çubuk yok`).toBeAttached({ timeout: 15_000 });
      await expect(page.locator("[data-shell-skeleton]"), `${path} iskelette kaldı (uygulama)`).toHaveCount(0, { timeout: 15_000 });
      await expect(page.locator('main[aria-busy="true"]'), `${path} içerik gelmedi (uygulama)`).toHaveCount(0, { timeout: 15_000 });
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow, `${path} sayfa genişliği (uygulama)`).toBeLessThanOrEqual(1);
    }
    await context.close();
  });
});
