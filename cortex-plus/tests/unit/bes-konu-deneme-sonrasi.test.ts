import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeSupabase, type FakeCall } from "./helpers/query-recorder";

/*
  29 Kasım 2026 canlı P0 (5 konulu hazırlık, 3 karma belge): beş konu da %83–100 bitti, Tamamlama 23/28; yazılı denemeden
  92/100 (9D/1Y) gelince takvim yeniden kuruldu, yol 28 adımdan 43'e çıktı, beş konu %100'den %57–59'a, Genel Hazırlık
  %85'ten %53'e düştü; yeni adımlar Son Kontrol ve Hazırsın'ın önüne kilitlendi.

  Kök neden: %90+ sonuçta uyarlamalı yol konunun ek testlerini DÜĞÜMLERDEN siliyor, takvim kaydı (`schedule_v2`) onları
  tutuyordu. Zorla yeniden kurulum bu oturumları "kalan iş" sayıp yeni düğüm olarak geri yazıyor, kurulum kalan süreyi
  yeni işle de dolduruyordu. Konunun paydası şişiyordu (konu hâkimiyeti = biten adım / adım × doğruluk).

  Senaryo yapay ve ders bağımsız (Konu 1–5), kurulum ve yüzde hesabı gerçek kodla.
*/

const mocks = vi.hoisted(() => ({ flag: vi.fn(), tracking: vi.fn() }));
vi.mock("@/lib/admin/feature-flags", () => ({
  PDF_LEARNING_V2_FLAG: "pdf_learning_v2",
  isFeatureEnabled: mocks.flag,
}));
vi.mock("@/lib/learning/learning-tracking-persist", () => ({
  recordLearningTrackingAfterComplete: mocks.tracking,
}));

import {
  buildExamScheduleV2,
  nodeWorkKey,
  redistributeRemainingSchedule,
  scheduleSessionsToNodeDrafts,
  type ScheduleBuildResult,
  type ScheduleTopicInput,
} from "@/lib/learning/exam-schedule-v2";
import { withTemplateFillers } from "@/lib/learning/exam-prep-plan";
import {
  completedRefsFromDoneNodes,
  pendingWorkPlan,
  rebuildPrepSchedule,
  sessionsToInsert,
  type PrepNodeForReschedule,
} from "@/lib/learning/exam-prep-reschedule-apply";
import { inFinalSection } from "@/lib/learning/final-block";
import {
  extraPracticeToSkip,
  MOCK_REMEDIATION_MAX,
  mockRemediationMeta,
  mockRemediationTargets,
  type PathNodeRow,
} from "@/lib/learning/path-change";
import { topicStepCounts, topicStepShares, type CoverageNode } from "@/lib/learning/topic-step-coverage";
import { policyDisplayPct } from "@/lib/learning/mastery-policy";
import { addMockRemediation, writeBackMockToPrep } from "@/lib/learning/mock-exam/prep-writeback";
import type { MockGradeItem } from "@/lib/learning/mock-exam";

const STUDY_DAYS = [1, 2, 3, 4, 5, 6, 7];
const TOPICS: ScheduleTopicInput[] = [1, 2, 3, 4, 5].map((i) => ({
  id: `t${i}`,
  title: `Konu ${i}`,
  objective: `Hedef ${i}`,
  pageNumbers: [i],
  measuredLevel: "emerging",
  // Beş eşit konu: her biri %20 ağırlık, kurulum her birine ek test yazar.
  weightPercent: 20,
}));
const COVERAGE_TOPICS = TOPICS.map((topic) => ({ id: topic.id, label: topic.title }));
/** Denemeden önceki ipucusuz doğruluk (canlıdaki %83–100 aralığı). */
const ACCURACY: Record<string, number> = { "konu 1": 100, "konu 2": 95, "konu 3": 90, "konu 4": 100, "konu 5": 83 };

function meta(node: PrepNodeForReschedule): Record<string, unknown> {
  return (node.session_meta ?? {}) as Record<string, unknown>;
}

function asRows(nodes: readonly PrepNodeForReschedule[]): PathNodeRow[] {
  return nodes.map((node) => ({ id: node.id, kind: node.kind, status: node.status, sortOrder: node.sort_order, sessionMeta: meta(node) }));
}

function asCoverage(nodes: readonly PrepNodeForReschedule[]): CoverageNode[] {
  return nodes.map((node) => ({ id: node.id, kind: node.kind, status: node.status, sessionMeta: meta(node) }));
}

/** Konu hâkimiyeti (ekrandaki yüzde) ve Genel Hazırlık (konuların ortalaması), gerçek formülle. */
function readiness(nodes: readonly PrepNodeForReschedule[], accuracy = ACCURACY) {
  const shares = topicStepShares(topicStepCounts(asCoverage(nodes), COVERAGE_TOPICS));
  const perTopic = Object.fromEntries(
    Object.keys(accuracy).map((key) => [
      key,
      policyDisplayPct({ pct: accuracy[key]!, evidenceCount: 12, hintAssisted: 0 }, shares[key] ?? 0),
    ]),
  );
  const values = Object.values(perTopic);
  return { shares, perTopic, overall: Math.round(values.reduce((sum, value) => sum + value, 0) / values.length) };
}

/**
 * Hazırlık kurulur (gerçek takvim + şablon), her konunun ilk testinden sonra %90+ geldiği için ek testler yoldan çıkar
 * (gerçek `extraPracticeToSkip`), beş konunun bütün adımları ve yazılı deneme biter; final adımları bekler.
 */
function fiveTopicPathAtMock(options: { pendingTopic?: string } = {}) {
  const plan = buildExamScheduleV2({
    daysToExam: 28,
    dailyMinutes: 45,
    studyDays: STUDY_DAYS,
    topics: TOPICS,
    fromDate: new Date("2026-11-01T12:00:00"),
    targetScore: 75,
  });
  const drafts = withTemplateFillers(scheduleSessionsToNodeDrafts(plan.sessions));
  let nodes: PrepNodeForReschedule[] = drafts.map((draft, index) => ({
    id: `n${index}`,
    kind: draft.kind,
    sort_order: draft.sortOrder,
    status: "locked",
    session_meta: draft.meta,
  }));
  const extrasAtStart = nodes.filter((node) => node.kind === "quiz" && Number(meta(node).practiceVariant ?? 0) >= 1).length;
  const removed: string[] = [];
  for (const topic of TOPICS) {
    if (topic.id === options.pendingTopic) continue;
    const quiz = nodes.find((node) => node.kind === "quiz" && meta(node).topicId === topic.id)!;
    const skip = extraPracticeToSkip(asRows(nodes), { id: quiz.id, kind: "quiz", sortOrder: quiz.sort_order }, { topicId: topic.id, topicTitle: topic.title }, new Set());
    removed.push(...skip);
    nodes = nodes.filter((node) => !skip.includes(node.id));
  }
  let readySet = false;
  nodes = nodes.map((node) => {
    const topicStep = !inFinalSection(node.kind, meta(node) as never);
    const done = node.kind === "written_exam" || (topicStep && meta(node).topicId !== options.pendingTopic);
    if (done) return { ...node, status: "done" };
    const status = readySet ? "locked" : "ready";
    readySet = true;
    return { ...node, status };
  });
  return { plan, nodes, extrasAtStart, removed };
}

function rebuildService(nodes: readonly PrepNodeForReschedule[]) {
  return fakeSupabase((call: FakeCall) => {
    if (call.table === "exam_prep_node_attempts") {
      return { data: nodes.filter((node) => node.status === "done").map((node) => ({ node_id: node.id })) };
    }
    return {};
  });
}

/** Sınav günü bugünden `days` gün sonra (yeniden kurulum kalan günü bugünden sayar). */
function examDateIn(days: number): string {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Istanbul" }).format(date);
}

function rebuildInput(plan: ScheduleBuildResult, nodes: PrepNodeForReschedule[], extra: Partial<Parameters<typeof rebuildPrepSchedule>[1]> = {}) {
  return {
    prepId: "p1",
    userId: "u1",
    examDate: examDateIn(20),
    dailyMinutes: 45,
    studyDays: STUDY_DAYS,
    topics: TOPICS,
    previous: plan,
    nodes,
    targetScore: 75,
    ...extra,
  };
}

/** Denemenin 10 sorusu: her konudan 2; `wrongTopics` konusundaki ilk soru yanlış. */
function mockItems(wrongTopics: string[] = ["Konu 3"]): MockGradeItem[] {
  return TOPICS.flatMap((topic) =>
    [0, 1].map((index) => {
      const wrong = index === 0 && wrongTopics.includes(topic.title);
      return {
        questionId: `q-${topic.id}-${index}`,
        userAnswer: "x",
        isCorrect: !wrong,
        pointsEarned: wrong ? 0 : 10,
        pointsMax: 10,
        verdict: wrong ? ("yanlis" as const) : ("dogru" as const),
        explanation: "",
        feedback: null,
        topicId: `prep-topic-${topic.id}`,
        topicLabel: topic.title,
      };
    }),
  );
}

describe("5 konulu hazırlık · yazılı deneme 92/100 sonrası yüzde koruması (canlı P0)", () => {
  it("senaryo gerçek: kurulum ek test yazdı, %90+ sonuç onları yoldan çıkardı; eski kurulum onları geri getirirdi", () => {
    const { plan, nodes, extrasAtStart, removed } = fiveTopicPathAtMock();
    expect(extrasAtStart).toBeGreaterThanOrEqual(TOPICS.length);
    expect(removed.length).toBe(extrasAtStart);
    const done = nodes.filter((node) => node.status === "done");
    // Kimliksiz (eski) kurulum: yolda düğümü kalmamış ek testler "kalan iş" sayılır, yeni adım olarak geri gelir.
    const legacy = redistributeRemainingSchedule({
      previous: plan,
      completed: completedRefsFromDoneNodes(done),
      dailyMinutes: 45,
      studyDays: STUDY_DAYS,
      daysToExam: 22,
      topics: TOPICS,
      fromDate: new Date("2026-11-07T12:00:00"),
      targetScore: 75,
    });
    const resurrected = sessionsToInsert(legacy, done).filter((session) => session.topicId !== "mock" && session.role !== "mock");
    expect(resurrected.length).toBeGreaterThan(0);
  });

  it("yeniden kurulum öğrenilmiş konulara tek bir yeni adım yazmaz; yol olduğu gibi kalır", async () => {
    const { plan, nodes } = fiveTopicPathAtMock();
    const fake = rebuildService(nodes);
    const result = await rebuildPrepSchedule(fake.service as never, rebuildInput(plan, nodes));
    expect(result).toMatchObject({ ok: true, unchanged: true });
    // Silen ve yeniden yazan işlev hiç çağrılmaz: final adımları (Son Kontrol, Hazırsın) yerinde kalır.
    expect(fake.rpcCalls.filter((call) => call.name === "replace_exam_prep_schedule")).toEqual([]);
  });

  it("konu hâkimiyeti ve Genel Hazırlık deneme + yeniden kurulum + telafi adımından sonra düşmez", async () => {
    const { plan, nodes } = fiveTopicPathAtMock();
    const before = readiness(nodes);
    for (const share of Object.values(before.shares)) expect(share).toBe(1);
    expect(before.overall).toBe(94);

    const fake = rebuildService(nodes);
    await rebuildPrepSchedule(fake.service as never, rebuildInput(plan, nodes));
    // Telafi: yalnız Konu 3 (denemede 1 yanlış), tek adım.
    const targets = mockRemediationTargets(mockItems(["Konu 3"]), asRows(nodes));
    expect(targets.map((target) => [target.topicTitle, target.wrong])).toEqual([["Konu 3", 1]]);
    const mockNode = nodes.find((node) => node.kind === "written_exam")!;
    const remediation: PrepNodeForReschedule = {
      id: "n-telafi",
      kind: "focused",
      sort_order: mockNode.sort_order + 1,
      status: "ready",
      session_meta: mockRemediationMeta(targets[0]!, mockNode.id, "2026-11-28"),
    };
    const withRemediation = [...nodes, remediation];
    const after = readiness(withRemediation);
    expect(after.shares).toEqual(before.shares);
    expect(after.perTopic).toEqual(before.perTopic);
    expect(after.overall).toBe(before.overall);
    // Adım sayısı: hiçbir konuya yeni kilitli adım girmedi (paydalar aynı).
    expect(topicStepCounts(asCoverage(withRemediation), COVERAGE_TOPICS)).toEqual(topicStepCounts(asCoverage(nodes), COVERAGE_TOPICS));

    // Telafi bitince Konu 3'ün yüzdesi düşmez (biten adım ve adım birlikte artar).
    const finished = readiness(withRemediation.map((node) => (node.id === "n-telafi" ? { ...node, status: "done" } : node)));
    expect(finished.perTopic["konu 3"]).toBe(before.perTopic["konu 3"]);
    expect(finished.overall).toBe(before.overall);
  });

  it("telafi bekliyorken sayfa açılışındaki yeniden kurulum onu silmez ve yine yeni adım yazmaz", async () => {
    const { plan, nodes } = fiveTopicPathAtMock();
    const mockNode = nodes.find((node) => node.kind === "written_exam")!;
    const [target] = mockRemediationTargets(mockItems(["Konu 3"]), asRows(nodes));
    const remediation: PrepNodeForReschedule = {
      id: "n-telafi",
      kind: "focused",
      sort_order: mockNode.sort_order + 1,
      status: "ready",
      session_meta: mockRemediationMeta(target!, mockNode.id, "2026-11-28"),
    };
    const fake = rebuildService([...nodes, remediation]);
    const result = await rebuildPrepSchedule(fake.service as never, rebuildInput(plan, [...nodes, remediation]));
    expect(result).toMatchObject({ ok: true, unchanged: true });
    expect(fake.rpcCalls).toEqual([]);
    expect(pendingWorkPlan([remediation]).keep.map((node) => node.id)).toEqual(["n-telafi"]);
  });

  it("deneme yolun ortasında çözülürse yalnız bekleyen iş taşınır; silinen ek testler geri gelmez, telafi korunur", async () => {
    const { plan, nodes } = fiveTopicPathAtMock({ pendingTopic: "t5" });
    const mockNode = nodes.find((node) => node.kind === "written_exam")!;
    const remediation: PrepNodeForReschedule = {
      id: "n-telafi",
      kind: "focused",
      sort_order: mockNode.sort_order + 1,
      status: "locked",
      session_meta: { topicId: "t3", topicTitle: "Konu 3", role: "practice", calendarDate: "2026-11-20", adaptive: "low", adaptiveReason: "mock" },
    };
    const all = [...nodes, remediation];
    const pendingTopicWork = nodes
      .filter((node) => node.status !== "done" && meta(node).topicId === "t5" && !inFinalSection(node.kind, meta(node) as never))
      .map((node) => nodeWorkKey(node.kind, node.session_meta))
      .sort();
    const fake = rebuildService(all);
    const result = await rebuildPrepSchedule(fake.service as never, rebuildInput(plan, all));
    expect(result.ok).toBe(true);
    const replace = fake.rpcCalls.find((call) => call.name === "replace_exam_prep_schedule")!;
    const args = replace.args as { p_nodes: { kind: string; session_meta: Record<string, unknown> }[]; p_preserved_ids: string[] };
    const written = args.p_nodes.filter((node) => !inFinalSection(node.kind as never, node.session_meta as never));
    // Konu 1–4'e hiçbir şey yazılmaz; Konu 5'e bekleyen işinden fazlası yazılmaz.
    expect(written.filter((node) => node.session_meta.topicId !== "t5")).toEqual([]);
    const writtenKeys = written.map((node) => nodeWorkKey(node.kind, node.session_meta)).sort();
    // Yazılan her iş bekleyen işten (yeni iş yok); dersi, ilk testi, D/Y'si ve etkileşim adımı aynı türle taşınır.
    // Sınava 21 günden az kaldığı için kurulum ikinci ek testi yazmaz (`extraPracticeForTopic`): sıkışma, ekleme değil.
    const left = [...pendingTopicWork];
    for (const key of writtenKeys) {
      const at = left.indexOf(key);
      expect(at, `bekleyen işte yok: ${key}`).toBeGreaterThanOrEqual(0);
      left.splice(at, 1);
    }
    expect(writtenKeys).toEqual(
      expect.arrayContaining(["t5:learn:lesson:0", "t5:practice:quiz:0:v0", "t5:practice:true_false:0", "t5:practice:qa:0"]),
    );
    expect(args.p_preserved_ids).toContain("n-telafi");
  });

  it("öğrenci sınav tarihini ertelerse yeni iş eklenebilir ama yoldan çıkarılmış ek test geri gelmez", async () => {
    const { plan, nodes } = fiveTopicPathAtMock({ pendingTopic: "t5" });
    const fake = rebuildService(nodes);
    const result = await rebuildPrepSchedule(fake.service as never, rebuildInput(plan, nodes, { examDate: examDateIn(45), growth: "replan" }));
    expect(result.ok).toBe(true);
    const replace = fake.rpcCalls.find((call) => call.name === "replace_exam_prep_schedule")!;
    const args = replace.args as { p_nodes: { kind: string; session_meta: Record<string, unknown> }[] };
    const learnedTopicExtras = args.p_nodes.filter(
      (node) => node.kind === "quiz" && node.session_meta.topicId !== "t5" && Number(node.session_meta.practiceVariant ?? 0) >= 1,
    );
    expect(learnedTopicExtras).toEqual([]);
  });
});

describe("Hazırlık Motoru Aşama 2: kalıcı adım anahtarı (bayrak prep_engine_step_keys)", () => {
  beforeEach(() => mocks.flag.mockReset());

  it("bayrak kapalıyken bugünkü işlev çağrılır; yeni işlev hiç çağrılmaz", async () => {
    mocks.flag.mockResolvedValue(false);
    const { plan, nodes } = fiveTopicPathAtMock({ pendingTopic: "t5" });
    const fake = rebuildService(nodes);
    await rebuildPrepSchedule(fake.service as never, rebuildInput(plan, nodes));
    expect(fake.rpcCalls.map((call) => call.name)).toEqual(["replace_exam_prep_schedule"]);
  });

  it("bayrak açıkken bekleyen adımlar iş anahtarıyla yerinde yeniden kullanılır; aynı gövde + anahtar ve reuse_id", async () => {
    mocks.flag.mockImplementation(async (_service: unknown, key: string) => key === "prep_engine_step_keys");
    const { plan, nodes } = fiveTopicPathAtMock({ pendingTopic: "t5" });
    const fake = rebuildService(nodes);
    fake.setRpcResult({ data: true, error: null });
    const result = await rebuildPrepSchedule(fake.service as never, rebuildInput(plan, nodes));
    expect(result.ok).toBe(true);
    expect(fake.rpcCalls.map((call) => call.name)).toEqual(["upsert_exam_prep_schedule"]);
    const args = fake.rpcCalls[0]!.args as { p_nodes: { kind: string; session_meta: unknown; step_key: string | null; reuse_id?: string }[]; p_preserved_ids: string[] };
    const pendingByKey = new Map(
      nodes
        .filter((node) => node.status !== "done" && !args.p_preserved_ids.includes(node.id))
        .map((node) => [nodeWorkKey(node.kind, node.session_meta), node.id]),
    );
    const reused = args.p_nodes.filter((node) => node.reuse_id);
    expect(reused.length).toBeGreaterThan(0);
    for (const node of reused) {
      expect(node.step_key).toBe(nodeWorkKey(node.kind, node.session_meta));
      expect(pendingByKey.get(node.step_key)).toBe(node.reuse_id);
    }
    expect(new Set(reused.map((node) => node.reuse_id)).size).toBe(reused.length);
  });

  it("göç canlıda yoksa (işlev bulunamadı) bugünkü işleve düşer", async () => {
    mocks.flag.mockResolvedValue(true);
    const { plan, nodes } = fiveTopicPathAtMock({ pendingTopic: "t5" });
    const fake = rebuildService(nodes);
    fake.setRpcResult({ data: null, error: { code: "PGRST202", message: "Could not find the function" } });
    await rebuildPrepSchedule(fake.service as never, rebuildInput(plan, nodes));
    expect(fake.rpcCalls.map((call) => call.name)).toEqual(["upsert_exam_prep_schedule", "replace_exam_prep_schedule"]);
  });
});

describe("denemeden sonraki hedefli telafi", () => {
  const { nodes } = fiveTopicPathAtMock();

  it("hepsi doğruysa telafi yok; en çok iki konu, en çok yanlış önce, konu başına tek adım", () => {
    expect(mockRemediationTargets(mockItems([]), asRows(nodes))).toEqual([]);
    const items = mockItems(["Konu 1", "Konu 2", "Konu 4"]);
    items.find((item) => item.questionId === "q-t4-1")!.verdict = "bos";
    const targets = mockRemediationTargets(items, asRows(nodes));
    expect(targets).toHaveLength(MOCK_REMEDIATION_MAX);
    expect(targets.map((target) => target.topicTitle)).toEqual(["Konu 4", "Konu 1"]);
  });

  it("kısmen doğru telafi açmaz; bekleyen uyarlamalı pratiği olan konu atlanır", () => {
    const items = mockItems([]);
    items[0]!.verdict = "kismen";
    expect(mockRemediationTargets(items, asRows(nodes))).toEqual([]);
    const pending: PathNodeRow = { id: "a", kind: "focused", status: "ready", sortOrder: 999, sessionMeta: { topicTitle: "Konu 3", adaptive: "low" } };
    expect(mockRemediationTargets(mockItems(["Konu 3"]), [...asRows(nodes), pending])).toEqual([]);
  });

  it("telafi düğümü konunun kendi kaynağını taşır, uyarlamalıdır ve takvim işi sayılmaz", () => {
    const [target] = mockRemediationTargets(mockItems(["Konu 3"]), asRows(nodes));
    expect(target!.anchor?.kind).toBe("lesson");
    const built = mockRemediationMeta(target!, "n-mock", "2026-11-28");
    expect(built).toMatchObject({ topicId: "t3", topicTitle: "Konu 3", role: "practice", adaptive: "low", adaptiveReason: "mock", adaptiveFrom: "n-mock" });
    expect(built.lessonSubtopics).toBeUndefined();
    expect(nodeWorkKey("focused", built)).toBeNull();
  });
});

describe("deneme sonrası çalışmayı öğrenci seçer", () => {
  beforeEach(() => {
    mocks.flag.mockReset().mockResolvedValue(true);
    mocks.tracking.mockReset().mockResolvedValue({ nextNodeId: null, tracking: null, topicGain: null });
  });

  it("önce deneme tamamlanır, yalnız öğrenci isterse seçilen konu eklenir", async () => {
    const lesson = { id: "n-l3", kind: "lesson", status: "done", sort_order: 10, session_meta: { topicId: "t3", topicTitle: "Konu 3", role: "learn" } };
    const fake = fakeSupabase((call: FakeCall) => {
      if (call.table === "exam_preps") return { data: { id: "p1", target_score: 75 } };
      if (call.table === "exam_prep_nodes" && call.filters.some((f) => f[0] === "eq" && f[1] === "kind")) {
        return { data: { id: "n-mock", status: "ready", sort_order: 30, day_index: 20, session_meta: { calendarDate: "2026-11-28" } } };
      }
      if (call.table === "exam_prep_nodes") return { data: [lesson, { id: "n-mock", kind: "written_exam", status: "ready", sort_order: 30, session_meta: {} }] };
      if (call.table === "exam_prep_node_attempts" && call.op === "insert") return { data: { id: "att-1", status: "active" } };
      return {};
    });
    await writeBackMockToPrep(fake.service as never, {
      userId: "u1",
      prepId: "p1",
      scope: "all",
      practiceExamId: "e1",
      practiceAttemptId: "pa1",
      scorePct: 92,
      items: mockItems(["Konu 3"]),
    });
    expect(fake.rpcCalls.map((call) => call.name)).toContain("complete_exam_prep_node");
    expect(fake.rpcCalls.map((call) => call.name)).not.toContain("exam_path_insert_after");
    await addMockRemediation(fake.service as never, { prepId: "p1", topic: { topicId: "t3", topicLabel: "Konu 3" } });
    expect(fake.rpcCalls.filter(call => call.name === "exam_path_insert_after")).toHaveLength(1);
    expect(fake.rpcCalls.at(-1)!.args).toMatchObject({
      p_prep_id: "p1",
      p_after_sort: 30,
      p_kind: "focused",
      p_title: "Odaklı pratik · Konu 3",
      p_session_meta: { topicId: "t3", adaptive: "low", adaptiveReason: "mock", calendarDate: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/) },
    });
  });
});

describe("bekleyen işin anahtarı", () => {
  it("uyarlamalı, öğrencinin eklediği ve takvim dışı ('Materyal ekle') düğüm korunur; eski hazırlıkta sınır yok", () => {
    const base = { sort_order: 1, status: "locked" } as const;
    const plan = pendingWorkPlan([
      { ...base, id: "a", kind: "quiz", session_meta: { topicId: "t1", role: "practice", calendarDate: "2026-11-10", practiceVariant: 0 } },
      { ...base, id: "b", kind: "focused", session_meta: { topicId: "t1", role: "practice", calendarDate: "2026-11-10", adaptive: "low" } },
      { ...base, id: "c", kind: "quiz", session_meta: { topicId: "t1", role: "practice", calendarDate: "2026-11-10", studentPicked: true } },
      { ...base, id: "d", kind: "lesson", session_meta: { topicId: "t1", topicTitle: "Konu 1", role: "learn" } },
    ]);
    expect(plan.pendingWork).toEqual(["t1:practice:quiz:0:v0"]);
    expect(plan.keep.map((node) => node.id)).toEqual(["b", "c", "d"]);
    const legacy = pendingWorkPlan([{ ...base, id: "x", kind: "quiz", session_meta: { topicTitle: "Konu 1" } }]);
    expect(legacy.pendingWork).toBeNull();
  });

  it("tarihe bağlı tekrar günü değişse de aynı iş sayılır", () => {
    const review = { topicId: "t1", role: "review", longReview: 2 };
    expect(nodeWorkKey("spaced", { ...review, calendarDate: "2026-12-01" })).toBe(nodeWorkKey("spaced", { ...review, calendarDate: "2026-12-09" }));
  });
});
