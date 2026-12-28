import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { checkLessonDesign } from "./lesson-design.mjs";
import { runGeneral } from "./general-route.mjs";

const apiPath = "/api/learning/general-lesson";
const source = p => apiPath + "?documentId=" + p.documentId;
const entry = "/deneme-sinavlari/olustur";
const firstUpload = entry + "?mod=secim";
const uploadDir = (root, state) => join(root, "uploads", state.user.id);
const tables = ["exam_preps", "exam_prep_nodes", "exam_prep_topics", "exam_prep_node_attempts", "document_topic_nodes", "documents"];

// The HTTP double only projects records that Next has published. No seeded prep or substituted PDF.
export function attachUploads(dir, state, fixture) {
  const folder = uploadDir(dir, state);
  if (!existsSync(folder)) return;
  for (const name of readdirSync(folder)) {
    if (name.startsWith(".") || state.uploads.has(name)) continue;
    const { prep, definition: p, lesson } = JSON.parse(readFileSync(join(folder, name, "lesson.json"), "utf8"));
    assert.equal(p.userId, state.user.id);
    assert.equal(p.upload.requestId, name);
    assert.equal(prep.exam_date, null);
    assert.equal(prep.target_score, null);
    const row = fixture({ label: lesson.title }, state.index, true, p);
    Object.assign(row.prep, prep);
    row.attempt.payload.lesson = lesson;
    row.tables.documents[0].title = p.file;
    for (const table of tables) {
      if (p.upload.attachment && table === "documents") continue;
      state.tables[table].push(...row.tables[table]);
    }
    Object.assign(state, { prep: row.prep, node: row.node, attempt: row.attempt, path: row.path, lessonPath: row.lessonPath });
    state.uploads.set(name, p);
  }
}

function fresh(args, index) {
  const row = args.fixture({}, index);
  for (const t of tables) row.tables[t] = [];
  for (const k of ["prep", "node", "attempt", "path", "lessonPath"]) delete row[k];
  return args.activate(Object.assign(row, { index, uploads: new Map() }));
}

async function mobile(args, width) {
  const { browser, base, api, dir, pdf, other, nodeApi } = args;
  const row = fresh(args, width);
  const context = await browser.newContext({ viewport: { width, height: 800 }, isMobile: true,
    // #941 starts in dark mode. Use the same system preference for the paired run.
    ...(process.argv.includes("--lesson-design") ? { colorScheme: "dark" } : {}),
    userAgent: "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/158.0.0.0 Mobile Safari/537.36" +
      (width !== 360 ? " CortexPlusApp/1 (android)" : ""),
    hasTouch: true, serviceWorkers: "block", reducedMotion: "reduce" });
  const errors = [];
  const submits = [];
  await context.addCookies([row.cookie]);
  await context.route("**/*", route => {
    const request = route.request();
    const url = new URL(request.url());
    if (![base, api].includes(url.origin)) return route.abort();
    if (url.pathname === "/api/consent/status") {
      return route.fulfill({ json: { ok: true, missing: [], ageNeeded: false, safetyAsk: false } });
    }
    if (request.method() === "POST" && url.pathname === apiPath) submits.push(request);
    if (request.method() === "POST" && (url.pathname === "/api/app/onboarding" ||
        url.pathname === "/api/learning/exam-prep/create" ||
        url.pathname === "/api/learning/board" || (url.pathname === nodeApi &&
        !["resume", "grade-check"].includes(request.postDataJSON()?.action)))) {
      errors.push(url.pathname);
      return route.abort();
    }
    return route.continue();
  });
  const page = await context.newPage();
  page.setDefaultTimeout(10000);
  page.on("pageerror", e => errors.push(e.message));
  const link = name => page.getByRole("link", { name, exact: true });
  const button = name => page.getByRole("button", { name, exact: true });
  const see = text => page.getByText(text, { exact: true }).first().waitFor();
  const fit = async (label, control) => {
    assert.deepEqual(await page.evaluate(() => [innerWidth, document.documentElement.scrollWidth]), [width, width], label);
    if (control) {
      const box = await control.boundingBox();
      assert.ok(box && box.height >= 44 && box.x >= 0 && box.x + box.width <= width, JSON.stringify(box));
    }
    if (process.env.CP_CAPTURE) {
      await page.evaluate(() => document.fonts.ready.then(() => undefined));
      await page.screenshot({ path: join(process.env.CP_CAPTURE, label + "-" + width + ".png"), animations: "disabled" });
    }
    if (process.argv.includes("--lesson-design") && ["defter", "tahta", "yazili-tahta", "ogretmen", "donus", "kavrama"].includes(label)) {
      await checkLessonDesign(page, label, width);
    }
  };
  try {
    await page.goto(base + "/ogretmen");
    if (width === 360) {
      // Web tarayıcısında ilk açılışta çerez seçimini kullanıcı gibi tamamla.
      await button("Reddet").tap();
    }
    const fileName = "Öğrenme " + width + ".pdf";
    if (width === 360) {
      const toUpload = page.locator('.cp-first-step a[href="' + firstUpload + '"]:visible').first();
      await toUpload.waitFor();
      assert.match(await toUpload.innerText(), /Notunu yükle/);
      await toUpload.tap();
    } else {
      // Exercise the real MobileFirstScreen file handoff (UA simulation, not a native bridge).
      // Wait for the actionable onboarding control. Background requests may never go idle.
      const skip = button("Sınav seçmeden devam et");
      await skip.waitFor();
      await fit("acilis", skip);
      await skip.tap();
      await page.locator("[data-native-onboarding]").waitFor({ state: "hidden" });
      assert.equal(submits.length, 0);
      assert.deepEqual(row.writes, []);
      console.log("PASS fresh app UA: explicit onboarding choice without exam, profile submission or upload");
      await button("Not seç").waitFor();
      const [chooser] = await Promise.all([page.waitForEvent("filechooser"), button("Not seç").tap()]);
      await chooser.setFiles({ name: fileName, mimeType: "application/pdf", buffer: pdf });
    }
    await page.waitForURL(base + firstUpload);
    const general = link("Sınavsız öğren");
    await general.waitFor();
    assert.equal(submits.length, 0);
    await fit("secim", general);
    await general.tap();
    await page.waitForURL(base + entry + "?mod=sinavsiz");
    const field = page.locator('label[for="lesson-pdf"]');
    const submit = button("PDF ile öğren");
    await field.waitFor();
    await page.locator("#lesson-pdf:enabled").waitFor({ state: "attached" });
    assert.match(await page.title(), /Sınavsız öğren/);
    assert.equal(await page.locator('input[type=date],input[type=range]').count(), 0);
    const choose = async (name, buffer) => {
      const [chooser] = await Promise.all([page.waitForEvent("filechooser"), field.tap()]);
      await chooser.setFiles({ name, buffer, mimeType: "application/pdf" });
    };
    if (width === 360) {
      assert.ok(await submit.isDisabled());
      await fit("dosya", field);
      await choose("fotosentez-ders-notu.pdf", other);
      await submit.tap();
      await page.getByText(/Bu PDF henüz desteklenmiyor/).waitFor();
      assert.equal(existsSync(uploadDir(dir, row)), false);
      assert.equal(row.tables.exam_preps.length, 0);
      assert.deepEqual(submits[0].postDataBuffer(), other);
      await fit("desteklenmeyen", submit);
      await choose(fileName, pdf);
    } else {
      await see(fileName);
      await page.reload();
      assert.equal(submits.length, 0);
    }
    await see(fileName);
    await fit("secili", submit);
    // Merkezine dokunulabilmesi yetmez. Alt gezinti düğmenin bir kısmını kapatmamalı.
    const exposed = await submit.evaluate(el => {
      const { left, top, width, height } = el.getBoundingClientRect();
      return [top + 3, top + height / 2, top + height - 3].every(y =>
        el.contains(document.elementFromPoint(left + width / 2, y)));
    });
    assert.equal(exposed, true, "PDF ile öğren düğmesi tam görünür olmalı");
    await submit.tap();
    await link("Derse başla").waitFor();
    assert.equal(row.uploads.size, 1);
    const [p] = row.uploads.values();
    assert.equal(submits.length, width === 360 ? 2 : 1);
    assert.deepEqual(submits.at(-1).postDataBuffer(), pdf);
    assert.equal(submits.at(-1).url(), base + apiPath);
    assert.equal(p.file, fileName);
    assert.equal(await page.evaluate(() => sessionStorage.getItem("cp:guest-doc")), null);
    assert.equal(page.url(), base + row.path);
    assert.equal(row.prep.exam_date, null);
    assert.equal(row.prep.target_score, null);
    assert.deepEqual(row.tables.exam_prep_nodes.map(n => n.kind), ["lesson"]);
    await link("Derse başla").tap();
    const board = page.locator("dialog.lp-board[open]");
    await board.waitFor();
    await board.getByRole("button", { name: "Kapat", exact: true }).tap();
    await board.waitFor({ state: "hidden" });
    await see("Kısa anlatım");
    const href = await page.locator('.lp-step a[target="_blank"]').getAttribute("href");
    assert.equal(href, source(p) + "#page=1");
    const stored = await context.request.get(base + source(p));
    assert.equal(stored.status(), 200);
    assert.deepEqual(await stored.body(), pdf);
    const article = page.locator(".lp-step article.als");
    const paper = article.and(page.locator('[data-cp-screen="16"][data-cp-design="C"][data-gorunum="defter"]'));
    // Real first use. Do not seed preferences, tap the notebook button or attach a theme class.
    console.log("mobile PDF", width, await article.getAttribute("data-gorunum"), await article.getAttribute("data-cp-screen"));
    await paper.waitFor();
    await paper.locator('.cx-tface[data-teacher="bilge"]').waitFor();
    await fit("defter", button("Tahtada anlat"));
    await button("Değiştir").tap();
    await page.locator(".als-toolbar fieldset").waitFor();
    await fit("ogretmen");
    await button("Değiştir").tap();
    await button("Tahtada anlat").tap();
    await board.waitFor();
    await button("Duraklat").tap();
    await button("Oynat").waitFor();
    await fit("tahta");
    // Compare the completed writing as well as the time-dependent paused frame.
    const showAll = page.locator(".lp-board[open] [data-board-show-all]");
    await showAll.tap();
    await showAll.waitFor({ state: "detached" });
    await board.locator(".cx-board-paper").waitFor();
    await fit("yazili-tahta");
    await page.keyboard.press("Escape");
    await button("Örneği gör").tap();
    await see("Çözümlü örnek");
    for (let i = 0; i < 2; i++) {
      await page.reload();
      await see("Çözümlü örnek");
      assert.equal(await board.count(), 0);
    }
    await link("Dersi kapat").tap();
    await link("Derse başla").tap();
    await see("Çözümlü örnek");
    assert.equal(page.url(), base + row.lessonPath);
    await paper.waitFor();
    await fit("donus");
    await button("Uygulamayı geç").waitFor();
    if (width === 430) {
      await button("Uygulamayı geç").tap();
      await see("Uygulamayı erteledin. Bu adım ölçülmedi.");
      assert.equal(await page.locator(".lp-step textarea").count(), 0);
    } else {
      await button("Devam et").tap();
      await see("Şimdi sen açıkla");
      await fit("kavrama");
      await page.locator(".lp-step textarea").fill("Işık enerji sağlar.");
      await button("Yanıtı kontrol et").tap();
      await see("İlk uygulamayı doğru çözdün.");
      const review = button("Doğru yaptım ama emin değilim");
      await review.tap();
      assert.equal(await review.count(), 0);
      await button("Tekrarı kapat").waitFor();
      await see("Bu tekrar puanını değiştirmez ve kredi harcamaz.");
      await see("Bir serada günler kısalınca üretici lambaları neden açar?");
      await fit("tekrar");
      console.log("PASS first open answer, early voluntary review through lesson UI");
    }
    assert.doesNotMatch(await page.locator("body").innerText(), /gün kaldı|sınava hazır|deneme sınavı|tahmini puan/i);
    assert.equal(await page.evaluate(() => Object.keys(localStorage).some(k => k.startsWith("cortex:exam-wizard-draft"))), false);
    assert.deepEqual(row.writes, []);
    assert.deepEqual(row.billingWrites, []);
    assert.deepEqual(errors, []);
    console.log("PASS", width, width === 360 ? "Notunu yükle, wrong PDF rejected, reselect" : "Not seç (UA), IndexedDB, reload before submit",
      "owned bytes, auto/manual board, example, reload x2, reopen, no exam draft");
    if (width === 390) {
      await page.goto(base + entry);
      await link("Sınava hazırlan").tap();
      await see("Hangi sınava, hangi derse?");
      await page.locator("button.apw-subject-tile").first().tap();
      await see("Sınav tarihi");
      assert.match(await page.locator(".apw-date-chip--on").innerText(), /1 ay sonra/);
      await page.locator("button.apw-cta").first().tap();
      await see("Hedefin ne?");
      assert.equal(await page.getByLabel("Hedef ustalık yüzdesi").inputValue(), "75");
      console.log("PASS dated wizard retained 1 month and 75");
    }
  } catch (error) {
    if (process.env.CP_CAPTURE) await page.screenshot({path:join(process.env.CP_CAPTURE, "error-" + width + ".png")});
    console.log(page.url(), errors, (await page.locator("body").innerText()).slice(0, 520));
    console.log(await page.locator("a:visible").evaluateAll(all => all.map(a => a.getAttribute("href")).slice(0, 20)));
    throw error;
  } finally {
    await context.close();
  }
}

// Real PDF bytes via mobile Başla → Çalışma planı. Only Auth/PostgREST, clock and
// the model boundary are substitutes. The app reads the page and publishes the lesson.
async function corpusMobile(args, width) {
  const { browser, base, api, nodeApi } = args;
  const row = fresh(args, width + 500);
  const context = await browser.newContext({ viewport: { width, height: 800 },
    hasTouch: true, isMobile: true, serviceWorkers: "block", reducedMotion: "reduce" });
  const submitted = [], errors = [];
  let loseReply = false;
  await context.addCookies([row.cookie]);
  await context.route("**/*", async route => {
    const request = route.request();
    const url = new URL(request.url());
    if (![base, api].includes(url.origin)) return route.abort();
    if (url.pathname === "/api/consent/status") {
      return route.fulfill({ json: { ok: true, missing: [], ageNeeded: false, safetyAsk: false } });
    }
    if (request.method() === "POST") {
      if (url.pathname === apiPath) submitted.push(request.postDataBuffer());
      if (url.pathname === nodeApi && request.postDataJSON()?.lessonTurn?.action === "submit" && loseReply) {
        loseReply = false;
        const saved = await route.fetch();
        assert.equal(saved.status(), 200);
        return route.abort("failed");
      }
      if (["/api/learning/board", "/api/learning/exam-prep/create", "/api/tutor/realtime-session"].includes(url.pathname)) {
        errors.push(url.pathname);
        return route.abort();
      }
    }
    return route.continue();
  });
  const page = await context.newPage();
  page.setDefaultTimeout(12000);
  page.on("pageerror", e => errors.push(e.message));
  const see = value => page.getByText(value, { exact: true }).first().waitFor();
  const tap = name => page.getByRole("button", { name, exact: true }).tap();
  const shot = async name => {
    assert.deepEqual(await page.evaluate(() => [innerWidth, document.documentElement.scrollWidth]), [width,width]);
    if (process.env.CP_CAPTURE) await page.screenshot({ path: join(process.env.CP_CAPTURE, name + "-" + width + ".png") });
  };
  const select = async (name, number, status) => {
    const buffer = await readFile(join(process.env.CP_PDF_CORPUS, name + ".pdf"));
    const manifest = JSON.parse(await readFile(join(process.env.CP_PDF_CORPUS, "manifest.json"), "utf8"));
    assert.equal(createHash("sha256").update(buffer).digest("hex"), manifest[name + ".pdf"].sha256);
    await page.locator("#lesson-pdf:enabled").setInputFiles({ name: "not.pdf", buffer, mimeType: "application/pdf" });
    await page.getByRole("spinbutton").fill(String(number));
    if (width === 390) await page.locator(".apw-step select").selectOption("familiar");
    const before = Date.now();
    const [res] = await Promise.all([page.waitForResponse(r => r.url() === base + apiPath),tap("PDF ile öğren")]);
    assert.equal(res.status(), status, name);
    assert.deepEqual(submitted.at(-1), buffer);
    console.log("POST PDF", name, "page", number, res.status(), Date.now() - before, "ms");
    if (status === 422) {
      assert.equal(row.uploads.size, 0);
      return (await res.json()).reason;
    }
  };
  try {
    await page.goto(base + "/ogretmen");
    await tap("Reddet");
    await shot("basla");
    // On small screens the central Başla is a chat greeting. The bottom + opens the plan.
    if (width === 390) {
      await page.setViewportSize({width:1280,height:850});
      await page.locator(".cx-home-start:visible").tap();
      await see("Çalışma planı");
      await page.locator('[data-plus-item="sinavsiz"]').waitFor();
      await page.keyboard.press("Escape");
      await page.locator("[data-plus-sheet]").waitFor({state:"hidden"});
      await page.setViewportSize({width,height:800});
      console.log("PASS desktop Başla → Çalışma planı, keyboard close");
    }
    await tap("Yeni");
    await see("Çalışma planı");
    await see("Sınav hazırlığı kur");
    const start = page.locator('[data-plus-item="sinavsiz"]');
    await start.waitFor();
    assert.ok((await start.boundingBox()).height >= 44);
    await shot("plan");
    await start.tap();
    await see("Sınavsız öğren");
    await page.locator("#lesson-pdf:enabled").waitFor({ state: "attached" });
    assert.equal(await page.locator('input[type=date],input[type=range]').count(), 0);
    const math = width === 360;
    if (math) {
      assert.equal(await select("03-isik-ve-fotosentez-tarama",1,422), "no_text");
      await page.getByText(/metin katmanı gerekiyor/).waitFor();
      await shot("tarama");
      assert.equal(await select("04-gorselle-oran",1,422), "insufficient");
      await page.getByText(/doğrulanabilir örnek/).waitFor();
      await shot("grafik");
    }
    await select(math ? "02-oran-ve-gundelik-kararlar" : "01-isik-ve-fotosentez",math ? 24 : 1,200);
    await page.getByRole("link", { name: "Derse başla", exact: true }).waitFor();
    assert.equal(await page.getByRole("main").count(),1);
    const open = await page.getByRole("link", { name: "Derse başla", exact: true }).boundingBox();
    assert.ok(open && open.height >= 44 && open.width >= 44);
    await shot("ders-girisi");
    await page.getByRole("link", { name: "Derse başla", exact: true }).tap();
    await see("Kısa anlatım");
    const [p] = row.uploads.values();
    assert.equal(p.general.teacher, math ? "aras" : "bilge");
    assert.equal(p.page, math ? 24 : 1);
    assert.equal(row.prep.exam_date,null);
    assert.equal(row.prep.target_score,null);
    assert.deepEqual(await (await context.request.get(base + source(p))).body(), submitted.at(-1));
    const board = page.locator("dialog.lp-board[open]");
    if (math) {
      await board.waitFor();
      await shot("oran-tahta");
      await page.keyboard.press("Escape");
    } else {
      assert.equal(await board.count(),0);
      await tap("Tahtada anlat");
      await board.waitFor();
      await page.keyboard.press("Escape");
    }
    await board.waitFor({state:"hidden"});
    await see(math ? "Aras · Sabit oran" : "Bilge · Işık ve fotosentez");
    assert.equal(await page.locator('.lp-step a[target="_blank"]').getAttribute("href"),source(p)+"#page="+p.page);
    assert.match(await page.locator(".lp-step").innerText(),math ? /Oran, iki çokluğun/ : /ışığın taşıdığı enerjiyi/);
    assert.deepEqual(await page.locator(".lp-step :is(a, button):visible").evaluateAll(controls =>
      controls.filter(el => el.getBoundingClientRect().height < 44).map(el => el.textContent)), []);
    await shot("konu");
    await tap("Örneği gör");
    await see("Çözümlü örnek");
    assert.match(await page.locator(".lp-step").innerText(),math ? /53 \+ 53 = 106/ : /Su malzemedir/);
    await shot("ornek");
    if (math) {
      await tap("Devam et");
      await see("Şimdi sen açıkla");
      const answer = page.locator(".lp-step textarea");
      await answer.focus();
      // Reduced visual area is a keyboard proxy, not native IME evidence.
      for (const w of [360,390]) {
        await page.setViewportSize({ width: w, height: 440 });
        // No scroll helper here. Keeping the focused input visible is the player’s job.
        await page.waitForFunction(() => {
          const box = document.querySelector(".lp-step textarea").getBoundingClientRect();
          const footer = document.querySelector(".lp-step footer").getBoundingClientRect();
          const top = document.querySelector(".lp-step header").getBoundingClientRect().bottom;
          return innerHeight === 440 && document.activeElement === document.querySelector(".lp-step textarea") &&
            box.top >= top - 1 && box.bottom <= footer.top + 1 && footer.bottom <= innerHeight + 1;
        });
        if (process.env.CP_CAPTURE) await page.screenshot({ path: join(process.env.CP_CAPTURE, "dar-klavye-" + w + ".png") });
      }
      await page.setViewportSize({width,height:800});
      console.log("PASS focused answer clear of anchored actions at 360/390 × 440 CSS px");
      await answer.fill("alakasız");
      for (let i=0;i<2;i++) {
        await tap("Yanıtı kontrol et");
        await page.getByText(/güvenle değerlendiremedim/).waitFor();
      }
      await answer.fill("106");
      await tap("Yanıtı kontrol et");
      await see("Bir noktaya dönelim");
      await shot("onarim");
      await tap("Yeni örneği dene");
      await see("Yeni bir durum");
      await answer.fill("212");
      await context.setOffline(true);
      await tap("Yanıtı kontrol et");
      await page.getByText(/Kayıt doğrulanamadı/).waitFor();
      await context.setOffline(false);
      await page.reload();
      await see("Yeni bir durum");
      await page.waitForFunction(() => document.querySelector(".lp-step textarea")?.value === "212");
      loseReply = true;
      await tap("Yanıtı kontrol et");
      await page.getByText(/Kayıt doğrulanamadı/).waitFor();
      assert.equal(loseReply,false);
      await tap("Yanıtı kontrol et");
      await see("Kısa tekrardan sonra farklı bir uygulamayı doğru çözdün.");
    } else {
      await tap("Uygulamayı geç");
      await see("Uygulamayı erteledin. Bu adım ölçülmedi.");
    }
    await see("Ders tamamlandı");
    await shot("sonuc");
    await page.locator('.lp-step a[href^="/araclar?ders="]').tap();
    // A navigated Next layout can keep a hidden copy while the new one mounts.
    // Assert a single actionable card and its exact destination, never pick the first copy.
    const studio = page.locator("[data-study-lesson]:visible");
    await studio.waitFor();
    assert.equal(await studio.count(), 1);
    assert.equal(await studio.getAttribute("href"), "/deneme-sinavlari/" + p.prepId + "/dugum/" + p.nodeId);
    assert.match(await studio.innerText(),math ? /Tekrardan sonra doğru/ : /Ölçülmedi/);
    await shot("studyo");
    await studio.tap();
    await see("Ders tamamlandı");
    for (let i=0;i<2;i++) {
      await page.reload();
      await see("Ders tamamlandı");
    }
    assert.deepEqual(errors,[]);
    assert.deepEqual(row.writes,[]);
    assert.deepEqual(row.billingWrites,[]);
    console.log("PASS",width,"Yeni (+) → Çalışma planı → selected PDF, V3, teacher, board, Studio, reopen x2",
      math ? "irrelevant x2, error, repair, offline, lost reply and retry" : "unmeasured skip");
  } catch (e) {
    console.log("STOP",width,page.url(),errors,(await page.locator("body").innerText()).slice(0,580));
    if (process.env.CP_CAPTURE) await page.screenshot({ path: join(process.env.CP_CAPTURE, "stop-" + width + ".png") });
    throw e;
  } finally { await context.close(); }
}

// Real chat UI and normal lesson endpoints. Synthetic QR status, owned Storage
// object, identity, clock and device voice only. No credentials or paid services.
async function chatMobile(args, width) {
  const { browser, base, api, nodeApi } = args;
  const row = fresh(args, width + 620);
  row.chat = true;
  let stalled = false, injected = false, release;
  let progress = 0, since = 0;
  const longWait = process.env.CP_STALL === "1";
  const gate = new Promise(resolve => { release = resolve; });
  const phone = width === 390;
  const fileName = "01-isik-ve-fotosentez.pdf";
  const buffer = await readFile(join(process.env.CP_PDF_CORPUS, fileName));
  const manifest = JSON.parse(await readFile(join(process.env.CP_PDF_CORPUS, "manifest.json"), "utf8"));
  assert.equal(createHash("sha256").update(buffer).digest("hex"), manifest[fileName].sha256);
  const documentId = randomUUID();
  const storage_path = row.user.id + "/" + documentId + "/lesson.pdf";
  const doc = { id: documentId, user_id: row.user.id, file_name: fileName, storage_path,
    status: "completed", mime_type: "application/pdf", size_bytes: buffer.length, deleted_at: null };
  if (phone) {
    row.tables.documents.push(doc);
    row.storage = { storage_path, buffer, downloads: 0 };
  }
  const context = await browser.newContext({ viewport: { width, height: 800 }, hasTouch: true, isMobile: true,
    serviceWorkers: "block", reducedMotion: "reduce" });
  await context.addCookies([row.cookie]);
  const requests = [], errors = [];
  await context.route("**/*", async route => {
    const request = route.request(), url = new URL(request.url());
    if (![base, api].includes(url.origin)) return route.abort();
    if (url.pathname === "/api/consent/status")
      return route.fulfill({ json: { ok: true, missing: [], ageNeeded: false, safetyAsk: false } });
    if (url.pathname === "/api/uploads/phone-session")
      return route.fulfill({ json: { token: "fake" } });
    if (url.pathname === "/api/uploads/phone-session/fake")
      return route.fulfill({ json: { ready: phone, documentId, fileName } });
    if (request.method() === "POST") {
      if (url.pathname === apiPath) requests.push(request);
      // Deliberately stall the first-question progress response. Only the
      // transport flags are injected. The actual lesson and checkpoint stay intact.
      if (!phone && url.pathname === nodeApi) {
        const { action } = request.postDataJSON();
        if (!injected && ["start","resume"].includes(action)) {
          const response = await route.fetch();
          const data = await response.json();
          if (data.practice && data.payload?.type === "lesson") {
            injected = true;
            data.payload.building = true;
            data.payload.previewPending = true;
          }
          return route.fulfill({ response, json: data });
        }
        if (action === "progress") {
          if (++progress === 1 && longWait) return route.fulfill({ status:503, json:{ok:false} });
          stalled = true;
          since ||= Date.now();
          await gate;
          return route.abort().catch(() => {});
        }
      }
      if (/^\/api\/(ai|documents|tutor|uploads|learning)\//.test(url.pathname) &&
          ![nodeApi, apiPath, "/api/learning/lesson-timing"].includes(url.pathname)) {
        errors.push(url.pathname);
        return route.abort();
      }
    }
    return route.continue();
  });
  await context.addInitScript(local => {
    const voice = { lang: "tr-TR", name: "test", localService: local };
    window.readAloud = [];
    Object.defineProperty(window, "SpeechSynthesisUtterance", { value: class { constructor(text) { this.text = text; } } });
    Object.defineProperty(window, "speechSynthesis", { value: { cancel() {}, getVoices: () => [voice],
      speak: u => window.readAloud.push([u.text, u.voice.localService]) } });
  }, !phone);
  const page = await context.newPage();
  page.setDefaultTimeout(9000);
  page.on("pageerror", e => errors.push(e.message));
  const tap = name => page.getByRole("button", { name, exact: true }).first().tap();
  const see = value => page.getByText(value, { exact: true }).first().waitFor();
  const shot = async name => {
    assert.deepEqual(await page.evaluate(() => [innerWidth, document.documentElement.scrollWidth]), [width, width]);
    if (process.env.CP_CAPTURE) await page.screenshot({path: join(process.env.CP_CAPTURE, name + "-" + width + ".png")});
  };
  try {
    await page.goto(base + "/ogretmen");
    await tap("Reddet");
    await tap("Yeni");
    await page.locator('[data-plus-item="dosya"]').tap();
    if (!phone) {
      const [picker] = await Promise.all([page.waitForEvent("filechooser"), tap("Dosya seç")]);
      await picker.setFiles({ name: fileName, mimeType: "application/pdf", buffer });
    }
    await see("Ders yoluna dönüştür");
    const composer = page.locator("textarea:visible").first();
    const intent = "Sınavsız öğrenmek istiyorum, test istemiyorum.";
    await composer.fill(intent);
    await page.waitForFunction(() => document.querySelector("textarea:focus")?.value.includes("istemiyorum"));
    await page.setViewportSize({width,height:480});
    await page.waitForFunction(() => {
      const box = document.querySelector("textarea:focus")?.getBoundingClientRect();
      return box && box.top >= 0 && box.bottom <= innerHeight;
    });
    await shot("yazi-alani");
    await tap("Ders yoluna dönüştür");
    await see("Ders yolunu seç");
    await page.setViewportSize({width,height:800});
    await shot("sohbet-yol");
    await tap("Sohbete dön");
    assert.equal(await composer.inputValue(), intent);
    assert.equal(requests.length, 0);
    await tap("Ders yoluna dönüştür");
    await tap("Sınavsız öğren");
    const chooser = page.getByRole("dialog", { name: "Ders yolunu seç" });
    assert.ok(await chooser.getByRole("checkbox").isChecked());
    await chooser.locator("select").selectOption("new");
    assert.equal(await chooser.locator('input[type=date],input[type=range]').count(), 0);
    await shot("sohbet-dosya");
    const [res] = await Promise.all([page.waitForResponse(r => r.url() === base + apiPath), tap("PDF ile öğren")]);
    assert.equal(res.status(), 200);
    assert.equal(requests.length, 1);
    assert.ok(!JSON.stringify(requests[0].headers()).includes(intent));
    if (phone) {
      assert.equal(requests[0].headers()["x-source-document"], documentId);
      assert.equal(requests[0].postDataBuffer(), null);
    } else assert.deepEqual(requests[0].postDataBuffer(), buffer);
    await page.getByRole("link", { name: "Derse başla", exact: true }).tap();
    await see("Kısa anlatım");
    const [p] = row.uploads.values();
    assert.equal(p.file, fileName);
    assert.equal(p.general.level, "new");
    assert.equal(p.general.teacher, "bilge");
    assert.equal(p.general.skipCheck, true);
    // The first render carries an SSR resume, so a genuine revisit is required
    // to exercise the client's resume transport with pending check flags.
    if (!phone && !injected) {
      await page.reload();
      await see("Kısa anlatım");
    }
    assert.equal(row.prep.exam_date, null);
    assert.equal(row.prep.target_score, null);
    assert.equal(await page.locator(".lp-step textarea").count(),0);
    await tap("Dinle · cihaz sesi");
    if (phone) await see("Yerel Türkçe ses kullanılamıyor. Metinden devam edebilirsin.");
    else {
      await see("Dinlemeyi durdur");
      await page.waitForFunction(() => window.readAloud.length === 1);
      assert.match(await page.evaluate(() => window.readAloud[0][0]), /ışığın taşıdığı enerji/);
      await tap("Dinlemeyi durdur");
    }
    if (!phone) {
      assert.equal(injected, true);
      for (let i = 0; !stalled && i < 50; i++) await new Promise(r => setTimeout(r,100));
      assert.equal(stalled,true);
    }
    await shot("sohbet-anlatim");
    await tap("Örneği gör");
    await see("Çözümlü örnek");
    if (!phone && longWait) {
      assert.ok(progress >= 2);
      console.log("Example visible during simulated progress outage at", Date.now() - since, "ms");
      await page.waitForTimeout(Math.max(0, 60000 - (Date.now() - since)));
      await see("Çözümlü örnek");
      assert.equal(await page.locator(".lp-step textarea").count(),0);
      console.log("PASS 503 then", Date.now() - since, "ms progress outage",progress,"requests, zero required answers");
    }
    release();
    if (!phone) console.log("PASS real node response with injected previewPending, progress stalled through example");
    await page.reload();
    await see("Çözümlü örnek");
    await tap("Dinle · cihaz sesi");
    if (!phone) await see("Dinlemeyi durdur");
    const heard = await page.evaluate(() => window.readAloud);
    if (!phone) {
      assert.equal(heard.length, 1);
      assert.match(heard[0][0], /su vermek tek başına/);
      assert.ok(heard.every(([, local]) => local));
    } else assert.deepEqual(heard, []);
    assert.doesNotMatch(await page.locator(".lp-step").innerText(),/sorusu hazırlanıyor|sınav tarihi/i);
    await tap("Ölçmeden bitir");
    await see("Ders tamamlandı");
    await see("Uygulamayı erteledin. Bu adım ölçülmedi.");
    await page.reload();
    await see("Uygulamayı erteledin. Bu adım ölçülmedi.");
    assert.equal(row.uploads.size,1);
    if (phone) {
      assert.equal(p.documentId, documentId);
      assert.equal(row.storage.downloads,1);
      const mixed = await context.request.post(base + apiPath, {
        headers: { Origin: base, "x-source-document": documentId, "x-upload-id": randomUUID() }, data: buffer,
      });
      assert.equal(mixed.status(),400);
      const get = () => context.request.get(base + source(p) + "&prepId=" + p.prepId);
      assert.deepEqual(await (await get()).body(), buffer);
      const retryAttachment = id => context.request.post(base + apiPath, { headers: { Origin: base,
        "x-upload-id": id, "x-source-document": documentId, "x-lesson-level": "new", "x-skip-check":"1" } });
      assert.equal((await (await retryAttachment(p.upload.requestId)).json()).prepId, p.prepId);
      for (const patch of [{ user_id: randomUUID() }, { deleted_at: new Date().toISOString() },
        { storage_path: row.user.id + "/other/object.pdf" }, { part_of: randomUUID() },
        { page_range_end: 2 }, { status: "processing" }]) {
        const before = { ...doc };
        Object.assign(doc, patch);
        assert.equal((await retryAttachment(randomUUID())).status(),404);
        assert.equal((await get()).status(),404);
        for (const key of Object.keys(patch)) delete doc[key];
        Object.assign(doc, before);
      }
      assert.equal(row.storage.downloads,2);
    }
    assert.deepEqual(row.billingWrites, []);
    assert.deepEqual(errors, []);
    console.log("PASS", width, "Dosyalar → attachment → choice, draft preserved → no test, intro/listen → example, measured=false, 2 reloads",
      phone ? "mock phone, no local voice, owner/deleted/path/range/retry" : "file chooser, stub local voice");
  } catch(e) {
    console.log("STOP chat",width,page.url(),errors,(await page.locator("body").innerText()).slice(-680));
    if (process.env.CP_CAPTURE) await page.screenshot({path: join(process.env.CP_CAPTURE, "chat-stop-" + width + ".png")});
    throw e;
  } finally { release(); await context.close(); }
}

// Same authenticated upload route, from empty tables, for concurrent retry, ownership and recovery.
// Explicit opt-in only. A separately supplied corpus must never silently fall back to fixtures.
async function samplePdfs(root) {
  assert.ok(!process.env.CP_PDF_CORPUS, "Choose --sample-pdfs or CP_PDF_CORPUS, not both");
  const { lessonPdf } = await import("../unit/helpers/lesson-pdfs.ts");
  const folder = join(root, "sample-pdfs");
  await mkdir(folder, { mode: 0o700 });
  const manifest = {};
  for (const name of ["01-isik-ve-fotosentez.pdf", "02-oran-ve-gundelik-kararlar.pdf",
    "03-isik-ve-fotosentez-tarama.pdf", "04-gorselle-oran.pdf"]) {
    const bytes = await lessonPdf("CP_PDF_CORPUS", name);
    await writeFile(join(folder, name), bytes, { flag: "wx" });
    manifest[name] = { sha256: createHash("sha256").update(bytes).digest("hex"),
      source: "synthetic/lesson-pdfs.ts", bytes: bytes.length };
  }
  await writeFile(join(folder, "manifest.json"), JSON.stringify(manifest), { flag: "wx" });
  process.env.CP_PDF_CORPUS = folder;
  console.log("Synthetic PDFs, local accounts and model. Real browser upload, PDF parser and Next routes.");
}

export async function runUploads(args) {
  if (process.argv.includes("--student-pdf")) {
    await (await import("./student-pdf.mjs")).studentPdf(args, fresh);
    return (await import("./exam-entry.mjs")).checkExamEntries(args, fresh);
  }
  if (process.argv.includes("--photo-board")) return (await import("./photo-board.mjs")).photoBoard(args, fresh);
  if (process.argv.includes("--cards")) return (await import("./cards-route.mjs")).cardsRoute(args, fresh);
  if (process.argv.includes("--study-sheet")) return (await import("./study-sheet.mjs")).studySheet(args, fresh);
  if (process.argv.includes("--release-check")) return (await import("./release-check.mjs")).releaseCheck(args, fresh);
  if (process.argv.includes("--flow")) return (await import("./lesson-flow.mjs")).lessonFlow(args, fresh);
  const { base, dir, nodeApi, fixture } = args;
  if (process.argv.includes("--sample-pdfs")) await samplePdfs(args.dir);
  if (process.env.CP_PDF_CORPUS) for (const width of [360,390]) await chatMobile(args,width);
  if (process.env.CP_PDF_CORPUS) for (const width of [360,390]) await corpusMobile(args,width);
  const pdf = await readFile("public/ornek/fotosentez-ders-notu.pdf");
  const other = await readFile("tests/fixtures/ccitt-scan-3page.pdf");
  for (const width of [390, 360, 430]) await mobile({ ...args, pdf, other }, width);

  const row = fresh(args, 43);
  const http = (owner, path, data, extra) => fetch(base + path, {
    redirect: "manual", headers: { Origin: base, ...(owner ? { Cookie: owner.cookie.name + "=" + owner.cookie.value } : {}), ...extra },
    ...(data ? { method: "POST", body: data } : {}),
  });
  const upload = (owner, id, name = "biyoloji.pdf", data = pdf, suffix = "") =>
    http(owner, apiPath + suffix, data, { "Content-Type": "application/pdf", "x-upload-id": id, "x-pdf-name": name });
  const prepare = async (owner, id) => {
    const response = await upload(owner, id);
    assert.equal(response.status, 200);
    const { prepId } = await response.json();
    attachUploads(dir, owner, fixture);
    const p = owner.uploads.get(id);
    assert.equal(p.prepId, prepId);
    return p;
  };
  const resume = async p => {
    const response = await http(row, nodeApi, JSON.stringify({ prepId: p.prepId, nodeId: p.nodeId,
      lessonFormat: 3, action: "resume" }), { "Content-Type": "application/json" });
    assert.equal(response.status, 200);
    return (await response.json()).practice;
  };
  const id = randomUUID();
  assert.ok([401,403].includes((await upload(null, id)).status));
  assert.equal((await upload(row, id, "..%2Fescape.pdf")).status, 400);
  assert.equal((await upload(row, id, "a.pdf", pdf, "?examDate=2030-01-01")).status, 400);
  assert.equal((await upload(row, id, "a.pdf", Buffer.alloc(524289))).status, 413);
  assert.equal((await upload(row, id, "a.pdf", Buffer.concat([pdf, Buffer.from("x")]))).status, 422);
  assert.equal(existsSync(uploadDir(dir, row)), false);
  const [a,b] = await Promise.all([prepare(row, id), prepare(row, id)]);
  assert.deepEqual(a,b);
  assert.equal(row.uploads.size, 1);
  assert.equal((await upload(row, id, "other.pdf")).status,409);
  const response = await http(row, nodeApi, JSON.stringify({
    action: "grade-check", prepId: a.prepId, nodeId: a.nodeId, attemptId: a.attemptId,
    generationId: a.generationId, clientRequestId: randomUUID(), lessonFormat: 3,
    lessonTurn: { revision: 0, action: "next" },
  }), { "Content-Type": "application/json" });
  assert.equal(response.status, 200);
  const second = await prepare(row, randomUUID());
  for (const k of ["prepId","nodeId","attemptId","generationId","documentId","topicId"]) assert.notEqual(second[k],a[k]);
  assert.equal((await resume(a)).phase,"example");
  assert.equal((await resume(second)).phase,"intro");
  assert.equal((await resume(await prepare(row,id))).phase,"example");
  assert.equal(row.uploads.size,2);
  assert.ok(row.tables.exam_preps.every(x => x.exam_date === null && x.target_score === null));
  assert.deepEqual(row.billingWrites,[]);
  assert.deepEqual(row.writes,[]);
  const topic = row.tables.exam_prep_topics.find(t => t.id === a.topicId);
  const refs = topic.source_refs;
  topic.source_refs = [{ documentId: second.documentId, pages: [1] }];
  assert.equal((await http(row,source(a))).status,404);
  assert.equal((await http(row,source(second))).status,200);
  topic.source_refs = refs;
  const existing = await http(row, entry + "?mod=sinavsiz&documentId=" + second.documentId);
  assert.equal(existing.status,200);
  assert.doesNotMatch(await existing.text(), /id="lesson-pdf"/);
  console.log("PASS mismatched topic/document refused and existing document handoff not overwritten");
  const file = join(uploadDir(dir,row), id, "source.pdf");
  await writeFile(file, other);
  assert.equal((await http(row, source(a))).status,404);
  assert.equal((await http(row, source(second))).status,200);
  assert.match(await (await http(row, "/deneme-sinavlari/" + a.prepId)).text(), /Yeniden dene/);
  await writeFile(file, pdf);
  assert.equal((await http(row, source(a))).status,200);
  const stranger = fresh(args, 44);
  assert.equal((await http(stranger, source(a))).status,404);
  assert.ok([401,403].includes((await http(null,source(a))).status));
  const own = await prepare(stranger, id);
  assert.notEqual(own.documentId, a.documentId);
  assert.equal((await http(stranger,source(a))).status,404);
  assert.equal((await http(stranger,source(own))).status,200);
  console.log("PASS invalid/extra/oversized/mutated PDF, simultaneous retry, two lessons one user, tampered source, guest and second owner");
  await args.restart();
  const study = fresh(args, 45);
  const p = await prepare(study, randomUUID());
  assert.equal(study.tables.exam_preps.length,1);
  await runGeneral({ ...args, record: { row: study, definition: p }, restart: async enabled => {
    await args.restart(enabled);
    if (enabled === false) return;
    // Drop the HTTP double's entire projection too. Re-read only the upload published on disk.
    study.uploads.clear();
    for (const table of tables) study.tables[table] = [];
    attachUploads(dir, study, fixture);
    assert.deepEqual(study.uploads.get(p.upload.requestId), p);
    assert.equal(study.prep.id, p.prepId);
    assert.equal(study.attempt.id, p.attemptId);
    console.log("PASS reconstructed user, document, prep, node and attempt references from local storage after Next restart");
  } });
}
