import { expect, it, vi } from "vitest";
import { fakeSupabase } from "./helpers/query-recorder";
import { POST } from "@/app/api/learning/question-report/route";

const mocks = vi.hoisted(() => ({ auth: vi.fn(), complete: vi.fn(), usage: vi.fn(), reward: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/api/guards", () => ({ withUser: mocks.auth }));
vi.mock("@/lib/env", () => ({ env: {} }));
vi.mock("@/lib/ai/model-router", () => ({ contentModel: () => "test" }));
vi.mock("@/lib/ai/openai-client", () => ({ openaiClient: () => ({ chat: { completions: { create: mocks.complete } } }) }));
vi.mock("@/lib/credits/service", () => ({ recordUsage: mocks.usage }));
vi.mock("@/lib/learning/question-report/reward", () => ({ settleReward: mocks.reward }));

it.each(["key", "uncertain"])("K044 · denemede %s bildirimi ücretsiz ve tek incelemede kalır", async kind => {
  vi.clearAllMocks();
  const targetId = "00000000-0000-4000-8000-000000000011";
  const questionRef = "00000000-0000-4000-8000-000000000012";
  const pool = "00000000-0000-4000-8000-000000000013";
  let inserted = false;
  const db = fakeSupabase(({ table, op }) => {
    if (table === "question_reports") {
      if (op === "insert" && inserted) return { error: { code: "23505" } };
      if (op === "insert") inserted = true;
      if (["select", "insert", "update"].includes(op)) return { data: { id: "report", verdict: "pending" } };
    }
    if (op !== "select") throw new Error("Beklenmeyen yazma " + table);
    if (table === "practice_exams") return { data: { id: targetId, user_id: "s" } };
    if (table === "practice_exam_questions") return { data: {
      id: questionRef, pool_item_id: pool, question_text: "Hangisi çift sayıdır?",
      question_type: "mcq", options: ["2", "4", "5"], correct_answer: "2", correct_answers: ["2"],
    } };
    if (table === "practice_exam_attempts") return { data: { id: "a", score: 90 } };
    if (table === "practice_exam_item_reviews") return { data: { id: "r", verdict: "yanlis", user_answer: "4" } };
    throw new Error("Beklenmeyen sorgu " + table);
  });
  mocks.auth.mockResolvedValue({ ok: true, ctx: { userId: "s", service: db.service } });
  mocks.usage.mockResolvedValue({});
  mocks.complete.mockResolvedValue({ choices: [{ message: { content: JSON.stringify({
    kind, valid: true, correctOptions: ["2", "4"], explanation: "İkisi de çift.",
  }) } }] });
  const send = () => POST(new Request("http://localhost/", { method: "POST", body: JSON.stringify({
    source: "mock", targetId, questionRef, reason: "options",
  }) }));
  for (let n = 0; n < 2; n++) {
    const response = await send();
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ ok: true, verdict: "pending", rewarded: false });
  }
  expect(mocks.complete).toHaveBeenCalledOnce();
  expect(mocks.usage).toHaveBeenCalledOnce();
  expect(mocks.usage.mock.calls[0][1].actionCode).toBe("CONTENT_PREFETCH");
  expect(mocks.reward).not.toHaveBeenCalled();
  expect(db.rpcCalls).toEqual([]);
  expect(db.calls.filter(c => c.op === "update")).toMatchObject([
    { table: "question_reports", payload: { issue_kind: "uncertain" } },
  ]);
});
