import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { istanbulDay } from "@/lib/istanbul-day";
import { loadPrepCards } from "@/lib/learning/prep-cards";
import {
  MASTERY_ROW_COLUMNS,
  masterySnapshotFromRow,
  normalizeTopicKey,
  topicMasteryView,
} from "@/lib/learning/learning-tracking";
import { dayDiff, examDay } from "@/lib/mobile/exam-list";
import type {
  FlowPrep,
  FlowTopic,
  FlowTopicStatus,
} from "@/lib/mobile/material-flow";

type TopicRow = {
  id: string;
  exam_prep_id: string;
  label: string | null;
  sort_order: number | null;
  subtopics?: unknown;
};

/** En çok bu kadar hazırlık (öğrencinin listesiyle aynı sınır). */
const PREP_LIMIT = 24;

/**
 * "Ne hakkında olsun?" akışının verisi (öğrencinin kendi oturumuyla; yalnız okur): hazırlıklar (yüzde, kalan gün,
 * ana belge) ve konuları, konunun durumu yalnız ölçüm varsa. Bir okuma düşerse o parça boş kalır, akış açılır.
 */
export async function loadMaterialFlow(
  supabase: SupabaseClient,
  userId: string,
  now = new Date(),
): Promise<FlowPrep[]> {
  const today = istanbulDay(now);
  const cards = await loadPrepCards(supabase, userId, PREP_LIMIT).catch(
    () => [],
  );
  const upcoming = cards.filter((card) => !card.past);
  if (!upcoming.length) return [];
  const ids = upcoming.map((card) => card.id);

  const [docs, topics, mastery] = await Promise.all([
    supabase
      .from("exam_preps")
      .select("id, document_id, target_score")
      .in("id", ids)
      .then(
        (result) =>
          result.error
            ? []
            : ((result.data ?? []) as {
                id: string;
                document_id: string | null;
                target_score: number | null;
              }[]),
        () => [],
      ),
    supabase
      .from("exam_prep_topics")
      .select("id, exam_prep_id, label, sort_order, subtopics")
      .in("exam_prep_id", ids)
      .order("sort_order", { ascending: true })
      .limit(1000)
      .then(
        async (result) => {
          if (!result.error) return (result.data ?? []) as TopicRow[];
          // Alt başlık sütunu yoksa (göçten önce) alt başlıksız.
          const fallback = await supabase
            .from("exam_prep_topics")
            .select("id, exam_prep_id, label, sort_order")
            .in("exam_prep_id", ids)
            .order("sort_order", { ascending: true })
            .limit(1000);
          return fallback.error ? [] : ((fallback.data ?? []) as TopicRow[]);
        },
        () => [] as TopicRow[],
      ),
    supabase
      .from("exam_prep_topic_mastery")
      .select(`exam_prep_id, ${MASTERY_ROW_COLUMNS}`)
      .in("exam_prep_id", ids)
      .limit(2000)
      .then(
        (result) =>
          result.error
            ? []
            : ((result.data ?? []) as unknown as Record<string, unknown>[]),
        () => [] as Record<string, unknown>[],
      ),
  ]);

  const docById = new Map(docs.map((row) => [row.id, row]));
  return upcoming.map((card) => {
    const doc = docById.get(card.id);
    const rows = mastery.filter((row) => row.exam_prep_id === card.id);
    const byKey = new Map(
      rows.map((row) => [String(row.topic_key ?? ""), row]),
    );
    const measuredAny = rows.some(
      (row) =>
        topicMasteryView(
          masterySnapshotFromRow(row),
          doc?.target_score ?? card.targetScore,
        ).state !== "unmeasured",
    );
    const prepTopics: FlowTopic[] = topics
      .filter(
        (topic) => topic.exam_prep_id === card.id && (topic.label ?? "").trim(),
      )
      .map((topic) => {
        const label = (topic.label ?? "").trim();
        const row = byKey.get(normalizeTopicKey(label));
        let status: FlowTopicStatus | null = null;
        if (measuredAny) {
          const state = row
            ? topicMasteryView(
                masterySnapshotFromRow(row),
                doc?.target_score ?? card.targetScore,
              ).state
            : "unmeasured";
          status =
            state === "ready"
              ? "learned"
              : state === "needs_work"
                ? "weak"
                : "unlearned";
        }
        const subtopics = Array.isArray(topic.subtopics)
          ? topic.subtopics
              .filter(
                (item): item is string =>
                  typeof item === "string" && item.trim().length > 0,
              )
              .slice(0, 12)
          : [];
        return { id: topic.id, label, subtopics, status };
      });
    const day = examDay(card.examDate);
    return {
      id: card.id,
      title: card.title,
      progressPct: card.progressPct,
      daysLeft: day ? dayDiff(today, day) : null,
      documentId: doc?.document_id ?? null,
      topics: prepTopics,
    };
  });
}
