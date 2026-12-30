// node tests/local/student-route.mjs --review-cards with a loopback-only Next build.
// Real PDF text, exam review, saved card and rating endpoint. Synthetic records, auth and Web Speech.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";

const endpoint = "/api/learning/flashcards/review";
const day = n => new Date(Date.now() + n * 86400000 + 3 * 3600000).toISOString().slice(0, 10);
const file = "Biyoloji-Fotosentez-ve-Solunum.pdf";
const topic = "Fotosentezin Evreleri";

function seed(row, index, text) {
  const { tables, user, prep, wallet } = row;
  const owner = { user_id: user.id };
  const exam_id = randomUUID(), attempt_id = randomUUID(), document_id = prep.document_id;
  const now = new Date().toISOString();
  Object.assign(wallet, { balance: 0, period_credits: 0 });
  Object.assign(prep, { exam_date: day(4), title: "Biyoloji sınavı" });
  Object.assign(tables.documents[0], { file_name: file, status: "completed", mime_type: "application/pdf" });
  tables.document_pages = [{ document_id, page_number: 2, clean_text: text }];
  const cards = [
    ["Işığa bağımlı evrenin gerçekleştiği zar hangisidir?", "Tilakoit zarı"],
    ["Calvin döngüsü kloroplastın hangi bölümünde gerçekleşir?", "Stroma"],
  ].map(([front_text, back_text], sort_order) => ({ id: randomUUID(), front_text, back_text, sort_order }));
  const set = { ...owner, id: randomUUID(), document_id, title: topic, flashcards: cards };
  tables.flashcard_sets = [set];
  row.cardWrites = [];
  tables.flashcard_reviews = cards.map(card => ({
    ...owner, card_source: "studio", card_key: "studio:" + set.id + ":" + card.id,
    ease: 2.5, reps: 2, interval_days: 8, lapses: 0, last_reviewed_at: day(-10) + "T09:00:00+03:00",
    due_at: day(-2) + "T09:00:00+03:00",
  }));
  tables.practice_exams = [{ ...owner, id: exam_id, exam_prep_id: prep.id, title: "Biyoloji denemesi", started_at: now }];
  tables.practice_exam_attempts = [{ ...owner, exam_id, id: attempt_id, completed_at: now, score: 0, analysis: null }];
  const q = { id: randomUUID(), exam_id, topic_label: topic, topic_id: tables.exam_prep_topics[0].id,
    question_type: "mcq", source_document_id: document_id, source_page: 2, sort_order: 0,
    options: cards.map(c => c.back_text), correct_answer: cards[index].back_text,
    question_text: index ? "Işıktan bağımsız tepkimeler nerede gerçekleşir?" : "Işığa bağımlı tepkimeler nerede gerçekleşir?" };
  tables.practice_exam_questions = [q];
  tables.practice_exam_item_reviews = [{ id: randomUUID(), attempt_id, question_id: q.id,
    user_answer: cards[1 - index].back_text, is_correct: false, verdict: "yanlis", liked: false,
    explanation: index ? "Calvin döngüsü stromada gerçekleşir." : "Işığa bağımlı evre tilakoit zarında gerçekleşir." }];
  return { row, set, card: cards[index], path: row.path + "/deneme/" + exam_id + "/incele?filtre=yanlis" };
}

export async function checkReviewCards({ browser, base, api, fixture, activate }) {
  const task = getDocument({ data: new Uint8Array(await readFile("tests/fixtures/feature-audit/" + file)), useSystemFonts: true });
  const pdf = await task.promise;
  const text = (await (await pdf.getPage(2)).getTextContent()).items.map(i => i.str).join(" ").replace(/\s+/gu, " ");
  await task.destroy();
  assert.ok(text.includes(topic) && text.includes("Işığa bağımlı tepkimeler (tilakoit zarı)") && text.includes("Calvin döngüsü (stroma)"));
  const large = process.argv.includes("--large");
  const owners = [0, 1].map(i => seed(fixture({ label: topic }, 501 + i), i, text));
  // Both accounts are in the same fake tables. A service read must still filter by owner.
  for (const name of ["flashcard_sets", "flashcard_reviews", "exam_preps", "documents", "document_pages"]) {
    const shared = owners.flatMap(o => o.row.tables[name]);
    for (const o of owners) o.row.tables[name] = shared;
  }
  const history = owners[0].row.tables.flashcard_reviews;
  const due = [];
  for (const [i, { row, set, card, path }] of owners.entries()) {
    const baseHistory = structuredClone(history);
    const prior = structuredClone(row.tables.practice_exam_item_reviews);
    activate(row);
    const ctx = await browser.newContext({ viewport: large ? { width: 430, height: 932 } : { width: i ? 390 : 360, height: i ? 844 : 800 },
      isMobile: true, hasTouch: true, reducedMotion: "reduce", colorScheme: i ? "dark" : "light", serviceWorkers: "block" });
    try {
      const errors = [], requests = [];
      await ctx.addCookies([row.cookie]);
      await ctx.route("**/*", route => {
        const req = route.request(), { origin, pathname } = new URL(req.url());
        if (![base, api].includes(origin)) return route.abort();
        if (pathname === "/api/consent/cookies") return route.fulfill({ json: { ok: true } });
        if (pathname === "/api/consent/status") return route.fulfill({ json: { ok: true, missing: [], ageNeeded: false, safetyAsk: false } });
        if (req.method() === "POST" && pathname === endpoint) requests.push(req.postDataJSON());
        else if (req.method() === "POST" && pathname.startsWith("/api/")) {
          errors.push(pathname);
          return route.abort();
        }
        return route.continue();
      });
      await ctx.addInitScript(() => {
        window.spoken = [];
        const voice = { name: "test", lang: "tr-TR", localService: true };
        Object.defineProperty(window, "SpeechSynthesisUtterance", { value: class { constructor(text) { this.text = text; } } });
        Object.defineProperty(window, "speechSynthesis", { value: { getVoices: () => [voice], cancel() {},
          speak: u => window.spoken.push(u.text) } });
      });
      const page = await ctx.newPage();
      page.on("pageerror", e => errors.push(e.message));
      page.setDefaultTimeout(9000);
      const button = name => page.getByRole("button", { name, exact: true });
      const capture = async name => {
        if (process.env.CP_CAPTURE) await page.screenshot({ path: join(process.env.CP_CAPTURE, i + "-" + name + ".png") });
      };
      const inspect = async () => {
        await page.locator(".er-proposal").getByText(topic, { exact: true }).waitFor();
        if (large) {
          await page.evaluate(() => { document.documentElement.style.fontSize = "125%"; });
          await page.waitForFunction(() => getComputedStyle(document.documentElement).fontSize === "20px" &&
            !document.getAnimations().some(a => a instanceof CSSTransition && a.transitionProperty === "font-size"));
        }
        await page.evaluate(() => document.fonts.ready);
        await button("İncele").tap();
        await page.getByText("Yanlış", { exact: true }).first().waitFor();
      };
      await page.goto(base + path);
      await button("Reddet").tap();
      await inspect();
      await capture("review");
      const offer = page.getByRole("button", { name: /Kayıtlı kartı çalış/ });
      assert.equal(await offer.count(), 1);
      await offer.tap();
      const flip = button("Kartı cevaba çevir");
      await flip.waitFor();
      assert.equal(await page.getByText(file + " · s. 2", { exact: true }).count(), 1);
      assert.ok(await page.getByText(card.front_text, { exact: true }).isVisible());
      assert.equal(await page.getByText(set.flashcards[1 - i].front_text, { exact: true }).count(), 0);
      await button("Dinle · cihaz sesi").tap();
      await page.waitForFunction(() => window.spoken.length === 1);
      assert.equal(await page.evaluate(() => window.spoken[0]), card.front_text);
      const contrast = await page.locator(".cs-flashcard-face--front").evaluate(el => {
        const luminance = color => color.match(/[0-9]+/g).slice(0, 3).reduce((v, n, i) => {
          const c = Number(n) / 255;
          return v + [0.2126, 0.7152, 0.0722][i] * (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
        }, 0);
        const bg = luminance(getComputedStyle(el).backgroundColor);
        return Math.min(...Array.from(el.querySelectorAll("span"), span => {
          const fg = luminance(getComputedStyle(span).color);
          return (Math.max(fg, bg) + 0.05) / (Math.min(fg, bg) + 0.05);
        }));
      });
      assert.ok(contrast >= 4.5, "Card contrast " + contrast);
      assert.ok(await page.locator(".er-flow").evaluate(el => el.scrollWidth <= el.clientWidth + 1));
      await capture("front");
      await flip.tap();
      const face = button("Kartı soruya çevir");
      await face.evaluate(el => el.scrollIntoView({block:"center", behavior:"instant"}));
      assert.equal(await page.locator(".cs-flashcard-face--back").getAttribute("aria-hidden"), "false");
      assert.ok(await page.getByText(card.back_text, { exact: true }).isVisible());
      await button("Dinle · cihaz sesi").tap();
      await page.waitForFunction(() => window.spoken.length === 2);
      assert.equal(await page.evaluate(() => window.spoken[1]), card.back_text);
      await capture("back");
      assert.equal(requests.length, 0);
      const knew = i === 1;
      const rect = await face.boundingBox();
      const x = Math.round(rect.x + rect.width / 2), y = Math.round(rect.y + rect.height / 2);
      const cdp = await ctx.newCDPSession(page);
      const saved = page.waitForResponse(r => r.url() === base + endpoint);
      for (const [type, dx] of [["touchStart", 0], ["touchMove", knew ? 86 : -86], ["touchEnd", 0]]) {
        await cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x: x + dx, y }] });
      }
      const response = await saved;
      assert.equal(response.status(), 200, await response.text());
      const next = day(knew ? 3 : 1);
      assert.deepEqual(await response.json(), { dueOn: next });
      assert.deepEqual(requests, [{ cardId: card.id, setId: set.id, examId: row.prep.id, knew }]);
      await page.locator('summary time[datetime="' + next + '"]').waitFor();
      if (!knew) {
        await flip.tap();
        await button("Hatırladım").tap();
      }
      await page.getByText("Deste kapandı.", { exact: true }).waitFor();
      await capture("complete");
      await button("Bir tur daha").tap();
      await flip.tap();
      await button(knew ? "Tekrar" : "Hatırladım").tap();
      await button("Soruya dön").tap();
      await offer.waitFor();
      assert.equal(requests.length, 1);
      await offer.tap();
      await flip.waitFor();
      assert.equal(await page.locator("summary time").getAttribute("datetime"), next);
      await button("Soruya dön").tap();
      const copy = structuredClone(history);
      const post = (body, date = day(0)) => page.evaluate(async ([url, payload, date]) => {
        const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json", ...(date && { "X-Card-Review-Day": date }) }, body: JSON.stringify(payload) });
        return [r.status, await r.json()];
      }, [endpoint, body, date]);
      assert.equal((await post(requests[0], ""))[0], 428);
      assert.deepEqual(await post({ ...requests[0], knew: !knew }), [200, { dueOn: next }]);
      const other = owners[1 - i];
      assert.equal((await post({ ...requests[0], cardId: other.card.id, setId: other.set.id }))[0], 404);
      assert.equal((await post({ ...requests[0], examId: other.row.prep.id }))[0], 404);
      const speechCount = await page.evaluate(() => window.spoken.length);
      await page.reload();
      if (await button("Reddet").count()) await button("Reddet").tap();
      await inspect();
      await offer.tap();
      await flip.waitFor();
      assert.equal(await page.locator("summary time").getAttribute("datetime"), next);
      await flip.tap();
      const replay = page.waitForResponse(r => r.url() === base + endpoint);
      await button(knew ? "Tekrar" : "Hatırladım").tap();
      const answer = await replay;
      assert.equal(answer.status(), 200);
      assert.deepEqual(await answer.json(), { dueOn: next });
      assert.equal(requests.length, 5); // two UI passes, one replay, two rejected ownership probes
      assert.deepEqual(history, copy);
      const key = "studio:" + set.id + ":" + card.id;
      assert.deepEqual(row.cardWrites, [key]);
      assert.equal(history.find(item => item.card_key === key).last_rating, knew ? "knew" : "missed");
      const untouched = rows => rows.filter(r => r.card_key !== key);
      assert.deepEqual(untouched(history), untouched(baseHistory));
      assert.deepEqual(row.tables.practice_exam_item_reviews, prior);
      assert.equal(row.wallet.balance, 0);
      assert.deepEqual(row.billingWrites, []);
      assert.deepEqual(row.writes, []);
      assert.deepEqual(errors, []);
      due.push(next);
      console.log("K050", i, card.back_text, { exam: row.prep.exam_date, next, knew, contrast, writes: row.cardWrites.length,
        requests: requests.length, wallet: row.wallet.balance, billing: row.billingWrites.length, simulatedSpeech: speechCount });
    } finally {
      await ctx.close();
    }
  }
  assert.ok(due[0] < due[1] && due[1] < owners[1].row.prep.exam_date);
}
