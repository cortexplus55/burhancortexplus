// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { ExamReadinessScreen } from "@/components/parity/exam-readiness-screen";
import { buildReadinessScreen } from "@/lib/learning/readiness-screen";
import { computeTopicPolicy } from "@/lib/learning/mastery-policy";
import { IlerlemeNetSection } from "@/components/level-check/ilerleme-net";
import { plannedPoolUnits } from "@/lib/mastery-map/load";
import { NetCard } from "@/components/level-check/mastery-map";
import { buildSetupTree, subjectForPlannedUnit } from "@/lib/curriculum/official-setup";
import { poolIdFromSetupId } from "@/lib/level-check/select";
import { estimateNet, type NetEstimate } from "@/lib/mastery-map/net";
import { loadPrepNet, prepNetEstimate } from "@/lib/mastery-map/net-load";
import { makeFakeDb } from "../helpers/fake-supabase";

afterEach(cleanup);

it("K033 · LGS kartında aynı öğrencinin aralığı yeni sonuçla güncellenir ve hesapla aynı kural yazılır", async () => {
  const programId = "lgs-2027-matematik";
  const subject = buildSetupTree("lgs").subjects.find((s) => s.key === programId)!;
  const unit = subject.units[0]!;
  const prefs = { officialPlan: { exam: "lgs", units: [{ unitId: unit.id, programId: unit.programId }] } };
  const { code, text } = unit.outcomes[0]!;
  const mapUnits = [{
    unitId: poolIdFromSetupId(unit.id)!, title: unit.title, order: 0, selfRating: null,
    outcomes: [{ outcomeId: "o", code, text, state: { alpha: 1, beta: 1, n: 0 } }],
  }];
  const answer = (correct: boolean) => ({ user_id: "u", prep_id: "p", outcome_id: "o", correct });
  const { db, client } = makeFakeDb({
    item_responses: [answer(true), answer(false), { ...answer(true), prep_id: "other" }, { ...answer(false), user_id: "other" }],
    exam_answer_evidence: [],
  });
  const read = () => prepNetEstimate(client as never, { userId: "u", prepId: "p", prefs, mapUnits });
  // Karnenin konu kanıtı, yalnız bu hazırlığa ait net hesabından bağımsızdır.
  const now = new Date("2026-12-28T09:00:00Z");
  const labels = subject.units.slice(0, 2).map(u => u.title);
  const mastery = labels.map(topicKey => ({
    topicKey, measured: true, level: "solid" as const, confidence: 100, evidenceCount: 8,
    independentCorrect: 8, independentTotal: 8, firstAttemptCorrect: 8, firstAttemptTotal: 8,
    lastPracticedAt: now.toISOString(),
    policy: computeTopicPolicy(Array.from({ length: 8 }, (_, i) => ({
      sourceKind: "quiz", correct: true, hintAssisted: false, isFirstAttempt: true,
      attemptId: i < 4 ? "first" : "later", questionPreview: "Örnek " + i,
      createdAt: i < 4 ? "2026-12-20T09:00:00Z" : now.toISOString(),
    })), now),
  }));
  const report = (net: Awaited<ReturnType<typeof read>>) => <ExamReadinessScreen screen={buildReadinessScreen({
    plannedTopics: labels, verifiedExamTopics: labels, mastery, openMisconceptionsTotal: 0,
    openMissesByTopic: [], targetScore: 75, mockScorePct: 90, nodes: [{ kind: "quiz", status: "done" }],
    links: { home: "/yol", targeted: "/tekrar", newExam: "/yeni" }, net,
  })} />;
  const view = render(report(await read()));
  expect(screen.getByTestId("net-no-data")).toBeTruthy();
  expect(screen.queryByTestId("net-value")).toBeNull();

  db.tables.item_responses!.push(answer(true));
  const first = await read();
  expect(first).toMatchObject({ status: "ok", responses: 3, maxNet: 20, net: 9.3 });
  view.rerender(report(first));
  const previous = screen.getByTestId("net-value").textContent;
  expect(previous).toContain("aralığı");
  expect(screen.getByTestId("net-card").textContent).toContain("3 yanlış 1 doğruyu götürür");
  expect(screen.getByTestId("net-card").textContent).not.toContain("4 yanlış");

  db.tables.exam_answer_evidence!.push(...Array.from({ length: 5 }, () => ({
    user_id: "u", prep_id: "p", outcome_ids: ["o"], correct: true, weight: 1,
  })));
  const updated = await read();
  expect(updated).toMatchObject({ status: "ok", responses: 8, net: 14.7 });
  if (first.status !== "ok" || updated.status !== "ok") throw new Error("Net aralığı yok");
  expect(updated.low).toBeGreaterThan(first.low);
  expect(updated.high).toBeGreaterThan(first.high);
  view.rerender(report(updated));
  expect(screen.getByTestId("net-value").textContent).not.toEqual(previous);
  expect(screen.getByTestId("net-card").textContent).toContain("8 yanıta");
  const groups = view.container.querySelectorAll(".cp-report-group li");
  expect(groups).toHaveLength(2);
  for (const label of labels) expect(Array.from(groups).some(row => row.textContent?.includes(label))).toBe(true);
  const direct = [...view.container.querySelectorAll("a, button")].filter(control => !control.closest("details"));
  expect(direct).toHaveLength(2);
  expect(screen.getByTestId("report-more").hasAttribute("open")).toBe(false);
});

const unit = { unitId: "u", title: "Test", subjectKey: "s", outcomes: [{ state: { alpha: 3, beta: 2, n: 3 } }] };

it.each([
  ["TYT", 10, "4 yanlış 1 doğruyu götürür"],
  ["YDS", 12, "Yanlış yanıtlar doğru sayısını azaltmaz"],
] as const)("K033 · %s kartı yalnız hesaba katılan dersin kuralını kullanır", (exam, value, note) => {
  const net = estimateNet([unit], [{ key: "s", exam, questionCount: 20 }, { key: "unused", exam: "LGS", questionCount: 20 }]);
  expect(net).toMatchObject({ status: "ok", net: value });
  render(<NetCard net={net} />);
  expect(screen.getByTestId("net-card").textContent).toContain(note);
});

it("K033 · eski kayda ve karma hesaba tek bir yanlış kuralı yakıştırılmaz", () => {
  const mixed = estimateNet([unit, { ...unit, unitId: "b", subjectKey: "b" }], [
    { key: "s", exam: "LGS", questionCount: 20 }, { key: "b", exam: "TYT", questionCount: 20 },
  ]);
  expect(mixed.status).toBe("ok");
  expect(mixed).not.toHaveProperty("wrongRule");
  const view = render(<NetCard net={mixed} />);
  expect(screen.getByTestId("net-card").textContent).not.toMatch(/yanlış/i);
  view.rerender(<NetCard net={{ status: "ok", responses: 3, low: 4, high: 15, maxNet: 20, net: 8, top: [] }} />);
  expect(screen.getByTestId("net-card").textContent).not.toMatch(/yanlış/i);
});

it.each([
  ["yks", "tyt-matematik", 40, 20, "4 yanlış 1 doğruyu götürür"],
  ["yds", null, 80, 48, "Yanlış yanıtlar doğru sayısını azaltmaz"],
] as const)("K033 · resmî %s ders yapısı doğru soru sayısı ve kuralı verir", (exam, key, maxNet, value, note) => {
  const subject = buildSetupTree(exam).subjects.find(s => !key || s.key === key)!;
  const definition = subjectForPlannedUnit(exam, subject.units[0].programId, subject.part ?? null)!;
  const net = estimateNet([
    { ...unit, subjectKey: definition.key },
    { ...unit, unitId: "b", subjectKey: "b", outcomes: [] },
  ], [definition, { key: "b", exam: "LGS", questionCount: 20 }]);
  expect(net).toMatchObject({ status: "ok", maxNet, net: value });
  render(<NetCard net={net} />);
  expect(screen.getByTestId("net-card").textContent).toContain(note);
});

it("K033 · LGS karnesi ve İlerleme aynı hazırlığın netini ve üç yanlış kuralını gösterir", async () => {
  const subject = buildSetupTree("lgs").subjects.find(s => s.label === "Matematik")!;
  const unit = subject.units[0];
  const selected = { unitId: unit.id, programId: unit.programId, codes: [unit.outcomes[0].code] };
  const prefs = { officialPlan: { exam: "lgs", units: [selected] } };
  const { outcomeId } = plannedPoolUnits(prefs)[0].outcomes[0];
  const answer = (correct: boolean) => ({ user_id: "u", prep_id: "p", outcome_id: outcomeId, correct });
  const { db, client } = makeFakeDb({
    exam_preps: [{ id: "p", user_id: "u", title: "Matematik", learning_preferences: prefs }],
    item_responses: [answer(true), answer(false), { ...answer(true), prep_id: "other" }, { ...answer(false), user_id: "other" }],
    exam_answer_evidence: [],
  });
  const read = async () => {
    const prep = await loadPrepNet(client, "u", "p");
    if (!prep) throw new Error("Hazırlık bulunamadı");
    return prep;
  };
  // Karnenin konu kanıtı, yalnız bu hazırlığa ait net hesabından bağımsızdır.
  const now = new Date("2026-12-28T09:00:00Z");
  const labels = subject.units.slice(0, 2).map(u => u.title);
  const mastery = labels.map(topicKey => ({
    topicKey, measured: true, level: "solid" as const, confidence: 100, evidenceCount: 8,
    independentCorrect: 8, independentTotal: 8, firstAttemptCorrect: 8, firstAttemptTotal: 8,
    lastPracticedAt: now.toISOString(),
    policy: computeTopicPolicy(Array.from({ length: 8 }, (_, i) => ({
      sourceKind: "quiz", correct: true, hintAssisted: false, isFirstAttempt: true,
      attemptId: i < 4 ? "first" : "later", questionPreview: "Örnek " + i,
      createdAt: i < 4 ? "2026-12-20T09:00:00Z" : now.toISOString(),
    })), now),
  }));
  const report = (net: NetEstimate) => <ExamReadinessScreen screen={buildReadinessScreen({
    plannedTopics: labels, verifiedExamTopics: labels, mastery, openMisconceptionsTotal: 0,
    openMissesByTopic: [], targetScore: 75, mockScorePct: 90, nodes: [{ kind: "quiz", status: "done" }],
    links: { home: "/yol", targeted: "/tekrar", newExam: "/yeni" }, net,
  })} />;
  const view = render(report((await read()).net));
  expect(screen.getByTestId("net-no-data")).toBeTruthy();
  expect(screen.queryByTestId("net-value")).toBeNull();

  db.tables.item_responses.push(answer(true));
  const first = (await read()).net;
  expect(first).toMatchObject({ status: "ok", responses: 3, maxNet: 20, net: 9.3 });
  view.rerender(report(first));
  const previous = screen.getByTestId("net-value").textContent;
  expect(previous).toContain("aralığı");
  expect(screen.getByTestId("net-card").textContent).toContain("3 yanlış 1 doğruyu götürür");
  expect(screen.getByTestId("net-card").textContent).not.toContain("4 yanlış");

  db.tables.exam_answer_evidence.push(...Array.from({ length: 5 }, () => ({
    user_id: "u", prep_id: "p", outcome_ids: [outcomeId], correct: true, weight: 1,
  })));
  const updated = await read();
  expect(updated.net).toMatchObject({ status: "ok", responses: 8, net: 14.7, wrongRule: 3 });
  if (first.status !== "ok" || updated.net.status !== "ok") throw new Error("Net aralığı bulunamadı");
  expect(updated.net.low).toBeGreaterThan(first.low);
  expect(updated.net.high).toBeGreaterThan(first.high);
  view.rerender(report(updated.net));
  const current = screen.getByTestId("net-card").textContent;
  expect(screen.getByTestId("net-value").textContent).not.toEqual(previous);
  expect(current).toContain("8 yanıta");
  view.rerender(<IlerlemeNetSection prepNet={updated} />);
  expect(screen.getByTestId("net-card").textContent).toBe(current);
});
