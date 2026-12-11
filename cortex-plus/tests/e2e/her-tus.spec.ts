import { expect, test, type Page } from "@playwright/test";
import { HER_TUS_PAGES } from "./her-tus-pages";
import {
  clickAndObserve,
  collectTargets,
  coveredBy,
  invisibleText,
  installObserver,
  touchOk,
  meaningfulRequest,
  noClickReason,
  type Finding,
  type Target,
} from "./her-tus-scan";

/*
  Her tuş kalite kapısı (L-9A, 11 Aralık 2026). Bütün örnek ekranlar ve mobil galeri, uygulama kimliğiyle ve
  kimliksiz, 390×844 ve 360×800'de:
  - her görünür ve etkin düğme, bağlantı, sekme, anahtar, onay kutusu ve seçim öğesi bir şey yapar (390×844'te tıklanır;
    360×800'de aynı öğeler yalnız ölçülür: davranış genişlikle değişmez, iki kez tıklamak süreyi ikiye katlardı);
  - konsol ve sayfa hatası yok, yatay taşma yok, dokunma hedefi en az 44 px (cümlenin içindeki bağlantı hariç), her
    öğenin erişilebilir adı var, öğenin üstüne başka öğe binmiyor.
  Ağ sahte: `/api/e2e/*` fikstür uçları dışındaki her `/api` isteği 404 alır (ürün, uç düşünce sayfayı çökertmeden
  davranmalı; çökme kusurdur). Tarayıcının bu 404'ler için yazdığı "Failed to load resource" satırı sayılmaz. Yıkıcı ve harcatan eylemler
  (`NO_CLICK_PATTERNS`) tıklanmaz, varlıkları ve etkinlikleri denetlenir. Bağlantılar (`a[href]` başka adrese)
  tıklanmaz; adresleri `her-tus-baglanti.spec.ts` sınar.

  Ayrı CI işinde koşar (`@her-tus`); ana e2e işi bu dosyayı atlar.
*/

const APP_UA =
  "Mozilla/5.0 (Linux; Android 15; Pixel 8; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/141.0 Mobile Safari/537.36 CortexPlusApp/1 (android)";
const WEB_UA =
  "Mozilla/5.0 (Linux; Android 15; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0 Mobile Safari/537.36";

const ONLY = process.env.HER_TUS_PAGE?.trim() || "";
/** Yerel keşif: tıklamadan yalnız ölçüm ve çağrılan uçların günlüğü. */
const NO_CLICK = process.env.HER_TUS_NO_CLICK === "1";
const PAGES = ONLY ? HER_TUS_PAGES.filter((path) => path === ONLY || path.startsWith(ONLY)) : HER_TUS_PAGES;

/** Konsolda kabul edilen satırlar: tarayıcının kendi uyarıları, ürün hatası değil. Kısa ve gerekçeli. */
const CONSOLE_ALLOW: RegExp[] = [
  // Sahte ağın 404'ü (yukarıda): tarayıcının ağ satırı, ürün hatası değil.
  /Failed to load resource: the server responded with a status of 404/i,
  // Sahte mikrofon/ses yok: tarayıcı medya izni ve oynatma uyarıları (fikstürde ses dosyası çalınmaz).
  /play\(\) request was interrupted|NotAllowedError: play\(\) failed|The play\(\) request/i,
];

type Combo = { label: string; ua: string; viewport: { width: number; height: number }; click: boolean };
const COMBOS: Combo[] = [
  { label: "uygulama 390", ua: APP_UA, viewport: { width: 390, height: 844 }, click: true },
  { label: "web 390", ua: WEB_UA, viewport: { width: 390, height: 844 }, click: true },
  { label: "uygulama 360", ua: APP_UA, viewport: { width: 360, height: 800 }, click: false },
  { label: "web 360", ua: WEB_UA, viewport: { width: 360, height: 800 }, click: false },
];

async function mockApi(page: Page) {
  await page.route(/\/api\//, (route) => {
    const url = route.request().url();
    if (url.includes("/api/e2e/")) return route.fallback();
    return route.fulfill({ status: 404, contentType: "application/json", body: JSON.stringify({ error: "e2e", code: "not_found" }) });
  });
}

/**
 * Uygulamanın açılış karşılaması bu cihazda tamamlanmış sayılır (ana ekran ve sayfalar taranır; karşılamanın kendi
 * testleri `native-acilis-akisi`, `mobil-uygulama`). Capacitor Preferences web'de `CapacitorStorage.` önekli anahtar.
 */
async function seedDevice(page: Page) {
  // Uygulamanın açılış karşılaması ve günün seri kutlaması bu cihazda görülmüş sayılır.
  await page.addInitScript(() => {
    try {
      localStorage.setItem("cp.native.onboarding.done", "1");
      localStorage.setItem("CapacitorStorage.cp.native.onboarding.v1", "1");
      localStorage.setItem("cp.native.first-run.v2", "1");
      localStorage.setItem("CapacitorStorage.cp.native.first-run.v2", "1");
      // Seri kutlaması günün ilk açılışında bir kez çıkar (kendi testi: gamification); sayfayı örtmesin.
      localStorage.setItem("cortex-gamification-v1", "1");
      // Örnek ekranın üst bileşen olayları (`src/app/e2e/fixture-callback.ts`).
      const w = window as unknown as { __htCallbacks?: number };
      w.__htCallbacks = 0;
      const count = () => {
        w.__htCallbacks = (w.__htCallbacks ?? 0) + 1;
      };
      window.addEventListener("cp:e2e-callback", count);
      // Hazırlık sayfasının sekme isteği ("Seviyeyi ölç" → Çalışma Yolu): üründe sayfa dinler.
      window.addEventListener("cp:prep-view", count);
      // Yazdırma penceresi başsız tarayıcıda açılmaz; çağrı tarayıcı penceresi sayılır.
      window.print = () => {
        window.alert("yazdır");
      };
    } catch {
      // depo kapalı
    }
  });
}

async function openPage(page: Page, path: string) {
  await page.goto(path, { waitUntil: "load" });
  // Yükleme sonrası kendiliğinden işler (fetch, açılış hareketi) bitsin.
  await page.waitForLoadState("networkidle", { timeout: 4000 }).catch(() => undefined);
  await page.waitForTimeout(300);
}

for (const combo of COMBOS) {
  test.describe(`her tuş · ${combo.label}`, () => {
    test.use({ viewport: combo.viewport, userAgent: combo.ua, hasTouch: true, isMobile: false });

    for (const path of PAGES) {
      test(`${path} @her-tus`, async ({ page }) => {
        test.setTimeout(combo.click ? 240_000 : 60_000);
        const errors: string[] = [];
        page.on("console", (message) => {
          if (message.type() !== "error") return;
          const text = message.text();
          if (CONSOLE_ALLOW.some((pattern) => pattern.test(text))) return;
          errors.push(text.slice(0, 300));
        });
        page.on("pageerror", (error) => errors.push(`pageerror: ${error.message.slice(0, 300)}`));
        const counters = { requests: 0, popups: 0, choosers: 0, dialogs: 0 };
        page.on("download", () => {
          counters.popups += 1;
        });
        page.on("request", (request) => {
          if (meaningfulRequest(request)) counters.requests += 1;
          if (NO_CLICK && request.url().includes("/api/")) console.log(`API ${request.method()} ${new URL(request.url()).pathname}`);
        });
        page.on("popup", (popup) => {
          counters.popups += 1;
          void popup.close().catch(() => undefined);
        });
        page.on("filechooser", () => {
          counters.choosers += 1;
        });
        page.on("dialog", (dialog) => {
          counters.dialogs += 1;
          // "Sayfadan ayrıl" uyarısı (deneme çözülürken) onaylanır: tarama sayfayı yeniden açabilsin.
          if (dialog.type() === "beforeunload") void dialog.accept().catch(() => undefined);
          else void dialog.dismiss().catch(() => undefined);
        });
        await mockApi(page);
        await seedDevice(page);
        await openPage(page, path);
        await page.addStyleTag({ content: "nextjs-portal { display: none !important; }" });

        const findings: Finding[] = [];
        const add = (target: Target | null, problem: string) =>
          findings.push({ page: path, target: target ? `${target.kind} "${target.name}"` : "-", problem });

        // Yatay taşma.
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        if (overflow > 0) add(null, `yatay taşma ${overflow} px`);

        const targets = await collectTargets(page);
        for (const target of targets) {
          if (!target.name) add(target, "erişilebilir ad yok");
          if (!target.inlineLink && (target.width < 44 || target.height < 44)) {
            const [wide, tall] = await touchOk(page, target.index);
            if (!wide || !tall) add(target, `dokunma hedefi ${target.width}×${target.height} [${target.cls}]`);
          }
          const cover = await coveredBy(page, target.index);
          if (cover) add(target, `üstüne binen öğe: ${cover}`);
          const hidden = await invisibleText(page, target.index);
          if (hidden) add(target, hidden);
        }

        if (combo.click && !NO_CLICK) {
          await installObserver(page, 900);
          const done = new Set<string>();
          let current = targets;
          for (let cursor = 0; cursor < targets.length; cursor += 1) {
            const original = targets[cursor]!;
            if (done.has(original.key)) continue;
            done.add(original.key);
            if (original.kind === "link" && original.href && !original.href.startsWith("#") && !/^javascript:/i.test(original.href)) continue;
            if (original.kind === "select") continue;
            if (!original.enabled || original.selected) continue;
            if (noClickReason(original)) continue;
            // Önceki tıklamalardan sonra öğe yerinde mi; değilse sayfa yeniden açılır.
            let target = current.find((candidate) => candidate.key === original.key);
            if (!target) {
              await openPage(page, path);
              await page.addStyleTag({ content: "nextjs-portal { display: none !important; }" });
              current = await collectTargets(page);
              await installObserver(page, 900);
              target = current.find((candidate) => candidate.key === original.key);
              if (!target || !target.enabled || target.selected) continue;
            }
            let result;
            try {
              result = await clickAndObserve(page, target, counters);
            } catch {
              // Önceki bir tıklama ekranı değiştirmiş olabilir (açılan çekmece, kilitlenen soru): sayfa yeniden
              // açılır ve öğe bir kez daha denenir; taze sayfada da tıklanamıyorsa kusurdur.
              await openPage(page, path);
              await page.addStyleTag({ content: "nextjs-portal { display: none !important; }" });
              current = await collectTargets(page);
              await installObserver(page, 900);
              const fresh = current.find((candidate) => candidate.key === original.key);
              if (!fresh || !fresh.enabled || fresh.selected) continue;
              try {
                result = await clickAndObserve(page, fresh, counters);
              } catch (error) {
                add(fresh, `tıklanamadı: ${(error as Error).message.split("\n")[0]?.slice(0, 160)}`);
                continue;
              }
            }
            if (!result.effect) add(target, "ölü düğme (tıklanınca hiçbir şey olmadı)");
            if (result.navigated || result.dialogOpened || page.url() !== new URL(path, page.url()).href) {
              await openPage(page, path);
              await page.addStyleTag({ content: "nextjs-portal { display: none !important; }" });
              current = await collectTargets(page);
              await installObserver(page, 900);
            } else {
              current = await collectTargets(page);
            }
          }
        }

        for (const error of errors) findings.push({ page: path, target: "-", problem: `konsol: ${error}` });
        const report = findings.map((finding) => `${finding.page} · ${finding.target} · ${finding.problem}`);
        expect(report, `${combo.label}\n${report.join("\n")}`).toEqual([]);
      });
    }
  });
}
