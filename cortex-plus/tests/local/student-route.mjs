/**
 * Production Next, synthetic Supabase HTTP boundary, no real sign-in or model.
 * Build with the local-only URL and keys from the review notes before running.
 */
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { existsSync, readdirSync } from "node:fs";
import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { runUploads, attachUploads } from "./upload-route.mjs";
import { runGeneral } from "./general-route.mjs";
import { runPractice } from "./practice-route.mjs";
import { createServer, request as localRequest } from "node:http";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { setTimeout as delay } from "node:timers/promises";
import { chromium } from "playwright";

const host = "127.0.0.1";
const api = "http://127.0.0.1:3177";
const base = "http://127.0.0.1:3178";
const nodeApi = "/api/learning/exam-prep/node";
const key = "local-test-only";
const id = (n) => "00000000-0000-4000-8000-" + String(n).padStart(12, "0");
const now = new Date().toISOString();
const subjects = [
  {
    label: "Kesirler", width: 360, intro: "Payda, bütünün kaç eş parçaya ayrıldığını anlatır.",
    problem: "Sekiz eş dilimden üçünü aldın. Payda kaçtır?", solution: "Sekiz eş parça vardır. Bu yüzden payda 8 olur.",
    prompt: "Beş eş parçadan ikisi boyanırsa payda kaçtır?", options: ["Beş", "İki", "Üç", "Yedi"],
    explanation: "Bütün beş eş parçaya ayrıldığı için payda beştir.", choice: 0,
  },
  {
    label: "Tarihî kaynaklar", width: 390, intro: "Birinci el kaynak, incelenen dönemde oluşturulmuş bir kanıttır.",
    problem: "Bir seyyahın kendi günlüğü nasıl bir kaynaktır?", solution: "Gördüklerini o gün yazdığı için birinci el kaynaktır.",
    prompt: "Bir savaşın yaşandığı yıldan hangi kayıt birinci el kaynaktır?",
    options: ["Asker mektubu", "Güncel ders kitabı", "Modern roman", "Yeni belgesel"],
    explanation: "Asker mektubu olay sırasında yazılmıştır. Güncel kitap daha sonra derlenmiştir.", choice: 1,
  },
  {
    label: "Fotosentez", width: 360, intro: "Beyaz ışıkta yaprak kırmızı ve mavi ışığı soğurur, yeşili daha çok yansıtır.",
    problem: "Beyaz ışıkta yaprak neden yeşil görünür?", solution: "Göze daha çok yeşil ışık ulaşır.",
    prompt: "Kırmızı ışıkta yaprak neden daha koyu görünür?",
    options: ["Kırmızıyı soğurur", "Kırmızıyı yayar", "Işık üretir", "Mavi ışık üretir"],
    explanation: "Kırmızı ışık büyük ölçüde soğurulur. Göze az ışık ulaşır.", choice: 0,
  },
];

function fixture(s, index, undated = false, published) {
  const user = { id: id(index + 1), email: "student" + index + "@example.test", app_metadata: { provider: "email" },
    user_metadata: voice ? { teacher_character: "duru" } : {}, aud: "authenticated", role: "authenticated", created_at: now };
  // Read-only synthetic account context. No purchase or balance RPC.
  const wallet = { user_id: user.id, balance: 100, period_credits: 100, bonus_topup_credits: 0 };
  const profile = { id: user.id, primary_role: "student", onboarding_completed_at: now, full_name: "Yerel Öğrenci" };
  const encode = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const exp = Math.floor(Date.now() / 1000) + 3600;
  const token = [encode({ alg: "HS256", typ: "JWT" }), encode({ sub: user.id, exp, role: "authenticated" }), "bG9jYWw"].join(".");
  const cookie = { url: base, name: "sb-127-auth-token", value: "base64-" + encode({
    access_token: token, refresh_token: key, expires_in: 3600, expires_at: exp, token_type: "bearer", user,
  }) };

  const ids = published ? [null, published.prepId, published.topicId, published.nodeId, published.attemptId,
    published.generationId, published.documentId, randomUUID(), randomUUID()] : [];
  const ref = (n) => ids[n] ?? id(100 * (index + 1) + n);
  const prep = { id: ref(1), user_id: user.id, title: s.label, exam_type: undated ? "local_general" : "okul", target_score: undated ? null : 75,
    active_topic_id: ref(2), created_at: now, updated_at: now, intro_completed_at: now,
    document_id: ref(6), source_document_ids: [ref(6)], learning_preferences: {}, daily_minutes: 30, hard_topics_self: [],
    exam_date: undated ? null : new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10) };
  const topic = { id: ref(2), exam_prep_id: prep.id, label: s.label, sort_order: 1, familiarity: "basics",
    document_topic_node_id: ref(7), source_refs: [{ documentId: ref(6), pages: [published?.page ?? 1] }] };
  const node = { id: ref(3), exam_prep_id: prep.id, kind: "lesson", status: "ready", title: s.label, day_index: 1,
    sort_order: 1, session_meta: { topicId: ref(7), topicTitle: s.label, sourcePages: [published?.page ?? 1] } };
  const screen = (heading, block) => ({ heading, concept: s.label, source: { file: "yerel-ornek.pdf", page: 1 }, blocks: [block] });
  const lesson = { format: 3, title: s.label, screens: [
    screen("Kısa anlatım", { type: "text", text: s.intro }),
    screen("Çözümlü örnek", { type: "example", example: { prompt: s.problem, solution: s.solution } }),
    screen("Uygulama", { type: "check", check: { type: "mcq", prompt: s.prompt,
      options: s.options, answerIndex: 0, explanation: s.explanation } }),
  ] };
  const attempt = { id: ref(4), node_id: node.id, exam_prep_id: prep.id, topic_id: topic.id, user_id: user.id,
    status: "active", payload: { type: "lesson", lesson }, generation_id: ref(5), client_request_id: ref(8),
    answers: {}, answer_meta: null, content_version: 1, difficulty: "orta", score: null, total: 1, voice_mode: false,
    updated_at: now, created_at: now, started_at: now };
  const tables = { credit_wallets: [wallet], profiles: [profile], exam_preps: [prep], exam_prep_nodes: [node], exam_prep_topics: [topic],
    exam_prep_node_attempts: [attempt], document_topic_nodes: [{ id: ref(7), document_id: ref(6), label: s.label }],
    documents: [{ id: ref(6), user_id: user.id, source_boundary_mode: "documents_only", title: "yerel-ornek.pdf" }] };
  const path = "/deneme-sinavlari/" + prep.id;
  return { user, profile, wallet, token, cookie, tables, prep, node, path, lessonPath: path + "/dugum/" + node.id, attempt, auth: 0, reads: 0 };
}

const preferences = process.argv.includes("--preferences");
const visual = process.argv.includes("--lesson-control");
const voice = process.argv.includes("--voice");
const postgres = process.argv.includes("--practice-db");
const resumePdf = process.argv.includes("--resume-pdf");
const reviewDevices = process.argv.includes("--review-devices");
const reviewCards = process.argv.includes("--review-cards");
const upload = reviewCards || reviewDevices || resumePdf || process.argv.includes("--upload");
const general = upload || process.argv.includes("--general");
const integrated = general || postgres || process.argv.includes("--practice");
let db;
const closed = process.argv.includes("--closed");
const runId = randomUUID();
const dir = resolve(tmpdir(), "cp-practice-" + runId);
const readJson = async (name) => JSON.parse(await readFile(name, "utf8"));
const time = Date.parse("2026-12-18T09:00:00Z");
const setTime = (value) => writeFile(resolve(dir, "clock.json"), JSON.stringify(value));
let state;

async function preparePractice() {
  await mkdir(dir, { mode: 0o700 });
  const contracts = general ? [] : await readJson("tests/fixtures/lesson-practice.json");
  const pilot = general ? await readJson("tests/fixtures/general-lesson.json") : null;
  const records = (pilot ? [pilot] : [subjects[2], subjects[0], subjects[1]]).map((subject, index) => {
    const row = fixture(subject, index + 10, general);
    row.billingWrites = [];
    const a = row.attempt;
    const content = pilot?.definition ?? contracts[index];
    const lesson = a.payload.lesson;
    row.tables.documents[0].title = content.file;
    lesson.screens = lesson.screens.slice(0, 2).map((screen) => ({
      ...screen, concept: content.concept, source: { file: content.file, page: content.page },
    }));
    const definition = { ...content, userId: row.user.id, prepId: row.prep.id, nodeId: row.node.id,
      attemptId: a.id, generationId: a.generation_id, topicId: a.topic_id, documentId: row.prep.document_id };
    return { row, subject, definition };
  });
  await writeFile(resolve(dir, "lessons.json"), JSON.stringify(records.map((r) => r.definition)));
  if (general) return records; // No unrelated voice recordings or remote audio.
  for (const [i, line] of (await readJson("src/app/e2e/fotosentez/lines.json")).entries()) {
    const mp3 = await readFile("tests/fixtures/fotosentez/" + i + ".mp3", "base64");
    const name = createHash("sha256").update(line.text).digest("hex");
    await writeFile(resolve(dir, name + ".clip"), JSON.stringify({ durationMs: line.durationMs, mp3 }));
  }
  return records;
}

const mock = createServer(async (req, res) => {
  const url = new URL(req.url, api);
  const table = url.pathname.split("/").at(-1);
  const send = (value, status = 200) => {
    res.writeHead(status, { "content-type": "application/json", "access-control-allow-origin": base,
      "access-control-allow-headers": "authorization,apikey,x-client-info,content-type,prefer,accept-profile" });
    res.end(JSON.stringify(value));
  };
  // The browser can only connect to its own loopback origin under the
  // production CSP. Keep auth, DB and object storage here. Forward the
  // remaining application routes to the fixed local Next listener only.
  if (upload && state?.pdfRequest && !/^\/(auth|rest|storage)\/v1\//.test(url.pathname)) {
    const forward = localRequest({ hostname: host, port: 3178, path: url.pathname + url.search,
      method: req.method, headers: req.headers }, response => {
      res.writeHead(response.statusCode, response.headers);
      response.pipe(res);
    });
    forward.on("error", () => res.headersSent ? res.destroy() : send({ error: "next_unavailable" }, 502));
    return req.pipe(forward);
  }
  if (upload && state?.pdfRequest && url.pathname.startsWith("/storage/v1/object/upload/sign/documents/")) {
    try {
      assert.equal(req.method, "PUT");
      const body = await new Request(url, { method: "PUT", headers: req.headers, body: req, duplex: "half" }).formData();
      return send(await state.pdfRequest(url.pathname, body));
    } catch (error) {
      console.error("PDF fixture rejected", error.message);
      return send({ error: "bad_pdf" }, 400);
    }
  }
  if (req.method === "OPTIONS") return send(null);
  // Next açılış denetimi, test öğrencisi seçilmeden önce gelebilir.
  if (!state) return send({ error: "fixture_not_ready" }, 503);
  if (upload && state.photoRequest && req.method === "POST" &&
      ["/api/ai/solve", "/api/ai/solve/detect"].includes(url.pathname)) {
    try {
      const body = await new Request(url, { method: "POST", headers: req.headers, body: req, duplex: "half" }).formData();
      const result = await state.photoRequest(url.pathname, body);
      res.writeHead(200, { "content-type": result.type, "access-control-allow-origin": base });
      return res.end(result.body);
    } catch (error) {
      console.error("Photo fixture rejected", error.message);
      return send({ error: "bad_photo" }, 400);
    }
  }
  const { user, token, profile, wallet } = state;
  if (url.pathname === "/auth/v1/user" && req.headers.authorization === "Bearer " + token) {
    state.auth++;
    return send(user);
  }
  if (upload && state.storage && url.pathname === "/storage/v1/object/documents/" + state.storage.storage_path &&
      req.headers.apikey === key && req.method === "GET") {
    state.storage.downloads++;
    res.writeHead(200, { "content-type": "application/pdf" });
    return res.end(state.storage.buffer);
  }
  if (!url.pathname.startsWith("/rest/v1/") || req.headers.apikey !== key) return send(null, 403);
  if (reviewDevices && state.reviewWrite && ["exam_path_insert_after", "practice_exam_attempts"].includes(table) &&
      ["POST", "PATCH"].includes(req.method)) {
    let raw = "";
    for await (const part of req) raw += part;
    return state.reviewWrite(table, JSON.parse(raw), url.searchParams, send);
  }
  if (resumePdf && state.advance && req.method === "POST" && table === "complete_chat_operation") {
    let raw = "";
    for await (const part of req) raw += part;
    return state.advance(table, JSON.parse(raw), send);
  }
  if (resumePdf && table === "chat_operations" && req.method === "POST") {
    let raw = "";
    for await (const part of req) raw += part;
    const op = JSON.parse(raw);
    const entries = state.tables.chat_operations;
    if (!entries.some(entry => entry.id === op.id)) entries.push({ ...op, result: null });
    return send([]);
  }
  if (resumePdf && req.method === "POST" && /^(messages|complete_chat|save_chat)/.test(table)) {
    state.writes.push({ table });
    return send(null, 403);
  }
  if (general && !["HEAD", "GET"].includes(req.method) &&
      /^(exam_prep|create_exam|notification|send_|schedule_|mock_exam|learning_goal)/.test(table)) {
    let raw = "";
    for await (const part of req) raw += part;
    const data = JSON.parse(raw || "null");
    state.writes.push({ table, method: req.method, data });
    if (table === "exam_preps" && req.method === "PATCH") Object.assign(state.prep, data);
    if (table === "exam_prep_nodes" && req.method === "POST") {
      for (const entry of [data].flat()) state.tables.exam_prep_nodes.push({ ...entry, id: randomUUID() });
    }
    return send([]);
  }
  if (table === "lesson_practice_turn") {
    if (!db || req.method !== "POST" || req.headers.origin || req.headers["sec-fetch-site"] ||
        req.headers.authorization !== "Bearer " + key) return send(null, 403);
    // HTTP bridge for this one RPC. Authentication/other PostgREST reads stay synthetic.
    const data = [];
    for await (const part of req) data.push(part);
    const { p_identity, p_command } = JSON.parse(Buffer.concat(data));
    assert.equal(p_identity.userId, user.id);
    assert.doesNotMatch(JSON.stringify({ p_identity, p_command }), /"(text|prompt|answer|expectedPoints|dueAt|now)":/);
    return send(db.call(p_identity, p_command));
  }
  if (state.billingWrites && !["GET", "HEAD"].includes(req.method) &&
      /^(credit_|charge_|debit_|refund_user_credits|deduct_user_credits)/.test(table)) {
    // Boot-time schema-probe.ts calls both functions with a null user and no charge.
    let body = "";
    for await (const part of req) body += part;
    const p = JSON.parse(body || "{}");
    if (p.p_user_id === null && (
      (table === "credit_reserve_amount" && p.p_amount === 0 && p.p_action_code === "__schema_probe__" &&
        p.p_idempotency_key === "__schema_probe__") ||
      (table === "refund_user_credits" && p.p_reason === "schema_probe" &&
        p.p_original_idempotency_key === "__schema_probe__")
    )) {
      console.log("Synthetic schema probe rejected", table);
      return send({ message: "invalid_credit_request" }, 400);
    }
    if (resumePdf && state.advance && ["credit_reserve_amount", "credit_claim_operation"].includes(table)) {
      return state.advance(table, p, send);
    }
    state.billingWrites.push(table);
    return send(null, 403);
  }
  if (table === "current_account_active") return send(true);
  if (table === "get_session_user_context") return send({ active: true, is_admin: false, profile, wallet });
  if (table === "exam_prep_node_attempts" && req.method === "PATCH") {
    const a = state.attempt;
    const params = url.searchParams;
    if (params.get("id") !== "eq." + a.id || params.get("user_id") !== "eq." + user.id ||
        params.get("content_version") !== "eq." + a.content_version) return send([]);
    let body = "";
    for await (const part of req) body += part;
    Object.assign(a, JSON.parse(body));
    return send([{ id: a.id }]);
  }
  if (table === "exam_prep_node_attempts" && req.method === "POST") {
    let body = "";
    for await (const part of req) body += part;
    state.created = JSON.parse(body);
    return send({ id: id(932) }, 201);
  }
  if (table === "save_exam_prep_node_answers") {
    if (state.saveDown) {
      state.failedSaves++;
      return send({ message: "temporary fixture failure" }, 503);
    }
    let body = "";
    for await (const part of req) body += part;
    const p = JSON.parse(body);
    const a = state.attempt;
    if (p.p_attempt_id !== a.id || p.p_user_id !== user.id || p.p_generation_id !== a.generation_id ||
      p.p_expected_version !== a.content_version) return send({ message: "stale_version" }, 409);
    a.answers = p.p_answers;
    a.answer_meta = { cursorIndex: p.p_cursor_index };
    return send({ contentVersion: ++a.content_version, generationId: a.generation_id });
  }
  if (state.cardWrites && table === "flashcard_reviews" && req.method === "PATCH") {
    const review = state.tables.flashcard_reviews.find(row =>
      ["user_id","card_source","card_key","last_reviewed_at"].every(key => url.searchParams.get(key) === "eq." + row[key]));
    if (!review) return send(null, 409);
    let raw = "";
    for await (const part of req) raw += part;
    Object.assign(review, JSON.parse(raw));
    state.cardWrites.push(review.card_key);
    return send([review]);
  }
  if (!["HEAD", "GET"].includes(req.method)) return send([]);
  if (table === "feature_flags") return send([{ enabled: url.searchParams.get("key") === "eq.pdf_learning_v2" ||
    ((voice || state.chat) && url.searchParams.get("key") === "eq.teacher.v2"), metadata: {} }]);
  if (upload && state.uploads) attachUploads(dir, state, fixture);
  let rows = state.tables[table] ?? [];
  for (const [field, expr] of url.searchParams) {
    if (state.cardWrites && table === "flashcard_sets" && field === "flashcards.id" && expr.startsWith("eq.")) {
      rows = rows.filter(row => row.flashcards.some(card => card.id === expr.slice(3)));
      continue;
    }
    if (expr === "is.null") rows = rows.filter(row => row[field] == null);
    if (expr.startsWith("eq.")) rows = rows.filter((row) => String(row[field]) === expr.slice(3));
    if (expr.startsWith("neq.")) rows = rows.filter((row) => String(row[field]) !== expr.slice(4));
  }
  if (resumePdf && table === "messages" && url.searchParams.has("limit")) {
    rows = rows.slice(0, Number(url.searchParams.get("limit")));
  }
  if (table === "exam_prep_node_attempts" && rows.length) state.reads++;
  const incomplete = state.incomplete && table === "exam_prep_node_attempts" && req.headers.prefer?.includes("count=exact");
  const total = rows.length + (incomplete ? 1 : 0);
  res.setHeader("content-range", rows.length ? "0-" + (rows.length - 1) + "/" + total : "*/" + total);
  return send(req.headers.accept?.includes("vnd.pgrst.object") ? rows[0] ?? null : rows);
});

const quizQuestions = [
  ["Hangi organı inceledik?", "Yaprak", "Gövde", "Kök", "Çiçek"],
  ["Işığı soğuran pigment hangisi?", "Klorofil", "Su", "Şeker", "Nişasta"],
  ["Hangi renk daha çok yansır?", "Yeşil", "Mavi", "Mor", "Kırmızı"],
  ["Bitki hangi gazı tüketir?", "Karbondioksit", "Oksijen", "Helyum", "Hidrojen"],
  ["Üretilen şeker hangisidir?", "Glikoz", "Laktoz", "Maltoz", "Galaktoz"],
].map(([text, ...options]) => ({ text, options, multi: false, correct: [options[0]], topic: "Fotosentez",
  explanation: "Kaynakta verilen bilgiyi kullan. " + text }));

async function finalHistory(page) {
  const { prep, tables, attempt } = state;
  const sections = quizQuestions.map((q) => ({ heading: q.topic, check: {
    type: "mcq", prompt: q.text, options: q.options, answerIndex: 0, explanation: q.explanation,
  } }));
  // Seed one earlier completed lesson, then exercise the actual Next start handler.
  const finalNode = { ...state.node, id: id(930), kind: "final_check", sort_order: 2, title: "Son kontrol" };
  tables.exam_prep_nodes.push(finalNode);
  tables.exam_prep_lessons = [{ exam_prep_id: prep.id, topic_id: attempt.topic_id, content_json: { sections } }];
  tables.exam_prep_node_attempts.push({ ...attempt, id: id(931), status: "completed",
    answers: { lessonAnswers: [0, 0, 0, 0, 0] }, payload: { type: "lesson", lesson: { sections } } });
  const start = () => page.request.post(base + nodeApi, { headers: { Origin: base }, maxRedirects: 0, data: {
    action: "start", prepId: prep.id, nodeId: finalNode.id, clientRequestId: id(934), lessonFormat: 3,
  } });
  state.incomplete = true;
  const unavailable = await start();
  assert.equal(unavailable.status(), 200);
  const blocked = (await unavailable.json()).payload;
  assert.equal(blocked.reason, "history_unavailable");
  assert.equal(blocked.locked, true);
  assert.equal(blocked.scoreMeasured, false);
  assert.equal(state.created, undefined);
  state.incomplete = false;
  const res = await start();
  const body = await res.json();
  assert.equal(res.status(), 200, JSON.stringify(body).slice(0, 300));
  assert.equal(body.payload.reason, "insufficient_coverage");
  assert.equal(body.payload.type, "practice_empty");
  assert.equal(body.payload.scoreMeasured, false);
  assert.equal(state.created.payload.scoreMeasured, false);
  assert.equal(state.created.payload.questions, undefined);
  console.log("PASS final start: truncated history locked, all five embedded checks seen, insufficient coverage, no score");
}

async function quizRecovery(page) {
  const click = (name) => page.getByRole("button", { name }).click();
  for (const answer of [/Yaprak/, /Klorofil/]) {
    await click(answer);
    await click(/Kontrol et/);
    await click(/Devam et|Sonraki soru/);
  }
  const q3 = page.getByText(quizQuestions[2].text);
  const policy = page.getByRole("heading", { name: "Çerez politikası", exact: true });
  await q3.waitFor();
  const a = state.attempt;
  await page.waitForFunction((key) => !localStorage.getItem(key), "cp:attempt:" + a.id);
  assert.equal(a.answer_meta.cursorIndex, 2);
  assert.deepEqual(a.answers.__locked, ["0", "1"]);
  await page.getByRole("link", { name: "Çerez Politikası", exact: true }).click();
  await page.waitForURL(base + "/cerez-politikasi");
  await policy.waitFor();
  await page.goBack();
  await q3.waitFor();
  await page.goForward();
  await page.waitForURL(base + "/cerez-politikasi");
  await policy.waitFor();
  await page.goBack();
  await q3.waitFor();
  // The route permits 16 requests/minute per student. Keep its limiter intact.
  // Start the repeated outage/reload requests in the next real window.
  console.log("PASS Q3 back and forward, waiting for the next rate-limit window");
  await delay(61000);
  const version = a.content_version;
  state.saveDown = true;
  state.failedSaves = 0;
  await click(/Yeşil/);
  await page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", { configurable: true, value: "hidden" });
    document.dispatchEvent(new Event("visibilitychange"));
    Reflect.deleteProperty(document, "visibilityState");
    document.dispatchEvent(new Event("visibilitychange"));
  });
  const warning = page.getByText(/kaydedilemedi/);
  // Production retries after 1, 3 and 8 seconds. Keep the real retry and backoff logic.
  await warning.waitFor({ timeout: 40000 });
  assert.ok(state.failedSaves > 0);
  assert.equal(a.answers[2], undefined);
  await page.reload();
  await q3.waitFor();
  await warning.waitFor({ timeout: 40000 });
  state.saveDown = false;
  await click(/Kaydı yeniden dene/);
  await warning.waitFor({ state: "hidden" });
  assert.equal(a.answer_meta.cursorIndex, 2);
  assert.deepEqual([a.answers[0], a.answers[1], a.answers[2]], ["Yaprak", "Klorofil", "Yeşil"]);
  const stale = await page.request.post(base + nodeApi, { headers: { Origin: base }, maxRedirects: 0, data: {
    prepId: state.prep.id, nodeId: state.node.id, action: "save", attemptId: a.id,
    generationId: a.generation_id, contentVersion: version, cursorIndex: 0, answers: { 2: "Mor" },
  } });
  assert.equal(stale.status(), 409);
  assert.equal(a.answers[2], "Yeşil");
  assert.equal(a.answer_meta.cursorIndex, 2);
  console.log("PASS Q3, cookie link, back/forward, visibility, save 503, reload, retry, stale 409");
}

async function exercise(browser, subject, index, quiz = false) {
  state = fixture(subject, index);
  const { path, lessonPath, prep, node, cookie } = state;
  if (quiz) {
    node.kind = "quiz";
    node.title = "Konu testi";
    state.attempt.payload = { type: "quiz", questions: quizQuestions };
    state.attempt.total = quizQuestions.length;
  }
  const context = await browser.newContext({ viewport: { width: subject.width, height: 800 }, serviceWorkers: "block",
    ...(visual ? { colorScheme: "dark", isMobile: true, hasTouch: true, reducedMotion: "reduce", deviceScaleFactor: 1,
      userAgent: subject.width === 360 ? "Mozilla/5.0 (Linux; Android 14) Chrome/129.0.0.0 Mobile CortexPlusApp/1 (android)" :
        "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Mobile/15E148 CortexPlusApp/1 (ios)" } : {}) });
  let boardDown = 0;
  const errors = [];
  await context.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if (![base, api].includes(url.origin)) return route.abort();
    if (url.pathname === "/api/consent/status") {
      return route.fulfill({ json: { ok: true, missing: [], ageNeeded: false, safetyAsk: false } });
    }
    if (url.pathname === "/api/learning/board") {
      boardDown++;
      return route.fulfill({ status: 503, json: { error: "fixture_board_offline" } });
    }
    if (url.pathname === nodeApi && !["resume", "grade-check", "answer-check", "save"].includes(route.request().postDataJSON()?.action)) {
      errors.push("unexpected node action");
      return route.abort();
    }
    return route.continue();
  });
  const page = await context.newPage();
  page.setDefaultTimeout(12000);
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("response", (res) => {
    if (res.status() >= 400 && res.url().startsWith(base)) console.log(res.status(), new URL(res.url()).pathname);
  });
  const see = (text) => page.getByText(text, { exact: false }).first().waitFor();
  const log = async () => console.log(page.url(), (await page.locator("body").innerText()).slice(0, 600),
    await page.locator("a").evaluateAll((anchors) => anchors.map((a) => a.getAttribute("href")).filter((href) => href?.includes("deneme"))));
  const capture = async (name) => {
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(500);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.screenshot({ path: resolve(process.env.CP_CAPTURE, name + "-" + subject.width + ".png"),
      animations: "disabled", caret: "hide" });
    console.log("CAP", subject.width, name, new URL(page.url()).pathname);
  };
  try {
    const guest = await context.request.get(base + path, { maxRedirects: 0 });
    assert.equal(guest.status(), 307);
    assert.equal(new URL(guest.headers().location, base).pathname, "/giris");
    await context.addCookies([cookie]);
    const checkVoice = voice ? await (await import("./voice-route.mjs")).voiceEntry(context, page, index === 0) : null;
    await page.goto(base + "/ogretmen");
    assert.equal(new URL(page.url()).pathname, "/ogretmen");
    if (checkVoice) {
      await checkVoice();
      assert.deepEqual(errors, []);
      return;
    }
    if (visual) {
      const start = page.locator('a[href="' + lessonPath + '"]:visible').first();
      await start.waitFor();
      const skip = page.getByRole("button", { name: "Sınav seçmeden devam et", exact: true });
      if (await skip.isVisible()) await skip.tap();
      await page.getByRole("button", { name: "Yeni", exact: true }).first().tap();
      await page.getByText("Sınav hazırlığı kur", { exact: true }).first().waitFor();
      await capture("choice");
      await page.getByText("Sınav hazırlığı kur", { exact: true }).first().tap();
      await page.locator(".apw-step").first().waitFor();
      await capture("upload");
      await page.goto(base + "/ogretmen");
      await start.waitFor();
      await capture("start");
      await start.tap();
    } else {
      await page.locator('a[href="' + path + '"]:visible').first().click();
      await page.waitForURL(base + path);
      await page.locator('a[href="' + lessonPath + '"]:visible').first().click();
    }
    await page.waitForURL(base + lessonPath);
    if (quiz) {
      await quizRecovery(page);
      assert.deepEqual(errors, []);
      return;
    }
    await see(subject.intro);
    if (visual) await capture("intro");
    assert.ok(state.auth && state.reads);
    const next = page.getByRole("button", { name: /Devam et/ });
    await next.click();
    await see(subject.problem);
    if (visual) await capture("example");
    await next.click();
    await see(subject.prompt);
    assert.equal(await next.count(), 0);
    if (visual) {
      await capture("apply");
    } else {
      const board = new URL("/tahta", base);
      board.search = new URLSearchParams({ hazirlik: prep.id, dugum: node.id, soru: subject.prompt });
      await page.goto(board.href);
      await see("Tahta bu sefer hazırlanamadı.");
      assert.equal(boardDown, 1);
      const close = page.getByRole("link", { name: "Kapat" });
      assert.equal(await close.getAttribute("href"), lessonPath);
      await close.focus();
      await page.keyboard.press("Enter");
      await page.waitForURL(base + lessonPath);
      await see(subject.prompt);
    }
    const graded = page.waitForResponse((res) => res.url() === base + nodeApi && res.request().postDataJSON()?.action === "grade-check");
    await page.getByText(subject.options[subject.choice], { exact: true }).first().click();
    const result = await graded;
    assert.equal(result.status(), 200);
    assert.equal(result.request().postDataJSON().attemptId, state.attempt.id);
    const verdict = subject.choice ? "Yanlış" : "Harika!";
    await see(verdict);
    if (visual) {
      await capture("result");
      await page.goBack();
      await page.waitForURL(base + "/ogretmen");
      await capture("back");
      await page.goto(base + "/tahta?" + new URLSearchParams({ hazirlik: prep.id, soru: subject.prompt }));
      await see("Tahta bu sefer hazırlanamadı.");
      await capture("board");
      await page.goto(base + "/araclar");
      await see("Bugün nasıl çalışmak istersin?");
      await capture("card");
      assert.deepEqual(errors, []);
      return;
    }
    await page.reload();
    await see(subject.prompt);
    await see(verdict);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    assert.deepEqual(errors, []);
    if (index === 2) await finalHistory(page);
    console.log("PASS", subject.label, subject.width, "SSR, board 503, keyboard, grade, reload");
  } catch (error) {
    console.log({ auth: state.auth, reads: state.reads, errors });
    await log();
    throw error;
  } finally {
    await context.close();
  }
}

for (const file of [".env", ".env.local", ".env.production", ".env.production.local"]) {
  assert.ok(!existsSync(file), "Run in an isolated checkout without " + file);
}
if (postgres) {
  assert.ok(!closed);
  db = (await import("./practice-postgres.mjs")).startPracticeDb();
}
// Never treat a previous Next process (or any unrelated service on 3178) as this run.
const portCheck = createServer();
portCheck.listen(3178, host);
await once(portCheck, "listening");
await new Promise(resolve => portCheck.close(resolve));
mock.listen(3177, host);
await once(mock, "listening");
// Chromium fetches AudioWorklet modules outside Playwright's page routing.
const probe = ".next/static/chunks/local-output-meter.js";
if (voice) await writeFile(probe, (await import("./voice-levels.mjs")).meterModule, { flag: "wx" });
const startNext = (enabled = integrated) => spawn(process.execPath, ["--import", fileURLToPath(new URL("./loopback-only.mjs", import.meta.url)),
  ...(resumePdf ? ["--import", fileURLToPath(new URL("./pdf-chat-model.mjs", import.meta.url))] : []),
  "node_modules/next/dist/bin/next", "start", "-H", host, "-p", "3178"], {
  stdio: "inherit",
  env: { PATH: process.env.PATH, NODE_ENV: "production", NEXT_TELEMETRY_DISABLED: "1",
    ...(resumePdf ? { OPENAI_API_KEY: key } : {}),
    ...(enabled ? { CORTEX_LOCAL_PRACTICE: runId } : {}),
    ...(postgres ? { CORTEX_LOCAL_PRACTICE_DB: "postgres" } : {}),
    NEXT_PUBLIC_SUPABASE_URL: api, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: key, SUPABASE_SECRET_KEY: key },
});
let next = startNext();
let browser;
async function ready() {
  for (let i = 0; i < 90; i++) {
    assert.equal(next.exitCode, null, "Next failed to start");
    if (await fetch(base + "/robots.txt").then(() => true, () => false)) return;
    await delay(150);
  }
  throw new Error("Next start timed out");
}
try {
  await ready();
  if (general) {
    assert.ok(!voice && !postgres && !closed);
    if (upload) {
      await mkdir(dir, { mode: 0o700 });
      await writeFile(resolve(dir, "lessons.json"), "[]");
      await writeFile(resolve(dir, "upload.json"), await readFile("tests/fixtures/general-lesson.json"));
      await setTime(time);
      browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
    }
    const activate = (row) => {
      state = row;
      state.writes = [];
      state.billingWrites = [];
      return row;
    };
    const runner = { base, nodeApi, time, setTime, activate,
      dated: () => fixture(subjects[0], 27),
      restart: async (enabled) => {
        const stopped = once(next, "exit");
        next.kill();
        await stopped;
        next = startNext(enabled);
        await ready();
      } };
    if (reviewCards) {
      const { checkReviewCards } = await import("./review-cards.mjs");
      await checkReviewCards({ ...runner, browser, api, fixture });
    } else if (reviewDevices) {
      const { checkReviewDevices } = await import("./review-devices.mjs");
      await checkReviewDevices({ ...runner, browser, api, fixture });
    } else if (resumePdf) {
      const { checkResume } = await import("./resume-pdf.mjs");
      await checkResume({ ...runner, browser, api, fixture });
    } else if (upload) await runUploads({ ...runner, browser, api, dir, fixture });
    else await runGeneral({ ...runner, record: (await preparePractice())[0] });
  } else if (!preferences) browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
  if (preferences) {
    assert.ok(!integrated && !voice && !closed && !visual);
    const { settingsRoute } = await import("./settings-route.mjs");
    for (const width of [360, 390, 430]) for (const large of [false, true]) {
      state = fixture(subjects[0], 73);
      state.billingWrites = [];
      await settingsRoute({ base, api, row: state, width, large });
      assert.ok(state.auth && state.reads);
      assert.deepEqual(state.billingWrites, []);
      assert.equal(state.wallet.balance, 100);
      console.log("PASS preferences", width, large ? "200%" : "100%", "no credit writes");
    }
  } else if (visual) {
    assert.ok(!integrated && !voice && !closed && process.env.CP_CAPTURE);
    for (const width of [360, 390]) await exercise(browser, { ...subjects[2], width }, width);
  } else if (process.argv.includes("--dated-stream")) {
    assert.ok(!integrated && !voice && !closed);
    const { datedStream } = await import("./dated-stream.mjs");
    for (const width of [360, 390]) {
      state = fixture(subjects[2], width);
      await datedStream({ browser, state, base, api, nodeApi, width, restart: async () => {
        const stopped = once(next, "exit");
        next.kill();
        await stopped;
        next = startNext(false);
        await ready();
      } });
    }
  } else if (voice) {
    await exercise(browser, subjects[0], 0);
    await exercise(browser, subjects[1], 1);
    await exercise(browser, subjects[0], 3);
  } else if (!general && (integrated || closed)) {
    const records = await preparePractice();
    for (const [index, record] of records.entries()) {
      if (closed && index) break;
      state = record.row;
      if (db) db.seed(record.definition, state.attempt.payload.lesson);
      else await setTime(time);
      await runPractice({ browser, base, api, nodeApi, state, index, time, setTime, closed, db,
        subject: record.subject, definition: record.definition });
      if (db) {
        assert.equal(db.sql("SELECT count(*) FROM lesson_practice_turns WHERE phase='report' AND correct AND attempt_id='" +
          state.attempt.id + "'"), "1");
        assert.equal(existsSync(resolve(dir, "clock.json")), false);
        assert.deepEqual(readdirSync(dir).filter((f) => f.endsWith(".json")), ["lessons.json"]);
        console.log("PASS database persisted one positive delayed answer for", record.subject.label);
      }
    }
  } else if (!general) {
    await exercise(browser, subjects[2], 3, true);
    for (const [index, subject] of subjects.entries()) await exercise(browser, subject, index);
  }
} finally {
  db?.close();
  await browser?.close();
  next.kill();
  if (voice) await rm(probe, { force: true });
  mock.close();
  mock.closeAllConnections();
  if (integrated || closed) await rm(dir, { recursive: true, force: true });
}
