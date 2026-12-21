import fs from "node:fs";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { buildMobileConfig } from "../../src/lib/platform/mobile-config";
import { HER_TUS_PAGES } from "./her-tus-pages";

/*
  Mobil ekran görüntüsü seti (12 Aralık 2026, denetim planı P0). Uygulamanın bütün örnek ekranlarını (`HER_TUS_PAGES`:
  `/e2e/*` fikstürleri ve `/e2e/mobil/*` galerisi) uygulama kimliğiyle telefonda göründüğü gibi çeker:
  iPhone 390×844 ve 320×568 (`CortexPlusApp/1 (ios)`), Android 360×800 (`CortexPlusApp/1 (android)`). Ana ekran ayrıca
  dört plan ve boş durumla çekilir. /kayit için gerçek ilk açılış, kısa ayarla iki hedefte de kayıt formuna kadar
  yürünür. Rapordaki # ekleri aynı sayfanın adımlarını belirtir. Kayıt gönderilmez.

  Bilgi amaçlı ölçümler: taşma, 11 px altı yazı, 44 px altı dokunma hedefi ve alttaki sabit öğelerde güvenli alan eksikliği
  ölçülür, `__olcum/*.json` dosyasına yazılır; `scripts/visual-mobile.mjs` hepsini `RAPOR.md`'de toplar. Sert ölçümler
  `mobil-tema-galeri.spec.ts` ve `her-tus.spec.ts`'te. Yalnız `GALERI_YAKALAMA=1` ile koşar (`npm run visual:mobile`);
  ana e2e işinde atlanır.
*/

const ENABLED = process.env.GALERI_YAKALAMA === "1";
const OUT_DIR = process.env.GALERI_KLASOR?.trim() || path.join(__dirname, "__galeri__");
const ONLY = process.env.GALERI_EKRAN?.trim() || "";

const UA_IOS =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 CortexPlusApp/1 (ios)";
const UA_ANDROID =
  "Mozilla/5.0 (Linux; Android 15; Pixel 8; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/141.0 Mobile Safari/537.36 CortexPlusApp/1 (android)";

type Device = { key: string; ua: string; viewport: { width: number; height: number } };
const GALLERY_DEVICES: Device[] = [
  { key: "ios-390", ua: UA_IOS, viewport: { width: 390, height: 844 } },
  { key: "ios-320", ua: UA_IOS, viewport: { width: 320, height: 568 } },
  { key: "android-360", ua: UA_ANDROID, viewport: { width: 360, height: 800 } },
];

/** Ana ekranın plan ve boş durum çeşitleri (uygulama kimliğiyle). */
const PLAN_PAGES = [
  "/e2e/ana-ekran?mobil=1&hedef=genel&ogretmen=v2",
  "/e2e/ana-ekran?mobil=1&ogretmen=v2",
  "/e2e/ana-ekran?ogretmen=v2&durum=karsilama&hazirlik=1&konus=1",
  "/e2e/ana-ekran?plan=ucretsiz",
  "/e2e/ana-ekran?plan=plus",
  "/e2e/ana-ekran?plan=sigma",
  "/e2e/ana-ekran?plan=plus&hazirlik=1",
  "/e2e/mobil/ana-ekran?durum=hazirlik",
  "/e2e/mobil/ana-ekran?durum=iki",
  "/e2e/mobil/ana-ekran?durum=bos",
  "/e2e/mobil/sinavlar-liste?durum=bos",
  "/e2e/mobil/profil-mobil?durum=bos",
  "/e2e/mobil/uret-podcast?durum=bos",
];

const GALLERY_CAPTURE_PAGES: string[] = [...new Set([...HER_TUS_PAGES, ...PLAN_PAGES])];

/** Dosya adı: `/e2e/mobil/ana-ekran?durum=bos` → `mobil-ana-ekran--durum-bos`. */
function shotName(route: string): string {
  if (route.startsWith("/kayit#")) return route.slice(1).replace("#", "--");
  const [pathname, query = ""] = route.replace(/^\/e2e\//, "").split("?");
  const base = pathname.replace(/\//g, "-");
  const q = query.replace(/[=&]/g, "-").replace(/[^a-z0-9-]/gi, "");
  return q ? `${base}--${q}` : base;
}

async function seedDevice(page: Page) {
  await page.addInitScript(() => {
    try {
      localStorage.setItem("cp.native.onboarding.done", "1");
      localStorage.setItem("CapacitorStorage.cp.native.onboarding.v1", "1");
      localStorage.setItem("cp.native.first-run.v2", "1");
      localStorage.setItem("CapacitorStorage.cp.native.first-run.v2", "1");
      localStorage.setItem("cortex-gamification-v1", "1");
    } catch {
      // depo kapalı
    }
  });
}

async function mockApi(page: Page) {
  await page.route(/\/api\//, (route) => {
    if (route.request().url().includes("/api/e2e/")) return route.fallback();
    return route.fulfill({ status: 404, contentType: "application/json", body: JSON.stringify({ error: "e2e", code: "not_found" }) });
  });
}

/** Sayfa içi ölçüm; kırmaz, rapora yazılır. */
async function measure(page: Page) {
  return page.evaluate(() => {
    const visible = (node: Element) => {
      const el = node as HTMLElement;
      if (el.closest("[aria-hidden='true'], .sr-only, [hidden]")) return false;
      const style = getComputedStyle(el);
      if (style.visibility === "hidden" || style.display === "none") return false;
      const box = el.getBoundingClientRect();
      if (box.width <= 0 || box.height <= 0) return false;
      // Ekran dışına itilmiş öğe (odaklanınca görünen "İçeriğe atla" gibi) görünür sayılmaz.
      const top = box.top + window.scrollY;
      const left = box.left + window.scrollX;
      return top + box.height > 0 && left + box.width > 0 && left < document.documentElement.scrollWidth;
    };
    const overflow = Math.max(0, document.documentElement.scrollWidth - window.innerWidth);
    const small = [...document.querySelectorAll<HTMLElement>("body *")]
      .filter(visible)
      .filter((node) => [...node.childNodes].some((child) => child.nodeType === 3 && child.textContent?.trim()))
      .filter((node) => !node.closest("svg"))
      .map((node) => ({ text: (node.textContent ?? "").trim().slice(0, 40), size: parseFloat(getComputedStyle(node).fontSize) }))
      .filter((item) => item.size < 11);
    const targets = [...document.querySelectorAll<HTMLElement>("button, [role='button'], a[href], [role='tab'], input:not([type='hidden']), select, summary")]
      .filter(visible)
      // Cümlenin içindeki bağlantı hariç (WCAG 2.5.8 istisnası).
      .filter((node) => !(node.tagName === "A" && getComputedStyle(node).display === "inline"))
      .map((node) => {
        const box = node.getBoundingClientRect();
        const label = node.getAttribute("aria-label") || (node.textContent ?? "").trim();
        return { label: label.slice(0, 40), width: Math.round(box.width), height: Math.round(box.height) };
      })
      .filter((item) => item.height < 44 || item.width < 24);

    // Alttaki sabit/yapışkan öğe: kendisi ya da içindeki bir öğe `safe-area-inset-bottom` kuralı almıyorsa eksik.
    const safeSelectors: string[] = [];
    const walk = (rules: CSSRuleList) => {
      for (const rule of [...rules]) {
        if ("cssRules" in rule && (rule as CSSGroupingRule).cssRules) walk((rule as CSSGroupingRule).cssRules);
        if (rule instanceof CSSStyleRule && rule.cssText.includes("safe-area-inset-bottom")) safeSelectors.push(rule.selectorText);
      }
    };
    for (const sheet of [...document.styleSheets]) {
      try {
        walk(sheet.cssRules);
      } catch {
        // başka kökenden stil dosyası
      }
    }
    const usesSafe = (el: Element) =>
      safeSelectors.some((selector) => {
        try {
          return el.matches(selector) || !!el.querySelector(selector);
        } catch {
          return false;
        }
      }) || (el as HTMLElement).getAttribute("style")?.includes("safe-area-inset-bottom");
    const safeAreaMissing = [...document.querySelectorAll<HTMLElement>("body *")]
      .filter((el) => {
        const pos = getComputedStyle(el).position;
        if (pos !== "fixed" && pos !== "sticky") return false;
        if (!visible(el)) return false;
        const box = el.getBoundingClientRect();
        return box.bottom >= window.innerHeight - 2 && box.height < window.innerHeight * 0.9;
      })
      // Dıştaki sabit öğe yeterli; içindeki sabit çocukları ayrıca sayma.
      .filter((el, _i, all) => !all.some((other) => other !== el && other.contains(el)))
      .filter((el) => !usesSafe(el))
      .map((el) => ({ tag: el.tagName.toLowerCase(), cls: (el.className?.toString() ?? "").slice(0, 80) }));

    return { overflow, small: small.slice(0, 20), smallCount: small.length, targets: targets.slice(0, 20), targetCount: targets.length, safeAreaMissing };
  });
}

async function capture(page: Page, device: Device, route: string, status: number, errors: string[]) {
  const name = shotName(route);
  const dir = path.join(OUT_DIR, device.key);
  fs.mkdirSync(dir, { recursive: true });
  await page.screenshot({ path: path.join(dir, `${name}.png`), fullPage: false });
  await page.screenshot({ path: path.join(dir, `${name}--tam.png`), fullPage: true });
  const metrics = status && status < 400 ? await measure(page).catch(() => null) : null;
  const native = await page.evaluate(() => document.documentElement.classList.contains("cx-native")).catch(() => false);
  const report = { device: device.key, route, name, status, native, errors, metrics };
  const measureDir = path.join(OUT_DIR, "__olcum");
  fs.mkdirSync(measureDir, { recursive: true });
  fs.writeFileSync(path.join(measureDir, `${device.key}--${name}.json`), JSON.stringify(report, null, 2));
  expect(errors, route).toEqual([]);
  expect(status, route).toBe(200);
  expect(metrics, route).not.toBeNull();
}

/** İlk açılışta "görüldü" anahtarı yazılmaz. API'ler, ölçüm ve hesap işlemleri yerel tarayıcıda kalır. */
async function signupGallery(page: Page, device: Device, goal: "genel" | "sinav") {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await mockApi(page);
  const platform = device.ua === UA_ANDROID ? "android" : "ios";
  const config = buildMobileConfig(platform, null, {}, null, { firstRunShort: true });
  await page.route("**/api/mobile/config**", (route) => route.fulfill({ json: config }));
  await page.route("**/api/app/first-run-metric", (route) => route.fulfill({ status: 204 }));
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message.slice(0, 200)));
  const response = await page.goto("/kayit", { waitUntil: "load", timeout: 60_000 });
  const flow = page.locator(".cpfr");
  const next = flow.locator(".bot .cta");
  const shot = async (label: string) => {
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    await capture(page, device, `/kayit#${label}`, response?.status() ?? 0, errors);
  };

  await expect(flow).toHaveAttribute("data-step", "0", { timeout: 30_000 });
  if (goal === "genel") {
    await shot("01-karsilama");
    const preview = flow.getByRole("dialog", { name: "Örnek ders" });
    await flow.getByRole("button", { name: /Örnek ders/ }).click();
    await expect(preview).toBeVisible();
    await shot("ornek-anlatim");
    await preview.getByRole("button", { name: "Hesabı göster" }).click();
    const result = preview.locator(".fr-preview-result");
    await expect(result).toHaveText("5 × 10 = 50 N");
    await expect(result).toHaveCSS("opacity", "1");
    await shot("ornek-tahta");
    await preview.getByRole("button", { name: "Şimdi ben deneyeyim" }).click();
    await shot("ornek-kontrol");
    await preview.getByRole("button", { name: "13 N" }).click();
    await shot("ornek-ipucu");
    await preview.getByRole("button", { name: "30 N" }).click();
    await shot("ornek-sonuc");
    await page.keyboard.press("Escape");
    await expect(preview).toHaveCount(0);
  }
  await next.click();
  await flow.getByLabel("Adın").fill("Deniz");
  await expect(flow.getByRole("progressbar")).toHaveAccessibleName(/adım 2 \/ 5/);
  if (goal === "genel") await shot("02-ad");
  await next.click();
  await expect(flow).toHaveAttribute("data-step", "2");
  if (goal === "genel") await shot("03-hedef");
  const choice = flow.getByRole("button", { name: goal === "genel" ? /Bir konu öğrenmek istiyorum/ : /YKS & LGS/ });
  await choice.click();
  await expect(choice).toHaveAttribute("aria-pressed", "true");
  await shot(`${goal}-hedef`);
  await next.click();

  if (goal === "sinav") {
    await flow.getByRole("button", { name: "TYT", exact: true }).click();
    await shot("sinav-tyt");
    await next.click();
    await flow.getByRole("button", { name: "1–3 ay içinde" }).click();
    await flow.getByRole("button", { name: "Fizik", exact: true }).click();
    await shot("sinav-odak");
    await next.click();
  }

  const sheet = flow.getByRole("dialog", { name: goal === "genel" ? "Öğrenmeye başla" : "Planını kaydet" });
  await expect(sheet).toBeVisible();
  await expect(sheet.locator('[data-row="grade"]')).toHaveCount(goal === "genel" ? 0 : 1);
  for (const key of ["age", "kvkk", "terms"]) await expect(sheet.locator(`[data-row="${key}"]`)).toBeVisible();
  // Daire 18px. Metni de içeren etiketin tamamı dokunma hedefidir.
  const ageChoices = sheet.locator("label.cp-age-choice");
  expect(await ageChoices.count()).toBeGreaterThanOrEqual(2);
  for (const choice of await ageChoices.all()) {
    const target = await choice.boundingBox();
    expect(target && Math.min(target.width, target.height)).toBeGreaterThanOrEqual(44);
  }
  await shot(`${goal}-form`);
  // Sabit panelin iç kaydırmasını fullPage yakalamaz. Düğmeye kadar kaydır, başvuruyu gönderme.
  const email = sheet.getByRole("button", { name: "E-posta ile devam et" });
  const scrollable = await sheet.evaluate((node) => node.scrollHeight > node.clientHeight);
  if (scrollable) await email.scrollIntoViewIfNeeded();
  await expect(email).toBeInViewport({ ratio: 0.99 });
  if (scrollable) await shot(`${goal}-form-alt`);
}

test.describe("mobil ekran görüntüsü seti @galeri", () => {
  test.skip(!ENABLED, "GALERI_YAKALAMA=1 ile koşar (npm run visual:mobile)");

  const pages = ONLY ? GALLERY_CAPTURE_PAGES.filter((route) => route.startsWith(ONLY)) : GALLERY_CAPTURE_PAGES;
  for (const device of GALLERY_DEVICES) {
    test.describe(device.key, () => {
      test.use({ viewport: device.viewport, userAgent: device.ua, hasTouch: true, isMobile: true, colorScheme: "dark" });

      if ("/kayit".startsWith(ONLY)) {
        for (const goal of ["genel", "sinav"] as const) {
          test(`${device.key} /kayit ${goal}`, async ({ page }) => {
            test.setTimeout(90_000);
            await signupGallery(page, device, goal);
          });
        }
      }

      for (const route of pages) {
        test(`${device.key} ${route}`, async ({ page }) => {
          test.setTimeout(90_000);
          await seedDevice(page);
          await mockApi(page);
          const errors: string[] = [];
          page.on("pageerror", (error) => errors.push(error.message.slice(0, 200)));
          let status = 0;
          try {
            const response = await page.goto(route, { waitUntil: "load", timeout: 60_000 });
            status = response?.status() ?? 0;
            await page.waitForLoadState("networkidle", { timeout: 4000 }).catch(() => undefined);
            await page.waitForTimeout(800);
          } catch (error) {
            errors.push(`açılmadı: ${(error as Error).message.slice(0, 160)}`);
          }
          await capture(page, device, route, status, errors);
          if (route === "/e2e/fotosentez") {
            await expect(page.getByRole("link", { name: "Derse başla" })).toBeVisible();
          }
        });
      }
    });
  }
});
