import { notFound } from "next/navigation";
import { e2eFixturesEnabled } from "@/lib/e2e-fixture";
import { buildReadinessScreen } from "@/lib/learning/readiness-screen";
import { computeTopicPolicy, type PolicyEvidence } from "@/lib/learning/mastery-policy";
import type { TopicMasterySnapshot } from "@/lib/learning/learning-tracking";
import type { PlanNodeKind } from "@/lib/learning/exam-prep-plan";
import { HazirsinFixture } from "./fixture";

export const dynamic = "force-dynamic";

/**
 * "Hazırsın" ekranı fikstürü (29 Kasım 2026, PR B), veritabanısız ve ağ isteksiz: gerçek ekran derleyicisi
 * (`buildReadinessScreen`) ve gerçek bileşen. Altı planlı bölüm öğrenilmiş, yazılı deneme %92, hedef %75.
 * Konu adları yer tutucu; içerik bir derse özgü değil.
 */
const TOPICS = ["Birinci bölüm", "İkinci bölüm", "Üçüncü bölüm", "Dördüncü bölüm", "Beşinci bölüm", "Altıncı bölüm"];

function learned(key: string, now: Date): TopicMasterySnapshot {
  const at = new Date(now.getTime() - 10 * 60_000).toISOString();
  const row = (sourceKind: string, attemptId: string): PolicyEvidence => ({
    sourceKind,
    correct: true,
    hintAssisted: false,
    isFirstAttempt: true,
    attemptId,
    questionPreview: sourceKind === "lesson_check" ? "İlk örnek" : "Yeni bir uygulama",
    createdAt: sourceKind === "lesson_check" ? new Date(Date.parse(at) - 86_400_000).toISOString() : at,
  });
  const rows = [row("lesson_check", `${key}-lc`), row("lesson_check", `${key}-lc`), row("quiz", `${key}-q`), row("quiz", `${key}-q`), row("quiz", `${key}-q`)];
  const policy = computeTopicPolicy(rows, now);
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
    lastPracticedAt: at,
    policy,
  };
}

export default async function E2eHazirsinPage() {
  if (!e2eFixturesEnabled()) notFound();
  const now = new Date();
  const screen = buildReadinessScreen({
    // This positive fixture describes a fully verified synthetic syllabus.
    plannedTopics: TOPICS,
    verifiedExamTopics: TOPICS,
    openMisconceptionsTotal: 0,
    mastery: TOPICS.map((topic) => learned(topic, now)),
    openMissesByTopic: [],
    mockScorePct: 92,
    targetScore: 75,
    nodes: (["lesson", "quiz", "written_exam", "final_check"] as PlanNodeKind[]).map((kind) => ({ kind, status: "done" as const })),
    links: {
      home: "/e2e/hazirsin#yol",
      targeted: "/e2e/hazirsin#hedefli",
      restudyMixed: "/e2e/hazirsin#karisik",
      newExam: "/e2e/hazirsin#yeni-deneme",
      focused: "/e2e/hazirsin#odak",
      written: "/e2e/hazirsin#deneme",
      quiz: "/e2e/hazirsin#test",
    },
  });
  return <HazirsinFixture screen={screen} nextHref="/e2e/hazirsin#sonraki" />;
}
