// Ordinary teacher PDF path with the local practice backend disabled. Browser,
// file picker, Next, PDF bytes and page count are real. Identity, signed store,
// quota and processing are synthetic. No chat request or paid call is allowed.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";

export async function studentPdf(args, fresh) {
  const { base, api, browser, restart } = args;
  const bytes = await readFile("tests/fixtures/sinav-seti/AYT-Biyoloji-Insan-Fizyolojisi.pdf");
  const task = getDocument({ data: new Uint8Array(bytes), useSystemFonts: true, isEvalSupported: false });
  let pageCount;
  try {
    pageCount = (await task.promise).numPages;
  } finally {
    await task.destroy();
  }
  assert.equal(pageCount, 65);
  const fileName = "Fizyoloji.pdf", mimeType = "application/pdf";
  for (const width of [360, 390, 430]) {
    const row = fresh(args, 1700 + width), userId = row.user.id, documentId = randomUUID();
    const path = userId + "/" + documentId + "/lesson.pdf";
    const context = await browser.newContext({
      viewport: { width, height: 800 }, hasTouch: true, isMobile: true, serviceWorkers: "block", reducedMotion: "reduce",
      ...(width === 360 ? {} : { userAgent: "Mozilla/5.0 (Linux; Android 14) Chrome/129 Mobile CortexPlusApp/1 (android)" }),
    });
    const calls = [], errors = [];
    // Next caches a flag row for 30 seconds. Each synthetic configuration
    // gets a fresh process, with the local practice pilot still disabled.
    row.chat = width === 390;
    await restart(false);
    row.pdfRequest = async (target, form) => {
      assert.equal(target, "/storage/v1/object/upload/sign/documents/" + path);
      const file = [...form.values()].find(value => typeof value !== "string");
      assert.ok(file && bytes.equals(Buffer.from(await file.arrayBuffer())), "PDF bytes changed");
      calls.push("storage");
      return { Key: path };
    };
    await context.addCookies([row.cookie]);
    await context.route("**/*", async route => {
      const req = route.request(), url = new URL(req.url()), p = url.pathname;
      if (![base, api].includes(url.origin)) return route.abort();
      const reply = json => route.fulfill({ json });
      if (p === "/api/consent/status") return reply({ ok: true, missing: [], ageNeeded: false, safetyAsk: false });
      if (p === "/api/consent/cookies") return reply({ ok: true });
      if (req.method() !== "POST") return route.continue();
      try {
        if (p.startsWith("/api/documents/")) {
          const op = p.slice("/api/documents/".length);
          calls.push(op);
          const body = req.postDataJSON();
          if (op === "upload/prepare") {
            assert.deepEqual(body, { fileName, sizeBytes: bytes.length, mimeType });
            return reply({ documentId, path, token: "local-only", mimeType });
          }
          assert.deepEqual(body, { documentId });
          if (op === "upload/complete") {
            assert.deepEqual(calls, ["upload/prepare", "storage", "upload/complete"]);
            return reply({ documentId });
          }
          if (op === "preflight") return reply({ documentId, pageCount, completedPdf: false, scanPricing: true, fits: true });
          if (op === "process") {
            row.tables.documents = [{ id: documentId, user_id: userId, deleted_at: null, file_name: fileName,
              status: "completed", storage_path: path, mime_type: mimeType }];
            return reply({ documentId, status: "completed", phase: "done" });
          }
        }
        if (/^\/api\/(ai|tutor|learning|payments|documents)\//.test(p)) throw Error(p);
        return route.continue();
      } catch (error) {
        errors.push(error.message);
        return route.abort();
      }
    });
    const page = await context.newPage();
    page.setDefaultTimeout(20000);
    const shot = async name => {
      await page.evaluate(() => document.fonts.ready);
      await page.screenshot({ path: join(process.env.CP_CAPTURE, name + "-" + width + ".png"), animations: "disabled" });
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
    };
    const button = name => page.getByRole("button", { name, exact: true }).first();
    const tap = async name => {
      const target = button(name);
      await target.scrollIntoViewIfNeeded();
      const box = await target.evaluate(el => {
        const b = el.getBoundingClientRect();
        return [b.height, ...[b.top+2, b.top+b.height/2, b.bottom-2].map(y => el.contains(document.elementFromPoint(b.x+b.width/2, y)))];
      });
      assert.ok(box[0] >= 44 && box.slice(1).every(Boolean), name + " " + JSON.stringify(box));
      await target.tap();
    };
    const pick = async trigger => {
      const [file] = await Promise.all([page.waitForEvent("filechooser"), trigger.tap()]);
      await file.setFiles({ name: fileName, mimeType, buffer: bytes });
    };
    try {
      await page.goto(api + "/ogretmen");
      if (width === 360) {
        await button("Reddet").tap();
        await page.locator(".cp-first-step .cp-first-step-card-link:visible").first().tap();
      } else {
        await button("Sınav seçmeden devam et").tap();
        await page.locator("[data-native-onboarding]").waitFor({ state: "hidden" });
        await pick(button("Not seç"));
      }
      await page.getByRole("link", { name: "Sınavsız öğren", exact: true }).tap();
      await page.locator("#study-pdf:enabled").waitFor({ state: "attached" });
      assert.equal(await page.locator("#lesson-pdf,input[type=date],input[type=range]").count(), 0);
      if (width === 360) await pick(page.locator('label[for="study-pdf"]'));
      await page.getByText(fileName, { exact: true }).waitFor();
      await shot("secili");
      await tap("PDF’yi kontrol et");
      await button("Onayla ve öğretmenle aç").waitFor();
      const cost = await page.locator(".apw-step").innerText();
      assert.match(cost, /65 sayfa .*en fazla \d+ Kredi/);
      assert.deepEqual(calls, ["upload/prepare", "storage", "upload/complete", "preflight"]);
      await shot("fiyat");
      await tap("Onayla ve öğretmenle aç");
      await page.waitForURL(api + "/ogretmen?mod=sinavsiz&belge=" + documentId);
      const input = page.locator("textarea:visible").last();
      await page.waitForFunction(() => [...document.querySelectorAll("textarea")].some(el => el.value.includes("Bu PDF")));
      assert.equal(await page.locator(".cxm-home-stage, .cx-home-stage").count(), 0);
      if (row.chat) await page.getByRole("button", { name: /Bağlam: Fizyoloji.pdf/ }).waitFor();
      assert.ok(await input.isEditable());
      assert.match(await input.inputValue(), /Bu PDF.*İlk konuyu anlat, bir örnek göster.*bekle/);
      assert.deepEqual(calls, ["upload/prepare", "storage", "upload/complete", "preflight", "process"]);
      assert.deepEqual(errors, []);
      assert.deepEqual(row.billingWrites, []);
      await shot("taslak");
      console.log("PASS closed-pilot PDF", width, bytes.length, calls.join(","), "one approval, zero chat requests");
    } catch (error) {
      console.log("FAIL", width, calls, errors, new URL(page.url()).pathname);
      await shot("stop");
      throw error;
    } finally {
      await context.close();
    }
  }
}
