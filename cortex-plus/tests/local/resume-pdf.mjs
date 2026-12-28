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
    } catch (error) {
      console.log("STOP", width, (await page.locator("body").innerText()).slice(-550));
      throw error;
    } finally {
      await page.context().close();
    }
  }
}
