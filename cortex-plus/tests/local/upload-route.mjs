import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { runGeneral } from "./general-route.mjs";

const apiPath = "/api/learning/general-lesson";
const source = p => apiPath + "?documentId=" + p.documentId;
const entry = "/deneme-sinavlari/olustur";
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
    for (const table of tables) state.tables[table].push(...row.tables[table]);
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
    userAgent: "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/158.0.0.0 Mobile Safari/537.36" +
      (width === 390 ? " CortexPlusApp/1 (android)" : ""),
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
    if (process.env.CP_CAPTURE) await page.screenshot({ path: join(process.env.CP_CAPTURE, label + "-" + width + ".png") });
  };
  try {
    await page.goto(base + "/ogretmen");
    const fileName = "Öğrenme " + width + ".pdf";
    if (width === 360) {
      const toUpload = page.locator('.cp-first-step a[href="' + entry + '"]:visible').first();
      await toUpload.waitFor();
      assert.match(await toUpload.innerText(), /Notunu yükle/);
      await toUpload.tap();
    } else {
      // Exercise the real MobileFirstScreen file handoff (UA simulation, not a native bridge).
      await page.waitForLoadState("networkidle");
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
    await page.waitForURL(base + entry);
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
    await page.keyboard.press("Escape");
    await board.waitFor({ state: "hidden" });
    await see("Kısa anlatım");
    const href = await page.locator('.lp-step a[target="_blank"]').getAttribute("href");
    assert.equal(href, source(p) + "#page=1");
    const stored = await context.request.get(base + source(p));
    assert.equal(stored.status(), 200);
    assert.deepEqual(await stored.body(), pdf);
    await fit("ders", button("Tahtada anlat"));
    await button("Tahtada anlat").tap();
    await board.waitFor();
    await page.keyboard.press("Escape");
    await button("Devam et").tap();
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
    if (width === 360) {
      await button("Devam et").tap();
      await see("Şimdi sen açıkla");
      await page.locator(".lp-step textarea").fill("Işık enerji sağlar.");
      await button("Yanıtı kontrol et").tap();
      await see("İlk uygulamayı doğru çözdün.");
      await page.locator(".lp-step summary").tap();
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
    await page.waitForLoadState("networkidle");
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
    assert.equal(p.general.teacher, math ? "aras" : "duru");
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
    await see(math ? "Aras · Sabit oran" : "Duru · Işık ve fotosentez");
    assert.equal(await page.locator('.lp-step a[target="_blank"]').getAttribute("href"),source(p)+"#page="+p.page);
    assert.match(await page.locator(".lp-step").innerText(),math ? /Oran, iki çokluğun/ : /ışığın taşıdığı enerjiyi/);
    assert.deepEqual(await page.locator(".lp-step :is(a, button):visible").evaluateAll(controls =>
      controls.filter(el => el.getBoundingClientRect().height < 44).map(el => el.textContent)), []);
    await shot("konu");
    await tap("Devam et");
    await see("Çözümlü örnek");
    assert.match(await page.locator(".lp-step").innerText(),math ? /53 \+ 53 = 106/ : /Su malzemedir/);
    await shot("ornek");
    if (math) {
      await tap("Devam et");
      await see("Şimdi sen açıkla");
      const answer = page.locator(".lp-step textarea");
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
    const studio = page.locator("[data-study-lesson]");
    await studio.waitFor();
    assert.match(await studio.innerText(),math ? /Tekrardan sonra doğru/ : /Henüz doğrulanmış yanıt yok/);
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

// Same authenticated upload route, from empty tables, for concurrent retry, ownership and recovery.
export async function runUploads(args) {
  const { base, dir, nodeApi, fixture } = args;
  if (process.env.CP_PDF_CORPUS) for (const width of [360,390]) await corpusMobile(args,width);
  const pdf = await readFile("public/ornek/fotosentez-ders-notu.pdf");
  const other = await readFile("tests/fixtures/ccitt-scan-3page.pdf");
  for (const width of [390, 360]) await mobile({ ...args, pdf, other }, width);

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
