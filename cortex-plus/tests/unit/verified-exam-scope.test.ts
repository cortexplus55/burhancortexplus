import { describe, expect, it } from "vitest";
import { verifiedExamTopics } from "@/lib/learning/verified-exam-scope";
import { computeExamReadiness, type TopicMasterySnapshot } from "@/lib/learning/learning-tracking";
import { computeTopicPolicy, type PolicyEvidence } from "@/lib/learning/mastery-policy";

const NOW = new Date("2026-11-29T09:00:00.000Z");

function evidence(sourceKind: string, correct: boolean, attemptId: string): PolicyEvidence {
  return {
    sourceKind,
    correct,
    hintAssisted: false,
    isFirstAttempt: true,
    attemptId,
    questionPreview: sourceKind === "lesson_check" ? "İlk örnek" : "Farklı bir uygulama",
    createdAt: new Date((sourceKind === "lesson_check" ? -86_400_000 : 0) + NOW.getTime() - 10 * 60_000).toISOString(),
  };
}

function learned(key: string): TopicMasterySnapshot {
  const rows = [
    evidence("lesson_check", true, `${key}-lc`),
    evidence("lesson_check", true, `${key}-lc`),
    evidence("quiz", true, `${key}-q`),
    evidence("quiz", true, `${key}-q`),
    evidence("quiz", true, `${key}-q`),
  ];
  const policy = computeTopicPolicy(rows, NOW);
  return {
    topicKey: key,
    measured: policy.measured,
    level: "solid",
    confidence: policy.pct,
    evidenceCount: rows.length,
    firstAttemptCorrect: rows.length,
    firstAttemptTotal: rows.length,
    independentCorrect: rows.length,
    independentTotal: rows.length,
    lastPracticedAt: NOW.toISOString(),
    policy,
  };
}

const curriculum = { programId: "meb-5-matematik", examKey: "d1y1", scenario: 1 };
const scope = verifiedExamTopics({ curriculum }) ?? [];
const ready = {
  programPct: 100, topics: scope.map(learned), plannedTopicKeys: scope, verifiedExamTopics: scope,
  mockScorePct: 99, targetScore: 75, openMisconceptions: 0, openMisconceptionsKnown: true,
};
describe("Resmî kapsam ve gecikmeli kanıt", () => {
  it("kayıtlı senaryonun tüm konularında kanıt varsa hedefi tanır", () => {
    expect(scope.length).toBeGreaterThan(1);
    expect(computeExamReadiness(ready).claimFullyReady).toBe(true);
  });
  it.each(["serbest", "karma", 999, null])("belirsiz ya da geçersiz senaryoya güvenmez (%s)", (scenario) => {
    expect(verifiedExamTopics({ curriculum: { ...curriculum, scenario }, syllabus: "sinav.pdf" })).toBeNull();
  });
  it("birkaç yükleme ve yüksek deneme puanı sınav kapsamını kanıtlamaz", () => {
    expect(verifiedExamTopics({ topics: scope, syllabus: "sinav.pdf" })).toBeNull();
    for (const verifiedExamTopics of [null, [...scope, "Yeni konu"], scope.slice(1)]) {
      expect(computeExamReadiness({ ...ready, verifiedExamTopics }).claimFullyReady).toBe(false);
    }
  });
  it.each([{ openMisconceptions: 1 }, { openMisconceptionsKnown: false }, { openMisconceptions: undefined }, {}])(
    "hedef 75, tek konu ve belirsiz/açık yanılgıda kesinlik vermez (%j)", (changes) => {
      const one = scope.slice(0, 1);
      expect(computeExamReadiness({ ...ready, ...changes, topics: one.map(learned), plannedTopicKeys: one,
        verifiedExamTopics: one }).claimFullyReady).toBe(false);
      if (Object.keys(changes).length) expect(computeExamReadiness({ ...ready, ...changes }).claimFullyReady).toBe(false);
    });
});
