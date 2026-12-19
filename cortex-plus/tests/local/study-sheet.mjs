import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

// Same source bytes in the chooser and in the lesson drawer. No provider or real session.
export async function studySheet({ browser, base, api, nodeApi, time, setTime, ...args }, fresh) {
  const pdf = await readFile("tests/fixtures/study-sheet-tr.pdf");
  for (const width of [360, 390]) {
    await setTime(time);
    const row = fresh(args, 1800 + width);
    const ctx = await browser.newContext({ viewport: { width, height: 800 }, isMobile: true,
      hasTouch: true, reducedMotion: "reduce", serviceWorkers: "block" });
    const unexpected = [];
    await ctx.addCookies([row.cookie]);
    await ctx.route("**/*", route => {
      const req = route.request(), u = new URL(req.url());
      if (![api, base].includes(u.origin)) return route.abort();
      if (u.pathname === "/api/consent/status") return route.fulfill({ json: { ok:true, missing:[], ageNeeded:false, safetyAsk:false } });
      if (req.method() === "POST" && /^\/api\/(payments|promo|ai|tutor|webhooks|auth|learning|documents)\//.test(u.pathname) &&
          !["/api/learning/lesson-timing", "/api/learning/general-lesson"].includes(u.pathname) &&
          !(u.pathname === nodeApi && ["resume", "grade-check"].includes(req.postDataJSON()?.action))) {
        unexpected.push(u.pathname);
        return route.abort();
      }
      return route.continue();
    });
    const page = await ctx.newPage();
    page.setDefaultTimeout(30000);
    const btn = name => page.getByRole("button", { name, exact:true }).first();
    const tap = name => btn(name).tap();
    const see = text => page.getByText(text, { exact:false }).first().waitFor();
    const player = page.locator(".lp-step");
    const field = player.locator("textarea");
    const answers = player.locator('[aria-label="Yanıtların"]');
    try {
      await page.goto(base + "/ogretmen");
      await tap("Reddet");
      await tap("Yeni");
      await page.locator('[data-plus-item="sinavsiz"]').tap();
      await page.locator("#lesson-pdf:enabled").waitFor({ state:"attached" });
      const [picker] = await Promise.all([page.waitForEvent("filechooser"), page.locator('label[for="lesson-pdf"]').tap()]);
      await picker.setFiles({ name:"not.pdf", mimeType:"application/pdf", buffer:pdf });
      await page.locator('.apw-step input[type="number"]').fill("1");
      await page.locator(".apw-step select").selectOption("new");
      await tap("Uygulamak");
      const start = Date.now();
      await tap("PDF ile öğren");
      const enter = page.getByRole("link", { name:"Derse başla", exact:true });
      await enter.waitFor();
      const ready = Date.now() - start;
      await enter.tap();
      await see("Bir cümlenin sonundaki işaret");
      assert.equal(row.prep.exam_date, null);
      assert.equal(row.prep.target_score, null);
      assert.equal(await field.count(), 0);
      const source = new URL(await player.locator('a[target="_blank"]').getAttribute("href"), base);
      assert.equal(source.origin, base);
      assert.equal(source.pathname, "/api/learning/general-lesson");
      assert.equal(source.hash, "#page=1");
      assert.deepEqual(await (await ctx.request.get(source.href, { maxRedirects:0 })).body(), pdf);
      await tap("Örneği gör");
      await see("Gece oldu");
      assert.equal(await field.count(), 0);
      await page.reload();
      await see("Gece oldu");
      await page.getByRole("link", { name:"Dersi kapat" }).tap();
      await enter.tap();
      await see("Gece oldu");
      assert.equal(page.url(), base + row.lessonPath);
      await tap("Devam et");
      await see("Bugün gelir misin");
      await field.fill("Bu soruyu atlayalım");
      await tap("Yanıtı kontrol et");
      await see("Bunu puanlamadım");
      assert.equal(await field.inputValue(), "Bu soruyu atlayalım");
      assert.doesNotMatch(await player.innerText(), /yanlış|soru işareti|ünlem|virgül/iu);
      if (width === 360) {
        await tap("Uygulamayı geç");
        await see("Bu adım ölçülmedi");
      } else {
        await tap("Anlamadım, farklı anlat");
        await see("Sonuna nokta gelir");
        assert.doesNotMatch(await player.innerText(), /soru işareti|ünlem|virgül/iu);
        await tap("Yeni örneği dene");
        await see("Eyvah");
        await field.fill("Ünlem");
        await tap("Yanıtı kontrol et");
        await see("Ders tamamlandı");
        assert.match(await answers.innerText(), /Destek sonrası · Doğru/);
      }
      assert.match(await answers.innerText(), /İlk bağımsız yanıt · Ölçülmedi/);
      assert.doesNotMatch(await answers.innerText(), /· Yanlış/);
      await setTime(time + 86400000 - 1);
      await page.reload();
      await answers.waitFor();
      assert.doesNotMatch(await player.innerText(), /Marketten/);
      await setTime(time + 86400000);
      await page.goto(base + "/ogretmen");
      await page.getByRole("link", { name:/Bugünün uygulaması/ }).first().tap();
      await see("Marketten");
      assert.doesNotMatch(await player.innerText(), /virgül/iu);
      await field.fill("Virgül");
      await tap("Yanıtı kontrol et");
      await see("Konu özeti");
      assert.match(await answers.innerText(), /24 saat sonra · Doğru/);
      assert.equal(row.uploads.size, 1);
      assert.deepEqual(unexpected, []);
      assert.deepEqual(row.writes, []);
      assert.deepEqual(row.billingWrites, []);
      console.log("PASS study sheet", width, pdf.length, "bytes, ready", ready, "ms, source, reload, reentry, unscored",
        width === 360 ? "skip" : "help + retry", "T−1 ms, 24h daily link");
    } catch (error) {
      console.error("study sheet", width, new URL(page.url()).pathname, (await page.locator("body").innerText()).slice(-650));
      throw error;
    } finally {
      await ctx.close();
    }
  }
}
