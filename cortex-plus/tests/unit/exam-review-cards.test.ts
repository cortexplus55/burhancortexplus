import { expect, it } from "vitest";
import { reviewCards } from "@/lib/learning/mock-exam/review-cards";
import { fakeSupabase, has } from "./helpers/query-recorder";

const question = {
  id: "q", source_document_id: "doc", source_page: 2, topic_label: "Fotosentezin Evreleri",
  question_type: "mcq", options: ["Stroma", "Tilakoit zarı"], correct_answer: "Stroma",
};
const wrong = { question_id: "q", verdict: "yanlis", user_answer: "Tilakoit zarı", pending: false, keyFixed: false };
const card = { id: "c", front_text: "Calvin döngüsü nerede gerçekleşir?", back_text: "Stroma." };
const set = { id: "d", title: question.topic_label, document_id: "doc", flashcards: [card] };
const page = { document_id: "doc", page_number: 2, clean_text: "Calvin döngüsü (stroma)" };
const prep = { id: "p", title: "Biyoloji", source_document_ids: ["doc"], exam_date: "2099-02-09" };

function setup(sets = [set], source = page, unavailable = "") {
  const db = fakeSupabase(call => {
    expect(call.op).toBe("select");
    if (call.table !== "document_pages") expect(has(call, "eq", "user_id", "student")).toBe(true);
    if (call.table === unavailable) return { error: { message: "offline" } };
    if (call.table === "exam_preps") {
      expect(has(call, "gt", "exam_date")).toBe(true);
      return { data: has(call, "eq", "id", "p") ? prep : [{ ...prep, id: "other" }, prep] };
    }
    if (call.table === "documents") {
      expect(has(call, "is", "deleted_at", null)).toBe(true);
      expect(has(call, "eq", "status", "completed")).toBe(true);
      return { data: [{ id: "doc", file_name: "Not.pdf" }] };
    }
    if (call.table === "document_pages") {
      expect(has(call, "in", "document_id", ["doc"])).toBe(true);
      return { data: [source] };
    }
    if (call.table === "flashcard_sets") return { data: sets };
    if (call.table === "flashcard_reviews") return { data: [{ card_key: "studio:d:c", due_at: "2099-02-02T22:00:00Z" }] };
    throw Error(call.table);
  });
  return { ...db, service: db.service as unknown as Parameters<typeof reviewCards>[0] };
}

it("K050 · aynı PDF ve konu için yalnız doğru kavramın kayıtlı kartı ve bu hazırlığın tarihi", async () => {
  const db = setup([{ ...set, document_id: "else" }, { ...set, title: "Başka konu" },
    { ...set, flashcards: [{ ...card, id: "x", back_text: "Tilakoit zarı" }, card] }]);
  const offers = await reviewCards(db.service, "student", "p", [question], [wrong]);
  expect(offers.get("q")).toEqual({
    source: "Not.pdf · s. 2", setId: "d", title: set.title, exam: { id: "p", label: "Biyoloji", date: prep.exam_date },
    card: { id: "c", front: card.front_text, back: "Stroma." }, due: "2099-02-03",
  });
  expect(db.rpcCalls).toHaveLength(0);
});

it.each([{ pending: true }, { keyFixed: true }, { verdict: "bos" }, { verdict: "kismen" },
  { verdict: "dogru" }, { is_correct: true }, { user_answer: "" }])("K050 · kesinleşmemiş veya yanlış olmayan yanıt %j", async patch => {
  const db = setup();
  expect((await reviewCards(db.service, "student", "p", [question], [{ ...wrong, ...patch }])).size).toBe(0);
  expect(db.calls).toHaveLength(0);
});

it("K050 · belirsiz, eksik, başka kaynaklı ya da çelişkili kart önerilmez", async () => {
  for (const db of [
    setup([]), setup([set, { ...set, id: "d2" }]), setup([{ ...set, document_id: "else" }]),
    setup([{ ...set, title: "Solunum" }]), setup([{ ...set, flashcards: [{ ...card, back_text: "Stromada" }] }]),
    setup([set], { ...page, page_number: 3 }), setup([set], { ...page, clean_text: "Stromal" }),
    setup([set], page, "documents"), setup([set], page, "flashcard_reviews"), setup([set], page, "exam_preps"),
  ]) expect((await reviewCards(db.service, "student", "p", [question], [wrong])).size).toBe(0);
  for (const patch of [{ source_document_id: null }, { source_document_id: "else" }, { source_page: null },
    { correct_answer: null }, { correct_answers: ["Stroma", "Tilakoit zarı"] }]) {
    expect((await reviewCards(setup().service, "student", "p", [{ ...question, ...patch }], [wrong])).size).toBe(0);
  }
});
