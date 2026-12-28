import { describe, expect, it } from "vitest";
import { poolUnit } from "@/lib/content-pool/keys";
import { orderOfficialUnits } from "@/lib/curriculum/official-plan-order";
import { planOfficialUnits, refreshOfficialOrder } from "@/lib/curriculum/official-plan-priority";
import { buildSetupTree, officialSubjectShare } from "@/lib/curriculum/official-setup";
import { plannedTopics, type UnitRating } from "@/lib/curriculum/official-setup-select";
import { redistributeRemainingSchedule } from "@/lib/learning/exam-schedule-v2";
import { computeTopicPolicy } from "@/lib/learning/mastery-policy";
import { activePathNode } from "@/lib/learning/path-step-access";
import { selectPrepTopic } from "@/lib/learning/select-prep-topic";
import { canSkipLearnedStep, plannedTopicBadge } from "@/lib/learning/learned-skip";
import { buildTopicOnlySchedule, topicOnlyScheduleTopics } from "@/lib/learning/topic-only-schedule";
import { poolIdFromSetupId } from "@/lib/level-check/select";
import { fakeSupabase, has } from "./helpers/query-recorder";

const tree = buildSetupTree("lgs");
const planned = plannedTopics(tree, {
  subjectKeys: tree.subjects.map(s => s.key), removedOutcomes: [], removedUnits: [],
});
function unit(name: string, index = 0, rating: UnitRating | null = "zayif") {
  const selected = planned.filter(p => p.programId === "lgs-2027-" + name)[index]!;
  return { ...selected, codes: selected.codes.slice(0, 1), rating };
}
const history = unit("inkilap");
const math = unit("matematik");
const now = new Date("2026-12-28T00:00:00Z");
const past = "2026-12-14T00:00:00Z";
const historyPool = poolUnit(poolIdFromSetupId(history.unitId)!)!;
const mathPool = poolUnit(poolIdFromSetupId(math.unitId)!)!;
const old = { outcome_id: historyPool.outcomes[0]!.outcomeId, n: 1, updated_at: past };
const units = [history, math];
const automatic = { manualOrder: false, now };
const plan = { exam: "lgs" as const, units };

function database(options: { rows?: typeof old[]; manual?: boolean; disabled?: boolean; fail?: boolean } = {}) {
  const db = fakeSupabase(c => {
    if (c.table === "feature_flags") return { data: { enabled: !options.disabled } };
    if (c.table === "outcome_mastery") return options.fail ? { error: { code: "offline" } } : { data: options.rows ?? [] };
    if (c.table === "exam_preps") return {
      data: { learning_preferences: { officialPlan: plan }, topic_order_manual: options.manual ?? false },
    };
  });
  return { ...db, service: db.service as never };
}

describe("K041 · Sınav payı ve kanıt yaşı", () => {
  it("iki bağımsız girdi sırayı tek tek değiştirir ve ön koşul zayıf üniteden önce kalır", () => {
    const before = unit("matematik", 0, null);
    const next = unit("matematik", 1);
    const known = unit("fen", 0, "iyi");
    const input = [known, before, next, history];
    const order = (examWeight: number, forgettingRisk: number) => orderOfficialUnits(input, {
      priorities: new Map([
        [next, { examWeight: 4 / 15, forgettingRisk: 0 }],
        [history, { examWeight, forgettingRisk }],
      ]),
    });
    expect(order(1 / 15, 0)).toEqual([before, next, history, known]);
    expect(order(5 / 15, 0)).toEqual([history, before, next, known]);
    expect(order(1 / 15, 0.5)).toEqual([history, before, next, known]);
    expect(input).toEqual([known, before, next, history]);
    expect(canSkipLearnedStep({ kind: "focused", status: "ready", badge: known.rating })).toBe(false);
    expect(canSkipLearnedStep({ kind: "focused", status: "ready", badge: "learned" })).toBe(true);
    expect(canSkipLearnedStep({ kind: "lesson", status: "ready", badge: "learned" })).toBe(false);
  });

  it("yalnız yeterli öğrenme kanıtı olan konunun tekrarı atlanabilir", () => {
    const badgeFor = (separate: boolean) => plannedTopicBadge({
      topicLabel: math.topic, plannedLabels: [history.topic, math.topic], targetScore: 70,
      mastery: [{
        topicKey: math.topic, measured: true, level: "solid", confidence: 1, evidenceCount: 8,
        independentCorrect: 8, independentTotal: 8, firstAttemptCorrect: 8, firstAttemptTotal: 8,
        lastPracticedAt: now.toISOString(),
        policy: computeTopicPolicy(Array.from({ length: 8 }, (_, i) => ({
          questionPreview: "Örnek " + i, sourceKind: "quiz", correct: true, hintAssisted: false,
          isFirstAttempt: true, attemptId: separate && i > 3 ? "second" : "first",
          createdAt: i > 3 ? now.toISOString() : past,
        })), now),
      }],
    });
    expect(canSkipLearnedStep({ kind: "focused", status: "ready", badge: badgeFor(false) })).toBe(false);
    expect(canSkipLearnedStep({ kind: "focused", status: "ready", badge: badgeFor(true) })).toBe(true);
  });

  it("elle eski dersi açıp plana dönünce ilk bekleyen adım ve otomatik sıralama korunur", async () => {
    const nodes = [
      { id: "old", sort_order: 0, status: "done", session_meta: { topicId: "math", topicTitle: math.topic } },
      { id: "next", sort_order: 1, status: "ready", session_meta: { topicId: "history", topicTitle: history.topic } },
    ];
    const db = fakeSupabase(c => {
      if (c.table === "exam_preps") return { data: { id: "p", intro_completed_at: past } };
      if (c.table === "exam_prep_topics") return { data: { id: "math", label: math.topic } };
      if (c.table === "exam_prep_nodes") return { data: nodes };
    });
    const service = { from(table: string) {
      const query = db.service.from(table);
      query.or = () => query;
      return query;
    } };
    const selection = await selectPrepTopic(service as never, { userId: "u", prepId: "p", topicId: "math" });
    expect(selection).toEqual({ ok: true, nextHref: "/deneme-sinavlari/p/dugum/old" });
    expect(db.calls.filter(c => c.op !== "select").map(c => c.payload)).toEqual([{ active_topic_id: "math" }]);
    expect(activePathNode(nodes.map(n => ({ ...n, sortOrder: n.sort_order })))?.id).toBe("next");
  });

  it("resmî katsayıyı önce, yoksa aynı testteki soru payını kullanır, tahminleri dışlar", () => {
    expect(officialSubjectShare("lgs", history.programId, history.part)).toBeCloseTo(1 / 15);
    expect(officialSubjectShare("lgs", math.programId, math.part)).toBeCloseTo(4 / 15);
    expect(officialSubjectShare("yks", "yks-2026-matematik", "TYT")).toBeCloseTo(40 / 120);
    expect(officialSubjectShare("kpss", "kpss-2026-deep-turkce", null)).toBeNull();
  });

  it("seçili kazanımları öğrenciyle sınırlar, 14 günlük kanıt daha yüksek katsayıyı geçebilir", async () => {
    const db = database({ rows: [old] });
    expect(await planOfficialUnits(database().service, "u", plan, automatic)).toEqual([math, history]);
    expect(await planOfficialUnits(db.service, "u", plan, automatic)).toEqual([history, math]);
    const reads = db.calls.filter(c => c.table === "outcome_mastery");
    expect(reads).toHaveLength(1);
    expect(has(reads[0]!, "eq", "user_id", "u")).toBe(true);
    expect(has(reads[0]!, "in", "outcome_id", [old.outcome_id, mathPool.outcomes[0]!.outcomeId])).toBe(true);
    expect(db.calls.every(c => c.op === "select")).toBe(true);
    expect(db.rpcCalls).toHaveLength(0);
  });

  it("çıkarılan kazanım, bozuk veya gelecekteki tarih ve sıfır deneme öncelik kazandırmaz", async () => {
    const rows = [
      { ...old, outcome_id: historyPool.outcomes[1]!.outcomeId },
      { ...old, n: 0 }, { ...old, updated_at: "geçersiz" }, { ...old, updated_at: "2027-01-01" },
      { ...old, updated_at: now.toISOString() },
    ];
    expect(await planOfficialUnits(database({ rows }).service, "u", plan, automatic)).toEqual([math, history]);
    expect(await planOfficialUnits(database({ fail: true }).service, "u", plan, automatic)).toEqual([math, history]);
  });

  it("elle sıralama ve kapalı uyarlama geçmişi okumaz", async () => {
    const db = database({ disabled: true });
    expect(await planOfficialUnits(db.service, "u", plan, { manualOrder: true })).toEqual(units);
    expect(db.calls).toHaveLength(0);
    expect(await planOfficialUnits(db.service, "u", plan, automatic)).toEqual(units);
    expect(db.calls.map(c => c.table)).toEqual(["feature_flags"]);
  });

  it("yeniden planlama kalan dersleri günceller, tamamlanan dersi çoğaltmaz, etkinlik dizinini korur", async () => {
    const titles = [math.topic, history.topic];
    const topics = topicOnlyScheduleTopics(titles, titles);
    const input = { userId: "u", prepId: "p", topics, now };
    const db = database({ rows: [old] });
    const reordered = await refreshOfficialOrder(db.service, input);
    expect(reordered.map(t => t.pathIndex)).toEqual([1, 0]);
    const read = db.calls.find(c => c.table === "exam_preps")!;
    expect(has(read, "eq", "id", "p") && has(read, "eq", "user_id", "u")).toBe(true);
    const { schedule } = buildTopicOnlySchedule({ titles, hardTopics: titles, dailyMinutes: 60, daysToExam: 120 });
    const firstLesson = schedule.sessions.find(s => s.role === "learn")!;
    const rebuild = (completed: typeof schedule.sessions) => redistributeRemainingSchedule({
      previous: schedule, completed, topics: reordered, daysToExam: 120, dailyMinutes: 60, studyDays: [1, 2, 3, 4, 5],
    }).sessions.filter(s => s.role === "learn").map(s => s.topicId);
    expect(rebuild([])).toEqual(["topic:1", "topic:0"]);
    expect(rebuild([firstLesson])).toEqual(["topic:0", "topic:1"]);
    expect(await refreshOfficialOrder(database({ manual: true, rows: [old] }).service, input)).toBe(topics);
    const custom = [{ ...topics[0]!, prerequisites: ["topic:1"] }, topics[1]!];
    expect(await refreshOfficialOrder(db.service, { ...input, topics: custom })).toBe(custom);
  });
});

it("K039 · aynı takvimde ölçüm değişince otomatik yol değişir, elle seçilen sıra korunur", async () => {
  const titles = [math.topic, history.topic];
  const topics = topicOnlyScheduleTopics(titles, titles);
  const order = async (weak: number, manual = false) => {
    const measured = topics.map((topic, i) => ({ ...topic, measuredLevel: i === weak ? "weak" as const : "solid" as const }));
    const input = { prepId: "p", userId: "u", now, topics: measured };
    const pending = await refreshOfficialOrder(database({ manual }).service, input);
    return pending.map(t => t.title);
  };
  expect(await order(0)).toEqual(titles);
  expect(await order(1)).toEqual([...titles].reverse());
  expect(await order(1, true)).toEqual(titles);
});
