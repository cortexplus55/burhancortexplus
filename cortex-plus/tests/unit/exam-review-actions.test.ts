import { describe, it, expect, vi } from "vitest";
import { fakeSupabase, has } from "./helpers/query-recorder";
import { POST } from "@/app/api/learning/exam/review-actions/route";

const different = vi.hoisted(() => vi.fn());
const selection = vi.hoisted(() => vi.fn());
vi.mock("@/lib/env", () => ({ env: { APP_SECRET: "local-test" } }));
vi.mock("@/lib/admin/feature-flags", () => ({ SPACED_REVIEW_FLAG: "review", isFeatureEnabled: () => true }));
vi.mock("@/lib/learning/uncertain-review", () => ({ differentPoolReview: different, poolReviewSelection: selection }));
const guard = vi.hoisted(() => vi.fn());
vi.mock("server-only", () => ({}));
vi.mock("@/lib/api/guards", () => ({
  withUser: guard, errorResponse: (status: number, error: string) => Response.json({ error }, { status }),
}));

const examId = "ca895be0-bd38-483d-8ffe-cde97a2e5d99";
const q1 = "a776f707-526a-4942-85ef-173485e1f626";
const q2 = "09aa208c-214d-4376-9c80-05436c63f232";
const fullExam = Array.from({ length: 12 }, (_, index) => ({
  id: `1f2e3d4c-0000-4000-8000-${String(index + 1).padStart(12, "0")}`,
  question_text: `Örnek ${index} için geçerli ifade hangisidir?`,
  question_type: "mcq", options: ["Artar", "Azalır", "Değişmez"], correct_answer: "Artar",
  topic_label: index < 6 ? "Konum" : index < 10 ? "Hız" : "İvme",
}));
function setup(pending = false, owned = true, mode: "base" | "two" | "verify" | "twelve" = "base", outOfTime?: string[]) {
  const db = fakeSupabase(call => {
    if (call.table === "practice_exams" && owned) return { data: { exam_prep_id: "prep" } };
    if (call.table === "exam_preps") return { data: { id: "prep", exam_date: "2098-12-01" } };
    if (call.table === "practice_exam_attempts") return { data: { id: "attempt", analysis: JSON.stringify({ summary: "Özet", outOfTime, uncertainIds: [mode === "verify" ? q1 : "q3"] }) } };
    if (mode === "twelve") {
      if (call.table === "practice_exam_questions") return { data: fullExam };
      if (call.table === "practice_exam_item_reviews") return { data: fullExam.map(q => ({
        question_id: q.id, user_answer: "Azalır", verdict: "yanlis", is_correct: false,
      })) };
    }
    if (call.table === "practice_exam_questions") return { data: [q1, q2].map(id => ({
      id, question_text: "Eski soru", question_type: "mcq", options: ["İlk", "Son"], correct_answer: "Son", topic_label: mode === "two" && id === q2 ? "İvme" : "Kuvvet",
    })) };
    if (call.table === "practice_exam_item_reviews") return { data: [{ question_id: q1, verdict: mode === "verify" ? "dogru" : "yanlis" }, { question_id: q2, verdict: mode === "verify" ? "dogru" : mode === "two" ? "yanlis" : "bos" }] };
    if (call.table === "question_reports") return { data: pending ? [{ question_ref: q1 }] : [] };
    if (call.table === "exam_prep_nodes") return { data: [{ id: "n", kind: "written_exam", status: "done", sort_order: 4 }] };
    return { data: null };
  });
  guard.mockResolvedValue({ ok: true, ctx: { service: db.service, userId: "student" } });
  return db;
}
const send = (extra: object) => POST(new Request("http://localhost/api/learning/exam/review-actions", {
  method: "POST", body: JSON.stringify({ examId, ...extra }),
}));

describe("Deneme incelemesi sunucu kontrolleri", () => {
  it("yalnız öğrencinin seçtiği boş soruyu kaydeder, puan ve eski notlara dokunmaz", async () => {
    const db = setup();
    expect((await send({ action: "time", questionIds: [q1] })).status).toBe(409);
    expect((await send({ action: "time", questionIds: [q2] })).status).toBe(200);
    const writes = db.calls.filter(c => c.op === "update");
    expect(writes).toHaveLength(1);
    expect(has(writes[0], "eq", "user_id", "student")).toBe(true);
    expect(writes[0].payload).toEqual({ analysis: JSON.stringify({ summary: "Özet", uncertainIds: ["q3"], outOfTime: [q2] }) });
  });
  it("ikinci cihazın kaydettiği süre işaretlerini eski bir sayfa silemez, ağ tekrarı tekrar yazmaz", async () => {
    const db = setup(false, true, "base", [q2]);
    const stale = { action: "time", previousQuestionIds: [], questionIds: [] };
    const changed = await send(stale);
    expect(changed.status).toBe(409);
    expect(await changed.json()).toEqual({ code: "review_changed", savedQuestionIds: [q2] });
    expect((await send({ ...stale, questionIds: [q2] })).status).toBe(200);
    expect(db.calls.every(c => c.op === "select")).toBe(true);
    expect((await send({ ...stale, previousQuestionIds: [q2] })).status).toBe(200);
    expect(db.calls.filter(c => c.op === "update")).toHaveLength(1);
  });
  it("bekleyen itiraz ve istemciden gelen farklı soru öneriyi plana ekletemez", async () => {
    const db = setup(true);
    expect((await send({ action: "plan", firstQuestionId: q1 })).status).toBe(409);
    expect(db.rpcCalls).toHaveLength(0);
    const ready = setup();
    expect((await send({ action: "plan", firstQuestionId: q2 })).status).toBe(409);
    expect((await send({ action: "plan", firstQuestionId: q1 })).status).toBe(200);
    expect(ready.rpcCalls).toHaveLength(1);
    expect(ready.rpcCalls[0].args).toMatchObject({ p_prep_id: "prep", p_kind: "focused", p_title: "Odaklı pratik · Kuvvet" });
  });
  it("K030 · ikinci konuya sunucunun çıkardığı etiketle çalışma ekler", async () => {
    const db = setup(false, true, "two");
    expect((await send({ action: "plan", firstQuestionId: q2 })).status).toBe(200);
    expect(db.rpcCalls[0].args).toMatchObject({ p_title: "Odaklı pratik · İvme",
      p_session_meta: { mockReview: { examId, firstQuestionId: q2 }, adaptiveReason: "mock" } });
  });
  it("K032 · işaretsiz doğru, itiraz veya farklı örnek yoksa tekrar oluşturmaz", async () => {
    const db = setup(false, true, "verify");
    expect((await send({ action: "verify", questionId: q2 })).status).toBe(409);
    setup(true, true, "verify");
    expect((await send({ action: "verify", questionId: q1 })).status).toBe(409);
    expect(different).not.toHaveBeenCalled();
    different.mockResolvedValueOnce(null);
    const empty = setup(false, true, "verify");
    expect((await send({ action: "verify", questionId: q1 })).status).toBe(409);
    expect([...empty.calls, ...db.calls].every(c => c.op === "select")).toBe(true);
  });
  it("K032 · kararsız doğruya başka örnek ekler, anahtarı istemciye vermez ve puana dokunmaz", async () => {
    const db = setup(false, true, "verify");
    different.mockResolvedValueOnce({ mode: "choice", prompt: "Yeni soru", options: ["A","B"], correct: ["A"] });
    const response = await send({ action: "verify", questionId: q1 });
    expect(await response.json()).toEqual({ ok: true });
    const writes = db.calls.filter(c => c.op !== "select");
    expect(writes).toHaveLength(1);
    expect(writes[0]).toMatchObject({ op: "upsert", table: "exam_prep_review_items", payload: {
      user_id: "student", exam_prep_id: "prep", source_ref: `uncertain:mock:attempt:${q1}`,
      item: { prompt: "Yeni soru" }, interval_step: 0,
    } });
    expect(db.rpcCalls).toHaveLength(0);
  });
  it("K030 · örnek çözülmeden anahtar dönmez, sonuç ve kredi yazılmaz", async () => {
    const itemId = "bc697605-4d68-4114-9421-519a6e142f44";
    const exercise = { mode: "choice", prompt: "Farklı örnek", options: ["A", "B"], correct: ["B"], explanation: "Çözüm" };
    selection.mockResolvedValue({ itemId, exercise });
    const request = { action: "practice", firstQuestionId: q1 };
    setup(true);
    expect((await send(request)).status).toBe(409);
    expect(selection).not.toHaveBeenCalled();
    const db = setup();
    const shown = await (await send(request)).json();
    expect(shown).toEqual({ itemId, proof: expect.stringMatching(/^[A-Za-z0-9_-]{43}$/), prompt: "Farklı örnek", options: ["A", "B"] });
    expect(selection.mock.calls[0][4]).toEqual(["Eski soru", "Eski soru"]);
    const answer = { itemId, proof: shown.proof, choice: "B" };
    expect((await send({ ...request, answer: { ...answer, itemId: q2 } })).status).toBe(409);
    expect((await send({ ...request, answer: { ...answer, choice: "C" } })).status).toBe(409);
    selection.mockResolvedValueOnce("unavailable");
    expect((await send({ ...request, answer })).status).toBe(503);
    selection.mockResolvedValueOnce({ itemId, exercise: { ...exercise, correct: ["A"] } });
    expect((await send({ ...request, answer })).status).toBe(409);
    expect(await (await send({ ...request, answer })).json()).toEqual({ correct: true, explanation: "Çözüm" });
    expect(selection.mock.calls.at(-1)?.[5]).toBe(itemId);
    guard.mockResolvedValueOnce({ ok: true, ctx: { service: db.service, userId: "other" } });
    expect((await send({ ...request, answer })).status).toBe(409);
    expect(db.calls.every(call => call.op === "select")).toBe(true);
    expect(db.rpcCalls).toHaveLength(0);
  });
  it("5.10 · 12 yanlış ve üç konuda planla anlık pratiği aynı konuya bağlar, eski soruları dışlar", async () => {
    const db = setup(false, true, "twelve");
    const firstQuestionId = fullExam[0].id;
    selection.mockResolvedValueOnce({ itemId: q1, exercise: {
      mode: "choice", prompt: "Farklı örnek", options: ["A", "B"], correct: ["B"], explanation: "Çözüm",
    } });
    expect((await send({ action: "plan", firstQuestionId })).status).toBe(200);
    const practice = await send({ action: "practice", firstQuestionId });
    expect(practice.status).toBe(200);
    expect(await practice.json()).toMatchObject({ itemId: q1, prompt: "Farklı örnek" });
    expect(selection.mock.calls.at(-1)?.[3]).toBe("Konum");
    expect(selection.mock.calls.at(-1)?.[4]).toEqual(fullExam.map(q => q.question_text));
    expect(db.rpcCalls).toHaveLength(1);
    expect(db.rpcCalls[0].args).toMatchObject({
      p_title: "Odaklı pratik · Konum", p_session_meta: { mockReview: { examId, firstQuestionId } },
    });
    expect(db.calls.every(call => call.op === "select")).toBe(true);
  });
  it("sahibi bulunmayan denemede hiç yazmaz", async () => {
    const db = setup(false, false);
    expect((await send({ action: "plan", firstQuestionId: q1 })).status).toBe(404);
    expect(db.rpcCalls).toHaveLength(0);
    expect(has(db.calls[0], "eq", "user_id", "student")).toBe(true);
  });
});
