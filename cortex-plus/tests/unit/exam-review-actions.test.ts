import { describe, it, expect, vi } from "vitest";
import { fakeSupabase, has } from "./helpers/query-recorder";
import { POST } from "@/app/api/learning/exam/review-actions/route";

const guard = vi.hoisted(() => vi.fn());
vi.mock("server-only", () => ({}));
vi.mock("@/lib/api/guards", () => ({
  withUser: guard, errorResponse: (status: number, error: string) => Response.json({ error }, { status }),
}));

const examId = "ca895be0-bd38-483d-8ffe-cde97a2e5d99";
const q1 = "a776f707-526a-4942-85ef-173485e1f626";
const q2 = "09aa208c-214d-4376-9c80-05436c63f232";
function setup(pending = false, owned = true) {
  const db = fakeSupabase(call => {
    if (call.table === "practice_exams" && owned) return { data: { exam_prep_id: "prep" } };
    if (call.table === "exam_preps") return { data: { id: "prep" } };
    if (call.table === "practice_exam_attempts") return { data: { id: "attempt", analysis: '{"summary":"Özet","uncertainIds":["q3"]}' } };
    if (call.table === "practice_exam_questions") return { data: [q1, q2].map(id => ({
      id, question_type: "mcq", options: ["İlk", "Son"], correct_answer: "Son", topic_label: "Kuvvet",
    })) };
    if (call.table === "practice_exam_item_reviews") return { data: [{ question_id: q1, verdict: "yanlis" }, { question_id: q2, verdict: "bos" }] };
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
  it("sahibi bulunmayan denemede hiç yazmaz", async () => {
    const db = setup(false, false);
    expect((await send({ action: "plan", firstQuestionId: q1 })).status).toBe(404);
    expect(db.rpcCalls).toHaveLength(0);
    expect(has(db.calls[0], "eq", "user_id", "student")).toBe(true);
  });
});
