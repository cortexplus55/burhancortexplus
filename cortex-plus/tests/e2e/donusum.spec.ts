import { expect, test, type Page } from "@playwright/test";

/*
  Dönüşüm paketi (7 Kasım 2026): hedef kitle sekmeleri, 7 adımlı tanıtım turu (11 Kasım 2026), kayıt ön seçimi ve ilk adım
  başlatıcısı telefonda (375×812 ve 360×800) yana taşmaz, dokunma alanları 36 px'ten (turda 44 px'ten) küçük değil; tur
  hiçbir ağ isteği atmadan uçtan uca oynanır.

  Kokpit (11 Kasım 2026, gece): tur kahramanın içinde ve ilk ekranda; birinci adım iki kapılı (örnek not ya da misafirin
  kendi dosyası); Plus adımında üç canlı önizleme; ana sayfada kör deney kartı ve film şeridi yok.
*/

async function overflow(page: Page): Promise<number> {
  return page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
}

async function smallestTouchTarget(page: Page, scope: string): Promise<number> {
  return page.evaluate((selector) => {
    const nodes = Array.from(document.querySelectorAll(`${selector} button, ${selector} a`)) as HTMLElement[];
    // Onda bir piksele yuvarlanır: hareket (ölçek) sürerken ölçülen 43,99997 px gerçek bir eksik değil (CI, 11 Kasım 2026).
    const heights = nodes
      .filter((node) => node.offsetParent !== null)
      .map((node) => Math.round(node.getBoundingClientRect().height * 10) / 10);
    return heights.length ? Math.min(...heights) : 99;
  }, scope);
}

/** Stüdyodaki en küçük dokunma alanı: çubuklarda ekrandaki ölçü, sığdırılan sahnede düğmenin kendi ölçüsü. */
async function studioTouchTargets(page: Page): Promise<number> {
  return page.evaluate(() => {
    const heights = [...document.querySelectorAll<HTMLElement>(".lj-studio button, .lj-studio a")]
      .filter((node) => node.offsetParent !== null)
      .map((node) => (node.closest(".lj-fit") ? node.offsetHeight : Math.round(node.getBoundingClientRect().height * 10) / 10));
    return heights.length ? Math.min(...heights) : 99;
  });
}

/** Stüdyo ya da sahnesi kayıyor mu (kaydırmasız kural). */
async function studioScrolls(page: Page): Promise<boolean> {
  return page.evaluate(() => {
    const studio = document.querySelector(".lj-studio")!;
    const fit = document.querySelector(".lj-studio .lj-fit");
    const inner = document.querySelector(".lj-studio .lj-fit-inner");
    const overflowing = fit && inner ? inner.getBoundingClientRect().bottom > fit.getBoundingClientRect().bottom + 1 : false;
    return studio.scrollHeight > studio.clientHeight + 1 || Boolean(fit && fit.scrollTop) || overflowing;
  });
}

const PHONES = [
  { width: 375, height: 812 },
  { width: 360, height: 800 },
] as const;

test.describe("dönüşüm paketi", { tag: ["@public"] }, () => {
  // 11 Kasım 2026: kayıtsız vitrin 7 adımlı tanıtım turuna dönüştü. Tur telefonda baştan sona oynanır:
  // her adımda yana taşma yok, turdaki her düğme en az 44 px, hiçbir ağ isteği atılmaz.
  for (const phone of PHONES) {
    test(`ana sayfa turu ${phone.width}px: yedi adım, taşma yok, dokunma alanı 44 px, ağ isteği yok`, async ({ page, baseURL }) => {
      const apiCalls: string[] = [];
      const origin = new URL(baseURL!).origin;
      page.on("request", (request) => {
        /*
          Yalnız sayfanın kendi API istekleri sayılır. Yayındaki derlemede (önizleme, canlı) tarayıcının kendi CSP raporu
          (`/api/csp-report`: zod'un `Function("")` denemesi, önizlemede Vercel araç çubuğu) ve Sentry'nin oturum sinyali
          de gider; ikisi de turun attığı istek değil (13 Kasım 2026, önizlemede ölçüldü).
        */
        const url = new URL(request.url());
        if (url.origin !== origin) return;
        if (/\/api\//.test(url.pathname) && !/\/api\/(health|consent|csp-report)/.test(url.pathname)) apiCalls.push(request.url());
      });
      await page.setViewportSize(phone);
      // Faz 7 (20 Kasım 2026): YKS/LGS sekmesi matematik branşını açar (üniversite sekmesi artık mühendislik notuyla
      // oynar; o branşın turu `brans-demo.spec.ts`te).
      await page.goto("/?hedef=yks-lgs");
      // Faz 9: kahramanda tek seçici (dört seçenek); eski ?hedef=yks-lgs "Lise & YKS"yi açar, kayıtta YKS/LGS kalır.
      const picker = page.getByRole("radiogroup", { name: "Hangi sınava hazırlanıyorsun?" });
      await expect(picker.getByRole("radio")).toHaveCount(4);
      await expect(page.getByRole("radio", { name: "Lise & YKS · Matematik" })).toHaveAttribute("aria-checked", "true");
      // Merkezi Kredi (3 Aralık 2026): kayıt düğmesi her profilde karşılama çağrısı (WELCOME_CTA); profile göre değişen bağlantı.
      await expect(page.locator("[data-hero-cta]")).toHaveAttribute("href", "/kayit?hedef=yks-lgs");
      await expect(page.locator("[data-hero-cta]")).toContainText("Kredi Hediye");
      // Üst menüdeki kayıt düğmesi telefonda da görünür.
      await expect(page.locator("header.mkh").getByRole("link", { name: "Ücretsiz dene" })).toBeVisible();

      const home = page.locator("section.lj");
      // Kokpit ilk ekranda: ilerleme rayı sayfa kaydırılmadan görünür.
      await expect(home.locator(".lj-rail")).toBeInViewport();
      // Örnek nota dokununca tam ekran stüdyo açılır (13 Kasım 2026): sayfanın gövdesine çizilir.
      const tour = page.locator(".lj-studio");
      const check = async (step: string) => {
        expect(await overflow(page), `${step}: yana taşma`).toBeLessThanOrEqual(1);
        if (await tour.count()) {
          // Stüdyo kaymaz; çubuklardaki düğmeler 44 px, sığdırılan ürün ekranının düğmeleri kendi ölçüsünde 44 px.
          expect(await studioTouchTargets(page), `${step}: dokunma alanı`).toBeGreaterThanOrEqual(44);
          // Yeni içerik (cevap açıklaması) geldiği karede sahne bir kez yeniden sığdırılır (bir sonraki kare); beklenir.
          await expect.poll(() => studioScrolls(page), { message: `${step}: stüdyo kaymaz`, timeout: 3000 }).toBe(false);
        } else {
          expect(await smallestTouchTarget(page, "section.lj"), `${step}: dokunma alanı`).toBeGreaterThanOrEqual(44);
        }
      };

      // 1. Not (Faz 9.1): örnek not ders çekirdeğine gider, tarama ana sayfada; sınav günü seçilince ders doğar.
      // Geliştirme sunucusunda ilk dokunuş hidrasyondan önce düşebilir: gün soruları görünene kadar yeniden dene. Not
      // kartı sürekli süzülür: tıklama zorlanır (Playwright'ın kıpırdamıyor beklemesi bitmez).
      await check("not");
      await expect(async () => {
        const start = home.locator("[data-sample-start]");
        if ((await start.count()) && (await start.isEnabled({ timeout: 500 }).catch(() => false))) await start.click({ force: true });
        await expect(home.getByRole("radio", { name: "7 gün" })).toBeVisible({ timeout: 4000 });
      }).toPass({ timeout: 25_000 });
      await check("tarama");
      await home.getByRole("radio", { name: "7 gün" }).click();
      await expect(home.getByRole("button", { name: /İlk ekranı aç/ })).toBeVisible();
      await check("doğuş");
      await home.getByRole("button", { name: /İlk ekranı aç/ }).click();
      await expect(tour.locator(".lj-stage")).toHaveAttribute("data-step", "lesson");
      // 2. Yol raydan: seçili sekmenin sınav sözü ve seçilen gün.
      await tour.getByRole("button", { name: /^Adım 2: / }).click();
      await expect(tour.getByText("Sınavına 7 gün var")).toBeVisible();
      await check("yol");
      await tour.getByRole("button", { name: "Şimdi 1. dersi aç" }).click();
      // 3. Ders: çerçevenin içinde ürünün kendi ders ekranı (ayrı parça olarak yüklenir).
      const app = tour.locator(".tp-app");
      await expect(app.locator(".als")).toBeVisible({ timeout: 30_000 });
      // Ürün ekranının altında "sıradaki adım" düğmesi: adım oynanmadan da ilerlenir.
      await expect(tour.getByRole("button", { name: "Öğrendiğin kuralı soruda dene" })).toBeVisible();
      await check("ders");
      // Anlatım, formül kartı ve sınav tuzağı ekranda; ekranın sonundaki soru yerelde, ürünle aynı işlevle notlanır (5 Aralık 2026: "önce dene" kalktı).
      await app.getByRole("button", { name: /^Devam et/ }).click();
      await app.getByRole("button", { name: /Yanlış/ }).click();
      await expect(app.locator(".katex").first()).toBeVisible();
      await check("ders: kural");
      await app.getByRole("button", { name: /^Devam et/ }).click();
      await app.getByRole("button", { name: /−x/ }).first().click();
      await check("ders: soru");
      await app.getByRole("button", { name: /^Devam et/ }).click();
      await app.getByRole("button", { name: /Dersi bitir/ }).click();

      // 4. Konu testi: ürünün soru ekranı; "İki Şık Arasında Kaldım" ipucu sunucuya gitmeden gelir.
      await expect(tour.locator('.tp-frame[data-screen="question"]')).toBeVisible();
      await app.getByRole("button", { name: /İki Şık Arasında Kaldım/ }).click();
      await app.locator(".cp-two-option").nth(0).click();
      await app.locator(".cp-two-option").nth(2).click();
      await expect(app.locator(".cp-two-hint")).toBeVisible();
      await check("soru");
      await app.getByRole("button", { name: /^C\s*2$/ }).click();
      await app.getByRole("button", { name: /Kontrol et/ }).click();
      await check("soru: açıklama");
      // Tek ana düğme (A3): cevap kontrol edilince ürünün "Testi bitir" çubuğu çekilir, ilerleme turun alt düğmesinde.
      await expect(app.getByRole("button", { name: /Testi bitir/ })).toBeHidden();
      await tour.getByRole("button", { name: "Akıllı kartlara geç" }).click();

      // 5. Kartlar: önce çevir, sonra değerlendir.
      await app.locator("button.cp-exam-flash").click();
      await check("kart");
      await app.getByRole("button", { name: /Bildim/ }).click();
      await app.locator("button.cp-exam-flash").click();
      await app.getByRole("button", { name: /Bildim/ }).click();

      // 6. Doğru / Yanlış: ürünün odak kartı; sonuç gerçek cevaplardan.
      await expect(tour.locator('.tp-frame[data-screen="check"]')).toBeVisible();
      await app.getByRole("button", { name: /^Doğru/ }).click();
      await check("doğru/yanlış");
      await app.getByRole("button", { name: "Sonraki önerme" }).click();
      await app.getByRole("button", { name: /^Yanlış/ }).click();
      await app.getByRole("button", { name: "Sonucu gör" }).click();
      await expect(tour.getByText("3 sorudan 3 doğru")).toBeVisible();
      await tour.getByRole("button", { name: /Diğer özellikleri gör/ }).click();

      // 7. Plus: üç canlı önizleme, telefonda seçiciyle tek tek. Podcast gerçek sesle, video ürünün tahtasıyla.
      const previews = tour.getByRole("tab");
      await expect(previews).toHaveCount(3);
      await expect(tour.locator(".lj-plus-badge")).toHaveCount(1);
      const podcast = tour.locator('[data-preview="podcast"]');
      await expect(podcast).toBeVisible({ timeout: 30_000 });
      await check("plus: podcast");
      await podcast.getByRole("button", { name: "15 saniyelik kesiti oynat" }).click();
      await expect(podcast).toHaveClass(/is-playing/);
      await expect(podcast.locator(".cp-pod-word.is-current-word")).toHaveCount(1);
      await podcast.getByRole("button", { name: "Duraklat" }).click();
      await previews.nth(1).click();
      const video = tour.locator('[data-preview="video"]');
      await expect(video.locator('.cp-video-frame.is-sketch [data-sketch="reel"]')).toBeVisible();
      await expect(video.locator(".cp-video-caption")).toBeVisible();
      await check("plus: video");
      await previews.nth(2).click();
      await expect(tour.locator('[data-preview="sheet"] .cp-cram-preview .cp-cram-item').first()).toBeVisible();
      await check("plus: kâğıt");
      await expect(tour.getByRole("link", { name: /Kredi Hediye · Hemen Başla/ })).toHaveAttribute("href", "/kayit?hedef=yks-lgs");
      expect(apiCalls).toEqual([]);
    });
  }

  test("seçim değişince kahramanın cümlesi, kayıt düğmesi, adres ve tur birlikte değişir", async ({ page }) => {
    await page.goto("/");
    await expect(async () => {
      await page.getByRole("radio", { name: "KPSS / Hukuk · Anayasa" }).click();
      await expect(page.locator("[data-hero-cta]")).toHaveAttribute("href", "/kayit?hedef=akademik", { timeout: 1500 });
    }).toPass({ timeout: 20_000 });
    expect(page.url()).toContain("hedef=akademik");
    // KPSS / Hukuk seçeneği hukuk branşını açar; kahramanın cümlesi ve örnek not o branşın.
    await expect(page.getByRole("radio", { name: "KPSS / Hukuk · Anayasa" })).toHaveAttribute("aria-checked", "true");
    await expect(page.locator(".hm-lead")).toContainText("hazır müfredattan");
    await expect(page.locator(".lj-note")).toContainText("Anayasa_Yasama_Sureci_Notu.pdf");
    // Sayfa gezinmez (adres yalnız güncellenir): kahraman aynı belge.
    expect(await page.evaluate(() => window.history.length)).toBeLessThanOrEqual(2);
    await page.getByRole("button", { name: /^Adım 7: / }).click();
    // Tur sonu çağrısı kahramanınkiyle aynı metin (WELCOME_CTA); stüdyonun içindekine bakılır.
    await expect(page.locator(".lj-studio").getByRole("link", { name: /Kredi Hediye · Hemen Başla/ })).toHaveAttribute("href", "/kayit?hedef=akademik");
  });

  // 12 Kasım 2026, önizleme yayınında ölçüldü: ürün ekranlarının parçası istenince, stil dosyaları inene kadar
  // sayfadaki hiçbir tıklama ekrana yansımıyordu (sekme 1,8 sn sonra değişiyor, tarama animasyonu hiç görünmeden yol
  // haritası açılıyordu). Burada stil dosyaları test bırakana kadar bekletilir: tıklamalar yine hemen işlenmeli,
  // ürün ekranı ise stili gelmeden (stilsiz) açılmamalı.
  test("ürün ekranlarının stil dosyaları inerken tıklamalar bekletilmez, ekran stilsiz açılmaz", async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 768 });
    await page.goto("/?hedef=lise");
    // Hidrasyon bitene kadar dene: seçim tıklaması yansıyınca sayfa hazırdır. Fare kokpite girmez.
    await expect(async () => {
      await page.getByRole("radio", { name: "TUS / Tıp · Farmakoloji" }).click();
      await expect(page.getByRole("radio", { name: "TUS / Tıp · Farmakoloji" })).toHaveAttribute("aria-checked", "true", { timeout: 1500 });
    }).toPass({ timeout: 20_000 });

    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    let held = 0;
    await page.route(/\/_next\/static\/.*\.css(\?|$)/, async (route) => {
      held += 1;
      await gate;
      await route.continue().catch(() => undefined);
    });

    // Fare kokpite (birinci adımın ders çekirdeği) girer: ürün ekranlarının parçası (ve stil dosyaları) istenir.
    await page.locator(".lj-console [data-core]").hover();
    await expect.poll(() => held, { timeout: 30_000 }).toBeGreaterThan(0);

    // Stil dosyaları hâlâ yolda. Seçim değişir, not çekirdeğe gider, gün seçilir ve ders doğar.
    await page.getByRole("radio", { name: "Üniversite · Mühendislik" }).click();
    await expect(page.getByRole("radio", { name: "Üniversite · Mühendislik" })).toHaveAttribute("aria-checked", "true");
    await page.locator("[data-sample-start]").click({ force: true });
    await page.getByRole("radio", { name: "7 gün" }).click();
    await expect(page.getByRole("button", { name: /İlk ekranı aç/ })).toBeVisible();

    // Derse geçilir: stil gelene kadar yükleniyor satırı durur, ürün ekranı çizilmez.
    await page.getByRole("button", { name: /İlk ekranı aç/ }).click();
    await expect(page.locator(".lj-product .tp-loading")).toBeVisible();
    await expect(page.locator(".tp-app .als")).toHaveCount(0);
    release();
    await expect(page.locator(".tp-app .als")).toBeVisible({ timeout: 30_000 });
  });

  test("ana sayfa dört bölüm: kokpit ilk ekranda, kör deney kartı ve film şeridi yok, sayfa kısaldı", async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 768 });
    await page.goto("/");
    // Dizüstünde tarayıcının görünen alanı ~650 px: turun birinci adımı (Faz 9.1: ders çekirdeği) baştan sona orada:
    // ray, örnek not, kendi notunun yuvası ve çekirdek.
    const rail = await page.locator(".lj-rail").boundingBox();
    const start = await page.locator("[data-sample-start]").boundingBox();
    const own = await page.locator("[data-own-pick]").boundingBox();
    const core = await page.locator(".lj-console .lj-core-orb").boundingBox();
    expect(rail!.y + rail!.height).toBeLessThan(650);
    expect(start!.y + start!.height).toBeLessThan(650);
    expect(own!.y + own!.height).toBeLessThan(650);
    expect(core!.y + core!.height).toBeLessThan(650);
    // Geniş ekranda not solda, çekirdek sağda.
    expect(core!.x).toBeGreaterThan(start!.x + start!.width);
    // Kahramanın altı tek satır.
    expect((await page.locator("[data-hero-foot]").boundingBox())!.height).toBeLessThanOrEqual(46);
    await expect(page.getByTestId("same-note-case")).toHaveCount(1);
    await expect(page.getByTestId("blind-proof")).toHaveCount(0);
    await expect(page.locator(".hm-film, .hs")).toHaveCount(0);
    await expect(page.getByText(/canlandırılan bir öğrenci|hiçbir dosya yüklenmez|Bir nottan çıkan her şey/)).toHaveCount(0);
    // Merkezi Kredi (3 Aralık 2026): dört kart (Ücretsiz Başlangıç, Sınav Haftası, Plus, Sigma); otomatik yenileme sözü.
    await expect(page.locator("#planlar .lp-duo-card")).toHaveCount(4);
    await expect(page.locator("#planlar").getByText("Otomatik yenileme yok")).toBeVisible();
    // Eski sayfa bu genişlikte ~5.000 px idi. 13 Kasım 2026 (A1, sabit sahne): turun sahnesi adımdan adıma değişmeyen,
    // ekrana sığan bir yüksekliğe sabitlendi; not adımı ~350 px'ten ~600 px'e çıktı, sayfa ~4.340 px.
    // 20 Kasım 2026 (Faz 7): ürün sahibinin istediği üç kartlık fark vitrini "Aynı not" bölümüne girdi (+~530 px),
    // sayfa ~4.870 px; yine eski 5.000 px'in altında.
    const height = await page.evaluate(() => document.documentElement.scrollHeight);
    expect(height).toBeLessThan(5000);
    expect(await overflow(page)).toBeLessThanOrEqual(1);
  });

  for (const phone of PHONES) {
    test(`misafirin kendi dosyası ${phone.width}px: sunucuya gitmez, kayıt bağlantısı kuruluma taşır, kurulumda bekler`, async ({ page }) => {
      const uploads: string[] = [];
      page.on("request", (request) => {
        if (request.method() !== "GET" && !/\/api\/(health|consent)/.test(request.url())) uploads.push(`${request.method()} ${request.url()}`);
      });
      // Kurulum fikstürü Plus kabuğunda açılır; tek seferlik "Seri" karşılaması (`GamificationGate`) seri isteği
      // dönünce bütün ekranı kaplar ve düğmelere tıklamayı keser. CI'da pencere tıklamadan önce açıldı (12 Kasım 2026);
      // karşılaması görülmüş bir tarayıcıyla başlanır.
      await page.addInitScript(() => {
        try {
          window.localStorage.setItem("cortex-gamification-v1", "1");
        } catch {
          /* depolama kapalıysa pencere zaten test edilen şey değil */
        }
      });
      await page.setViewportSize(phone);
      await page.goto("/?hedef=lise");
      const tour = page.locator("section.lj");
      await expect(tour.getByRole("button", { name: /^Kendi notunu bırak/ })).toBeVisible();
      await expect(async () => {
        await page.locator("input[data-guest-input]").setInputFiles({
          name: "Biyoloji_yazili_notu.pdf",
          mimeType: "application/pdf",
          buffer: Buffer.from("%PDF-1.4 örnek"),
        });
        await expect(tour.getByText("“Biyoloji_yazili_notu.pdf” taramaya hazır!")).toBeVisible({ timeout: 2500 });
      }).toPass({ timeout: 25_000 });
      const card = tour.locator("[data-guest-document]");
      await expect(card.getByText(/hiçbir yere gönderilmedi/)).toBeVisible();
      // Adım satırı (ekran okuyucuda) artık ekranda olmayan örnek notu ve çekirdeği anlatmaz, dosyayı anlatır.
      const status = tour.locator('.lj-door [role="status"]');
      await expect(status).toContainText("Dosyan hazır");
      await expect(status).not.toContainText("ders çekirdeğine götür");
      await expect(tour.locator("[data-sample-start], [data-core]")).toHaveCount(0);
      await expect(card.getByRole("link", { name: /Hesabımı aç, bu belgeyle başla/ })).toHaveAttribute(
        "href",
        "/kayit?hedef=lise&kaynak=belge&next=%2Fdeneme-sinavlari%2Folustur",
      );
      expect(await overflow(page)).toBeLessThanOrEqual(1);
      expect(await smallestTouchTarget(page, "section.lj")).toBeGreaterThanOrEqual(44);
      expect(uploads).toEqual([]);

      // Kayıt ekranı dosyanın beklediğini söyler.
      await card.getByRole("link", { name: /Hesabımı aç, bu belgeyle başla/ }).click();
      // Geliştirme sunucusu /kayit'i ilk istekte derler; yük altında 5 sn'yi aşabiliyor (adres gezinme bitince değişir).
      await expect(page).toHaveURL(/\/kayit\?hedef=lise&kaynak=belge/, { timeout: 20_000 });
      await expect(page.getByText(/Ana sayfada seçtiğin “Biyoloji_yazili_notu.pdf” bu cihazda bekliyor/)).toBeVisible();

      // Kuruluma gelene kadar dosya hiçbir yere gönderilmedi.
      expect(uploads.filter((item) => /documents|uploads?\b|storage/i.test(item))).toEqual([]);
      // Faz 5 §1.3 (19 Kasım 2026): kurulumun materyal adımında dosya kendiliğinden eklenir; tarayıcıdaki kopya alınır.
      await page.goto("/e2e/sihirbaz?adim=material");
      const added = page.locator('[data-guest-document="added"]');
      await expect(added).toBeVisible({ timeout: 30_000 });
      await expect(added).toContainText("Biyoloji_yazili_notu.pdf");
      expect(await overflow(page)).toBeLessThanOrEqual(1);
      await page.reload();
      await expect(page.getByRole("group", { name: "Ana sayfada seçtiğin dosya" })).toHaveCount(0);
    });
  }

  test("üst menü kaydırınca sabit kalır", async ({ page }) => {
    await page.goto("/");
    await page.evaluate(() => window.scrollTo(0, 1600));
    await expect(page.locator("header.mkh")).toBeInViewport();
    await expect(page.locator("header.mkh").getByRole("link", { name: "Ücretsiz dene" })).toBeVisible();
  });

  test("kayıt: ?hedef=yks-lgs hedefi önceden seçer, 8. sınıf seçilince LGS'ye döner", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await page.goto("/kayit?hedef=yks-lgs");
    await expect(page.getByRole("heading", { name: "Hangi sınıftasın, hedefin ne?" })).toBeVisible();
    await expect(page.getByRole("button", { name: /^YKS hazırlık/ })).toHaveAttribute("aria-pressed", "true");
    await page.getByRole("button", { name: "8. sınıf", exact: true }).click();
    await expect(page.getByRole("button", { name: /^LGS hazırlık/ })).toHaveAttribute("aria-pressed", "true");
    await page.getByRole("button", { name: "11. sınıf", exact: true }).click();
    await expect(page.getByRole("button", { name: /^YKS hazırlık/ })).toHaveAttribute("aria-pressed", "true");
    expect(await overflow(page)).toBeLessThanOrEqual(1);
  });

  for (const phone of PHONES) {
    test(`ilk adım başlatıcısı ${phone.width}px: üç kapı, çipler, taşma yok`, async ({ page }) => {
      await page.setViewportSize(phone);
      await page.goto("/e2e/ilk-adim?hedef=yks");
      await expect(page.getByRole("heading", { name: /YKS \(TYT-AYT\) hedefin için/ })).toBeVisible();
      await expect(page.getByRole("link", { name: "Fizik" })).toBeVisible();
      await expect(page.getByRole("link", { name: /Çözemediğin sorunun/ })).toHaveAttribute("href", "/soru-coz");
      expect(await overflow(page)).toBeLessThanOrEqual(1);
      expect(await smallestTouchTarget(page, ".cp-first-step")).toBeGreaterThanOrEqual(36);
      await page.getByRole("button", { name: "Şimdilik gizle" }).click();
      await expect(page.getByRole("heading", { name: /hedefin için/ })).toHaveCount(0);
    });
  }
});
