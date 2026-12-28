import { describe, it, expect, vi } from "vitest";
import { fakeSupabase, has } from "./helpers/query-recorder";
import { POST } from "@/app/api/learning/exam/review-actions/route";

const different = vi.hoisted(() => vi.fn());
vi.mock("@/lib/admin/feature-flags", () => ({ SPACED_REVIEW_FLAG: "review", isFeatureEnabled: () => true }));
vi.mock("@/lib/learning/uncertain-review", () => ({ differentPoolReview: different }));
const guard = vi.hoisted(() => vi.fn());
vi.mock("server-only", () => ({}));
vi.mock("@/lib/api/guards", () => ({
  withUser: guard, errorResponse: (status: number, error: string) => Response.json({ error }, { status }),
}));

const examId = "ca895be0-bd38-483d-8ffe-cde97a2e5d99";
const q1 = "a776f707-526a-4942-85ef-173485e1f626";
const q2 = "09aa208c-214d-4376-9c80-05436c63f232";
function setup(pending = false, owned = true, mode: "base" | "two" | "verify" = "base") {
  const db = fakeSupabase(call => {
    if (call.table === "practice_exams" && owned) return { data: { exam_prep_id: "prep" } };
    if (call.table === "exam_preps") return { data: { id: "prep", exam_date: "2098-12-01" } };
    if (call.table === "practice_exam_attempts") return { data: { id: "attempt", analysis: JSON.stringify({ summary: "Özet", uncertainIds: [mode === "verify" ? q1 : "q3"] }) } };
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
    different.mockReset();
    different.mockResolvedValue({ mode: "choice", prompt: "Farklı örnek", options: ["A", "B"], correct: ["B"], explanation: "Çözüm" });
    const request = { action: "practice", firstQuestionId: q1 };
    setup(true);
    expect((await send(request)).status).toBe(409);
    expect(different).not.toHaveBeenCalled();
    const db = setup();
    expect(await (await send(request)).json()).toEqual({ prompt: "Farklı örnek", options: ["A", "B"] });
    expect(different.mock.calls[0][4]).toEqual(["Eski soru", "Eski soru"]);
    expect((await send({ ...request, answer: { prompt: "Başka soru", choice: "A" } })).status).toBe(409);
    expect(await (await send({ ...request, answer: { prompt: "Farklı örnek", choice: "B" } })).json())
      .toEqual({ correct: true, explanation: "Çözüm" });
    expect(db.calls.every(call => call.op === "select")).toBe(true);
    expect(db.rpcCalls).toHaveLength(0);
  });
  it("sahibi bulunmayan denemede hiç yazmaz", async () => {
    const db = setup(false, false);
    expect((await send({ action: "plan", firstQuestionId: q1 })).status).toBe(404);
    expect(db.rpcCalls).toHaveLength(0);
    expect(has(db.calls[0], "eq", "user_id", "student")).toBe(true);
  });
});
