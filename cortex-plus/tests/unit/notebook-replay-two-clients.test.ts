import { expect, it, vi } from "vitest";
import { fakeSupabase, has } from "./helpers/query-recorder";
import { answerReviewItem } from "@/lib/learning/review-items-store";
import { sealReviewItem } from "@/lib/learning/review-items";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/admin/feature-flags", () => ({ SPACED_REVIEW_FLAG: "review", isFeatureEnabled: async () => true }));

it("K031 · arşiv çalışmasından sonra iki istemciden aynı gün gönderim tek yanlış ve tek tekrar oluşturur", async () => {
  const row = {
    id: "review", source_kind: "quiz", source_ref: "attempt:quiz:2", reason: "miss", topic_label: "Kuvvet",
    status: "active", due_on: "2026-12-05", interval_step: 1, ask_count: 2, lapse_count: 0,
    item: { mode: "choice", multi: false, prompt: "Kuvvetin birimi?", options: ["Newton", "Metre"], correct: ["Newton"],
      variant: { prompt: "Dinamometre neyi ölçer?", options: ["Kuvvet", "Uzunluk"], correct: ["Kuvvet"] } },
  };
  const learned = {
    user_id: "u", source_ref: "attempt:q:2", source: "quiz", mastered_at: "2026-12-04T12:00:00+03:00",
    correct_streak: 2, first_wrong_answer: "Metre",
  };
  expect(sealReviewItem(row)).toMatchObject({ prompt: "Dinamometre neyi ölçer?" });
  const log: unknown[] = [];
  let reopens = 0;
  let outdated = 0;
  const client = () => fakeSupabase(call => {
    if (call.table === "exam_prep_review_items") {
      if (call.op === "select") {
        if (!has(call, "eq", "id", "review")) return { data: [], count: 0 };
        expect(has(call, "eq", "user_id", "u") && has(call, "eq", "exam_prep_id", "p")).toBe(true);
        return { data: structuredClone(row) };
      }
      if (call.op === "update") {
        if (!has(call, "eq", "ask_count", row.ask_count)) {
          outdated++;
          return { data: [] };
        }
        Object.assign(row, call.payload);
        return { data: [{ id: row.id }] };
      }
    }
    if (call.table === "mistake_entries" && call.op === "update") {
      expect(has(call, "eq", "user_id", "u") && has(call, "eq", "source_ref", learned.source_ref)).toBe(true);
      expect(has(call, "gte", "correct_streak", 2)).toBe(true);
      expect(has(call, "lt", "mastered_at", "2026-12-05T00:00:00+03:00")).toBe(true);
      reopens++;
      Object.assign(learned, call.payload);
      return { data: [] };
    }
    if (call.table === "exam_prep_review_answers" && call.op === "insert") {
      log.push(call.payload);
      return { data: [] };
    }
    throw new Error(call.table + " " + call.op);
  });
  const first = client(), second = client();
  const submit = (c: typeof first, now: string, practice = false) => answerReviewItem(c.service as never, {
    userId: "u", itemId: row.id, prepId: "p", examDate: null, answer: { pick: "Uzunluk" }, now: new Date(now), practice,
  });
  // İstanbul gece yarısından hemen önceki arşiv turu takvimi veya defteri değiştirmez.
  expect(await submit(first, "2026-12-04T20:59:59Z", true)).toMatchObject({ correct: false, practiced: true });
  expect(row.ask_count).toBe(2);
  expect(learned.correct_streak).toBe(2);
  expect(log).toHaveLength(0);
  const replies = await Promise.all([first, second].map(c => submit(c, "2026-12-04T21:00:01Z")));
  for (const reply of replies) expect(reply).toMatchObject({ correct: false, practiced: false, correctAnswers: ["Kuvvet"] });
  expect(outdated).toBe(1);
  expect(row).toMatchObject({ ask_count: 3, lapse_count: 1, last_answered_on: "2026-12-05" });
  expect(learned).toMatchObject({ mastered_at: null, correct_streak: 0, first_wrong_answer: "Metre" });
  expect(reopens).toBe(1);
  expect(log).toMatchObject([{ answered_on: "2026-12-05", correct: false }]);
  expect([...first.rpcCalls, ...second.rpcCalls]).toEqual([]);
});
