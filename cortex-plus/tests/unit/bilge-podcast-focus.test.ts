import { randomUUID } from "node:crypto";
import { beforeEach, expect, it, vi } from "vitest";
import { GET, POST } from "@/app/api/learning/podcast/generate/route";
import { readPodcastCommand } from "@/lib/tutor/deck-intent";
import { makeFakeDb } from "./helpers/fake-supabase";

const h = vi.hoisted(() => ({ guard: vi.fn(), run: vi.fn() }));
vi.mock("@/lib/api/guards", () => ({
  withUser: h.guard,
  errorResponse: (status: number, code: string) => Response.json({ code }, { status }),
}));
vi.mock("@/lib/credits/service", () => ({ readCreditWallet: async () => ({ totalCredits: 65 }) }));
vi.mock("@/lib/credits/tariff", () => ({ creditTariff: async () => "v2" }));
vi.mock("@/lib/learning/teacher-podcast-run", () => ({ runTeacherPodcast: h.run }));

const url = "http://localhost/api/learning/podcast/generate";
const clientRequestId = randomUUID();
const [studentA, studentB, pdfA, pdfB] = Array.from({ length: 4 }, () => randomUUID());
const chapters = ["Hücre bölünmesi", "Protein sentezi", "Genetik aktarım"];
const markers = ["Birinci bölüm 314.", "İkinci bölüm 628.", "Üçüncü bölüm 942."];
const quote = (documentId = pdfA) => GET(new Request(url + "?weakDocumentId=" + documentId));
const post = (documentId: string, weakTopics: string[], patch = {}) => POST(new Request(url, {
  method: "POST",
  body: JSON.stringify({ topic: "Seçili PDF", approvedCredits: 30, length: "ozet", clientRequestId,
    documentId, weakTopics, ...patch }),
}));
let db: ReturnType<typeof makeFakeDb>;
const login = (userId: string) => h.guard.mockResolvedValue({ ok: true, ctx: { userId, service: db.client } });

beforeEach(() => {
  vi.resetAllMocks();
  // Aynı PDF iki ayrı hesapta iki farklı yükleme. Kaynağı çözmek için
  // gerçek sayfa seçici ve temiz metin okuyucusu çalışır.
  const pdfs = [{ id: pdfA, user_id: studentA }, { id: pdfB, user_id: studentB }];
  db = makeFakeDb({
    documents: pdfs.map(row => ({ ...row, file_name: "aynı.pdf", mime_type: "application/pdf", status: "completed" })),
    document_topic_nodes: pdfs.flatMap(({ id }) => chapters.map((title, i) =>
      ({ document_id: id, id: id + i, title, sort_order: i }))),
    document_topic_page_links: pdfs.flatMap(({ id }) => chapters.map((_, i) =>
      ({ document_id: id, topic_id: id + i, page_number: i + 1 }))),
    document_pages: pdfs.flatMap(({ id }) => markers.map((text, i) =>
      ({ document_id: id, page_number: i + 1, text_content: text, clean_text: text, extraction_ok: true }))),
    exam_preps: [{ user_id: studentA, id: "a" }, { user_id: studentB, id: "b" }],
    exam_prep_topics: [
      { id: "a0", exam_prep_id: "a", document_topic_node_id: pdfA + 0 },
      { id: "a2", exam_prep_id: "a", document_topic_node_id: pdfA + 2 },
      { id: "b2", exam_prep_id: "b", document_topic_node_id: pdfB + 2 },
    ],
    exam_prep_review_items: [
      { user_id: studentA, reason: "miss", status: "active", topic_id: "a0", exam_prep_id: "a", item: "Gizli yanıt A" },
      { user_id: studentA, reason: "miss", status: "learned", topic_id: "a2", exam_prep_id: "a" },
      { user_id: studentB, reason: "exam_point", status: "active", topic_id: "b2", exam_prep_id: "b" },
    ],
    quizzes: [{ id: "q", user_id: studentB, document_id: pdfB }],
    quiz_questions: [{ quiz_id: "q", id: "q1" }, { quiz_id: "q", id: "q2" }],
    mistake_entries: [
      { user_id: studentB, source: "quiz", source_question_id: "q1", topic_label: chapters[1], question_text: "Gizli soru B" },
      { user_id: studentB, source: "quiz", source_question_id: "q2", topic_label: chapters[2], mastered_at: "2026-12-26" },
    ],
    credit_reservations: [], podcasts: [],
  });
  h.run.mockImplementation(async (_, opts) => {
    const episode = { title: opts.topicLabel, chapters: [{ title: opts.topicLabel, lines: [] }] };
    await opts.saveEpisode(episode);
    db.db.tables.credit_reservations.push({ user_id: opts.userId, idempotency_key: opts.idempotencyKey,
      status: "committed", action_code: opts.actionCode });
    return { ok: true, episode };
  });
  login(studentA);
});

it.each([
  "Bilge, bu PDF’de eksik kaldığım konulardan kısa bir podcast hazırla",
  "Bu PDF'deki yanlışlarımdan özet podcast hazırlar mısın?",
  "Bu PDF de eksiklerime göre kısa podcast oluştur",
  "Bu PDF'deki eksik konularımdan kısa bir podcast yap",
  "Bu PDF'teki yanlışlarımla ilgili kısa bir podcast oluştur",
])("K048 · seçili PDF ile sınırlı komut · %s", text => {
  expect(readPodcastCommand(text)).toEqual({ kind: "podcast", pdf: true, weakFocus: true, length: "ozet", topic: null });
});

it.each([
  "Yanlışlarımdan bir podcast oluştur",
  "Bu PDF'de eksik kaldığım konulardan podcast hazırlama",
  "Ali bu PDF'de eksik kaldığım konulardan podcast hazırla dedi",
  "Bu PDF ile başka dosyadaki eksiklerimden bir podcast hazırla",
])("K048 · kaynak veya izin belirsizse teklif yok · %s", text => {
  expect(readPodcastCommand(text)).toBeNull();
});

it("K048 · aynı PDF'de iki öğrencinin açık yanlışları farklı sayfalara götürür", async () => {
  for (const [i, documentId] of [pdfA, pdfB].entries()) {
    login(i ? studentB : studentA);
    const response = await quote(documentId);
    expect(response.headers.get("cache-control")).toContain("no-store");
    const proposal = await response.json();
    expect(proposal).toEqual({ price: 30, total: 65, weakTopics: [chapters[i]] });
    expect(h.run).toHaveBeenCalledTimes(i);
    expect((await post(documentId, proposal.weakTopics)).status).toBe(200);
    const input = h.run.mock.calls[i][1];
    expect(input).toMatchObject({ topicLabel: chapters[i], pages: [{ page: i + 1, text: markers[i] }], approvedCredits: 30 });
    expect(input.syllabusLine).toContain("«" + chapters[i] + "»");
    expect(JSON.stringify(input)).not.toContain("Gizli");
    expect(JSON.stringify(input)).not.toContain("aynı.pdf");
    expect(JSON.stringify(input)).not.toContain(markers[1 - i]);
  }
  expect(db.db.tables.podcasts.map(row => row.topic)).toEqual(chapters.slice(0, 2));
  expect(db.reservations()).toHaveLength(2);
});

it("K048 · iki başlık birlikte onaylanır, yanıt kaybında aynı kayıt geri gelir", async () => {
  db.db.tables.exam_prep_review_items[1].status = "active";
  const { weakTopics } = await (await quote()).json();
  expect(weakTopics).toEqual([chapters[0], chapters[2]]);
  const first = await (await post(pdfA, weakTopics)).json();
  expect(h.run.mock.calls[0][1].pages.map((item: { page: number }) => item.page)).toEqual([1, 3]);
  db.db.tables.exam_prep_review_items[0].status = "learned";
  expect(await (await post(pdfA, weakTopics)).json()).toMatchObject({ cached: true, podcastId: first.podcastId, creditsSpent: 0 });
  expect((await post(pdfA, [chapters[2]])).status).toBe(409);
  expect((await post(pdfA, weakTopics, { weakTopics: undefined, topics: weakTopics })).status).toBe(409);
  expect(h.run).toHaveBeenCalledTimes(1);
  expect(db.reservations()).toHaveLength(1);
});

it("K048 · eksik kapanınca, konu değiştirilince veya PDF bağlantısı kaybolunca ücret ayırmaz", async () => {
  const { weakTopics } = await (await quote()).json();
  expect((await post(pdfA, [chapters[2]])).status).toBe(409);
  db.db.tables.exam_prep_review_items[0].status = "learned";
  expect((await quote()).status).toBe(200);
  expect(await (await quote()).json()).toMatchObject({ weakTopics: [] });
  expect((await post(pdfA, weakTopics)).status).toBe(409);
  db.db.tables.exam_prep_review_items[0].status = "active";
  db.db.tables.document_pages[0].extraction_ok = false;
  expect((await post(pdfA, weakTopics)).status).toBe(409);
  expect(h.run).not.toHaveBeenCalled();
  expect(db.reservations()).toHaveLength(0);
});

it("K048 · onaysız, yabancı, silinmiş veya bozuk bağlantıyla geçmişten başlık almaz", async () => {
  expect((await quote(pdfB)).status).toBe(409);
  expect((await post(pdfB, [chapters[1]])).status).toBe(409);
  expect((await post(pdfA, [chapters[0]], { approvedCredits: undefined })).status).toBe(400);
  db.db.tables.exam_preps[0].user_id = studentB;
  expect(await (await quote()).json()).toMatchObject({ weakTopics: [] });
  login(studentB);
  db.db.tables.quizzes[0].document_id = pdfA;
  expect(await (await quote(pdfB)).json()).toMatchObject({ weakTopics: [] });
  db.db.tables.documents[1].deleted_at = "2026-12-27";
  expect((await quote(pdfB)).status).toBe(409);
  expect(h.run).not.toHaveBeenCalled();
  expect(db.reservations()).toHaveLength(0);
});

it("K048 · aynı adlı iki başlıkta sayfa tahmini yapmaz, quiz konu metnini kaynak gibi kullanmaz", async () => {
  db.db.tables.document_topic_nodes.push({ document_id: pdfA, id: "çift", title: chapters[0], sort_order: 9 });
  expect(await (await quote()).json()).toMatchObject({ weakTopics: [] });
  login(studentB);
  db.db.tables.mistake_entries[0].topic_label = chapters[1] + " ve başkalarının cevapları";
  expect(await (await quote(pdfB)).json()).toMatchObject({ weakTopics: [] });
  expect((await post(pdfB, [chapters[1]])).status).toBe(409);
  expect(h.run).not.toHaveBeenCalled();
});

it("K048 · iki başlıktan birinin okunabilir sayfaları yoksa tek konuya sessizce düşmez", async () => {
  db.db.tables.exam_prep_review_items[1].status = "active";
  const { weakTopics } = await (await quote()).json();
  db.db.tables.document_pages[2].page_kind = "unreadable";
  expect(await (await post(pdfA, weakTopics)).json()).toMatchObject({ code: "focus_changed" });
  expect(h.run).not.toHaveBeenCalled();
  expect(db.reservations()).toHaveLength(0);
});
