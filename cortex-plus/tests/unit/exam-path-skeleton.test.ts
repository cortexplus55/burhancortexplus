import { describe, expect, it } from "vitest";
import { groupNodesByPhase } from "@/lib/learning/exam-plan-phases";
import {
  CORE_ORDER,
  buildExamPlan,
  mergeStudyPathTemplate,
  sessionMetaBySortOrder,
  type PlanNodeDraft,
} from "@/lib/learning/exam-prep-plan";
import {
  alignNewSessionSortOrders,
  completedRefsFromDoneNodes,
  replacementPlanForRebuild,
} from "@/lib/learning/exam-prep-reschedule-apply";
import {
  BLOCK_INTERACTIVE_ROTATION,
  buildExamScheduleV2,
  scheduleSessionsToNodeDrafts,
  type ScheduleSession,
} from "@/lib/learning/exam-schedule-v2";

const withoutCompanions = (sessions: ScheduleSession[]) =>
  sessions.filter((session) => session.kind !== "true_false" && !BLOCK_INTERACTIVE_ROTATION.includes(session.kind));

describe("study path skeleton", () => {
  it("keeps the same activity kinds for a short and a long calendar", () => {
    const kinds = (days: number) => buildExamPlan(days).map((node) => node.kind);
    expect(kinds(3)).toEqual(kinds(40));
    expect(kinds(3)).toEqual(CORE_ORDER);
    expect(new Set(kinds(3)).size).toBe(CORE_ORDER.length);
  });

  it("groups the first lesson under Bugün başla and keeps later lessons in learn", () => {
    const groups = groupNodesByPhase([
      { kind: "lesson" as const, title: "Giriş" },
      { kind: "lesson" as const, title: "İkinci ders" },
      { kind: "podcast" as const, title: "Podcast" },
      { kind: "spaced" as const, title: "Tekrar" },
      { kind: "written_exam" as const, title: "Deneme" },
      { kind: "flashcards" as const, title: "Kart" },
    ]);
    expect(groups.map((group) => group.phase.title)).toEqual([
      "Bugün başla",
      "Öğren ve Pratik Yap",
      "Kartlarla Tekrar",
      "Yazılı Deneme",
      "Sınav günü",
    ]);
    expect(groups[0].nodes.map((node) => node.title)).toEqual(["Giriş"]);
    expect(groups[1].nodes.map((node) => node.title)).toEqual(["İkinci ders", "Podcast"]);
    expect(groups.find((group) => group.phase.id === "gaps")).toBeUndefined();
  });

  it("inserts missing activity kinds without dropping scheduled nodes", () => {
    const scheduled: PlanNodeDraft[] = [
      { kind: "lesson", title: "A · Ders", dayIndex: 1, sortOrder: 0 },
      { kind: "quiz", title: "A · Test", dayIndex: 1, sortOrder: 1 },
      { kind: "spaced", title: "A · Tekrar", dayIndex: 2, sortOrder: 2 },
      { kind: "written_exam", title: "Yazılı", dayIndex: 3, sortOrder: 3 },
    ];
    const merged = mergeStudyPathTemplate(scheduled);
    expect(merged.map((node) => node.kind)).toEqual(CORE_ORDER);
    expect(merged[0]).toMatchObject({ kind: "lesson", title: "A · Ders" });
    expect(merged.map((node) => node.sortOrder)).toEqual(
      merged.map((_, index) => index),
    );
    expect(merged.some((node) => node.kind === "podcast" && node.title === "Podcast Dinle")).toBe(
      true,
    );
    expect(merged.some((node) => node.kind === "oral")).toBe(true);
    expect(merged.filter((node) => node.kind === "lesson")).toHaveLength(1);
    expect(merged.some((node) => "meta" in node)).toBe(false);
  });

  it("copies neighbor session meta onto template nodes and keeps them on remap", () => {
    const topic = {
      id: "t1",
      title: "Açı ölçüleri",
      objective: "Açıyı ölçer",
      pageNumbers: [3, 4],
      measuredLevel: "unknown" as const,
    };
    const plan = buildExamScheduleV2({
      daysToExam: 12,
      dailyMinutes: 50,
      studyDays: [1, 2, 3, 4, 5],
      topics: [topic],
      fromDate: new Date("2026-09-08T12:00:00"),
    });
    // Şablonun komşu metası kopyalaması: konu bloğunun kendi D/Y ve etkileşim adımları (25 Ekim 2026) dışarıda.
    const scheduled = scheduleSessionsToNodeDrafts(withoutCompanions(plan.sessions));
    const merged = mergeStudyPathTemplate(scheduled);
    expect(merged.map((node) => node.kind)).toEqual(CORE_ORDER);

    const donor = (kind: PlanNodeDraft["kind"]) =>
      scheduled.find((node) => node.kind === kind);
    const quiz = donor("quiz");
    const spaced = donor("spaced");
    const written = donor("written_exam");
    expect(quiz?.meta?.sourcePages).toEqual([3, 4]);
    expect(spaced && written).toBeTruthy();

    const podcast = merged.find((node) => node.kind === "podcast");
    const qa = merged.find((node) => node.kind === "qa");
    const oral = merged.find((node) => node.kind === "oral");
    const cards = merged.find((node) => node.kind === "flashcards");
    expect(podcast?.meta).toEqual(quiz?.meta);
    expect(qa?.meta).toEqual(quiz?.meta);
    expect(oral?.meta).toEqual(spaced?.meta);
    // K021 · son kart turu artık yazılı gününü kopyalamaz, kendi kısa tekrarıyla gelir.
    expect(cards?.meta).toEqual(donor("flashcards")?.meta);
    expect(cards?.meta).toMatchObject({ topicId: "t1", role: "review", durationMinutes: 15 });
    expect(cards!.dayIndex).toBe(written!.dayIndex + 1);
    expect(cards?.meta?.calendarDate).toBe(plan.studyDayDates.at(-1));
    expect(podcast?.meta?.sourcePages).not.toBe(quiz?.meta?.sourcePages);
    expect(podcast?.meta).toMatchObject({
      topicId: "t1",
      topicTitle: "Açı ölçüleri",
      sourcePages: [3, 4],
      calendarDate: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
    });
    expect(podcast?.meta?.objective).toEqual(quiz?.meta?.objective);
    expect(podcast?.dayIndex).toBe(quiz?.dayIndex);

    const persisted = sessionMetaBySortOrder(merged);
    expect(persisted.size).toBe(merged.length);
    for (const node of merged) {
      expect(persisted.get(node.sortOrder)).toEqual(node.meta);
    }

    const templateNodes = merged.filter(
      (node) => !scheduled.some((base) => base.kind === node.kind),
    );
    const doneRefs = completedRefsFromDoneNodes(
      templateNodes.map((node) => ({
        id: node.kind,
        kind: node.kind,
        sort_order: node.sortOrder,
        status: "done",
        session_meta: node.meta,
      })),
    );
    expect(doneRefs).toHaveLength(templateNodes.length);

    const aligned = alignNewSessionSortOrders(withoutCompanions(plan.sessions), merged, []);
    const sortBefore = aligned.map((session) => session.sortOrder);
    for (const session of aligned) {
      const node = merged.find(
        (draft) =>
          draft.kind === session.kind &&
          draft.meta?.topicId === session.topicId &&
          draft.meta?.role === session.role &&
          draft.meta?.calendarDate === session.calendarDate,
      );
      expect(node?.sortOrder).toBe(session.sortOrder);
    }

    const podcastNode = merged.find((node) => node.kind === "podcast");
    const rebuilt = buildExamScheduleV2({
      daysToExam: 10,
      dailyMinutes: 50,
      studyDays: [1, 2, 3, 4, 5],
      topics: [topic],
      fromDate: new Date("2026-09-09T12:00:00"),
    });
    const replacement = replacementPlanForRebuild({
      sessions: withoutCompanions(rebuilt.sessions),
      previousSessions: aligned,
      preservedNodes: [
        {
          kind: "podcast",
          sortOrder: podcastNode?.sortOrder ?? 0,
        },
      ],
      insertSessions: withoutCompanions(rebuilt.sessions),
    });
    expect(aligned.map((session) => session.sortOrder)).toEqual(sortBefore);
    expect(replacement.drafts.some((node) => node.kind === "podcast")).toBe(false);
    for (const kind of ["qa", "oral", "gaps", "flashcards"] as const) {
      const node = replacement.drafts.find((draft) => draft.kind === kind);
      expect(node?.meta?.calendarDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(node?.meta?.topicId).toBe("t1");
      expect(node?.meta?.sourcePages).toEqual([3, 4]);
    }
    const preservedFloor = podcastNode?.sortOrder ?? 0;
    expect(
      replacement.drafts.every((node) => node.sortOrder > preservedFloor),
    ).toBe(true);
    for (const session of replacement.sessions) {
      const node = replacement.drafts.find(
        (draft) =>
          draft.kind === session.kind &&
          draft.meta?.topicId === session.topicId &&
          draft.meta?.role === session.role &&
          draft.meta?.calendarDate === session.calendarDate,
      );
      expect(node?.sortOrder).toBe(session.sortOrder);
    }
  });
});
