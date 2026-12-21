import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";

// Telefona paketlenen dosyalar ve gerçek WebCrypto. Yalnız cihaz köprüsü yerine
// bellek kullanılır. Her isteği yakalar, uygulama sunucusuna bağlanmaz.
const phrase = "sadece bu senaryo için";
async function localPages(page: Page) {
  await page.route("**/*", (route) => {
    const path = new URL(route.request().url()).pathname;
    if (!["/offline.html", "/offline-study.css", "/offline-study.js"].includes(path)) return route.abort();
    const contentType = path.endsWith(".html") ? "text/html" : path.endsWith(".css") ? "text/css" : "application/javascript";
    return route.fulfill({ contentType: contentType + "; charset=utf-8", body: readFileSync("mobile/www" + path) });
  });
  await page.addInitScript(() => {
    if (location.search !== "?bridge") return;
    Object.assign(window, { Capacitor: {
      async nativePromise(plugin: string, operation: string, options: {key: string; value?: string}) {
        if (plugin !== "Preferences" || !/^cp\.study\.offline\.v1\.(owner|[a-f0-9]{64})$/.test(options.key)) throw Error("Beklenmeyen çağrı");
        if (operation === "set") sessionStorage.setItem(options.key, options.value!);
        if (operation === "remove") sessionStorage.removeItem(options.key);
        return { value: sessionStorage.getItem(options.key) };
      },
    } });
  });
  await page.goto("https://localhost/offline.html?bridge");
}

test("Çevrimdışı kayıtlar · parolayla kaydet, bağlantısız aç, kartı çevir, arka planda kilitle ve sil", async ({ page, context }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await localPages(page);
  await context.setOffline(true);
  await page.evaluate(async (src) => {
    const { openOfflineStudy, bindOfflineOwner } = await import(src);
    await bindOfflineOwner("student-a");
    openOfflineStudy({ entry: { kind: "cards", title: "Tekrar", cards: [
      { front: "Ön yüz", back: "Arka yüz" }, { front: "Son soru", back: "Son yanıt" },
    ] } });
  }, "./offline-study.js");
  await page.getByLabel("Yeni çevrimdışı parola").fill(phrase);
  await page.getByLabel("Parolayı tekrarla").fill(phrase);
  await page.getByRole("button", { name: "Telefona kaydet" }).click();
  await expect(page.getByText("Telefona kaydedildi.")).toBeVisible();
  await page.getByRole("button", { name: "Kapat" }).click();
  // A'nın oturumu form dışından kapanırsa B'ye sıfırlama düğmesi ya da A'nın kaydı gelmez.
  await page.evaluate(async (src) => {
    const { bindOfflineOwner, openOfflineStudy } = await import(src);
    await bindOfflineOwner(null);
    await bindOfflineOwner("student-b");
    openOfflineStudy({ entry: { kind: "summary", title: "Yeni çalışma", lines: ["Yeni"] } });
  }, "./offline-study.js");
  await expect(page.getByLabel("Yeni çevrimdışı parola")).toBeVisible();
  await expect(page.getByText("Parolamı unuttum")).toHaveCount(0);
  await page.evaluate(async (src) => {
    const { clearOfflineStudy, bindOfflineOwner, openOfflineStudy } = await import(src);
    await clearOfflineStudy();
    await bindOfflineOwner("student-a");
    openOfflineStudy();
  }, "./offline-study.js");
  await page.getByPlaceholder("Çevrimdışı parola", { exact: true }).fill(phrase);
  await page.getByRole("button", { name: "Kayıtlarımı aç" }).click();
  await page.getByText("2 kart · Tekrar").click();
  await page.getByText("Ön yüz").click();
  await expect(page.getByText("Arka yüz")).toBeVisible();
  await page.getByRole("button", { name: "Sonraki" }).click();
  await expect(page.getByText("Son soru")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.evaluate(() => window.dispatchEvent(new Event("pagehide")));
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.evaluate(async (src) => { (await import(src)).openOfflineStudy(); }, "./offline-study.js");
  await expect(page.getByText("2 kart · Tekrar")).toHaveCount(0);
  await page.getByPlaceholder("Çevrimdışı parola", { exact: true }).fill(phrase);
  await page.getByRole("button", { name: "Kayıtlarımı aç" }).click();
  await page.getByRole("button", { name: "Sil · Tekrar" }).click();
  await page.getByRole("button", { name: "Evet, sil" }).click();
  await expect(page.getByText("Telefondaki kopya silindi.")).toBeVisible();
  expect(await page.evaluate(() => Object.keys(sessionStorage))).toEqual(["cp.study.offline.v1.owner"]);
});

test("Android köprüsüz açılış · yalnız şifreli özet gelir ve içerik metin olarak gösterilir", async ({ page, context }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await localPages(page);
  await page.goto("https://localhost/offline.html");
  await context.setOffline(true);
  await page.evaluate(async ({ src, pass }) => {
    const { encryptStudy } = await import(src);
    const data = await encryptStudy([{ kind: "summary", title: "Tekrar", lines: ["<em>Bir</em>", "İki"] }], pass);
    window.dispatchEvent(new MessageEvent("message", { data }));
  }, { src: "./offline-study.js", pass: phrase });
  await page.getByRole("button", { name: "Çevrimdışı çalış" }).click();
  await page.getByPlaceholder("Çevrimdışı parola", { exact: true }).fill(phrase);
  await page.getByRole("button", { name: "Kayıtlarımı aç" }).click();
  await page.getByText("Özet · Tekrar").click();
  await expect(page.getByText("<em>Bir</em>")).toBeVisible();
  await expect(page.locator("dialog em")).toHaveCount(0);
  await context.setOffline(false);
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await expect(page.getByText("<em>Bir</em>")).toBeVisible();
  expect(await page.evaluate(() => sessionStorage.getItem("cp.offline.retryAt"))).toBeNull();
});

test("Bağlantı dönünce uygulamayı bir kez aç, bağlantı hatasında döngüye girme", async ({ page }) => {
  await localPages(page);
  let requests = 0;
  await page.route("https://cortexplus.app/ogretmen", async route => {
    requests++;
    await route.fulfill({ contentType: "text/html", body: "<main>Derslerim</main>" });
  });
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await expect(page.getByText("Derslerim")).toBeVisible();
  await page.goto("https://localhost/offline.html?bridge");
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await expect(page.getByRole("button", { name: "Tekrar dene" })).toBeVisible();
  expect(requests).toBe(1);
  await page.getByRole("button", { name: "Tekrar dene" }).click();
  await expect(page.getByText("Derslerim")).toBeVisible();
  expect(requests).toBe(2);
});
