import type { SupabaseClient } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { gradeMockExam } from "@/lib/learning/mock-exam/grade-exam";
import { loadPrepMockResults } from "@/lib/learning/prep-mock-results";

const serviceClient = vi.hoisted(() => vi.fn());
vi.mock("@/lib/supabase/server", () => ({ createServiceClient: serviceClient }));

const attempt = { id: "a1", exam_id: "e1", completed_at: "2026-10-01", score: 88, topic_report: [{ topicLabel: "Konu" }] };
const good = { id: "m", exam_id: "e1", question_type: "mcq", options: ["|x|", "x"], correct_answer: "|x|" };
const questions = [
  good,
  { ...good, id: "old", question_type: "multi_mcq" },
  { ...good, id: "two", correct_answers: ["|x|", "x"] },
  { ...good, id: "conflict", correct_answers: ["x"] },
  { id: "open", exam_id: "e1", question_type: "open" },
];
const reviews = [
  { question_id: "m", is_correct: true },
  { question_id: "old", verdict: "dogru" },
  { question_id: "two", verdict: "yanlis" },
  { question_id: "conflict", verdict: "bos" },
  { question_id: "open", verdict: "kismen" },
];

// Yalnız okuma destekleniyor. Kayıtlı çözüm tekrar notlanmamalı.
function reader(rows: Record<string, unknown>, failPage?: number) {
  const calls: { table: string; fields: string; filters: Record<string, unknown> }[] = [];
  const from = (table: string) => {
    if (!(table in rows)) throw new Error(table);
    const filters: Record<string, unknown> = {};
    let start = 0;
    let end: number | undefined;
    const query = {
      select(fields: string) { calls.push({ table, fields, filters }); return query; },
      eq(key: string, value: unknown) { filters[key] = value; return query; },
      in(key: string, value: unknown) { filters[key] = value; return query; },
      order: () => query, limit: () => query, not: () => query, gte: () => query, lte: () => query,
      range(first: number, last: number) { start = first; end = last + 1; return query; },
      maybeSingle: () => query,
      then(resolve: (value: unknown) => unknown) {
        const value = rows[table];
        const data = Array.isArray(value) ? value.slice(start, end) : value;
        return resolve(start === failPage ? { data: null, error: { code: "err" } } : { data, error: null });
      },
    };
    return query;
  };
  return { db: { from } as unknown as SupabaseClient, calls };
}

const session = {
  practice_exams: [{ id: "e1" }, { id: "live" }],
  practice_exam_attempts: [attempt],
};
const completed = {
  practice_exams: { id: "e1", user_id: "u1" },
  practice_exam_attempts: attempt,
  practice_exam_questions: questions,
  practice_exam_item_reviews: reviews,
};
const replay = (service: SupabaseClient) => gradeMockExam({ service, userId: "u1", examId: "e1", answers: {} });

describe("Geçmiş denemelerde yalnız geçerli soruların sayımı", () => {
  beforeEach(() => serviceClient.mockReset());

  it("tekrar gönderimde eski puanı korur, hatalı cevapları ve eski konu özetini taşımaz", async () => {
    const { db, calls } = reader(completed);
    const result = await replay(db);
    expect(result).toMatchObject({ ok: true, score: 88, correct: 1, wrong: 0, partial: 1, blank: 0, topicReport: [] });
    expect(calls.find(c => c.table === "practice_exam_questions")?.filters).toEqual({ exam_id: "e1" });
    expect(calls.find(c => c.table === "practice_exam_item_reviews")?.filters).toEqual({ attempt_id: "a1" });
    expect(JSON.stringify(result)).not.toContain("|x|");
  });

  it("geçerli denemede saklanan konu özeti korunur, başkasının soruları okunmaz", async () => {
    const valid = reader({ ...completed, practice_exam_questions: [good], practice_exam_item_reviews: reviews.slice(0, 1) });
    expect(await replay(valid.db)).toMatchObject({ ok: true, topicReport: attempt.topic_report });
    const other = reader({ practice_exams: { user_id: "u2" } });
    expect(await replay(other.db)).toMatchObject({ ok: false, status: 403 });
    expect(other.calls).toHaveLength(1);
  });

  it("geçmiş listede yalnız sahipliği ve bitişi doğrulanmış denemeleri sunucuda sayar", async () => {
    const admin = reader({ practice_exam_questions: questions });
    const client = reader(session);
    serviceClient.mockReturnValue(admin.db);
    const history = await loadPrepMockResults(client.db, "u1", "p1");
    expect(history).toMatchObject([{ examId: "e1", pct: 88, questions: 2 }]);
    expect(admin.calls[0]?.filters).toEqual({
      "practice_exams.user_id": "u1", "practice_exams.exam_prep_id": "p1", exam_id: ["e1"],
    });
    expect(client.calls.every(c => !c.fields.includes("correct"))).toBe(true);
    expect(JSON.stringify(history)).not.toContain("|x|");
  });

  it("tamamlanan deneme yoksa servis anahtarına başvurmaz", async () => {
    const { db } = reader({ ...session, practice_exam_attempts: [] });
    expect(await loadPrepMockResults(db, "u1", "p1")).toEqual([]);
    expect(serviceClient).not.toHaveBeenCalled();
  });

  it("tamamı iptal edilen denemeyi sıfır sayar, eksik sayfada kısmi sayı göstermez", async () => {
    const { db } = reader(session);
    const invalid = Array.from({ length: 500 }, () => questions[1]);
    serviceClient.mockReturnValueOnce(reader({ practice_exam_questions: invalid }).db)
      .mockReturnValueOnce(reader({ practice_exam_questions: [...invalid, good] }).db)
      .mockReturnValueOnce(reader({ practice_exam_questions: [...invalid, good] }, 500).db);
    for (const count of [0, 1, null]) {
      expect(await loadPrepMockResults(db, "u1", "p1")).toMatchObject([{ pct: 88, questions: count }]);
    }
  });
});
