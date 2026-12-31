import { readFileSync } from "node:fs";
import { expect, it, vi } from "vitest";
import { advancePendingMaterials } from "@/lib/learning/pending-windows";
import { recordPendingMaterials } from "@/lib/learning/pending-materials";
import { runCourseMapRound } from "@/lib/documents/pdf-learning-v2";
import { makeFakeDb } from "./helpers/fake-supabase";

vi.mock("next/server", () => ({ after: vi.fn() }));
vi.mock("@/lib/learning/fast-access", () => ({ fastAllowedFor: async () => true }));
vi.mock("@/lib/documents/clean-pages", () => ({ cleanWholeDocument: vi.fn() }));
vi.mock("@/lib/documents/pdf-ingestion", () => ({ PDF_STEP_DEADLINE_MS: 250_000, processPdfDocumentStep: vi.fn() }));
vi.mock("@/lib/documents/pdf-learning-v2", () => ({
  runCourseMapRound: vi.fn(async () => ({ ok: true, pending: false })),
  clearDocumentWaitMarkers: vi.fn(async () => undefined),
}));
vi.mock("@/lib/documents/teacher-analysis-run", () => ({ ensureTeacherAnalyses: async () => undefined }));
vi.mock("@/lib/rate-limit", () => ({ rateLimitBackend: () => "memory", redisPipeline: vi.fn() }));

const id = (n: number) => "10000000-0000-4000-8000-" + String(n).padStart(12, "0");
const [userId, other, prepId, doc] = [1,2,3,4].map(id);
const input = { userId, prepId, documentIds: [doc] };
const table = "exam_prep_pending_materials";

it("K010 · ek materyal, yabancı belge ve yarım sahiplik ilk gruba dönüşmez", async () => {
  const { client, db } = makeFakeDb({ documents: [
    { id: doc, user_id: userId, deleted_at: null }, { id: id(5), user_id: other, deleted_at: null },
  ] });
  expect(await recordPendingMaterials(client, input, "addition")).toBe(1);
  expect(await recordPendingMaterials(client, { ...input, prepId: id(6), documentIds: [doc,id(5)] })).toBe(1);
  expect(await recordPendingMaterials(client, { ...input, userId: other })).toBe(0);
  expect(db.tables[table].map(r => r.initial_batch)).toEqual([false,false]);
});

it("K010 · hazırlıkta kimliği kalsa bile hata veren belgeyi tamamlamaz ve tahsil etmez", async () => {
  const { client, db, chargedCredits } = makeFakeDb({
    exam_preps: [{ id: prepId, user_id: userId, source_document_ids: [doc] }],
    documents: [{ id: doc, user_id: userId, deleted_at: null, file_name: "Hata.pdf",
      mime_type: "application/pdf", status: "failed", page_count: 1 }],
    credit_reservations: [{ id: id(10), user_id: userId, idempotency_key: "doc:" + doc,
      action_code: "DOCUMENT_UPLOAD", status: "pending", amount: 2, claim_token: null }],
  });
  expect(await recordPendingMaterials(client, input)).toBe(1);
  expect((await advancePendingMaterials(client, input)).state).toBe("failed");
  expect(chargedCredits(userId)).toBe(0);
  expect(db.tables[table]).toHaveLength(1);
  expect(db.tables.in_app_notifications ?? []).toHaveLength(0);
});

it.each(["before-commit","lost-response"])("K010 · gerçek PDF, tek ekleme ve tek kesinti · %s", async cut => {
  const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const task = getDocument({ data: new Uint8Array(readFileSync("public/ornek/fotosentez-ders-notu.pdf")), useSystemFonts: true });
  const page = await (await task.promise).getPage(1);
  const text = (await page.getTextContent()).items.map(i => "str" in i ? i.str : "").join(" ");
  await task.destroy();
  expect(text).toContain("kloroplastlarda");
  const label = "Fotosentez";
  const { client, db, chargedCredits, reservations } = makeFakeDb({
    exam_preps: [{ id: prepId, user_id: userId, source_document_ids: [], document_id: null, readiness_score: 46 }],
    exam_prep_topics: [{ id: id(7), label, exam_prep_id: prepId, sort_order: 1, status: "done", source_refs: [] }],
    exam_prep_nodes: [{ id: id(8), exam_prep_id: prepId, sort_order: 1, title: label, kind: "lesson", status: "done" }],
    documents: [{ id: doc, user_id: userId, file_name: "Fotosentez.pdf", mime_type: "application/pdf",
      deleted_at: null, status: "completed", page_count: 1 }],
    document_pages: [{ document_id: doc, page_number: 1, text_content: text }],
    document_topic_nodes: [{ id: id(9), document_id: doc, title: label, sort_order: 1, parent_id: null }],
    document_topic_page_links: [{ document_id: doc, topic_id: id(9), page_number: 1 }],
    credit_reservations: [{ id: id(10), user_id: userId, idempotency_key: "doc:" + doc, action_code: "DOCUMENT_UPLOAD",
      status: "pending", amount: 2, claim_token: null }],
  });
  vi.mocked(runCourseMapRound).mockClear();
  expect(await recordPendingMaterials(client, input)).toBe(1);
  expect(db.tables[table]).toMatchObject([{ initial_batch: true, document_id: doc, user_id: userId }]);
  const rpc = client.rpc;
  let tries = 0;
  // Burada RPC yanıtı taklit. Gerçek işlem ve iki bağlantı yarışı ilk-materyal-db testinde.
  client.rpc = async (name: string, args: Record<string,unknown>) => {
    if (name !== "finish_pending_materials") return rpc(name,args);
    expect(args).toEqual({ p_prep: prepId, p_user: userId, p_documents: [doc] });
    expect(db.tables.exam_prep_topics[0].source_refs).toMatchObject([{ documentId: doc, pages: [1] }]);
    tries++;
    if (tries > 1 || cut === "lost-response") db.tables[table] = [];
    return tries === 1 ? { data: null, error: { code: "network" } } : { data: true, error: null };
  };
  const first = await advancePendingMaterials(client, input);
  if (cut === "lost-response") expect(first.state).toBe("done");
  else expect(first).toMatchObject({ state: "failed", failed: { code: "attach_failed", retryable: true } });
  expect(chargedCredits(userId)).toBe(2);
  expect(db.tables[table]).toHaveLength(cut === "lost-response" ? 0 : 1);
  expect((await advancePendingMaterials(client,input)).state).toBe("done");
  expect((await advancePendingMaterials(client,input)).state).toBe("done");
  expect(tries).toBe(cut === "lost-response" ? 1 : 2);
  expect(db.tables[table]).toHaveLength(0);
  expect(db.tables.in_app_notifications ?? []).toHaveLength(0); // Uygulama ikinci kez yazmıyor.
  expect(runCourseMapRound).toHaveBeenCalledTimes(1);
  expect(db.tables.exam_preps[0]).toMatchObject({ source_document_ids: [doc], readiness_score: 46 });
  expect(db.tables.exam_prep_nodes).toMatchObject([{ id: id(8), status: "done" }]);
  expect(reservations()).toHaveLength(1);
  expect(chargedCredits(userId)).toBe(2);
  expect(chargedCredits(other)).toBe(0);
});
