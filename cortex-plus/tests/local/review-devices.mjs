// Two independent Chromium contexts, a single synthetic owner, real Next SSR and review-actions.
// Only the database, question bank and account are simulated. No live auth, model or billing.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { join } from "node:path";

function seed(row) {
  const user_id = row.user.id;
  const exam_id = randomUUID(), attempt_id = randomUUID();
  const now = new Date().toISOString();
  const attempt = { id: attempt_id, exam_id, user_id, score: 0, completed_at: now, analysis: null, duration_seconds: 600 };
  const titles = ["Çarpanlar ve Katlar", "Üslü İfadeler", "Kareköklü İfadeler"];
  const topicIds = [row.node.session_meta.topicId, randomUUID(), randomUUID()];
  const prompts = [
    ["12 sayısının asal çarpanlarından biri hangisidir?", "3", "4"],
    ["18 sayısının asal çarpanlarından biri hangisidir?", "2", "6"],
    ["20 sayısının asal çarpanlarından biri hangisidir?", "5", "10"],
    ["İkinin üçüncü kuvveti kaçtır?", "8", "6"],
    ["Üçün karesi kaçtır?", "9", "6"],
    ["Beşin karesi kaçtır?", "25", "10"],
    ["16 sayısının karekökü kaçtır?", "4", "8"],
    ["25 sayısının karekökü kaçtır?", "5", "10"],
    ["36 sayısının karekökü kaçtır?", "6", "12"],
  ];
  const questions = prompts.map(([question_text, correct_answer, other], i) => ({
    id: randomUUID(), exam_id, topic_label: titles[Math.floor(i / 3)], topic_id: topicIds[Math.floor(i / 3)],
    question_text, question_type: "mcq", sort_order: i + 1, options: [correct_answer, other], correct_answer,
  }));
  const lesson = "Asal bir sayının yalnızca iki pozitif böleni vardır. 12 sayısında 3 böyle bir çarpandır.";
  Object.assign(row.prep, { document_id: null, source_document_ids: [],
    learning_preferences: { officialPlan: { units: [{ topic: titles[0], unitId: "lgs-2027-matematik#0" }] } } });
  row.node.status = "done";
  // A completed exam has its own path. A one-lesson legacy stub would trigger
  // ensurePathSkeletonNodes and create unrelated readiness and final-check steps.
  for (const kind of ["final_check", "readiness", "written_exam"]) {
    row.tables.exam_prep_nodes.push({ id: randomUUID(), exam_prep_id: row.prep.id,
      day_index: 1, sort_order: row.tables.exam_prep_nodes.length + 1, title: "Matematik",
      status: "done", kind, session_meta: {} });
  }
  const item = { status: "verified", unit_id: "lgs-2027-matematik#1", outcome_id: "synthetic", difficulty: 2,
    stem: "Aşağıdaki doğal sayılardan hangisi bir asal sayıdır?", qa: { verified_by: "test" } };
  Object.assign(row.tables, {
    practice_exams: [{ user_id, id: exam_id, exam_prep_id: row.prep.id, title: "Matematik", started_at: now }],
    practice_exam_attempts: [attempt],
    practice_exam_questions: questions,
    practice_exam_item_reviews: questions.map((q, i) => ({
      id: randomUUID(), attempt_id, question_id: q.id, user_answer: i === 8 ? "" : q.options[1],
      verdict: i === 8 ? "bos" : "yanlis", liked: false, is_correct: false,
      explanation: i === 0 ? lesson : "Doğru yanıt " + q.correct_answer + ".",
    })),
    item_bank: [
      { ...item, id: randomUUID(), choices: ["2", "9", "4", "6", "8"], answer: 0,
        explanation: "2 sayısının bölenleri 1 ve 2 olduğu için asaldır." },
      { ...item, id: randomUUID(), choices: ["4", "9", "3", "6", "8"], answer: 2,
        explanation: "3 sayısının bölenleri 1 ve 3 olduğu için asaldır." },
    ],
    item_responses: [],
  });
  row.reviewWrite = (table, body, params, send) => {
    if (table === "practice_exam_attempts") {
      const old = attempt.analysis == null ? "is.null" : "eq." + attempt.analysis;
      if (params.get("id") !== "eq." + attempt_id || params.get("user_id") !== "eq." + user_id ||
        params.get("analysis") !== old) return send(null);
      attempt.analysis = body.analysis;
      row.writes.push(table);
      return send({ id: attempt_id });
    }
    if (body.p_prep_id !== row.prep.id || body.p_kind !== "focused") return send(null, 400);
    row.tables.exam_prep_nodes.push({ id: randomUUID(), exam_prep_id: row.prep.id, day_index: body.p_day_index,
      sort_order: body.p_after_sort + 1, kind: body.p_kind, status: "ready", title: body.p_title, session_meta: body.p_session_meta });
    row.writes.push(table);
    return send(null);
  };
  return { path: row.path + "/deneme/" + exam_id + "/incele?filtre=yanlis", exam_id, questions, lesson };
}

async function checkReadability(page) {
  const samples = await page.locator(".er-practice .er-reason h3, .er-practice .er-letter, .er-practice .er-notice")
    .evaluateAll(els => els.map(el => {
      const ctx = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
      const rgba = color => {
        ctx.clearRect(0, 0, 1, 1);
        ctx.fillStyle = color;
        ctx.fillRect(0, 0, 1, 1);
        const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
        return [r, g, b, a / 255];
      };
      const luminance = rgb => rgb.reduce((value, byte, i) => {
        const c = byte / 255;
        return value + [0.2126, 0.7152, 0.0722][i] * (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
      }, 0);
      const over = ([r, g, b, a = 1], base) => [r, g, b].map((v, i) => v * a + base[i] * (1 - a));
      let background = [255, 255, 255];
      const parents = [];
      for (let n = el; n; n = n.parentElement) parents.unshift(n);
      for (const parent of parents) {
        background = over(rgba(getComputedStyle(parent).backgroundColor), background);
      }
      const fg = luminance(over(rgba(getComputedStyle(el).color), background));
      const bg = luminance(background);
      return { text: el.textContent, ratio: (Math.max(fg, bg) + 0.05) / (Math.min(fg, bg) + 0.05) };
    }));
  assert.equal(samples.length, 8);
  assert.deepEqual(samples.filter(s => s.ratio < 4.5), []);
  return Math.min(...samples.map(s => s.ratio));
}

export async function checkReviewDevices({ base, api, browser, fixture, activate }) {
  const row = activate(fixture({ label: "Çarpanlar ve Katlar" }, 2450));
  const { path, exam_id, questions, lesson } = seed(row);
  const button = (page, name) => page.getByRole("button", { name, exact: true });
  const post = async (page, name) => {
    const control = button(page, name);
    await control.waitFor();
    const [response] = await Promise.all([
      page.waitForResponse(r => r.url() === base + "/api/learning/exam/review-actions" && r.request().method() === "POST"),
      control.tap(),
    ]);
    return response;
  };
  const open = async (width, link = path) => {
    const context = await browser.newContext({ viewport: { width, height: 800 }, hasTouch: true, isMobile: true,
      reducedMotion: "reduce", serviceWorkers: "block" });
    await context.addCookies([row.cookie]);
    await context.route("**/*", route => {
      const url = new URL(route.request().url());
      if (![base, api].includes(url.origin)) return route.abort();
      if (url.pathname === "/api/consent/status")
        return route.fulfill({ json: { ok: true, missing: [], ageNeeded: false, safetyAsk: false } });
      return route.continue();
    });
    const page = await context.newPage();
    page.setDefaultTimeout(9000);
    await page.goto(base + link);
    await button(page, "Reddet").tap();
    return page;
  };
  const capture = async (page, key) => {
    if (process.env.CP_CAPTURE) await page.screenshot({ path: join(process.env.CP_CAPTURE, "incele-" + key + ".png") });
  };
  const pages = [];
  try {
    const a = await open(360);
    pages.push(a);
    const b = await open(390);
    pages.push(b);
    for (const page of pages) {
      await button(page, "Sorular").tap();
      await page.getByText("8 yanlış", { exact: true }).waitFor();
      await page.getByText("1 boş", { exact: true }).waitFor();
      await page.getByText("Konulara göre tekrar · 3 konu").tap();
      for (const text of ["Çarpanlar ve Katlar · 3 soru", "Üslü İfadeler · 3 soru", "Kareköklü İfadeler · 2 soru"])
        await button(page, text).waitFor();
      await button(page, "Sürem yetmedi").tap();
    }
    await a.locator('.er-numbers button[data-result="bos"]').tap();
    assert.equal((await post(a, "Kaydet · 1 soru")).status(), 200);
    assert.equal((await post(b, "Kaydet · 0 soru")).status(), 409);
    await b.getByText(/Başka bir cihazda kaydedilen/).waitFor();
    assert.equal(await b.locator('.er-numbers button[data-result="bos"]').getAttribute("aria-pressed"), "true");
    await capture(b, "cakisma-390");
    assert.equal((await post(b, "Kaydet · 1 soru")).status(), 200);
    console.log("PASS 8 wrong, 3 topics, time blank, stale second save refused, current choice restored");
    for (const page of pages) {
      const group = button(page, "Çarpanlar ve Katlar · 3 soru");
      if (!await group.isVisible()) await page.getByText("Konulara göre tekrar · 3 konu").tap();
      await group.tap();
      const result = await post(page, "Planıma ekle");
      assert.equal(result.status(), 200);
      assert.equal((await result.json()).saved, page === a ? "added" : "existing");
    }
    const deferred = row.tables.exam_prep_nodes.find(node => node.kind === "focused");
    assert.ok(deferred);
    assert.deepEqual(deferred.session_meta.mockReview, { examId: exam_id, firstQuestionId: questions[0].id });
    assert.equal(row.tables.exam_prep_nodes.length, 5);
    console.log("PASS one deferred node for both sessions");
    const [one, two] = row.tables.item_bank;
    for (const [page, question] of [[a, one], [b, two]]) {
      const result = await post(page, "Şimdi çalış");
      assert.equal(result.status(), 200, await result.text());
      const issued = await result.json();
      assert.equal(issued.itemId, question.id);
      assert.ok(issued.proof && !("answer" in issued) && !("explanation" in issued));
      await page.getByText(lesson, { exact: false }).first().waitFor();
      row.tables.item_responses.push({ item_id: question.id, user_id: row.user.id });
    }
    for (const [page, question] of [[b, two], [a, one]]) {
      await page.locator(".er-option").nth(question.answer).tap();
      const response = await post(page, "Kontrol et");
      assert.equal(response.request().postDataJSON().answer.itemId, question.id);
      assert.equal(response.status(), 200);
      await page.getByText(question.explanation, { exact: false }).waitFor();
      await capture(page, "yanit-" + page.viewportSize().width);
    }
    // Preserve both seen examples. A deferred review must open a new question, not reuse either key.
    for (const page of pages) if (!page.isClosed()) await page.context().close();
    const next = { ...one, id: randomUUID(), stem: "Aşağıdaki doğal sayılardan hangisi yalnızca 1’e ve kendisine bölünür?",
      choices: ["4", "10", "15", "7", "9"], answer: 3, explanation: "7 yalnızca 1 ve 7 ile tam bölündüğünden asaldır." };
    row.tables.item_bank.push(next);
    const reopened = await open(430, row.path);
    pages.push(reopened);
    const openStep = reopened.getByTestId("path-open-step");
    assert.match(await openStep.innerText(), /0\s*Kredi/);
    await openStep.tap();
    await reopened.waitForURL(url => url.pathname === row.path + "/dugum/" + deferred.id);
    await reopened.getByText(next.stem, { exact: false }).waitFor();
    console.log("PASS plan → 0 credit → deferred new example");
    const canonical = row.path + "/dugum/" + deferred.id;
    await reopened.reload();
    await reopened.getByText(next.stem, { exact: false }).waitFor();
    assert.equal(await button(reopened, "Testi oluştur").count(), 0);
    console.log("PASS reload from the path");
    await reopened.goto(base + canonical);
    await reopened.getByText(next.stem, { exact: false }).waitFor();
    assert.equal(await button(reopened, "Testi oluştur").count(), 0);
    console.log("PASS direct reopen with no one-time open parameter");
    await reopened.getByText(lesson, { exact: false }).first().waitFor();
    await reopened.getByText(next.stem, { exact: false }).waitFor();
    await reopened.locator(".er-option").nth(next.answer).tap();
    assert.equal((await post(reopened, "Kontrol et")).status(), 200);
    await reopened.getByText(next.explanation, { exact: false }).waitFor();
    await capture(reopened, "ertelenen-430");
    const ratios = [];
    const colors = new Set();
    for (const colorScheme of ["light", "dark"]) {
      await reopened.emulateMedia({ colorScheme });
      for (const width of [360, 390, 430]) for (const size of [100, 125]) {
        await reopened.setViewportSize({ width, height: 800 });
        await reopened.evaluate(value => document.documentElement.style.setProperty("font-size", value + "%", "important"), size);
        await reopened.waitForFunction(px => getComputedStyle(document.documentElement).fontSize === px,
          size === 100 ? "16px" : "20px");
        await reopened.waitForFunction(theme => document.documentElement.classList.contains(theme), colorScheme);
        await reopened.evaluate(() => document.fonts.ready);
        const title = reopened.locator(".er-practice .er-reason h3").first();
        colors.add(await title.evaluate(el => getComputedStyle(el).color));
        ratios.push(await checkReadability(reopened));
        assert.equal(await reopened.evaluate(() => document.documentElement.scrollWidth), width);
        if (width === 390 && size === 125) await capture(reopened, "ertelenen-" + colorScheme);
      }
    }
    assert.ok(colors.size >= 2);
    console.log("PASS contrast and width", ratios.length, "minimum ratio", Math.min(...ratios).toFixed(2));
    console.log("PASS deferred node after closing both contexts, fresh question from plan");
    assert.deepEqual(row.writes, ["practice_exam_attempts","exam_path_insert_after"]);
    assert.deepEqual(row.billingWrites, []);
    assert.equal(row.tables.practice_exam_attempts[0].score, 0);
    console.log("PASS same stem, different options, reversed grading, zero balance/score changes");
  } catch (error) {
    for (const page of pages) if (!page.isClosed()) console.log("STOP", page.url(), (await page.locator("body").innerText()).slice(-490));
    throw error;
  } finally {
    for (const page of pages) if (!page.isClosed()) await page.context().close();
  }
}
