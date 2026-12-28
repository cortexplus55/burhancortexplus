// Next + Chromium. The PDF text is real. The accounts, stored turns and PostgREST are local doubles.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";

async function readPages() {
  const bytes = await readFile("tests/fixtures/sinav-seti/AYT-Biyoloji-Insan-Fizyolojisi.pdf");
  const task = getDocument({ data: new Uint8Array(bytes), useSystemFonts: true, isEvalSupported: false });
  const pdf = await task.promise;
  try {
    assert.equal(pdf.numPages, 65);
    const pages = [];
    for (let number = 1; number <= pdf.numPages; number++) {
      const page = await pdf.getPage(number);
      const content = await page.getTextContent();
      pages.push(content.items.map(item => item.str).join(" "));
    }
    assert.match(pages[5], /Aksiyon Potansiyeli/);
    return pages;
  } finally {
    await task.destroy();
  }
}

export async function checkResume({ base, api, fixture, browser, restart, activate }) {
  const pages = await readPages();
  for (const width of [360, 390]) {
    const row = activate(fixture({}, 1200 + width));
    const userId = row.user.id, conversationId = randomUUID(), documentId = randomUUID();
    const fileName = "Fizyoloji.pdf";
    const marker = { documentId, prepId: null, sourceMode: "mixed" };
    const source = { documentId, reference: 1, documentName: fileName, pageNumber: 6, chunkId: null };
    const example = "Yarım kalan örnek (s. 6–10). Aksiyon potansiyelinde sodyum hücreye giriyor. İkinci adımda zarın iç yüzüne bakalım.";
    const common = { user_id: userId, conversation_id: conversationId, model: "local", role: "assistant" };
    const saved = { ...common, id: randomUUID(), content: example,
      citations: [source, { ...marker, kind: "typed_source", pdfIntro: true, pdfSection: 1 }] };
    const messages = [saved];
    for (let i = 0; i < (width === 390 ? 10 : 1); i++) {
      const citations = width === 390 ? [{ ...marker, kind: "voice_source" }] : [];
      messages.push({ ...common, id: randomUUID(), role: "user", content: "Biraz ara verelim.", citations },
        { ...common, id: randomUUID(), content: "İstediğin zaman dönebilirsin.", citations });
    }
    row.chat = true;
    Object.assign(row.tables, {
      exam_preps: [], chat_operations: [],
      conversations: [{ id: conversationId, user_id: userId, title: "Fizyoloji", deleted_at: null, updated_at: new Date().toISOString() }],
      messages: messages.map((m, i) => ({ ...m, created_at: new Date(1798750000000 + i * 1000).toISOString() })).reverse(),
      documents: [{ id: documentId, user_id: userId, deleted_at: null, file_name: fileName, status: "completed",
        storage_path: userId + "/" + documentId + "/lesson.pdf", mime_type: "application/pdf" }],
      document_pages: pages.map((text_content, index) => ({ document_id: documentId, id: randomUUID(), page_number: index + 1, text_content })),
    });
    const open = async () => {
      const context = await browser.newContext({ viewport: { width, height: 800 }, hasTouch: true, isMobile: true,
        serviceWorkers: "block", reducedMotion: "reduce" });
      await context.addCookies([row.cookie]);
      await context.route("**/*", route => {
        const url = new URL(route.request().url());
        if (![base, api].includes(url.origin)) return route.abort();
        if (url.pathname === "/api/consent/status")
          return route.fulfill({ json: { ok: true, missing: [], ageNeeded: false, safetyAsk: false } });
        return route.continue();
      });
      const page = await context.newPage();
      page.setDefaultTimeout(10000);
      await page.goto(base + "/ogretmen?sohbet=" + conversationId);
      await page.getByRole("button", { name: "Reddet", exact: true }).tap();
      return page;
    };
    const first = await open();
    await first.getByText("İstediğin zaman dönebilirsin.", { exact: false }).last().waitFor();
    await first.context().close();
    await restart(true);
    const page = await open();
    try {
      const composer = page.locator("textarea:visible").last();
      await composer.fill("Kaldığımız yerden devam et");
      const result = page.waitForResponse(response => response.url() === base + "/api/ai/chat");
      await composer.press("Enter");
      const response = await result;
      const request = response.request().postDataJSON();
      assert.equal(request.imageDocumentId, documentId);
      assert.equal(request.pdfIntro, true);
      assert.equal(request.conversationId, conversationId);
      assert.equal(response.status(), 200);
      assert.equal(response.headers()["x-source-page"], "6");
      assert.equal(decodeURIComponent(response.headers()["x-source-doc"]), fileName);
      assert.equal(response.headers()["x-credits-used"], "0");
      assert.equal(response.headers()["x-message-id"], saved.id);
      // Read the rendered reply. Chromium may discard the network body on history navigation.
      const exampleText = page.getByText(example, { exact: true });
      await exampleText.nth(1).waitFor();
      const sources = page.getByText("Kaynak: Fizyoloji.pdf · s.6", { exact: true });
      await sources.nth(1).waitFor();
      assert.equal(await sources.count(), 2);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
      assert.deepEqual(row.billingWrites, []);
      assert.deepEqual(row.writes, []);
      assert.equal(row.tables.chat_operations.length, 1);
      if (process.env.CP_CAPTURE) await page.screenshot({ path: join(process.env.CP_CAPTURE, "devam-" + width + ".png") });
      console.log("PASS", width, "65 pages, stored gap", messages.length - 1, "context and Next restart, same source, page 6 and message, zero debit");
      // Only a new section can reserve a single chat turn. Never bill for
      // re-reading the PDF or replaying the last stored example.
      const reservation = randomUUID(), messageId = randomUUID();
      const calls = [];
      const settle = (table, args, send) => {
        calls.push(table);
        if (table === "credit_reserve_amount") {
          assert.equal(args.p_user_id, userId);
          assert.equal(args.p_action_code, "AI_CHAT_STANDARD");
          assert.equal(args.p_amount, 1);
          return send(reservation);
        }
        assert.equal(args.p_reservation_id, reservation);
        if (table === "credit_claim_operation") return send({ state: "claimed", amount: 1 });
        assert.equal(table, "complete_chat_operation");
        assert.equal(args.p_user_id, userId);
        assert.equal(args.p_charge, true);
        assert.match(args.p_content, /Beyincik/u);
        assert.ok(args.p_citations.some(c => c.documentId === documentId && c.pageNumber === 11));
        assert.ok(args.p_citations.some(c => c.documentId === documentId && c.pdfSection === 2));
        const op = row.tables.chat_operations.find(v => v.id === args.p_operation_id);
        assert.ok(op && !op.result);
        op.result = { content: args.p_content, conversationId, messageId, model: "local", creditsUsed: 1, citations: args.p_citations };
        row.tables.messages.unshift({ ...common, id: messageId, created_at: new Date(1798759999000).toISOString(),
          content: args.p_content, citations: args.p_citations });
        return send(op.result);
      };
      row.advance = (...args) => {
        try { return settle(...args); }
        catch (error) {
          row.pdfFailure ??= error;
          return args[2]({ message: "unexpected_pdf_operation" }, 400);
        }
      };
      const sendTurn = async (chat, text) => {
        const input = chat.locator("textarea:visible").last();
        await input.fill(text);
        const answer = chat.waitForResponse(r => r.url() === base + "/api/ai/chat");
        await input.press("Enter");
        const result = await answer;
        assert.equal(result.status(), 200);
        const request = result.request().postDataJSON();
        assert.equal(request.imageDocumentId, documentId);
        assert.equal(request.pdfIntro, true);
        assert.equal(request.conversationId, conversationId);
        return result;
      };
      await sendTurn(page, "Sonraki bölüme geç");
      await page.getByText(/Beyincik vücudun dengesini/).last().waitFor();
      await page.getByText("Kaynak: Fizyoloji.pdf · s.11", { exact: true }).last().waitFor();
      if (process.env.CP_CAPTURE) await page.screenshot({ path: join(process.env.CP_CAPTURE, "sonraki-" + width + ".png") });
      await page.context().close();
      await restart(true);
      const again = await open();
      try {
        const replay = await sendTurn(again, "Kaldığımız yerden devam et");
        assert.equal(replay.headers()["x-source-page"], "11");
        assert.equal(replay.headers()["x-credits-used"], "0");
        assert.equal(replay.headers()["x-message-id"], messageId);
        await again.getByText("Kaynak: Fizyoloji.pdf · s.11", { exact: true }).nth(1).waitFor();
        if (process.env.CP_CAPTURE) await again.screenshot({ path: join(process.env.CP_CAPTURE, "donus-11-" + width + ".png") });
        assert.deepEqual(calls, ["credit_reserve_amount", "credit_claim_operation", "complete_chat_operation"]);
        assert.deepEqual(row.billingWrites, []);
        assert.deepEqual(row.writes, []);
        console.log("PASS", width, "next 11-15, one simulated chat charge, reopened page 11 free");
      } finally { await again.context().close(); }
    } catch (error) {
      if (!page.isClosed()) console.log("STOP", width, (await page.locator("body").innerText()).slice(-550));
      throw row.pdfFailure ?? error;
    } finally {
      await page.context().close();
    }
  }
}
