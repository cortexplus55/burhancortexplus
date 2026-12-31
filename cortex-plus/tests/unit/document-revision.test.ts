import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "@/app/api/documents/compare/route";
import { pageChanges, linkedChanges } from "@/lib/documents/revision";
import { makeFakeDb } from "./helpers/fake-supabase";

const signedIn = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api/guards", () => ({
  withUser: signedIn, errorResponse: (status: number, code: string) => Response.json({ code }, { status }),
}));

const before = "11111111-1111-4111-8111-111111111111";
const after = "22222222-2222-4222-8222-222222222222";
const request = () => GET(new Request("https://test.invalid/api/documents/compare?before=" + before + "&after=" + after));
const pages = (document_id: string, changed: number[]) =>
  Array.from({ length: 100 }, (_, index) => ({
    document_id, page_number: index + 1, clean_text: null,
    text_content: "Aynı içerik " + index + (changed.includes(index + 1) ? " ek" : ""),
  }));

const seed = () => makeFakeDb({
  documents: [before, after].map(id => ({
    id, user_id: "u", file_name: "Ders.pdf", source_page_count: 100, status: "completed", sha256: id,
  })),
  document_pages: [...pages(before, []), ...pages(after, [1, 2, 14, 78, 100])],
  exam_preps: [{ id: "p", user_id: "u" }, { id: "foreign", user_id: "other" }],
  document_topic_page_links: [{ document_id: before, topic_id: "src", page_number: 14 }],
  exam_prep_topics: [
    { id: "a", exam_prep_id: "p", label: "Basınç", document_topic_node_id: "src" },
    { id: "b", exam_prep_id: "p", label: "Aydınlatma", source_refs: [{ documentId: before, pages: [3, 4] }] },
    { id: "c", exam_prep_id: "foreign", label: "Başka hesap", document_topic_node_id: "src" },
  ],
  exam_prep_node_attempts: [{ user_id: "u", exam_prep_id: "p", topic_id: "a", kind: "cards" }],
  exam_prep_podcasts: [{ user_id: "u", exam_prep_id: "p", topic_label: "Basınç", title: "Ses" }],
  topic_quotes: [
    { user_id: "u", document_id: before, source_page: 78, notebook_page: 2 },
    { user_id: "u", document_id: after, source_page: 78, notebook_page: 3 },
    { user_id: "other", document_id: before, source_page: 78, notebook_page: 4 },
  ],
});
let db: ReturnType<typeof seed>;

beforeEach(() => {
  db = seed();
  signedIn.mockResolvedValue({ ok: true, ctx: { userId: "u", service: db.client } });
});

describe("PDF sürümlerini var olan kaynaklarla karşılaştırma", () => {
  it("100 sayfada 5 fark ve yalnız ilgili konu, kayıt ve alıntıyı gösterir, hiçbir tabloya yazmaz", async () => {
    const result = await request();
    expect(result.status).toBe(200);
    const data = await result.json();
    expect(data.same).toBe(95);
    expect(data.pages.map((p: { number: number }) => p.number)).toEqual([1, 2, 14, 78, 100]);
    expect(data.topics).toEqual([{ title: "Basınç", pages: [14], outputs: ["Kartlar", "Podcast · Ses"] }]);
    expect(data.citations).toEqual([{ page: 78, label: "Defter s. 2" }]);
    expect(db.db.log.every(log => log.op === "select")).toBe(true);
    expect(db.reservations()).toHaveLength(0);
    expect(JSON.stringify(data)).not.toContain("Aynı içerik");
  });

  it("aynı dosyada metinleri tekrar okumaz", async () => {
    db.db.tables.documents[1].sha256 = before;
    const result = await request();
    expect(await result.json()).toMatchObject({ identical: true, pages: [], same: 100 });
    expect(db.db.log.map(row => row.table)).toEqual(["documents"]);
  });

  it("başkasının, silinmiş ya da işlenmemiş sürümün sayfalarını açmaz", async () => {
    const target = db.db.tables.documents[1];
    target.user_id = "other";
    expect((await request()).status).toBe(404);
    target.user_id = "u";
    target.deleted_at = "2026";
    expect((await request()).status).toBe(404);
    target.deleted_at = null;
    target.status = "processing";
    expect((await request()).status).toBe(404);
    expect(db.db.log.every(row => row.table === "documents")).toBe(true);
  });

  it("eksik OCR'ı değişmemiş saymaz ve farklı belgenin aynı numaralı sayfasını ayırır", () => {
    const old = pages(before, []).slice(0, 2), next = pages(after, []).slice(0, 3);
    next[0].text_content = "";
    expect(pageChanges(old, next, 2, 3)).toEqual({
      same: 1, pages: [{ number: 1, state: "unknown" }, { number: 3, state: "added" }], partial: true,
    });
    expect(linkedChanges(before, new Set([2, 3]), [{ documentId: before, pages: [2] }, { documentId: after, pages: [3] }], [])).toEqual([2]);
  });
});

it.each([1, 5, 10, 11])("K086 · %i. sayfadaki ekleme eski on sayfayı değiştirmez", async number => {
  const original = pages(before, []).slice(0, 10);
  const newer = original.map(p => ({ ...p, document_id: after, page_number: p.page_number + Number(p.page_number >= number) }));
  newer.splice(number - 1, 0, { ...newer[0], page_number: number, text_content: "Yeni bölüm" });
  db.db.tables.document_pages = [...original, ...newer];
  for (const d of db.db.tables.documents) d.source_page_count = d.id === before ? 10 : 11;
  expect(await (await request()).json()).toMatchObject({
    same: 10, pages: [{ number, state: "added" }], partial: false, topics: [], citations: [],
  });
  newer[number - 1].text_content = original[Math.min(number - 1, 9)].text_content;
  expect(pageChanges(original, newer, 10, 11).partial).toBe(true);
});
