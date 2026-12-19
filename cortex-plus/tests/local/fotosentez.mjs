import assert from "node:assert/strict";
import { chromium } from "playwright";

const base = "http://127.0.0.1:3123";
const daily = base + "/e2e/fotosentez";
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
const context = await browser.newContext({ viewport: { width: 360, height: 800 } });
const page = await context.newPage();
page.setDefaultTimeout(30000);
page.setDefaultNavigationTimeout(120000);
const pageErrors = [];
page.on("pageerror", (error) => {
  pageErrors.push(error.message);
  console.error(error.stack?.slice(0, 450) ?? error.message);
});
const button = (name) => page.getByRole("button", { name, exact: typeof name === "string" });
const click = (name) => button(name).click();
const text = (name) => page.getByText(name).first().waitFor();
const board = page.getByRole("dialog", { name: /Bilge/ });
const saved = { attemptId: "test-ornek", generationId: "test-v1", contentVersion: 1, cursorIndex: 0, answers: {} };
let failure = false;
let offlineAttempts = 0;
const questions = ["Yaprak", "Klorofil", "Yeşil"].map((term, index) => ({
  text: ["Hangi organı inceledik?", "Işığı soğuran pigment hangisi?", "Hangi renk daha çok yansır?"][index],
  options: [term, "Diğer"], correct: [term], explanation: "Fotosentez notu, sayfa 1.",
}));
await context.route("**/*", async (route) => {
  const request = route.request();
  const url = new URL(request.url());
  if (url.origin !== base) return route.abort();
  if (url.pathname.startsWith("/api/")) {
    if (url.pathname !== "/api/e2e/fotosentez") return route.abort();
    if (request.method() === "POST") {
      const body = request.postDataJSON();
      if (body.action === "resume") return route.fulfill({ json: {
        ...saved, ok: true, resumed: true, payload: { type: "quiz", questions },
      } });
      if (body.action === "save") {
        assert.equal(body.attemptId, saved.attemptId);
        if (failure && offlineAttempts++ === 0) return route.abort("internetdisconnected");
        if (failure) return route.fulfill({ status: 400, json: { code: "save_failed" } });
        assert.equal(body.contentVersion, saved.contentVersion);
        Object.assign(saved, { answers: body.answers, cursorIndex: body.cursorIndex, contentVersion: saved.contentVersion + 1 });
        return route.fulfill({ json: { ok: true, contentVersion: saved.contentVersion } });
      }
    }
  }
  await route.continue();
});

try {
  await page.clock.setFixedTime(new Date("2026-12-18T08:00:00Z"));
  for (const width of process.env.QUIZ_ONLY ? [] : [360, 390]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto(daily);
    const clip = page.waitForResponse((response) => response.url().includes("?clip=0") && response.status() === 200);
    await page.getByRole("link", { name: /Derse başla/ }).focus();
    await page.keyboard.press("Enter");
    await board.waitFor();
    await page.locator("[data-board-caption]").waitFor();
    await clip;
    console.log(width, "audio loaded");
    await click("Duraklat");
    await click("Oynat");
    await click("Diğer seçenekler");
    await page.locator("[data-board-replay]").click();
    await page.locator("[data-board-transcript]").click();
    await page.locator(".cx-board-transcript").waitFor();
    await page.locator("[data-board-transcript]").click();
    await page.keyboard.press("Escape");
    await board.waitFor({ state: "hidden" });
    await page.waitForURL(lessonURL => !lessonURL.hash);
    await text(/Beyaz ışık birçok/);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    await page.goForward();
    await board.waitFor();
    await page.goBack();
    await board.waitFor({ state: "hidden" });
    await click(/Devam et/);
    await text(/Sensöre daha çok/);
    await click(/Tahtada gör/);
    await click("Kapat");
    await text(/Sensöre daha çok/);
    await page.reload();
    await text(/Sensöre daha çok/);
    console.log(width, "board, keyboard, back, example reload");
    await click(/Şimdi sen açıkla/);
    const why = page.locator("#why");
    await why.fill(width === 360 ? "Yaprak kırmızı ışığı yansıtır." : "Kırmızı ışık soğurulur, göze az ışık gelir.");
    await page.reload();
    assert.match(await why.inputValue(), /ırmızı/);
    await click(/Yanıtı kontrol et/);
    if (width === 360) {
      await click(/Bu ayrımı/);
      await board.waitFor();
      await click("Kapat");
      await click(/Yeni durumda/);
      await why.fill("Mavi ışık soğurulur ve az ışık geri döner.");
      await click(/Yanıtı kontrol et/);
      await text(/Tekrar sonrası doğru/);
    } else await text(/İlk uygulaman doğru/);
    await text(/Kalıcılığı henüz/);
    await page.clock.setFixedTime(new Date("2026-12-19T09:00:00Z"));
    await page.goto(daily);
    await page.getByRole("link", { name: /Yeni örneği aç/ }).click();
    await text(/sensörün önüne/);
    await why.fill("Yeşil filtre daha güçlü sinyal verir, yeşil daha çok yansır.");
    await click(/Yanıtı kontrol et/);
    await text(/Yeni durumda da doğru/);
    console.log(width, "practice and delayed transfer");
    await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
    await page.clock.setFixedTime(new Date("2026-12-18T08:00:00Z"));
  }
  await page.goto(daily + "/dugum/test", { waitUntil: "domcontentloaded" });
  for (const answer of [/Yaprak/, /Klorofil/]) {
    await click(answer);
    await click(/Kontrol et/);
    await click(/Devam et|Sonraki soru/);
  }
  await text(/Hangi renk/);
  await page.waitForFunction(() => localStorage.getItem("cp:attempt:test-ornek") === null);
  assert.equal(saved.cursorIndex, 2);
  failure = true;
  await click(/Yeşil/);
  await page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", { configurable: true, value: "hidden" });
    document.dispatchEvent(new Event("visibilitychange"));
    Reflect.deleteProperty(document, "visibilityState");
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await text(/kaydedilemedi/);
  assert.ok(offlineAttempts >= 2);
  await page.reload({ waitUntil: "domcontentloaded" });
  await text(/Hangi renk/);
  await text(/kaydedilemedi/);
  failure = false;
  await click(/Kaydı yeniden dene/);
  await page.getByText(/kaydedilemedi/).waitFor({ state: "hidden" });
  assert.equal(saved.cursorIndex, 2);
  assert.equal(saved.answers[2], "Yeşil");
  await page.getByRole("link", { name: "Çerez Politikası", exact: true }).click();
  await page.waitForURL(base + "/cerez-politikasi");
  await page.goBack();
  await text(/Hangi renk/);
  assert.deepEqual(pageErrors, []);
  console.log("Q3 persisted across a network interruption, save failure, reload, retry and back");
} catch (error) {
  console.log(page.url(), (await page.locator("body").innerText()).slice(-850));
  throw error;
} finally {
  await browser.close();
}
