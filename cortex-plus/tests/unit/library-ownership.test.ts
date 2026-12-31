import { describe, it, expect, vi, beforeEach } from "vitest";
import { GET, PATCH, POST } from "@/app/api/learning/library/route";
import { makeFakeDb } from "./helpers/fake-supabase";

const owner = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api/guards", () => ({
  withUser: owner, errorResponse: (status: number, code: string) => Response.json({ code }, { status }),
}));

const id = (n: number) => "00000000-0000-4000-8000-00000000000" + n;
const user = id(1), course = id(2), doc = id(3), topic = id(4), note = id(5);
const seed = () => makeFakeDb({
  exam_preps: [{ id: course, user_id: user, document_id: doc, title: "Fizik" }],
  documents: [{ id: doc, user_id: user, status: "completed", file_name: "Kitap.pdf" }],
  document_pages: [{ document_id: doc, page_number: 12, clean_text: "Basınç ve kuvvet" }],
  exam_prep_topics: [{ id: topic, label: "Katılar", exam_prep_id: course }],
  topic_quotes: [{ id: note, document_id: doc, source_page: 12, notebook_page: 1, user_id: user, exam_prep_id: course }],
});
const input = { doc, course, topic, page: 12, text: "Basınç", start: 0, end: 6, target: 1 };
const url = "https://test.invalid/api/learning/library";
const request = (data: unknown) => new Request(url, { method: "POST", body: JSON.stringify(data) });
let fake: ReturnType<typeof seed>;
beforeEach(() => {
  fake = seed();
  owner.mockResolvedValue({ ok: true, ctx: { userId: user, service: fake.client } });
});

describe("Konu defteri yetkisi", () => {
  it("onaylanmış metni yalnız kaynakla ilişkili derse yazar", async () => {
    expect((await POST(request(input))).status).toBe(200);
    expect(fake.db.tables.topic_quotes[1]).toMatchObject({ user_id: user, topic_id: topic, document_id: doc, source_page: 12, quote: "Basınç" });
    expect((await POST(request({ ...input, text: "Değişti" }))).status).toBe(409);
    expect((await POST(request({ ...input, doc: id(8) }))).status).toBe(404);
    expect((await POST(request({ ...input, topic: id(8) }))).status).toBe(404);
    fake.db.tables.documents[0].deleted_at = "2026";
    expect((await POST(request(input))).status).toBe(409);
    expect(fake.db.tables.topic_quotes).toHaveLength(2);
  });

  it("kayıtlı alıntının dosya, sayfa ve metin konumunu birlikte döndürür", async () => {
    Object.assign(fake.db.tables.topic_quotes[0], { topic_id: topic, quote: "Basınç", start_char: 0, end_char: 6 });
    const data = await (await GET(new Request(url + "?saved=1"))).json();
    expect(data.groups[0].items).toContainEqual(expect.objectContaining({
      title: "Basınç", quote: { id: note, doc, file: "Kitap.pdf", page: 12, target: 1, start: 0, end: 6 },
    }));
  });

  it("başkasının belgesini, defterini ve hazırlığını korur", async () => {
    owner.mockResolvedValue({ ok: true, ctx: { userId: id(6), service: fake.client } });
    expect((await POST(request(input))).status).toBe(404);
    expect((await PATCH(request({ id: note, target: 8 }))).status).toBe(404);
    expect(await (await GET(new Request(url + "?doc=" + doc + "&page=12"))).json()).toEqual({ targets: [] });
    expect(fake.db.tables.topic_quotes[0].notebook_page).toBe(1);
  });

  it("kaynağı değiştiremez, yalnızca defter sayfasını taşıyabilir", async () => {
    expect((await PATCH(request({ id: note, target: 9, source_page: 99 }))).status).toBe(400);
    expect((await PATCH(request({ id: note, target: 9 }))).status).toBe(200);
    expect(fake.db.tables.topic_quotes[0]).toMatchObject({ source_page: 12, document_id: doc, notebook_page: 9 });
  });

  it("hazırlığı biten üç içeriği, yinelenen kart girişine rağmen birer defa listeler", async () => {
    const base = { user_id: user, exam_prep_id: course };
    const tables = fake.db.tables;
    tables.exam_prep_podcasts = [{ ...base, id: "p", title: "Ses", length: "ozet", topic_label: "Katılar" }];
    tables.practice_exams = [{ ...base, id: "m", title: "Deneme", practice_exam_questions: [{ id: 1 }] }];
    tables.exam_prep_nodes = [{ ...base, id: "c", kind: "flashcards", status: "ready", title: "Kartlar" },
      { ...base, id: "empty", kind: "flashcards", status: "ready", title: "Henüz üretilmedi" }];
    const attempt = { ...base, node_id: "c", material: "cards" };
    tables.exam_prep_node_attempts = [attempt, attempt];
    const data = await (await GET(new Request(url + "?ready=1"))).json();
    expect(data.groups[0].items.map((row: { key: string }) => row.key)).toEqual(["c", "p", "m"]);
    expect(data.groups[0].items[1].href).toContain("&kayitli=1");
  });
});
