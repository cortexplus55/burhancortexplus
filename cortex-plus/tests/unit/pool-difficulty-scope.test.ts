import { expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { tryPoolMockExam } from "@/lib/learning/mock-exam/pool-exam";

vi.mock("@/lib/content-pool/serve", () => ({
  poolSliceForTopic: () => ({ units: [{ unitId: "math#1" }] }),
  sliceOutcomeIds: () => new Set(["math#7"]),
}));
vi.mock("@/lib/learning/mock-exam/create", () => ({
  loadMockExamSetup: async () => ({ slots: [{
    topicId: "t1", topicLabel: "Asal sayılar", weightPercent: null, examHeavy: false, outOfScope: false, passageChars: 0,
  }] }),
}));

it.each([20, 0])("K042 · havuzun kaynak sürümü yalnız süreli kâğıtta bağlanır (%i dk)", async durationMinutes => {
  const item = { id: "q1", version: 2, unit_id: "math#1", outcome_id: "math#7", program_id: "math",
    difficulty: "medium", stem: "Aşağıdaki doğal sayılardan hangisi bir asal sayıdır?",
    choices: ["2", "9", "4", "6", "8"], answer: 0,
    explanation: "2 sayısının tam olarak iki pozitif böleni vardır.", qa: { verified_by: "test" } };
  const tables: Record<string, unknown> = {
    exam_preps: { id: "p1", title: "Matematik" },
    exam_prep_topics: [{ id: "t1", label: "Asal sayılar" }],
    item_responses: [], item_bank: [item],
    practice_exams: { id: "e1" }, practice_exam_questions: [{ id: "s1", sort_order: 0 }],
  };
  const written: Record<string, unknown> = {};
  const service = { from(table: string) {
    if (!(table in tables)) throw new Error("Beklenmeyen tablo " + table);
    return {
      select(columns: string) {
        if (table === "item_bank") this.data = [Object.fromEntries(Object.entries(item).filter(([key]) => columns.split(", ").includes(key)))];
        return this;
      },
      insert(value: unknown) { written[table] = value; return this; },
      eq() { return this; }, in() { return this; }, order() { return this; },
      limit() { return this; }, single() { return this; }, maybeSingle() { return this; },
      data: tables[table],
    };
  } } as unknown as SupabaseClient;
  const result = await tryPoolMockExam({ service, userId: "a", prepId: "p1", isPremium: true, durationMinutes, questionCount: 1 });
  expect(result?.planned).toBe(1);
  expect(Object.keys(written)).toEqual(["practice_exams", "practice_exam_questions"]);
  const { blueprint } = written.practice_exams as { blueprint: Record<string, unknown> };
  expect(blueprint.poolScopeV1).toEqual(durationMinutes ? [
    { program: "math", unit: "math#1", outcome: "math#7", version: 2, topic: "t1" },
  ] : undefined);
  expect(written.practice_exam_questions).toMatchObject([{ pool_item_id: "q1", difficulty: "medium", correct_answer: "2" }]);
  expect(Object.keys(result!.questions[0]!).sort()).toEqual(["id", "options", "points", "question_type", "text"]);
});
