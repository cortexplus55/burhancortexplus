import { describe, expect, it, vi } from "vitest";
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
import { programTestWeight } from "@/lib/curriculum/yks-alan";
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

function database(options: { responses?: unknown[]; rows?: typeof old[]; manual?: boolean; disabled?: boolean; fail?: boolean; preferences?: unknown } = {}) {
  const db = fakeSupabase(c => {
    if (c.table === "item_responses") return { data: options.responses ?? [] };
    if (c.table === "feature_flags") return { data: { enabled: !options.disabled } };
    if (c.table === "outcome_mastery") return options.fail ? { error: { code: "offline" } } : { data: options.rows ?? [] };
    if (c.table === "exam_preps") return {
      data: { learning_preferences: options.preferences ?? { officialPlan: plan }, topic_order_manual: options.manual ?? false },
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

describe("K039 · bölümün alanı ve ölçülen düzey", () => {
  const candidates = plannedTopics(buildSetupTree("yks"), {
    subjectKeys: ["tyt-matematik", "ayt-tarih"], removedOutcomes: [], removedUnits: [],
  });
  const units = ["TYT", "AYT"].map(part => {
    const selected = candidates.find(unit => unit.part === part)!;
    return { ...selected, rating: "zayif" as const };
  });
  const titles = units.map(u => u.topic);
  const preferences = (alan: "ea" | "soz", targetRank = 8000) => ({
    examTrack: "yks",
    officialPlan: { exam: "yks" as const, alan, singleSubject: false, units },
    programGoal: { programId: alan === "ea" ? "buu-2026-hukuk" : "buu-2026-tarih", targetRank },
  });
  async function order(prefs: unknown, levels = ["weak", "weak"], manual = false) {
    const db = database({ manual, preferences: prefs });
    const topics = topicOnlyScheduleTopics(titles, titles).map((topic, i) => ({
      ...topic, measuredLevel: levels[i] as "weak" | "solid",
    }));
    return refreshOfficialOrder(db.service, { userId: "u", prepId: "p", now, topics });
  }

  it("K039 · aynı EA ve takvimde gerçek yanıt açığı, bölüm eşiği ve son hafta birlikte işlenir", async () => {
    vi.stubEnv("NEXT_PUBLIC_YKS_PROGRAM_GOAL", "1");
    const answers = (wrong: number[]) => units.flatMap((u, i) => {
      const pool = poolUnit(poolIdFromSetupId(u.unitId)!)!;
      const outcome = pool.outcomes.find(o => u.codes.includes(o.code))!;
      return Array.from({ length: 5 }, (_, j) => ({
        unit_id: pool.unitId, outcome_id: outcome.outcomeId, item_id: i + "-" + j,
        correct: j >= wrong[i]!, chosen: 0, created_at: past,
      }));
    });
    async function planFor(programId: string, wrong = [2, 3], days = 45, manual = false, targetRank = 8000) {
      const prefs = { ...preferences("ea"), programGoal: { programId, targetRank } };
      const db = database({ manual, preferences: prefs, responses: answers(wrong) });
      const topics = topicOnlyScheduleTopics(titles, titles).map(topic => ({ ...topic, measuredLevel: "weak" as const }));
      const result = await refreshOfficialOrder(db.service, { userId: "u", prepId: "p", now, topics, daysToExam: days });
      for (const c of db.calls.filter(c => c.table === "item_responses")) {
        expect(has(c, "eq", "user_id", "u") && has(c, "eq", "prep_id", "p")).toBe(true);
      }
      return result.map(t => t.title);
    }
    try {
      const bursa = "buu-2026-hukuk", ankara = "bilkent-2026-hukuk-tam";
      const reversed = titles.slice().reverse();
      expect(await planFor(bursa)).toEqual(reversed);
      expect(await planFor(ankara)).toEqual(titles);
      expect(await planFor(ankara, [2, 3], 45, false, 300)).toEqual(reversed);
      expect(await planFor(bursa, [2, 3], 4)).toEqual(titles);
      expect(await planFor(bursa, [4, 1])).toEqual(titles);
      expect(await planFor(bursa, [2, 3], 45, true)).toEqual(titles);
      expect(await planFor(bursa, [2, 3], 0)).toEqual(titles);
    } finally { vi.unstubAllEnvs(); }
  });

  it("2026 test ağırlıkları, aynı programdaki Tarih ve Coğrafya testleri ve bilinmeyen ders", () => {
    const weight = (area: "say" | "ea" | "soz", program: string, part = "AYT") =>
      programTestWeight(area, "yks-2026-" + program, part);
    expect(weight("say", "matematik", "TYT")).toBeCloseTo(0.132);
    expect(weight("ea", "fizik", "TYT")).toBeCloseTo(0.068);
    expect(weight("say", "matematik")).toBe(0.3);
    expect(weight("say", "fizik")).toBe(0.1);
    expect(weight("soz", "tarih")).toBe(0.15);
    expect(weight("soz", "cografya")).toBe(0.13);
    expect(weight("ea", "tarih")).toBe(0.07);
    expect(weight("ea", "cografya")).toBe(0.05);
    expect(weight("ea", "biyoloji")).toBe(0);
    expect(weight("soz", "yok")).toBeNull();
  });

  it("kurulum ve yeniden dağıtım aynı hedefi kullanır, biten dersi ikinci kez eklemez", async () => {
    vi.stubEnv("NEXT_PUBLIC_YKS_PROGRAM_GOAL", "1");
    try {
      const prefs = preferences("soz");
      const initial = await planOfficialUnits(database({}).service, "u", prefs.officialPlan, {
        manualOrder: false, preferences: prefs, now,
      });
      const pending = await order(prefs);
      expect(initial.map(u => u.topic)).toEqual(titles.slice().reverse());
      expect(pending.map(t => t.title)).toEqual(initial.map(u => u.topic));
      const { schedule } = buildTopicOnlySchedule({ titles, hardTopics: titles, dailyMinutes: 60, daysToExam: 120 });
      const completed = schedule.sessions.find(s => s.role === "learn")!;
      for (const done of [[], [completed]]) {
        const plan = redistributeRemainingSchedule({ previous: schedule, completed: done, topics: pending,
          daysToExam: 120, dailyMinutes: 60, studyDays: [1, 2, 3, 4, 5] });
        const lessons = plan.sessions.filter(s => s.role === "learn");
        expect(lessons.map(s => s.topicId)).toEqual(done.length ? ["topic:0", "topic:1"] : ["topic:1", "topic:0"]);
        if (done.length) expect(lessons[0]).toEqual(completed);
      }
    } finally { vi.unstubAllEnvs(); }
  });

  it("iki zayıf dersin sırası hedef programın puan türüne göre değişir, hedef sıra ustalık olmaz", async () => {
    vi.stubEnv("NEXT_PUBLIC_YKS_PROGRAM_GOAL", "1");
    try {
      expect((await order(preferences("ea"))).map(t => t.title)).toEqual(titles);
      const social = await order(preferences("soz"));
      expect(social.map(t => t.title)).toEqual(titles.slice().reverse());
      expect(social.map(t => t.pathIndex)).toEqual([1, 0]);
      expect(await order(preferences("soz", 1))).toEqual(social);
      expect((await order(preferences("soz"), ["weak", "solid"])).map(t => t.title)).toEqual(titles);
      expect((await order(preferences("ea"), ["solid", "weak"])).map(t => t.title)).toEqual(titles.slice().reverse());
      expect((await order(preferences("soz"), undefined, true)).map(t => t.title)).toEqual(titles);
    } finally { vi.unstubAllEnvs(); }
  });

  it("bayrak kapalı, hedefsiz veya program ve alan çelişkiliyse eski sırayı korur", async () => {
    vi.stubEnv("NEXT_PUBLIC_YKS_PROGRAM_GOAL", "0");
    try {
      const prefs = preferences("soz");
      const original = await order(prefs);
      vi.stubEnv("NEXT_PUBLIC_YKS_PROGRAM_GOAL", "1");
      expect(await order({ ...prefs, programGoal: undefined })).toEqual(original);
      expect(await order({ ...prefs, programGoal: preferences("ea").programGoal })).toEqual(original);
      expect(await order(preferences("soz", 0))).toEqual(original);
    } finally { vi.unstubAllEnvs(); }
  });
});

it("K039 · yalnız geçerli işaretlenmiş son farklı sorular ölçülür, başka hazırlık veya eksik ölçüm kullanılmaz", async () => {
  const { programPractice } = await import("@/lib/curriculum/program-practice");
  const u = plannedTopics(buildSetupTree("yks"), {
    subjectKeys: ["tyt-matematik"], removedOutcomes: [], removedUnits: [],
  })[0]!;
  const pool = poolUnit(poolIdFromSetupId(u.unitId)!)!;
  const prefs = { examTrack: "yks", officialPlan: { exam: "yks", singleSubject: false, alan: "ea", units: [u] },
    programGoal: { programId: "buu-2026-hukuk", targetRank: 8000 } };
  const base = { unit_id: pool.unitId, outcome_id: pool.outcomes.find(o => u.codes.includes(o.code))!.outcomeId,
    correct: true, chosen: 0, created_at: past };
  const data = [{ ...base, item_id: "1" }, { ...base, item_id: "1", correct: false },
    { ...base, item_id: "2", correct: false }, { ...base, item_id: "3", chosen: null },
    { ...base, item_id: "4", outcome_id: "else" }, { ...base, item_id: "5", created_at: "2029-02-01" }];
  const db = fakeSupabase(() => ({ data }));
  const input = { userId: "u", prepId: "p", preferences: prefs, now, daysToExam: 5 };
  vi.stubEnv("NEXT_PUBLIC_YKS_PROGRAM_GOAL", "1");
  try {
    expect(await programPractice(db.service as never, input)).toEqual([]);
    data.push({ ...base, item_id: "6" });
    expect(await programPractice(db.service as never, input)).toMatchObject([{ answered: 3, wrong: 1, net: 1.75, focus: "lastWeek" }]);
    expect(has(db.calls[0]!, "eq", "item_bank.status", "verified")).toBe(true);
    expect(has(db.calls[0]!, "eq", "prep_id", "p")).toBe(true);
    expect(has(db.calls[0]!, "eq", "user_id", "u")).toBe(true);
  } finally { vi.unstubAllEnvs(); }
});
