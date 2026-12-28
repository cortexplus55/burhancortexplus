import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import { countMistakes, loadOpenMistakes, recordMistakes, reviewMistake } from "@/lib/learning/mistake-notebook";
import { loadReportTarget } from "@/lib/learning/question-report/apply";
import { readReportDecision, type ReportDecision } from "@/lib/learning/question-report/decision";
import { getOrCreateDailyDrill } from "@/lib/learning/daily-drill";

const userId = "öğrenci";
const oldQuestionId = "ba88db53-daad-48ee-b2ec-988348b1fc2d";
const setup = { userId, source: "mock" as const, targetId: "exam", questionRef: oldQuestionId };
const options = ["12", "14", "16"];
const choice = { id: oldQuestionId, question_type: "mcq", options, correct_answer: "12", correct_answers: ["12"] };
const fix: ReportDecision = { valid: true, action: "fix", kind: "key", explanation: "Sonuç 14.", correctedKey: ["14"] };
const old = { ...choice, question_type: "multi_mcq", correct_answers: ["12", "16"] };
const rows = [
  { id: "joined", source: "deneme", options, correct_answer: "12 | 16" },
  { id: "first", source: "deneme", options, correct_answer: "12", source_question_id: oldQuestionId },
  { id: "math", source: "deneme", options: ["|x|", "x + 3"], correct_answer: "|x|" },
  { id: "open", source: "deneme", options: [], correct_answer: null },
  { id: "lesson", source: "quiz", options, correct_answer: "12 | 16" },
];

/** İtiraz ve tekrar için aynı oturumun sunucudan okuduğu sınav ve defter kayıtları. */
function database(question: Record<string, unknown> = old, score = 0) {
  const writes: { table: string; data: unknown }[] = [];
  const reads: { table: string; fields: string }[] = [];
  const rpc = vi.fn(async () => ({ data: [], error: null }));
  const from = (table: string) => {
    const filters = new Map<string, unknown>();
    let fields = "";
    let head = false;
    let single = false;
    let updating = false;
    let first = 0;
    let end = rows.length;
    const read = () => {
      if (updating) return { data: null, error: null };
      if (head) return { count: filters.has("source") ? 1 : 4, data: null, error: null };
      if (table === "practice_exams") return { data: { id: "exam", user_id: userId } };
      if (table === "practice_exam_questions") {
        if (single) return { data: question };
        expect(filters.get("practice_exams.user_id")).toBe(userId);
        expect(filters.get("id")).toEqual([oldQuestionId]);
        return { data: question.question_type === "multi_mcq" ? [{ id: oldQuestionId }] : [] };
      }
      if (table === "practice_exam_attempts") return { data: { id: "attempt", score } };
      if (table === "practice_exam_item_reviews") {
        const review = { id: "r1", user_answer: "16", points_max: 4, points_earned: 4, question };
        if (single) return { data: review };
        expect(filters.get("question.exam_id")).toBe(setup.targetId);
        expect(fields).toContain("question:practice_exam_questions!inner");
        return { data: [
          review,
          { ...review, id: "r2", question: old, points_earned: 0 },
          ...(score ? [{ ...review, id: "r3", points_earned: 0 }] : []),
        ] };
      }
      if (table === "daily_drills") return { data: { id: "d1", entry_ids: rows.map(r => r.id) } };
      if (table === "mistake_entries") {
        if (single) return { data: rows.find(row => row.id === filters.get("id")) };
        const selected = filters.has("source") ? rows.filter(row => row.source === "deneme") : rows;
        return { data: selected.slice(first, end) };
      }
      throw new Error(table + " " + fields);
    };
    const query = {
      select(columns: string, opts?: { head: boolean }) {
        fields = columns;
        reads.push({ table, fields });
        head = opts?.head === true;
        return query;
      },
      update(data: unknown) { updating = true; writes.push({ table, data }); return query; },
      eq(key: string, value: unknown) { filters.set(key, value); return query; },
      neq(key: string, value: unknown) { filters.set(key, value); return query; },
      in(key: string, value: unknown) { filters.set(key, value); return query; },
      not: () => query, is: () => query, order: () => query, limit: () => query, or: () => query,
      range(start: number, last: number) { first = start; end = last + 1; return query; },
      maybeSingle() { single = true; return query; },
      then(resolve: (value: unknown) => unknown, reject: (reason: unknown) => unknown) {
        return Promise.resolve(read()).then(resolve, reject);
      },
    };
    return query;
  };
  const db = { from, rpc } as unknown as SupabaseClient;
  return { db, writes, reads, rpc };
}

describe("deneme sorusu için tek anahtar", () => {
  it("karantina için havuz bağlantısını yalnız sunucu kaydından alır, denetçiye göndermez", async () => {
    const poolItemId = "d34865e4-e2bf-45f9-8914-facbaa3afcad";
    const { db, reads } = database({ ...choice, pool_item_id: poolItemId });
    const target = await loadReportTarget(db, setup);
    if ("error" in target) throw Error(target.error);
    expect(reads.find(row => row.table === "practice_exam_questions")?.fields).toContain("pool_item_id");
    expect(target.poolItemId).toBe(poolItemId);
    expect(target.question).not.toHaveProperty("poolItemId");
  });

  it("eski çoklu, birleşik veya çelişkili anahtarın ilk şıkkını itirazla yeniden geçerli kılmaz", async () => {
    for (const question of [old, { ...choice, correct_answers: ["12", "16"] },
      { ...choice, correct_answer: "12 | 16", correct_answers: null }, { ...choice, correct_answers: ["16"] }]) {
      const { db, writes } = database(question);
      expect(await loadReportTarget(db, setup)).toEqual({ error: "unsupported" });
      expect(writes).toHaveLength(0);
    }
  });

  it("model ve kayıt aşamalarında yalnız tek seçenekle düzeltir, defter ile anahtar aynıdır", async () => {
    const { db, writes } = database(choice);
    const target = await loadReportTarget(db, setup);
    if ("error" in target) throw Error(target.error);
    expect(target.question.multi).toBe(false);
    for (const keys of [["14", "16"], ["14", "100"], ["14", "14"]]) {
      expect(readReportDecision({ valid: true, kind: "key", correctOptions: keys }, target.question)?.action).toBe("void");
      await expect(target.apply({ ...fix, correctedKey: keys })).rejects.toThrow("invalid_exam_correction");
    }
    expect(writes).toHaveLength(0);
    expect(await target.apply(fix)).toMatchObject({ correctedKey: ["14"], score: 100 });
    expect(writes.find(w => w.table === "practice_exam_questions")?.data).toMatchObject({ correct_answer: "14", correct_answers: null });
    expect(writes.find(w => w.table === "mistake_entries")?.data).toMatchObject({ correct_answer: "14" });
    expect(writes.find(w => w.table === "practice_exam_item_reviews")?.data)
      .toMatchObject({ verdict: "yanlis", is_correct: false, points_earned: 4, feedback: { keyFixed: true } });
  });

  it("çift doğru itirazı doğrulandığında sayfa yenilense de anahtar geri dönmez", async () => {
    const { db, writes } = database(choice);
    const target = await loadReportTarget(db, setup);
    if ("error" in target) throw Error(target.error);
    await target.apply({ ...fix, action: "void", kind: "ambiguous", correctedKey: null });
    const patch = writes.find(w => w.table === "practice_exam_questions")?.data;
    expect(patch).toMatchObject({ correct_answer: null, correct_answers: null });
    const reloaded = database({ ...choice, ...patch as object });
    expect(await loadReportTarget(reloaded.db, setup)).toEqual({ error: "unsupported" });
  });

  it("kabul edilen itirazda eski çoklu anahtarı dışarıda tutar ve kazanılmış puanı düşürmez", async () => {
    const { db, writes } = database(choice, 90);
    const target = await loadReportTarget(db, setup);
    if ("error" in target) throw Error(target.error);
    expect(await target.apply(fix)).toMatchObject({ score: 90 });
    expect(writes.some(w => w.table === "practice_exam_attempts")).toBe(false);
  });

  it("eski çift anahtar defterde ve kayıtlı günlük turda dönmez, geçmişe yazmaz", async () => {
    const { db, writes, rpc, reads } = database();
    const groups = await loadOpenMistakes(db, userId);
    expect(groups.flatMap(g => g.entries.map(e => e.id))).toEqual(["math", "open", "lesson"]);
    const firstPage = await loadOpenMistakes(db, userId, 2);
    expect(firstPage.flatMap(g => g.entries.map(e => e.id))).toEqual(["math", "open"]);
    expect(await countMistakes(db, userId)).toEqual({ open: 3, mastered: 4 });
    const daily = await getOrCreateDailyDrill(db, userId);
    expect(daily?.questions.map(q => q.id)).toEqual(["math", "open", "lesson"]);
    for (const id of ["joined", "first"]) expect(await reviewMistake(db, userId, id, "12")).toBeNull();
    expect(reads.filter(r => r.table === "practice_exam_questions").every(r => !r.fields.includes("correct"))).toBe(true);
    expect(rpc).not.toHaveBeenCalled();
    expect(writes).toHaveLength(0);
  });

  it("yeni bir çift anahtar deftere kaydedilmez", async () => {
    const { db, reads } = database();
    expect(await recordMistakes(db, userId, [{
      source: "deneme", sourceQuestionId: oldQuestionId, topicLabel: null, questionText: "Soru", options,
      correctAnswer: "12 | 16", wrongAnswer: "14", explanation: null,
    }])).toEqual({ savedCount: 0, ok: true, error: null });
    expect(reads).toHaveLength(0);
  });
});
