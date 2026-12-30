import type { PGlite } from "@electric-sql/pglite";
import { createRequire } from "node:module";
import { createElement } from "react";
import { expect, vi } from "vitest";
import { linkedChanges, pageChanges, type PageRow } from "@/lib/documents/revision";
import { CREDIT_COSTS } from "@/lib/credits/config";

// The SQL harness runs in Node. Mount only the confirmation UI in a temporary DOM.
// The comparison adapter reads the parsed pages back from the same local database.
export async function revisionFromScreen(db: PGlite, before: string, after: string, size: number,
  expected: readonly number[], send: (body: object) => Promise<Response>) {
  const load = async (id: string) => (await db.query<PageRow>(
    "SELECT page_number, text_content, NULL::text AS clean_text FROM document_pages WHERE document_id=$1 ORDER BY page_number",
    [id])).rows;
  const delta = pageChanges(await load(before), await load(after), size, size);
  expect(delta.partial).toBe(false);
  const related = linkedChanges(before, new Set(delta.pages.map(p => p.number)),
    [{ documentId: before, pages: Array.from({length: size}, (_, i) => i + 1) }], []);
  expect(related).toEqual(expected);
  const topics = [{ title: "Üslü ifadeler", pages: related, outputs: ["Kartlar"] }];
  const requireLocal = createRequire(import.meta.url);
  const { JSDOM } = requireLocal("jsdom");
  const scheduler = createRequire(requireLocal.resolve("react-dom/client"))("scheduler");
  const dom = new JSDOM("<!doctype html><body></body>", { url: "http://localhost" });
  const bodies: object[] = [];
  const replies: Response[] = [];
  vi.stubGlobal("window", dom.window);
  vi.stubGlobal("document", dom.window.document);
  vi.stubGlobal("HTMLElement", dom.window.HTMLElement);
  vi.stubEnv("NEXT_PUBLIC_PDF_REVISION_DECK", "on");
  vi.doMock("@/components/parity/source-page-drawer", () => ({ SourcePageButton: () => null }));
  vi.doMock("@/components/parity/lesson-rich-text", () => ({ RichBody: () => null }));
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    if (url === "/api/documents/compare?before=" + before + "&after=" + after && !init?.method) {
      return Response.json({ ...delta, topics, identical: false, citations: [] });
    }
    if (url !== "/api/tutor/study-deck" || init?.method !== "POST") throw new Error("unexpected request");
    const body = JSON.parse(String(init.body));
    bodies.push(body);
    const response = await send(body);
    replies.push(response.clone());
    if (bodies.length === 1) throw new Error("connection lost after commit");
    return response;
  });
  let unmount: (() => void) | undefined;
  try {
    const { render, fireEvent } = await import("@testing-library/react/pure");
    const { DocumentCompare } = await import("@/components/documents/document-compare");
    const view = render(createElement(DocumentCompare, { pdfs: [
      { id: after, name: "Yeni.pdf", date: "12" }, { id: before, name: "Eski.pdf", date: "11" },
    ] }));
    unmount = view.unmount;
    const click = (text: string) => fireEvent.click(view.getByText(text));
    click("PDF sürümlerini karşılaştır");
    click("Karşılaştır · 0 Kredi");
    await view.findByText(new RegExp((size - expected.length) + " sayfanın metni aynı"));
    expect(view.getByText("Üslü ifadeler")).toBeTruthy();
    expect(view.getByText("Yeni PDF · s. " + expected.join(", "))).toBeTruthy();
    const cost = CREDIT_COSTS.flashcards + " Kredi";
    const offer = "5 ek kart hazırla · " + cost;
    click(offer);
    click("Vazgeç");
    expect(bodies).toHaveLength(0);
    click(offer);
    click("Onayla · " + cost);
    fireEvent.click(await view.findByText("Aynı işlemi tekrar dene", {}, { timeout: 8000 }));
    await view.findByText("Kart 1 / 5", {}, { timeout: 8000 });
    expect(bodies).toHaveLength(2);
    expect(bodies[1]).toEqual(bodies[0]);
    expect(bodies[0]).toMatchObject({ documentId: after, revision: { before, pages: expected, credits: CREDIT_COSTS.flashcards } });
    expect(replies[1].status).toBe(200);
    expect(await replies[1].json()).toEqual({ ...await replies[0].clone().json(), credits: 0 });
    return { created: replies[0], input: bodies[0] };
  } finally {
    unmount?.();
    // React queues passive effects at normal priority. Unmounting the root can
    // leave a scheduled callback that still reads window.event. Wait behind
    // that work in React DOM's own queue before taking the temporary DOM away.
    await new Promise<void>(resolve => {
      scheduler.unstable_scheduleCallback(scheduler.unstable_IdlePriority, () => {
        resolve();
        return null;
      });
    });
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.doUnmock("@/components/parity/source-page-drawer");
    vi.doUnmock("@/components/parity/lesson-rich-text");
    dom.window.close();
  }
}
