import { expect, it, vi } from "vitest";
import { fakeSupabase, has } from "./helpers/query-recorder";
import { POST } from "@/app/api/learning/exam/review-actions/route";

const guard = vi.hoisted(() => vi.fn());
vi.mock("server-only", () => ({}));
vi.mock("@/lib/env", () => ({ env: { APP_SECRET: "local-test" } }));
vi.mock("@/lib/admin/feature-flags", () => ({ SPACED_REVIEW_FLAG: "review", isFeatureEnabled: () => true }));
vi.mock("@/lib/api/guards", () => ({
  withUser: guard, errorResponse: (status: number, error: string) => Response.json({ error }, { status }),
}));
vi.mock("@/lib/content-pool/serve", () => ({
  poolSliceForTopic: () => ({ units: [{ unitId: "math" }] }), sliceOutcomeIds: () => new Set(["prime"]),
}));

it("K030 · ikinci cihaz geçmişi değiştirse de seçici ilk cihazda gösterilen doğrulanmış örneği değerlendirir", async () => {
  const examId = crypto.randomUUID();
  const questionId = crypto.randomUUID();
  const one = { id: crypto.randomUUID(), unit_id: "math", outcome_id: "prime",
    stem: "Aşağıdaki doğal sayılardan hangisi bir asal sayıdır?", choices: ["2", "9", "4", "6", "8"],
    answer: 0, explanation: "2 sayısının tam olarak iki pozitif böleni vardır.", qa: { verified_by: "test" } };
  // Aynı metinli, farklı seçenekli iki örnek. İlk cevap ikincisinde yanlış olurdu.
  const two = { ...one, id: crypto.randomUUID(), choices: ["4", "9", "3", "6", "8"],
    answer: 2, explanation: "3 sayısının tam olarak iki pozitif böleni vardır." };
  const seen = new Set<string>();
  const bank = [one, two];
  const db = fakeSupabase(call => {
    switch (call.table) {
      case "practice_exams": return { data: { exam_prep_id: "prep" } };
      case "exam_preps": return { data: { id: "prep" } };
      case "practice_exam_attempts": return { data: { id: "attempt" } };
      case "practice_exam_questions": return { data: [{ id: questionId, question_text: "Eski soru", question_type: "mcq",
        options: ["İlk", "Son"], correct_answer: "Son", topic_label: "Asal sayılar" }] };
      case "practice_exam_item_reviews": return { data: [{ question_id: questionId, verdict: "yanlis" }] };
      case "question_reports": return { data: [] };
      case "item_bank": {
        expect(has(call, "eq", "status", "verified")).toBe(true);
        expect(has(call, "in", "unit_id", ["math"])).toBe(true);
        const id = call.filters.find(f => f[0] === "eq" && f[1] === "id")?.[2];
        return { data: bank.filter(row => !id || row.id === id) };
      }
      case "item_responses": return { data: [...seen].map(item_id => ({ item_id })) };
    }
  });
  guard.mockResolvedValue({ ok: true, ctx: { userId: "student", service: db.service } });
  const send = (answer?: unknown) => POST(new Request("http://localhost/api/learning/exam/review-actions", {
    method: "POST", body: JSON.stringify({ action: "practice", examId, firstQuestionId: questionId, answer }),
  }));
  const a = await (await send()).json();
  expect(a).toEqual({ itemId: one.id, proof: expect.any(String), prompt: one.stem, options: one.choices });
  seen.add(one.id);
  const b = await (await send()).json();
  expect(b.itemId).toBe(two.id);
  seen.add(two.id);
  const answer = { itemId: a.itemId, proof: a.proof, choice: "2" };
  expect(await (await send(answer)).json()).toEqual({ correct: true, explanation: one.explanation });
  expect(await (await send({ itemId: b.itemId, proof: b.proof, choice: "3" })).json())
    .toEqual({ correct: true, explanation: two.explanation });
  expect((await send({ ...answer, itemId: two.id, choice: "3" })).status).toBe(409);
  one.explanation = "Bu çözüm incelenerek güncellendi.";
  expect((await send(answer)).status).toBe(409);
  bank.shift();
  expect((await send(answer)).status).toBe(409);
  expect(db.calls.filter(c => c.table === "item_responses")).toHaveLength(2);
  expect(db.calls.every(c => c.op === "select")).toBe(true);
  expect(db.rpcCalls).toHaveLength(0);
});
