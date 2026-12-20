import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

// Next SSR and the exam node API run unmodified. The local server provides
// synthetic Auth, PostgREST, time and consent status, without paid services.
export async function runPractice({ browser, base, api, nodeApi, state, subject, index, time, setTime, closed, db, definition }) {
  const { path, lessonPath, cookie, attempt } = state;
  const context = await browser.newContext({ viewport: { width: subject.width, height: 800 }, serviceWorkers: "block" });
  const errors = [];
  const post = (data) => context.request.post(base + nodeApi, { headers: { Origin: base }, maxRedirects: 0, data });
  const baseTurn = { prepId: state.prep.id, nodeId: state.node.id, attemptId: attempt.id,
    generationId: attempt.generation_id, lessonFormat: 3, action: "grade-check",
    clientRequestId: randomUUID(), lessonTurn: { action: "next", revision: 0 } };
  await context.addInitScript(() => {
    // Observe the real offline media element. Do not substitute a player or a clock.
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function (...args) {
      this.addEventListener("playing", () => {
        if (this.currentSrc.startsWith("blob:") && this.duration > 1) window.recordedClipPlaying = true;
      }, { once: true });
      return play.apply(this, args);
    };
  });
  let boardDown = false;
  let lastSubmit;
  let lostSubmit;
  await context.route("**/*", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (![base, api].includes(url.origin)) return route.abort();
    if (url.pathname === "/api/consent/status") {
      return route.fulfill({ json: { ok: true, missing: [], ageNeeded: false, safetyAsk: false } });
    }
    if (url.pathname === "/api/credits/wallet" && request.method() === "GET") {
      // The header reads a wallet even on ordinary navigation. Serve the synthetic summary locally.
      return route.fulfill({ json: { ok: true, wallet: state.wallet } });
    }
    if (/^\/api\/learning\/board|^\/api\/e2e|^\/api\/credits/.test(url.pathname)) {
      errors.push(url.pathname);
      return route.abort();
    }
    if (url.pathname === nodeApi) {
      const input = request.postDataJSON();
      if (!["resume", "grade-check"].includes(input.action)) {
        errors.push(input.action);
        return route.abort();
      }
      if (input.lessonTurn?.action === "board" && index === 1) {
        boardDown = true;
        return route.fulfill({ status: 503, json: { error: "offline" } });
      }
      if (input.lessonTurn?.action === "submit") {
        lastSubmit = input;
        if (index === 0 && !lostSubmit) {
          // Deliver the POST once, then lose only its response. The UI must retry the same request.
          lostSubmit = input;
          const saved = await route.fetch({ maxRedirects: 0 });
          if (saved.status() !== 200) errors.push("First submission failed " + saved.status());
          return route.abort("connectionreset");
        }
      }
    }
    return route.continue();
  });
  const page = await context.newPage();
  page.setDefaultTimeout(14000);
  context.on("page", (tab) => tab.on("pageerror", (e) => errors.push(e.message)));
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("response", (res) => {
    if (res.url() === base + nodeApi && res.status() >= 400) console.log("node", res.status(), res.request().postDataJSON().lessonTurn);
  });
  const click = (name) => page.getByRole("button", { name, exact: true }).click();
  const see = (text) => page.getByText(text, { exact: false }).first().waitFor();
  // BoardBody may split a math solution into separate paragraphs.
  const seeSolution = async () => {
    const solution = page.locator(".lp-step .als-example .als-solution");
    await solution.waitFor();
    assert.equal((await solution.innerText()).replace(/\s+/g, " ").trim(), "Çözüm " + subject.solution);
  };
  const input = page.locator(".lp-step textarea");
  const answer = async (text) => {
    await input.fill(text);
    await click("Yanıtı kontrol et");
  };
  const daily = page.getByRole("link", { name: /Bugünün uygulaması/ });
  try {
    assert.ok([401, 403].includes((await post(baseTurn)).status()));
    await context.addCookies([cookie]);
    await page.goto(base + "/ogretmen");
    assert.equal(new URL(page.url()).pathname, "/ogretmen");
    assert.equal(await daily.count(), 0);
    await page.locator('a[href="' + path + '"]:visible').first().click();
    await page.waitForURL(base + path);
    await page.locator('a[href="' + lessonPath + '"]:visible').first().click();
    await page.waitForURL(base + lessonPath);
    await see(subject.intro);
    if (closed) {
      assert.equal(await page.locator(".lp-step").count(), 0);
      assert.equal((await post(baseTurn)).status(), 404);
      for (const pathname of ["/e2e/fotosentez", "/e2e/fotosentez/dugum/ders", "/api/e2e/fotosentez?clip=0"]) {
        assert.equal((await context.request.get(base + pathname, { maxRedirects: 0 })).status(), 404);
      }
      console.log("PASS default closed: ordinary V3, no opt-in via body, standalone fixture and clips unavailable");
      return;
    }
    await page.locator(".lp-step").waitFor();
    assert.equal(await input.count(), 0);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    if (index === 0) {
      const pdf = page.getByRole("link", { name: /pdf · s. 1/ });
      assert.equal(await pdf.getAttribute("href"), definition.sourceHref + "#page=1");
      assert.equal((await context.request.get(base + definition.sourceHref)).status(), 200);
      const opened = page.waitForResponse((r) => r.url() === base + nodeApi && r.request().postDataJSON().lessonTurn?.action === "board");
      await click("Tahtada anlat");
      const response = await opened;
      assert.equal(response.status(), 200);
      const { board } = await response.json();
      assert.equal(Object.keys(board.clips).length, board.model.speech.length);
      assert.ok(board.model.speech.length >= 3);
      await page.locator("[data-board-caption]").waitFor();
      await page.waitForFunction(() => window.recordedClipPlaying);
      await click("Duraklat");
      await click("Oynat");
      await click("Diğer seçenekler");
      await page.locator("[data-board-replay]").click();
      await page.locator("[data-board-transcript]").click();
      await page.locator(".cx-board-transcript").waitFor();
      await page.keyboard.press("Escape");
      await page.locator(".lp-board").waitFor({ state: "hidden" });
      assert.equal(page.url(), base + lessonPath);
      await see(subject.intro);
      console.log("PASS owned lesson board, recorded tracks, captions, replay, transcript, keyboard close on same node");
    } else if (index === 1) {
      await click("Tahtada anlat");
      await see("Tahta açılamadı");
      assert.ok(boardDown);
      await see(subject.intro);
    } else {
      assert.equal(await page.getByRole("button", { name: "Tahtada anlat" }).count(), 0);
      for (const field of ["generationId", "attemptId", "prepId", "nodeId"]) {
        const invalid = await post({ ...baseTurn, [field]: randomUUID() });
        assert.equal(invalid.status(), 404, field);
      }
      const refs = state.tables.exam_prep_topics[0].source_refs;
      state.tables.exam_prep_topics[0].source_refs = [];
      assert.equal((await post(baseTurn)).status(), 404);
      state.tables.exam_prep_topics[0].source_refs = refs;
    }
    await click("Devam et");
    await seeSolution();
    assert.equal(await input.count(), 0);
    if (index === 1) {
      await page.goBack();
      await page.waitForURL(base + path);
      await page.locator('a[href="' + lessonPath + '"]:visible').first().waitFor();
      await page.goForward();
      await seeSolution();
    }
    await page.reload();
    await seeSolution();
    await click("Devam et");
    await see(definition.apply.check.prompt);
    assert.equal(await page.getByRole("button", { name: "Tahtada anlat" }).count(), 0);
    assert.equal(await page.locator(".lp-step article a:not(.als-icon)").count(), 0);
    const first = ["Kırmızı ışık yansır.", "5", "Olay sırasında yazılmıştır."][index];
    await input.fill(first);
    await page.reload();
    await see(definition.apply.check.prompt);
    await page.waitForFunction((text) => document.querySelector(".lp-step textarea")?.value === text, first);
    let other;
    if (index === 1) {
      other = await context.newPage();
      await other.goto(base + lessonPath);
      await other.locator(".lp-step textarea").fill("2");
    }
    await click("Yanıtı kontrol et");
    if (index === 0) {
      await see("Kayıt doğrulanamadı");
      assert.equal(await input.inputValue(), first);
      await click("Yanıtı kontrol et");
      await see(definition.repairs[0].text);
      assert.deepEqual(lastSubmit, lostSubmit);
      console.log("PASS lost response after save, visible warning, retained answer, identical retry");
      assert.equal(await page.getByText(definition.repairs[1].text).count(), 0);
      const repair = page.waitForResponse((r) => r.url() === base + nodeApi && r.request().postDataJSON().lessonTurn?.action === "board");
      await click("Bu kısmı tahtada gör");
      const { board } = await (await repair).json();
      assert.equal(board.model.speech.length, 1);
      await page.locator("[data-board-caption]").waitFor();
      await page.getByRole("dialog").getByRole("button", { name: "Kapat", exact: true }).click();
      await click("Yeni örneği dene");
      await see(definition.retry.check.prompt);
      assert.equal(await page.getByText(definition.repairs[0].text).count(), 0);
      await answer("Mavi ışık soğurulur, az ışık yansır.");
      await see("Kısa tekrardan sonra");
    } else {
      await see("İlk uygulamayı");
    }
    await see("Ders tamamlandı");
    assert.equal(await page.getByText(/Sınava hazırsın/i).count(), 0);
    const acceptedSubmit = lastSubmit;
    assert.ok(acceptedSubmit);
    if (other) {
      await other.getByRole("button", { name: "Yanıtı kontrol et" }).click();
      await other.getByText(/üzerine yazılmadı/).waitFor();
      await other.getByRole("link", { name: "Güncel adıma dön" }).click();
      await other.getByText("Ders tamamlandı").waitFor();
      assert.notEqual(lastSubmit.clientRequestId, acceptedSubmit.clientRequestId);
      assert.equal((await post(lastSubmit)).status(), 409);
      await other.close();
      console.log("PASS board 503, quiet text, back/forward, stale second tab rejected");
    }
    const where = " WHERE attempt_id='" + attempt.id + "'";
    const due = db ? Number(db.sql("SELECT ceil(extract(epoch FROM due_at)*1000) FROM lesson_practice_turns" +
      where + " AND phase='result' AND due_at=occurred_at+interval '24 hours'")) : time + 86400000;
    assert.ok(due > 0);
    assert.equal(await page.locator(".lp-step time").getAttribute("datetime"), new Date(due).toISOString());
    if (db) {
      db.restart();
      console.log("PASS database restarted before retry", subject.label);
    } else await setTime(due - 1);
    const repeated = await post(acceptedSubmit);
    assert.equal(repeated.status(), 200);
    const previous = (await repeated.json()).practice;
    assert.equal(previous.dueAt, due);
    assert.equal(previous.phase, "result");
    assert.equal(previous.prompt, undefined);
    await page.getByRole("link", { name: "Ana sayfaya dön" }).click();
    await page.waitForURL(base + "/ogretmen");
    assert.equal(await daily.count(), 0);
    if (db) {
      // Age this synthetic attempt only. The server and database clocks are never overridden.
      db.sql("UPDATE lesson_practice_turns SET occurred_at=occurred_at-interval '24 hours'," +
        "due_at=due_at-interval '24 hours'" + where);
    } else await setTime(due);
    if (index === 2) {
      const topic = state.tables.exam_prep_topics[0];
      const refs = topic.source_refs;
      topic.source_refs = [{ ...refs[0], pages: [99] }];
      await page.reload();
      assert.equal(await daily.count(), 0);
      topic.source_refs = refs;
      console.log("PASS daily link withheld when the source page no longer matches");
    }
    await page.reload();
    assert.equal(await daily.getAttribute("href"), lessonPath);
    await daily.click();
    await see(definition.transfer.check.prompt);
    assert.equal(await input.inputValue(), "");
    assert.equal(await page.locator(".lp-step article a:not(.als-icon)").count(), 0);
    assert.equal(await page.getByRole("button", { name: /tahta|öğretmenle konuş|dinle/i }).count(), 0);
    await answer(["Yeşil filtre, çünkü yeşil daha çok yansır.", "24", "O dönemde tutulmuştur."][index]);
    await see("Konu özeti");
    await see("En az 24 saat sonra");
    assert.equal(await page.getByText(/Sınava hazırsın/i).count(), 0);
    await page.getByRole("link", { name: "Ana sayfaya dön" }).click();
    await page.waitForURL(base + "/ogretmen");
    assert.equal(await daily.count(), 0);
    assert.deepEqual(errors, []);
    assert.deepEqual(state.billingWrites, []);
    console.log("PASS", subject.label, subject.width, "ordinary entry, two reloads, open answer, retry idempotency, due +24h, new question, topic only");
  } catch (error) {
    console.log(page.url(), errors, (await page.locator("body").innerText()).slice(0, 510));
    throw error;
  } finally {
    await context.close();
  }
}
