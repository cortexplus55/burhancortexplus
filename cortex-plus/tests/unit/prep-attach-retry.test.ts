import { expect, it, vi } from "vitest";
import { makeFakeDb } from "./helpers/fake-supabase";
import { attachDocumentsToPrep } from "@/lib/learning/prep-attach";

vi.mock("next/server", () => ({ after: vi.fn() }));
vi.mock("@/lib/documents/teacher-analysis-run", () => ({ ensureTeacherAnalyses: async () => undefined }));

it.each(["exam_prep_topics", "exam_preps"])("K036 · %s yazılamazsa kaynak eklenmiş sayılmaz, tekrar ilerlemeyi korur", async failed => {
  const input = { userId: "a", prepId: "p", documentIds: ["d"] };
  const label = "Matrisin rankı";
  const { client, db, reservations } = makeFakeDb({
    exam_preps: [{ id: "p", user_id: "a", source_document_ids: [], document_id: null, readiness_score: 46 }],
    exam_prep_topics: [{ id: "t", label, exam_prep_id: "p", sort_order: 1, status: "done", source_refs: [] }],
    exam_prep_nodes: [{ id: "n", exam_prep_id: "p", sort_order: 1, title: label, kind: "lesson", status: "done" }],
    documents: [{ id: "d", user_id: "a", file_name: "Matris.pdf", deleted_at: null }],
    document_pages: [{ document_id: "d", page_number: 1, text_content: "Rank, pozitif tekil değerlerin sayısıdır." }],
    document_topic_nodes: [{ id: "math", document_id: "d", title: label, sort_order: 1, parent_id: null }],
    document_topic_page_links: [{ document_id: "d", topic_id: "math", page_number: 1 }],
  });
  const original = client.from.bind(client);
  const failure = vi.spyOn(client, "from").mockImplementation((table: unknown) => {
    if (typeof table !== "string") throw new TypeError("table");
    const query = original(table);
    if (table === failed) {
      // Yazım sırasında artık satır bulunamıyor. Gerçek sorgunun kalan filtrelerini yine çalıştır.
      const update = query.update.bind(query);
      query.update = (values: object) => update(values).eq("id", "unavailable");
    }
    return query;
  });
  expect(await attachDocumentsToPrep(client, input)).toMatchObject({ ok: false, status: 500 });
  expect(db.tables.exam_preps[0].source_document_ids).toEqual([]);
  failure.mockRestore();
  expect(await attachDocumentsToPrep(client, { ...input, userId: "b" })).toMatchObject({ status: 404 });
  expect(await attachDocumentsToPrep(client, input)).toMatchObject({ ok: true, mergedTopics: 1, addedTopics: 0 });
  expect(await attachDocumentsToPrep(client, input)).toMatchObject({ already: true });
  expect(db.tables.exam_preps[0]).toMatchObject({ readiness_score: 46, source_document_ids: ["d"] });
  expect(db.tables.exam_prep_topics).toMatchObject([{ id: "t", status: "done", source_refs: [{ documentId: "d", pages: [1] }] }]);
  expect(db.tables.exam_prep_nodes).toMatchObject([{ id: "n", status: "done" }]);
  expect(reservations()).toEqual([]);
});

it("K036 · Kayıtlı MEB ünitesine gelen not yalnız sahibinin aynı hazırlığındaki konuya bağlanır", async () => {
  const curriculum = { programId: "meb-6-matematik", examKey: "serbest", scenario: null };
  const label = "SAYILAR VE NİCELİKLER (1) · Bir Doğal Sayının Çarpanları ve Katları";
  const input = { userId: "a", prepId: "p", documentIds: ["d"] };
  const { client, db, reservations } = makeFakeDb({
    exam_preps: [
      { id: "p", user_id: "a", learning_preferences: { curriculum }, source_document_ids: [], readiness_score: 46 },
      { id: "q", user_id: "b", learning_preferences: { curriculum }, source_document_ids: [], readiness_score: 81 },
    ],
    exam_prep_topics: [
      { id: "other", label, exam_prep_id: "q", sort_order: 1, status: "done", source_refs: [] },
      { id: "own", label, exam_prep_id: "p", sort_order: 1, status: "done", source_refs: [] },
    ],
    exam_prep_nodes: [{ id: "n", exam_prep_id: "p", sort_order: 1, title: label, kind: "lesson", status: "done" }],
    documents: [{ id: "d", user_id: "a", file_name: "Çarpanlar.pdf", deleted_at: null }],
    document_pages: [{ document_id: "d", page_number: 1, text_content: "On ikinin çarpanları 1, 2, 3, 4, 6 ve 12'dir." }],
    document_topic_nodes: [{ id: "math", document_id: "d", title: "Bir doğal sayının çarpanları", sort_order: 1, parent_id: null }],
    document_topic_page_links: [{ document_id: "d", topic_id: "math", page_number: 1 }],
  });
  expect(await attachDocumentsToPrep(client, { ...input, prepId: "q" })).toMatchObject({ status: 404 });
  expect(await attachDocumentsToPrep(client, input)).toMatchObject({ ok: true, mergedTopics: 1, addedTopics: 0 });
  expect(await attachDocumentsToPrep(client, input)).toMatchObject({ already: true });
  expect(db.tables.exam_prep_topics).toMatchObject([
    { id: "other", source_refs: [] },
    { id: "own", status: "done", source_refs: [{ documentId: "d", pages: [1] }] },
  ]);
  expect(db.tables.exam_preps.map(p => p.readiness_score)).toEqual([46, 81]);
  expect(reservations()).toEqual([]);
});
