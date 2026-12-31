// @vitest-environment node
import { randomUUID } from "node:crypto";
import { beforeEach, expect, it, vi } from "vitest";
import { POST } from "@/app/api/tutor/study-deck/route";
import { makeFakeDb } from "./helpers/fake-supabase";

const h = vi.hoisted(() => ({
  guard: vi.fn(), reserve: vi.fn(), commit: vi.fn(), refund: vi.fn(), screen: vi.fn(),
  run: vi.fn(), flash: vi.fn(), tf: vi.fn(),
}));
vi.mock("@/lib/api/guards", () => ({
  withUser: h.guard,
  errorResponse: (status: number, code: string, extra = {}) => Response.json({ code, ...extra }, { status }),
}));
vi.mock("@/lib/ai/moderation", () => ({ moderate: h.screen }));
vi.mock("@/lib/credits/service", () => ({
  reserveCredits: h.reserve, refundCredits: h.refund, commitCredits: h.commit,
  refusalCode: () => "INSUFFICIENT_CREDITS", creditShortfallExtras: () => ({ required: 3, available: 0 }),
}));
vi.mock("@/lib/learning/teacher-engine-run", () => ({ runWithTeacherModel: h.run }));
vi.mock("@/lib/learning/teacher-cards", () => ({
  teacherCardsLoop: h.flash,
  mergeDistinctCards: (before: unknown[], batch: unknown[], n: number) => [...before, ...batch].slice(0, n),
}));
vi.mock("@/lib/learning/teacher-practice", () => ({ teacherTrueFalseLoop: h.tf, trueFalseFrameFull: () => false }));
vi.mock("@/lib/learning/true-false-quality", () => ({ sameTrueFalseFact: () => false }));

const userId = randomUUID(), operationId = randomUUID(), a = randomUUID(), b = randomUUID(), prepId = randomUUID();
const cmd = { operationId, message: "Bu PDF’den 5 kart hazırla", history: [], documentId: a, prepId };
const sample = (ml: number) => ("Örnekte " + ml + " mililitre su bulunur. Ölçüm oda sıcaklığında dereceli kapta yapıldı. ").repeat(3);
const cards = Array.from({ length: 5 }, (_, i) => ({ front: "Soru " + i, back: "Cevap " + i }));
let db: ReturnType<typeof makeFakeDb>;
function post(patch: Record<string, unknown> = {}) {
  return POST(new Request("https://test.invalid/api/tutor/study-deck", {
    method: "POST", body: JSON.stringify({ ...cmd, ...patch }),
  }));
}

beforeEach(() => {
  vi.resetAllMocks();
  db = makeFakeDb({
    exam_preps: [{ id: prepId, user_id: userId, document_id: b, source_document_ids: [b, a] }],
    documents: [b, a].map(id => ({
      id, user_id: userId, file_name: "dizin/Ölçüm.pdf", mime_type: "application/pdf", status: "completed", deleted_at: null,
    })),
    document_pages: [
      { document_id: a, page_number: 7, text_content: sample(12) },
      { document_id: a, page_number: 8, text_content: sample(99), extraction_ok: false },
      { document_id: b, page_number: 7, text_content: sample(48) },
    ],
  });
  h.guard.mockResolvedValue({ ok: true, ctx: { userId, service: db.client } });
  h.screen.mockResolvedValue({ action: "allow" });
  h.reserve.mockImplementation(async (_service, user_id, action_code, idempotency_key) => {
    if (db.reservations().some(r => r.status !== "refunded" && r.idempotency_key === idempotency_key)) {
      return { ok: false, reason: "operation_in_progress" };
    }
    const id = randomUUID();
    db.reservations().push({ id, user_id, idempotency_key, action_code, status: "pending", amount: 3, claim_token: null });
    return { ok: true, reservationId: id, cost: 3 };
  });
  h.commit.mockImplementation(async (_service, id) => { await db.client.rpc("credit_commit", { p_reservation_id: id }); });
  h.refund.mockImplementation(async (_service, id) => { await db.client.rpc("credit_refund", { p_reservation_id: id }); });
  h.run.mockImplementation(async (_service, options) => {
    const result = await options.work(vi.fn(), Date.now());
    return result.ok ? result : { ok: false, status: 503, error: "generation_failed" };
  });
  h.flash.mockResolvedValue({ cards });
  h.tf.mockResolvedValue({ items: cards.map((item, i) => ({ text: item.front, explanation: item.back, correct: i % 2 === 0 })) });
});

it("seçilen PDF dışında geçmiş veya başka bir sayfa kullanmaz, aynı komutu bir kere ücretlendirir", async () => {
  const res = await post({ history: [{ role: "assistant", text: sample(89) }] });
  expect(res.status).toBe(200);
  const deck = await res.json();
  expect(deck).toMatchObject({ credits: 3, topic: "Ölçüm.pdf", cards });
  expect(h.flash.mock.calls[0]![1]).toMatchObject({
    mode: "document", delimitSource: true, pages: [{ page: 7, text: sample(12).trim() }],
  });
  expect(h.screen.mock.calls[0]![0].text).toContain("12 mililitre");
  expect(h.screen.mock.calls[0]![0].text).not.toMatch(/48 mililitre|99 mililitre|89 mililitre/);
  expect(h.run.mock.calls[0]![1].topic).not.toContain("Ölçüm");
  expect(db.db.tables.flashcard_sets).toMatchObject([{ id: deck.setId, document_id: a, user_id: userId }]);
  const retry = await post();
  expect(await retry.json()).toEqual({ ...deck, credits: 0 });
  db.db.tables.document_pages![2]!.text_content = sample(12);
  expect((await post({ documentId: b })).status).toBe(409);
  db.db.tables.documents![1]!.deleted_at = "deleted";
  expect((await post()).status).toBe(409);
  expect(h.run).toHaveBeenCalledOnce();
  expect(h.reserve).toHaveBeenCalledOnce();
  expect(db.chargedCredits(userId)).toBe(3);
});

it.each([
  { user_id: "other" }, { deleted_at: "deleted" }, { status: "processing" }, { mime_type: "image/png" },
])("izin verilmeyen belgeyi kart işleminden önce reddeder %o", async patch => {
  Object.assign(db.db.tables.documents![1]!, patch);
  expect((await post()).status).toBe(409);
  expect(db.db.log.some(x => x.table === "document_pages")).toBe(false);
  expect(h.screen).not.toHaveBeenCalled();
  expect(h.reserve).not.toHaveBeenCalled();
});

it("başka hazırlıktaki, eksik veya tanımsız kaynakla çalışmaz", async () => {
  const history = [{ role: "user", text: "Mitoz nedir?" }];
  expect((await post({ documentId: undefined, history })).status).toBe(422);
  expect((await post({ prepId: randomUUID() })).status).toBe(409);
  const prep = db.db.tables.exam_preps![0]!;
  prep.source_document_ids = [b];
  expect((await post()).status).toBe(409);
  prep.source_document_ids = [a];
  prep.user_id = "other";
  expect((await post()).status).toBe(409);
  expect((await post({ message: "Mitozdan 5 kart oluştur" })).status).toBe(400);
  expect((await post({ pages: [{ page: 1, text: sample(87) }] })).status).toBe(400);
  expect(h.reserve).not.toHaveBeenCalled();
  expect(h.run).not.toHaveBeenCalled();
});

it.each(["", "Kapak metni"])("yetersiz metinde genel bilgiye geçmez", async text => {
  db.db.tables.document_pages![0]!.text_content = text;
  expect(await (await post()).json()).toMatchObject({ code: "deck_document_unreadable" });
  expect(h.reserve).not.toHaveBeenCalled();
  expect(h.run).not.toHaveBeenCalled();
});

it("tek PDF ile hazırlıksız doğru yanlış komutu da aynı kaynağa bağlı kalır", async () => {
  const res = await post({ message: "Bu PDF’den 5 doğru yanlış kartı oluştur", prepId: undefined });
  expect(res.status).toBe(200);
  expect(h.tf.mock.calls[0]![1]).toMatchObject({ mode: "document", pages: [{ page: 7, text: sample(12).trim() }] });
  expect(db.db.tables.quizzes).toMatchObject([{ document_id: a }]);
  expect(db.chargedCredits(userId)).toBe(3);
});

it("belge denetimi başarısızsa üretmez, eksik teslimde kesinleştirmez", async () => {
  h.screen.mockRejectedValueOnce(new Error("unavailable"));
  expect((await post()).status).toBe(503);
  expect(h.reserve).not.toHaveBeenCalled();
  h.flash.mockResolvedValue({ cards: [] });
  expect((await post()).status).toBe(503);
  expect(h.refund).toHaveBeenCalledOnce();
  expect(db.chargedCredits(userId)).toBe(0);
  expect(db.reservations()[0]?.status).toBe("refunded");
  expect(h.commit).not.toHaveBeenCalled();
});

it("iade doğrulanamazsa aynı işlemi beklemede tutar ve ikinci tahsilat başlatmaz", async () => {
  h.flash.mockResolvedValue({ cards: [] });
  h.refund.mockResolvedValueOnce(undefined);
  const res = await post();
  expect(res.status).toBe(409);
  expect(await res.json()).toMatchObject({ code: "operation_in_progress" });
  expect((await post()).status).toBe(409);
  expect(h.run).toHaveBeenCalledOnce();
  expect(db.reservations()).toHaveLength(1);
  expect(h.commit).not.toHaveBeenCalled();
});

it("yazılan kart sayısı tam olsa bile dönen satır farklıysa kesintiyi geri alır", async () => {
  const from = db.client.from;
  db.client.from = (name: string) => name === "flashcards" ? {
    insert: (rows: Record<string, unknown>[]) => ({
      select: () => ({ data: rows.map(row => ({ ...row, back_text: "Başka kart" })), error: null }),
    }),
  } : from(name);
  expect((await post()).status).toBe(503);
  expect(h.commit).not.toHaveBeenCalled();
  expect(db.reservations()[0]?.status).toBe("refunded");
  expect(db.db.tables.flashcard_sets).toHaveLength(0);
});

it("büyük belgede son sayfa da seçilebilir, yalnız sınırlı sayıda sayfa okunur", async () => {
  db.db.tables.document_pages = Array.from({ length: 501 }, (_, index) => ({
    document_id: a, page_number: index + 1, text_content: sample(12).repeat(8),
  }));
  expect((await post()).status).toBe(200);
  const pages: { page: number; text: string }[] = h.flash.mock.calls[0]![1].pages;
  expect(pages.length).toBeLessThanOrEqual(14);
  expect(pages[0]!.page).toBe(1);
  expect(pages.at(-1)!.page).toBe(501);
  expect(pages.map(row => row.text).join("").length).toBeLessThanOrEqual(14_000);
});

it.each(["hata", "sessiz dönüş"])("kesinleştirme başarısızsa ve iade kanıtlandıysa yarım seti kaldırır (%s)", async mode => {
  if (mode === "hata") h.commit.mockRejectedValueOnce(new Error("unavailable"));
  else h.commit.mockResolvedValueOnce(undefined);
  const res = await post();
  expect(res.status).toBe(503);
  expect(db.reservations()[0]?.status).toBe("refunded");
  expect(db.db.tables.flashcard_sets).toHaveLength(0);
  expect((await post()).status).toBe(200);
  expect(db.db.tables.flashcard_sets).toHaveLength(1);
  expect(db.chargedCredits(userId)).toBe(3);
});

it("kesinleşen işlemin cevabı kaybolsa bile kayıt korunur ve aynı set ücretsiz açılır", async () => {
  h.commit.mockImplementationOnce(async (_service, id) => {
    await db.client.rpc("credit_commit", { p_reservation_id: id });
    throw new Error("lost response");
  });
  expect((await post()).status).toBe(409);
  expect(db.db.tables.flashcard_sets).toHaveLength(1);
  const retry = await post();
  expect(await retry.json()).toMatchObject({ setId: db.db.tables.flashcard_sets![0]!.id, credits: 0 });
  expect(h.run).toHaveBeenCalledOnce();
  expect(db.chargedCredits(userId)).toBe(3);
});

it("bekleyen ayırmada ne kayıt silinir ne de ikinci üretim başlatılır", async () => {
  h.commit.mockResolvedValueOnce(undefined);
  h.refund.mockResolvedValueOnce(undefined);
  expect((await post()).status).toBe(409);
  expect((await post()).status).toBe(409);
  expect(db.reservations()[0]?.status).toBe("pending");
  expect(db.db.tables.flashcard_sets).toHaveLength(1);
  expect(h.run).toHaveBeenCalledOnce();
});

function revisions(total: number, changed: number[], previousTotal = total) {
  const tables = db.db.tables;
  for (const doc of tables.documents) {
    doc.source_page_count = doc.id === b ? previousTotal : total;
    doc.sha256 = doc.id;
  }
  tables.document_pages = tables.documents.flatMap(doc => Array.from({ length: doc.source_page_count }, (_, i) => ({
    document_id: doc.id, page_number: i + 1, extraction_ok: true, page_kind: "content",
    text_content: sample(i + 1 + (doc.id === a && changed.includes(i + 1) ? 1000 : 0)),
  })));
  tables.flashcard_sets = [{ id: "old", document_id: b, user_id: userId, title: "Ölçüm.pdf" }];
  tables.flashcards = [{ id: "original", set_id: "old", front_text: "Önceki soru", back_text: "48 ml" }];
  tables.flashcard_reviews = [{ user_id: userId, card_id: "original", repetitions: 4 }];
  tables.exam_prep_node_attempts = Array.from({ length: previousTotal }, (_, i) => ({
    user_id: userId, exam_prep_id: prepId, page: i + 1, score: 100 - i,
  }));
  return { prepId: undefined, operationId: "ed000000-0000-8000-a000-000000000015",
    revision: { before: b, pages: changed, credits: 3 } };
}

it.each([{ total: 10, changed: [7] }, { total: 100, changed: [1, 2, 14, 78, 100] }])(
  "ek kartlar yalnız değişen sayfalardan hazırlanır, $total sayfanın önceki ilerlemesi korunur", async ({ total, changed }) => {
    const input = revisions(total, changed);
    const tables = db.db.tables;
    const original = structuredClone(tables);
    const response = await post(input);
    expect(response.status).toBe(200);
    const deck = await response.json();
    expect(deck).toMatchObject({ cards, credits: 3, topic: "Ek kartlar · s. " + changed.join(", ") + " · Ölçüm.pdf" });
    expect(h.flash.mock.calls[0]![1].pages).toEqual(changed.map(page => ({ page, text: sample(1000 + page).trim() })));
    expect(h.reserve.mock.calls[0]![5]).toEqual({ approvedCredits: 3 });
    expect(await (await post(input)).json()).toEqual({ ...deck, credits: 0 });
    expect(tables.flashcard_sets).toEqual([...original.flashcard_sets, expect.objectContaining({ id: deck.setId, document_id: a })]);
    expect(tables.flashcards[0]).toEqual(original.flashcards[0]);
    expect(tables.flashcards).toHaveLength(6);
    for (const name of ["documents", "document_pages", "exam_prep_node_attempts", "flashcard_reviews"]) {
      expect(tables[name]).toEqual(original[name]);
    }
    expect(h.run).toHaveBeenCalledOnce();
    expect(db.chargedCredits(userId)).toBe(3);
  },
);

it("eklenen sayfa kabul edilir, işlem başka sayfalara veya tüm belgeye taşınamaz", async () => {
  const input = revisions(10, [5, 10], 9);
  expect((await post(input)).status).toBe(200);
  expect((await post({ ...input, revision: { ...input.revision, pages: [5] } })).status).toBe(409);
  expect((await post({ ...input, revision: undefined })).status).toBe(409);
  const before = randomUUID();
  db.db.tables.documents.push({ ...db.db.tables.documents[0], id: before });
  db.db.tables.document_pages.push({ ...db.db.tables.document_pages[4], document_id: before });
  expect((await post({ ...input, revision: { ...input.revision, before } })).status).toBe(409);
  db.db.tables.document_pages.find(r => r.document_id === a && r.page_number === 10)!.text_content = sample(3500);
  expect((await post(input)).status).toBe(409);
  expect(h.reserve).toHaveBeenCalledOnce();
  expect(db.chargedCredits(userId)).toBe(3);
});

it("bildirilen bedel veya ayırma anındaki tarife değişmişse üretimi durdurur", async () => {
  const input = revisions(10, [3]);
  const changed = await post({ ...input, revision: { ...input.revision, credits: 2 } });
  expect(changed.status).toBe(409);
  expect(await changed.json()).toMatchObject({ code: "price_changed" });
  expect(h.reserve).not.toHaveBeenCalled();
  h.reserve.mockResolvedValueOnce({ ok: false, reason: "price_changed" });
  expect((await post(input)).status).toBe(409);
  expect(h.run).not.toHaveBeenCalled();
  expect(db.chargedCredits(userId)).toBe(0);
});

it("sırasız, yinelenen veya sınır dışı değişiklik listesi ile farklı görevde kredi ayırmaz", async () => {
  const input = revisions(10, [3]);
  for (const pages of [[], [0], [3.5], [3, 3], [3, 2], [1, 2, 3, 4, 5, 6], [1001]]) {
    expect((await post({ ...input, revision: { ...input.revision, pages } })).status).toBe(400);
  }
  for (const patch of [{ message: "Bu PDF’den 6 kart hazırla" }, { message: "Bu konudan 5 kart hazırla" },
    { documentId: b }, { history: [{ role: "user", text: "Önceki konu" }] }]) {
    expect((await post({ ...input, ...patch })).status).toBe(400);
  }
  expect(h.reserve).not.toHaveBeenCalled();
  expect(db.db.log).toHaveLength(0);
});

it("iki sürümün sahipliğini, hazır olmasını ve farklılığını sayfaları okumadan denetler", async () => {
  const input = revisions(10, [3]);
  for (const doc of db.db.tables.documents) {
    const original = { ...doc };
    for (const patch of [{ user_id: "other" }, { deleted_at: "deleted" }, { status: "processing" },
      { mime_type: "image/png" }, { sha256: doc.id === a ? b : a }]) {
      Object.assign(doc, patch);
      expect((await post(input)).status).toBe(409);
      Object.assign(doc, original);
    }
  }
  expect(db.db.log.every(log => log.table === "documents")).toBe(true);
  expect(h.reserve).not.toHaveBeenCalled();
});

it("tek bir seçili sayfa bile değişmemiş, eksik veya okunamıyorsa başka sayfaya geçmez", async () => {
  const input = revisions(10, [3, 4]);
  const rows = db.db.tables.document_pages;
  expect((await post({ ...input, revision: { ...input.revision, pages: [2, 3] } })).status).toBe(409);
  for (const row of rows.filter(r => r.page_number === 4)) {
    const copy = { ...row };
    for (const patch of [{ extraction_ok: false }, { page_kind: "blank" }, { text_content: "" }, { page_number: 9 }]) {
      Object.assign(row, patch);
      expect([409, 422]).toContain((await post(input)).status);
      Object.assign(row, copy);
    }
  }
  rows.find(r => r.document_id === a && r.page_number === 3)!.text_content = sample(3).repeat(100);
  expect((await post(input)).status).toBe(422);
  expect(h.screen).not.toHaveBeenCalled();
  expect(h.reserve).not.toHaveBeenCalled();
  expect(h.run).not.toHaveBeenCalled();
});

it.each([1, 6])("K086 · %i. sayfa eklenince kaymış sayfa için ücret ayırmaz", async number => {
  const input = revisions(11, [number], 10);
  const rows = db.db.tables.document_pages.filter(r => r.document_id === a);
  for (const row of rows) if (row.page_number > number) row.text_content = sample(row.page_number - 1);
  const shifted = { ...input, revision: { ...input.revision, pages: [number + 1] } };
  expect((await post(shifted)).status).toBe(409);
  expect(h.reserve).not.toHaveBeenCalled();
  const inserted = rows[number - 1];
  const content = inserted.text_content;
  inserted.text_content = rows[number].text_content;
  expect((await post(input)).status).toBe(409);
  expect(h.reserve).not.toHaveBeenCalled();
  inserted.text_content = content;
  expect((await post(input)).status).toBe(200);
  expect(h.flash.mock.calls[0]![1].pages).toEqual([{ page: number, text: content.trim() }]);
  expect(db.chargedCredits(userId)).toBe(3);
});
