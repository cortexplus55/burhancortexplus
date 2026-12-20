import { verifiedExamTopics } from "@/lib/learning/verified-exam-scope";
import { notFound, redirect } from "next/navigation";
import { ParitySorShell } from "@/components/parity/sor-shell";
import { ExamPrepAssessment } from "@/components/parity/exam-prep-assessment";
import { requireStudentArea } from "@/lib/auth/session";
import { loadParityShellProps } from "@/lib/student/parity-shell-props";
import {
  isFeatureEnabled,
  PDF_LEARNING_V2_FLAG,
} from "@/lib/admin/feature-flags";
import { createServiceClient } from "@/lib/supabase/server";
import { pathSkipKinds } from "@/lib/billing/node-free-meter";
import {
  daysUntilExam,
  type PlanNodeKind,
} from "@/lib/learning/exam-prep-plan";
import {
  examPrepHomeHref,
  examPrepIntroHref,
  examPrepNodeHref,
  examPrepTopicHref,
  needsExamIntro,
} from "@/lib/learning/exam-prep-hrefs";
import {
  buildLearningIndicators,
  MASTERY_ROW_COLUMNS,
  masteryByPlannedTopic,
  masterySnapshotFromRow,
  preferNextNodeForTracking,
  scoreTopicMastery,
  topicMasteryView,
  weakOrStaleTopicKeys,
  withStepCoverage,
  type TopicMasterySnapshot,
} from "@/lib/learning/learning-tracking";
import { topicStepCounts, topicStepShares } from "@/lib/learning/topic-step-coverage";
import { countOpenMisconceptions } from "@/lib/learning/misconception-store";

export const metadata = { title: "Sınav öncesi değerlendirme" };
export const dynamic = "force-dynamic";

export default async function ExamPrepAssessmentPage({
  params,
}: {
  params: Promise<{ prepId: string }>;
}) {
  const { prepId } = await params;
  const { supabase, user } = await requireStudentArea();
  const shell = await loadParityShellProps(supabase, user.id, user.email);
  const service = createServiceClient();

  if (!(await isFeatureEnabled(service, PDF_LEARNING_V2_FLAG))) {
    redirect(`/deneme-sinavlari/${prepId}`);
  }

  const { data: prep } = await supabase
    .from("exam_preps")
    .select(
      "id, title, exam_type, exam_date, active_topic_id, intro_completed_at, intro_deferred_at, target_score, learning_preferences",
    )
    .eq("id", prepId)
    .eq("user_id", user.id)
    .maybeSingle();
  if (!prep) notFound();

  const { data: nodeRows } = await supabase
    .from("exam_prep_nodes")
    .select("id, kind, title, day_index, sort_order, status, session_meta")
    .eq("exam_prep_id", prepId)
    .order("sort_order");

  const nodes = (nodeRows ?? []).map((row) => ({
    id: row.id as string,
    kind: row.kind as PlanNodeKind,
    title: row.title as string,
    dayIndex: row.day_index as number,
    sortOrder: row.sort_order as number,
    status: row.status as "locked" | "ready" | "done" | "skipped",
    sessionMeta:
      row.session_meta && typeof row.session_meta === "object"
        ? (row.session_meta as { role?: string; topicTitle?: string; topicId?: string })
        : null,
  }));

  const { data: masteryRows } = await supabase
    .from("exam_prep_topic_mastery")
    .select(MASTERY_ROW_COLUMNS)
    .eq("exam_prep_id", prepId);

  const { data: topicRows } = await supabase
    .from("exam_prep_topics")
    .select("id, label, document_topic_node_id")
    .eq("exam_prep_id", prepId);

  // Yalnız çözülmemiş yanılgılar (20 Ekim 2026); sütun yoksa hepsi açık sayılır.
  const misconceptionCount = await countOpenMisconceptions(supabase, { prepId });

  const skipKinds = await pathSkipKinds(service, user.id);
  // Konu Hâkimiyeti = adım kapsamı × ipucusuz doğruluk (29 Kasım 2026, P0): kapsam yolun taze düğümlerinden.
  const stepShares = topicStepShares(
    topicStepCounts(
      nodes,
      (topicRows ?? []).map((row) => ({
        id: String(row.id ?? ""),
        label: String(row.label ?? ""),
        documentTopicNodeId: (row.document_topic_node_id as string | null | undefined) ?? null,
      })),
      { skipKinds },
    ),
  );
  const topics: TopicMasterySnapshot[] = withStepCoverage(
    ((masteryRows ?? []) as Record<string, unknown>[]).map(masterySnapshotFromRow),
    stepShares,
  );

  const plannedTopicKeys = (topicRows ?? [])
    .map((t) => String(t.label ?? "").trim())
    .filter(Boolean);
  // Ekrandaki konu satırları hazırlığın konu adlarıyla (ad varyantı aynı konuya toplanır); plan yoksa kayıtlı satırlar.
  const plannedMastery = masteryByPlannedTopic(plannedTopicKeys, topics);
  const displayTopics: TopicMasterySnapshot[] = plannedTopicKeys.length
    ? plannedTopicKeys.flatMap((label) => {
        const snapshot = plannedMastery.get(label);
        return snapshot ? [snapshot] : [];
      })
    : topics;

  const mockNode =
    nodes.find((n) => n.kind === "written_exam" && n.status === "ready") ??
    nodes.find((n) => n.kind === "written_exam");
  const mockDone = nodes.find(
    (n) => n.kind === "written_exam" && n.status === "done",
  );
  let mockScorePct: number | null = null;
  if (mockDone) {
    const { data: mockAttempt } = await supabase
      .from("exam_prep_node_attempts")
      .select("score, total")
      .eq("node_id", mockDone.id)
      .eq("status", "completed")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (mockAttempt?.total) {
      mockScorePct = Math.round(
        (Number(mockAttempt.score ?? 0) / Number(mockAttempt.total)) * 100,
      );
    }
  }

  // Sayı okunamadıysa (null) 0 sanılmaz: "Hazırsın" kapalı kalır; yönlendirme için 0.
  const openMisconceptions = misconceptionCount ?? 0;
  const indicators = buildLearningIndicators({
    nodes,
    topics,
    plannedTopicKeys,
    verifiedExamTopics: verifiedExamTopics(prep.learning_preferences),
    topicStepCoverage: stepShares,
    skipKinds,
    mockScorePct,
    targetScore: typeof prep.target_score === "number" ? prep.target_score : null,
    openMisconceptions,
    openMisconceptionsKnown: misconceptionCount != null,
  });

  const hasTopic = Boolean(prep.active_topic_id);
  const needsIntro = hasTopic && needsExamIntro(prep.intro_completed_at, nodes, prep.intro_deferred_at);
  const ready =
    preferNextNodeForTracking(nodes, {
      openMisconceptions,
      weakOrStaleTopicKeys: weakOrStaleTopicKeys(topics),
      skipKinds,
    }) ?? nodes.find((n) => n.status === "ready" && !skipKinds.has(n.kind));

  const nextHref = !hasTopic
    ? examPrepTopicHref(prepId)
    : needsIntro
      ? examPrepIntroHref(prepId)
      : ready
        ? examPrepNodeHref(prepId, ready.id)
        : examPrepHomeHref(prepId);

  return (
    <ParitySorShell {...shell}>
      <ExamPrepAssessment
        prepId={prepId}
        title={prep.title ?? prep.exam_type}
        examDate={prep.exam_date}
        daysLeft={prep.exam_date ? daysUntilExam(prep.exam_date) : null}
        tracking={{
          programProgressPct: indicators.programProgress.pct,
          programLabel: indicators.programProgress.label,
          topicMasteryPct: indicators.topicMastery.pct,
          topicMasteryLabel: indicators.topicMastery.label,
          measuredTopicCount: indicators.topicMastery.measuredCount,
          unmeasuredTopicCount: indicators.topicMastery.unmeasuredCount,
          examReadinessPct: indicators.examReadiness.pct,
          examReadinessLabel: indicators.examReadiness.label,
          claimFullyReady: indicators.examReadiness.claimFullyReady,
        }}
        topics={displayTopics.map((t) => {
          // Yol, İlerleme ve Hazırsın ile aynı kaynak (Paket I #7; Faz 4: aynı birleştirici `masteryByPlannedTopic` ve
          // aynı rozet `topicMasteryView`). Kayıtlı confidence okunmaz.
          const view = topicMasteryView(scoreTopicMastery(t), typeof prep.target_score === "number" ? prep.target_score : null);
          return {
            topicKey: t.topicKey,
            measured: view.state !== "unmeasured",
            stateLabel: view.label,
            tone: view.tone,
            percentText: view.text,
            evidenceCount: t.evidenceCount,
            lastPracticedAt: t.lastPracticedAt,
          };
        })}
        openMisconceptions={openMisconceptions}
        mockScorePct={mockScorePct}
        targetScore={
          typeof prep.target_score === "number" ? prep.target_score : null
        }
        nextHref={nextHref}
        mockNodeHref={
          mockNode && mockNode.status !== "locked"
            ? examPrepNodeHref(prepId, mockNode.id)
            : mockNode
              ? examPrepNodeHref(prepId, mockNode.id)
              : null
        }
      />
    </ParitySorShell>
  );
}
