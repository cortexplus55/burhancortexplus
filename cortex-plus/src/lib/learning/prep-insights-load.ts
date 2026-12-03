import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { STUDIO_EXAM_TYPE } from "@/lib/learning/studio-exam";
import { examPrepHomeHref } from "@/lib/learning/exam-prep-hrefs";
import type { PlanNodeKind } from "@/lib/learning/exam-prep-plan";
import {
  MASTERY_ROW_COLUMNS,
  masteryByPlannedTopic,
  masterySnapshotFromRow,
  topicMasteryView,
  withStepCoverage,
} from "@/lib/learning/learning-tracking";
import { topicStepCounts, topicStepShares } from "@/lib/learning/topic-step-coverage";
import { pathSkipKindsForView } from "@/lib/billing/node-free-meter";
import { attemptTopicFields, buildPrepProgressView, solvedQuestions } from "@/lib/learning/prep-progress-view";
import { loadPrepMockResults } from "@/lib/learning/prep-mock-results";
import { measuredAttemptFields } from "@/lib/learning/measured-score";
import { createServiceClient } from "@/lib/supabase/server";
import {
  buildPrepRadarView,
  tempoFromProgress,
  type PrepRadarView,
  type ReadinessForecastSeries,
} from "@/lib/learning/prep-radar";

export type NearestPrepInsights = {
  prepId: string;
  title: string;
  href: string;
  radar: PrepRadarView;
  forecastSeries: ReadinessForecastSeries;
};

/**
 * `/ilerleme` için en yakın (veya son güncellenen) hazırlığın radar + 14 günlük tahmini.
 * Uydurma sayı yok: kayıt yoksa eksenler 0, eğri düz kalır.
 */
export async function loadNearestPrepInsights(
  supabase: SupabaseClient,
  userId: string,
): Promise<NearestPrepInsights | null> {
  try {
    return await loadInsights(supabase, userId);
  } catch (error) {
    console.error("[ilerleme] prep_insights_failed", error);
    return null;
  }
}

async function loadInsights(
  supabase: SupabaseClient,
  userId: string,
): Promise<NearestPrepInsights | null> {
  const today = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Istanbul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());

  const upcoming = await supabase
    .from("exam_preps")
    .select("id, title, exam_date, target_score, daily_minutes")
    .eq("user_id", userId)
    .neq("exam_type", "hedef")
    .neq("exam_type", STUDIO_EXAM_TYPE)
    .not("exam_date", "is", null)
    .gte("exam_date", today)
    .order("exam_date", { ascending: true })
    .limit(1)
    .maybeSingle();

  let prep = upcoming.data;
  if (!prep) {
    const latest = await supabase
      .from("exam_preps")
      .select("id, title, exam_date, target_score, daily_minutes")
      .eq("user_id", userId)
      .neq("exam_type", "hedef")
      .neq("exam_type", STUDIO_EXAM_TYPE)
      .order("updated_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    prep = latest.data;
  }
  if (!prep?.id) return null;

  const [{ data: nodeRows }, { data: attemptRows }, { data: topicRows }, { data: masteryRows }, skipKinds] = await Promise.all([
    supabase
      .from("exam_prep_nodes")
      .select("id, kind, title, status, session_meta")
      .eq("exam_prep_id", prep.id)
      .order("sort_order"),
    // `payload` cevap anahtarı taşır: yalnız sunucu anahtarıyla okunur (göç 20261119150000), sahiplik süzgeciyle.
    createServiceClient()
      .from("exam_prep_node_attempts")
      .select("node_id, score, total, created_at, payload, topic_id")
      .eq("exam_prep_id", prep.id)
      .eq("user_id", userId)
      .eq("status", "completed")
      .order("created_at", { ascending: false })
      .limit(500),
    supabase.from("exam_prep_topics").select("id, label, document_topic_node_id").eq("exam_prep_id", prep.id),
    supabase
      .from("exam_prep_topic_mastery")
      .select(MASTERY_ROW_COLUMNS)
      .eq("user_id", userId)
      .eq("exam_prep_id", prep.id),
    // Ücretsiz hesapta açılamayan Plus adımı konunun erişilebilir adımı sayılmaz (hazırlık sayfasıyla aynı karar).
    pathSkipKindsForView(createServiceClient(), userId, supabase),
  ]);

  const nodes = (nodeRows ?? []).map((row) => ({
    id: row.id as string,
    kind: row.kind as PlanNodeKind,
    title: (row.title as string) ?? "",
    status: row.status as "locked" | "ready" | "done" | "skipped",
    sessionMeta:
      row.session_meta && typeof row.session_meta === "object"
        ? (row.session_meta as { topicTitle?: string; topicId?: string; durationMinutes?: number })
        : null,
  }));
  // Konu Hâkimiyeti = adım kapsamı × ipucusuz doğruluk (29 Kasım 2026): hazırlık sayfasıyla aynı taze kapsam.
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

  const topicLabels = (topicRows ?? [])
    .map((row) => String(row.label ?? "").trim())
    .filter(Boolean);
  const measuredRows = ((masteryRows ?? []) as Record<string, unknown>[]).filter(
    // Faz 4: yalnız kart öz bildirimi olan konunun eski sayımı yok ama kararı (`policy`) var.
    (row) => Number(row.evidence_count ?? 0) > 0 || (row.policy != null && typeof row.policy === "object"),
  );
  // Hâkimiyet konuya tek eşleştiriciyle bağlanır (`masteryByPlannedTopic`, 30 Ekim 2026): hazırlık sayfasıyla aynı sayı.
  // "Sağlam / Çalışılacak" ana sayfadaki özette de aynı kaynaktan (29 Ekim 2026).
  const target = typeof prep.target_score === "number" ? prep.target_score : null;
  const byTopic = masteryByPlannedTopic(
    topicLabels,
    withStepCoverage(measuredRows.map(masterySnapshotFromRow), stepShares),
  );
  const topicMastery = topicLabels.map((label) => {
    const snapshot = byTopic.get(label);
    const view = snapshot ? topicMasteryView(snapshot, target) : null;
    return {
      label,
      confidence: view?.percent ?? 0,
      state: view?.state ?? ("unmeasured" as const),
      badge: view?.badge ?? ("unmeasured" as const),
      solved: view?.solved ?? 0,
    };
  });
  const readinessMean = topicLabels.length
    ? Math.round(topicMastery.reduce((sum, row) => sum + row.confidence, 0) / topicLabels.length)
    : 0;
  const measuredTopics = topicMastery.filter((row) => byTopic.has(row.label)).length;

  const mockResults = await loadPrepMockResults(supabase, userId, String(prep.id));

  const progress = buildPrepProgressView({
    nodes,
    attempts: (attemptRows ?? []).map((row) => ({
      nodeId: row.node_id as string,
      // Ölçümsüz bitiş (çözülen soru 0) doğruluğa girmez (1 Aralık 2026): hazırlık sayfasıyla aynı okuyucu.
      ...measuredAttemptFields(row),
      createdAt: row.created_at as string,
      solved: solvedQuestions(row.payload),
      ...attemptTopicFields(row),
    })),
    topicLabels,
    topicRefs: (topicRows ?? []).map((row) => ({
      id: String(row.id),
      label: String(row.label ?? "").trim(),
      documentTopicNodeId:
        typeof (row as { document_topic_node_id?: unknown }).document_topic_node_id === "string"
          ? ((row as { document_topic_node_id: string }).document_topic_node_id)
          : null,
    })),
    gaps: [],
    examDate: typeof prep.exam_date === "string" ? prep.exam_date : null,
    targetScore: typeof prep.target_score === "number" ? prep.target_score : null,
    dailyMinutes: typeof prep.daily_minutes === "number" ? prep.daily_minutes : null,
    measuredReadinessPct: topicLabels.length ? readinessMean : null,
    mockResults,
    topicMastery,
  });

  const radar = buildPrepRadarView({
    readinessPct: progress.scorePct,
    targetScore: progress.targetPct,
    coveragePct: topicLabels.length ? Math.round((measuredTopics / topicLabels.length) * 100) : progress.scorePct,
    accuracyPct: null,
    mockPct: progress.mocks[0]?.pct ?? null,
    retentionPct: null,
    tempoPct: tempoFromProgress({
      programPct: progress.scorePct,
      thisWeekMinutes: progress.tempo.thisWeekMinutes,
      dailyGoalMinutes: progress.tempo.dailyGoalMinutes,
      weekActivities: progress.weekActivities,
    }),
  });

  return {
    prepId: prep.id,
    title: (prep.title as string) || "Sınav hazırlığı",
    href: examPrepHomeHref(prep.id),
    radar,
    forecastSeries: progress.forecastSeries,
  };
}
