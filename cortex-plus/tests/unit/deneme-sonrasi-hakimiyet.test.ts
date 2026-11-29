import { describe, expect, it } from "vitest";
import {
  buildExamScheduleV2,
  nodeSessionIdentity,
  redistributeRemainingSchedule,
  scheduleSessionsToNodeDrafts,
  sessionIdentityKey,
  type ScheduleTopicInput,
} from "@/lib/learning/exam-schedule-v2";
import {
  completedRefsFromDoneNodes,
  sessionsToInsert,
  type PrepNodeForReschedule,
} from "@/lib/learning/exam-prep-reschedule-apply";
import { isBonusStep, topicStepCounts, topicStepShares } from "@/lib/learning/topic-step-coverage";
import { policyDisplayPct } from "@/lib/learning/mastery-policy";
import { loadTopicPolicies } from "@/lib/learning/learning-tracking-persist";
import type { SupabaseClient } from "@supabase/supabase-js";

/*
  29 Kasım 2026 canlı denetim: 92/100 alınan yazılı denemeden sonra yola iki "yeni" adım girdi, konu hâkimiyeti 98'den,
  genel hazırlık 85'ten 69'a düştü. Notlanan deneme takvimi zorla yeniden kuruyor; araya giren uyarlamalı odaklı pratik
  düğüm sırasını kaydırdığı için bitmiş adımlar sıra eşleşmesini tutturamıyor, "kalan iş" sayılıp yeni düğüm olarak
  geri geliyordu; ayrıca sonradan eklenen telafi adımı bitmeden konunun paydasına giriyordu. Örnekler yapay.
*/

const TOPICS: ScheduleTopicInput[] = [1, 2].map((i) => ({
  id: `topic-${i}`,
  title: `Konu ${i}`,
  objective: `Hedef ${i}`,
  pageNumbers: [i * 2, i * 2 + 1],
  measuredLevel: "emerging",
}));

function planAndNodes() {
  const plan = buildExamScheduleV2({
    daysToExam: 14,
    dailyMinutes: 60,
    studyDays: [1, 2, 3, 4, 5, 6, 7],
    topics: TOPICS,
    fromDate: new Date("2026-11-01T12:00:00"),
  });
  const drafts = scheduleSessionsToNodeDrafts(plan.sessions);
  const nodes: PrepNodeForReschedule[] = drafts.map((draft, i) => ({
    id: `node-${i}`,
    kind: draft.kind,
    sort_order: draft.sortOrder,
    status: "locked",
    session_meta: draft.meta,
  }));
  return { plan, nodes };
}

/** Konu 1'in bütün adımları ve deneme bitti; konu 1'in ilk testinden sonra uyarlamalı odaklı pratik eklendi (sıra +1). */
function afterAdaptiveInsert() {
  const { plan, nodes } = planAndNodes();
  const firstQuiz = nodes.find(
    (node) => (node.session_meta as { topicId?: string }).topicId === "topic-1" && node.kind === "quiz",
  )!;
  const shifted = nodes.map((node) => ({
    ...node,
    sort_order: node.sort_order > firstQuiz.sort_order ? node.sort_order + 1 : node.sort_order,
    status:
      (node.session_meta as { topicId?: string; role?: string }).topicId === "topic-1" || node.kind === "written_exam"
        ? "done"
        : "locked",
  }));
  const adaptive: PrepNodeForReschedule = {
    id: "node-adaptive",
    kind: "focused",
    sort_order: firstQuiz.sort_order + 1,
    status: "done",
    session_meta: { ...(firstQuiz.session_meta as object), adaptive: "low", role: "practice" },
  };
  return { plan, nodes: [...shifted, adaptive] };
}

describe("deneme sonrası yeniden kurulum bitmiş işi geri getirmez", () => {
  it("bitmiş düğüm kimliğiyle tanınır; sırası kaysa da konu 1'in hiçbir adımı yeniden yazılmaz", () => {
    const { plan, nodes } = afterAdaptiveInsert();
    const done = nodes.filter((node) => node.status === "done");
    const rebuilt = redistributeRemainingSchedule({
      previous: plan,
      completed: completedRefsFromDoneNodes(done),
      dailyMinutes: 60,
      studyDays: [1, 2, 3, 4, 5, 6, 7],
      daysToExam: 10,
      topics: TOPICS,
      fromDate: new Date("2026-11-05T12:00:00"),
    });
    const inserted = sessionsToInsert(rebuilt, done);
    expect(inserted.filter((session) => session.topicId === "topic-1")).toEqual([]);
    expect(inserted.some((session) => session.kind === "written_exam")).toBe(false);
    // Konu 2 bitmedi: işi planda kalır.
    expect(inserted.some((session) => session.topicId === "topic-2")).toBe(true);
  });

  it("uyarlamalı ya da öğrencinin eklediği düğüm takvim oturumu sayılmaz", () => {
    const meta = { topicId: "topic-1", role: "practice", calendarDate: "2026-11-03" };
    expect(nodeSessionIdentity("quiz", meta)).toBe(
      sessionIdentityKey({ ...meta, kind: "quiz", calendarDate: "2026-11-03" }),
    );
    expect(nodeSessionIdentity("focused", { ...meta, adaptive: "low" })).toBeNull();
    expect(nodeSessionIdentity("quiz", { ...meta, studentPicked: true })).toBeNull();
    // Konusu ya da rolü yazılmamış eski düğüm: sıra eşleşmesine düşer.
    expect(nodeSessionIdentity("quiz", { calendarDate: "2026-11-03" })).toBeNull();
  });

  it("konunun ikinci testi birinci testle karışmaz (varyant kimlikte)", () => {
    const base = { topicId: "topic-1", role: "practice", kind: "quiz", calendarDate: "2026-11-03" };
    expect(sessionIdentityKey({ ...base, practiceVariant: 0 })).not.toBe(sessionIdentityKey({ ...base, practiceVariant: 1 }));
  });
});

describe("sonradan eklenen telafi adımı hâkimiyeti düşürmez", () => {
  const topics = [{ id: "topic-1", label: "Konu 1" }];
  const sevenDone = Array.from({ length: 7 }, (_, i) => ({
    id: `n${i}`,
    kind: i === 0 ? "lesson" : "quiz",
    status: "done",
    sessionMeta: { topicId: "topic-1", topicTitle: "Konu 1" },
  }));

  it("bitmemiş uyarlamalı pratik ve öğrencinin eklediği etkinlik paydaya girmez", () => {
    const nodes = [
      ...sevenDone,
      { id: "a1", kind: "focused", status: "ready", sessionMeta: { topicId: "topic-1", adaptive: "low" } },
      { id: "a2", kind: "true_false", status: "ready", sessionMeta: { topicId: "topic-1", studentPicked: true } },
    ];
    expect(topicStepCounts(nodes, topics)["konu 1"]).toEqual({ done: 7, total: 7 });
  });

  it("bitirilen telafi adımı sayılır ve yüzdeyi düşürmez", () => {
    const nodes = [
      ...sevenDone.slice(0, 5),
      ...sevenDone.slice(5).map((node) => ({ ...node, status: "ready" })),
      { id: "a1", kind: "focused", status: "done", sessionMeta: { topicId: "topic-1", adaptive: "low" } },
    ];
    const before = topicStepShares(topicStepCounts(nodes.slice(0, 7), topics))["konu 1"]!;
    const after = topicStepShares(topicStepCounts(nodes, topics))["konu 1"]!;
    expect(after).toBeGreaterThanOrEqual(before);
    expect(topicStepCounts(nodes, topics)["konu 1"]).toEqual({ done: 6, total: 8 });
  });

  it("canlı senaryo: 7/7 adım ve %98 doğruluk, deneme sonrası iki telafi adımı eklenince yüzde 98'de kalır", () => {
    const nodes = [
      ...sevenDone,
      { id: "a1", kind: "focused", status: "ready", sessionMeta: { topicId: "topic-1", adaptive: "low" } },
      { id: "a2", kind: "focused", status: "ready", sessionMeta: { topicId: "topic-1", adaptive: "low" } },
    ];
    const coverage = topicStepShares(topicStepCounts(nodes, topics))["konu 1"];
    expect(policyDisplayPct({ pct: 98, evidenceCount: 30, hintAssisted: 0 }, coverage)).toBe(98);
  });

  it("isBonusStep yalnız sonradan eklenen adımı tanır", () => {
    expect(isBonusStep({ adaptive: "low" })).toBe(true);
    expect(isBonusStep({ studentPicked: true })).toBe(true);
    expect(isBonusStep({ topicId: "x" })).toBe(false);
    expect(isBonusStep(null)).toBe(false);
  });
});

describe("aynı anda yazılan deneme kanıtı soru sırasıyla okunur", () => {
  it("politika okuması ikinci sırayı question_index ile verir (son 5 cevap penceresi rastgele değil)", async () => {
    const orders: { column: string; ascending: boolean }[] = [];
    const chain: Record<string, unknown> = {};
    chain.select = () => chain;
    chain.eq = () => chain;
    chain.order = (column: string, opts: { ascending: boolean }) => {
      orders.push({ column, ascending: opts.ascending });
      return chain;
    };
    chain.limit = async () => ({ data: [], error: null });
    const service = { from: () => chain } as unknown as SupabaseClient;
    await loadTopicPolicies(service, { userId: "u", prepId: "p", canonicalKey: (key) => key });
    expect(orders).toEqual([
      { column: "created_at", ascending: false },
      { column: "question_index", ascending: true },
    ]);
  });
});
