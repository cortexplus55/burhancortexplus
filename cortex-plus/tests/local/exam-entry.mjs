// The no-exam picker must not capture the original subject, curriculum,
// dated exam or draft links. Real Next pages; synthetic profile and intake.
import assert from "node:assert/strict";
import { join } from "node:path";

export async function checkExamEntries(args, fresh) {
  const { base, api, browser } = args;
  const create = "/deneme-sinavlari/olustur";
  const home = base + "/ogretmen";
  for (const [index, kind] of ["chip", "catalog", "draft"].entries()) {
    const row = fresh(args, 2400 + index);
    row.profile.grade_level = "11. sınıf";
    if (kind === "chip") {
      row.tables.learning_goals = [{ user_id: row.user.id, goal_text: "YKS hazırlık", target_date: null }];
    }
    const width = index ? 390 : 360;
    const browserContext = await browser.newContext({
      viewport: { width, height: 800 }, isMobile: true, hasTouch: true,
      serviceWorkers: "block", reducedMotion: "reduce",
    });
    const prompts = [], blocked = [];
    await browserContext.addCookies([row.cookie]);
    await browserContext.route("**/*", route => {
      const req = route.request(), url = new URL(req.url()), p = url.pathname;
      if (![base, api].includes(url.origin)) return route.abort();
      const answer = json => route.fulfill({ json });
      if (p === "/api/consent/status") return answer({ ok: true, missing: [], ageNeeded: false, safetyAsk: false });
      if (p === "/api/learning/exam-prep/draft") return answer({ draft: null });
      if (p === "/api/learning/exam-prep/intake" && req.method() === "POST") {
        prompts.push(req.postDataJSON().messages.at(-1).content);
        return answer({ reply: "Ders seçimini aldım.", needDate: true });
      }
      if (req.method() === "POST" && /^\/api\/(learning|ai|tutor|payments|documents)\//.test(p)) {
        blocked.push(p);
        return route.abort();
      }
      return route.continue();
    });
    const page = await browserContext.newPage();
    page.setDefaultTimeout(16500);
    const capture = async tag => {
      await page.evaluate(() => document.fonts.ready);
      await page.screenshot({ path: join(process.env.CP_CAPTURE, tag + "-" + width + ".png"), animations: "disabled" });
    };
    const see = text => page.getByText(text, { exact: true }).first().waitFor();
    const local = () => page.evaluate(() => Object.entries(localStorage).find(([key]) =>
      key.startsWith("cortex:exam-wizard-draft:"))?.[1]);
    const noChooser = async () => assert.equal(await page.getByText("Nasıl çalışmak istersin?", { exact: true }).count(), 0);
    try {
      await page.goto(home);
      await page.getByRole("button", { name: "Reddet", exact: true }).tap();
      const start = page.locator(".cp-first-step:visible").first();
      await start.waitFor();
      if (kind !== "draft") {
        if (kind === "catalog") {
          const link = start.getByRole("link", { name: /Müfredattan başla/ });
          assert.equal(await link.getAttribute("href"), "/deneme-sinavlari/mufredat");
          await link.tap();
          await page.getByRole("heading", { name: "Müfredat" }).waitFor();
          await capture("mufredat");
        }
        const link = kind === "chip" ? start.getByRole("link", { name: "Fizik", exact: true })
          : page.locator('.cp-catalog a[href*="?ders="]').first();
        await link.waitFor();
        const target = new URL(await link.getAttribute("href"), base);
        assert.equal(target.pathname, create);
        assert.equal(target.searchParams.has("mod"), false);
        assert.ok(target.searchParams.get("ders") && target.searchParams.get("istem"));
        if (kind === "chip") assert.equal(target.searchParams.get("ders"), "TYT Fizik");
        await link.tap();
        await page.waitForURL(target.href);
        await see("Ders seçimini aldım.");
        assert.deepEqual(prompts, [target.searchParams.get("istem")]);
        await noChooser();
        await capture(kind);
        console.log("PASS", kind, target.searchParams.get("ders"), "original subject and intake, one synthetic response");
      } else {
        await start.locator(".cp-first-step-card-link").tap();
        await page.getByRole("link", { name: "Sınava hazırlan", exact: true }).tap();
        await page.waitForURL(base + create + "?mod=sinav");
        await see("Hangi sınava, hangi derse?");
        await page.locator("button.apw-subject-tile").first().tap();
        await see("Sınav tarihi");
        assert.match(await page.locator(".apw-date-chip--on").innerText(), /1 ay sonra/);
        await capture("tarihli");
        await page.locator("button.apw-cta").first().tap();
        await see("Hedefin ne?");
        const target = page.getByLabel("Hedef ustalık yüzdesi");
        assert.equal(await target.inputValue(), "75");
        await target.press("ArrowRight");
        const value = await target.inputValue();
        assert.ok(Number(value) > 75);
        await page.waitForFunction(n => Object.entries(localStorage).some(([key, raw]) => {
          if (!key.startsWith("cortex:exam-wizard-draft:")) return false;
          const draft = JSON.parse(raw);
          return draft.step === "target" && draft.target === n;
        }), Number(value));
        const prev = JSON.parse(await local());
        await page.goto(base + "/deneme-sinavlari");
        const back = page.getByRole("link", { name: /Oluşturmayı tamamla/ }).first();
        await back.waitFor();
        assert.equal(await back.getAttribute("href"), create);
        await capture("taslak-listesi");
        await back.tap();
        await page.waitForURL(base + create);
        await see("Hedefin ne?");
        await noChooser();
        assert.equal(await target.inputValue(), value);
        const current = JSON.parse(await local());
        for (const key of ["examDate", "subject", "step", "target"]) assert.equal(current[key], prev[key]);
        assert.ok(prev.examDate && prev.subject);
        await capture("taslak-donus");
        assert.deepEqual(prompts, []);
        console.log("PASS dated wizard, one month, target 75 changed to", value, "and draft restored on original bare URL");
      }
      assert.deepEqual(blocked, []);
      assert.deepEqual(row.billingWrites, []);
    } catch (error) {
      console.log("FAIL", kind, new URL(page.url()).pathname, (await page.locator("body").innerText()).slice(0, 490));
      await capture(kind + "-stop");
      throw error;
    } finally {
      await browserContext.close();
    }
  }
}
