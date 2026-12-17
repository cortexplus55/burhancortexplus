import type { SupabaseClient } from "@supabase/supabase-js";
import { createTopicIndex } from "@/lib/learning/topic-identity";
import { withOpenMisconceptions } from "@/lib/learning/misconception-store";
import {
  MASTERY_ROW_COLUMNS,
  masterySnapshotFromRow,
  normalizeTopicKey,
  topicMasteryView,
} from "@/lib/learning/learning-tracking";
import type { PolicyEvidence } from "@/lib/learning/mastery-policy";
import {
  computeTopicState,
  summarizeTopicStateShadow,
  TOPIC_STATE_VERSION,
  type OpenWeakSpot,
  type ShadowPair,
  type ShadowSummary,
  type TopicStatus,
} from "@/lib/learning/topic-state";

/**
 * Hazırlık Motoru Aşama 6 (17 Aralık 2026): tek hazırlık puanının yazımı ve günlük gölge raporu. Bayrak
 * `prep_engine_state` (çağıran okur). Hiçbir ekran bu tabloyu okumaz; hesap asla atmaz (gölge mod).
 *
 * Bir hazırlığın bütün üniteleri birlikte yeniden hesaplanır: tek kanıt okuması, tek yanılgı okuması, tek hâkimiyet
 * okuması, tek yazım. Bir istasyon bitince ve yanılgı kapanınca (ikisi de aynı bitiş yolunda) çağrılır.
 */

const EVIDENCE_LIMIT = 5000;
const MISCONCEPTION_LIMIT = 400;
const REPORT_LIMIT = 20000;

function missingTable(error: { code?: string; message?: string } | null | undefined): boolean {
  if (!error) return false;
  return (
    error.code === "42P01" ||
    error.code === "PGRST205" ||
    (/prep_topic_state/.test(error.message ?? "") && /does not exist|could not find/i.test(error.message ?? ""))
  );
}

export type RecomputeResult = { written: number } | { skipped: "not_found" | "no_topics" | "read_failed" | "no_table" | "write_failed" };

export async function recomputePrepTopicStates(
  service: SupabaseClient,
  input: { userId: string; prepId: string; now?: Date },
): Promise<RecomputeResult> {
  const now = input.now ?? new Date();
  try {
    const { data: prep, error: prepError } = await service
      .from("exam_preps")
      .select("id, target_score")
      .eq("id", input.prepId)
      .eq("user_id", input.userId)
      .maybeSingle();
    if (prepError) return { skipped: "read_failed" };
    if (!prep) return { skipped: "not_found" };

    const { data: topicRows, error: topicError } = await service
      .from("exam_prep_topics")
      .select("id, label")
      .eq("exam_prep_id", input.prepId);
    if (topicError) return { skipped: "read_failed" };
    const topics = (topicRows ?? [])
      .map((row) => ({ id: String((row as { id?: unknown }).id ?? ""), label: String((row as { label?: unknown }).label ?? "").trim() }))
      .filter((row) => row.id && row.label);
    if (!topics.length) return { skipped: "no_topics" };
    const index = createTopicIndex(topics);
    const topicIdForKey = (raw: unknown): string | null => {
      const key = normalizeTopicKey(String(raw ?? ""));
      return key ? (index.rowForKey(key)?.id ?? null) : null;
    };

    const [evidenceRead, misconceptionRead, masteryRead] = await Promise.all([
      service
        .from("exam_prep_answer_evidence")
        .select("topic_key, source_kind, correct, hint_assisted, is_first_attempt, attempt_id, created_at")
        .eq("user_id", input.userId)
        .eq("exam_prep_id", input.prepId)
        .order("created_at", { ascending: false })
        .order("question_index", { ascending: true })
        .limit(EVIDENCE_LIMIT),
      withOpenMisconceptions((onlyOpen) => {
        const query = service
          .from("exam_prep_misconceptions")
          .select("id, topic_label, claim, created_at")
          .eq("user_id", input.userId)
          .eq("exam_prep_id", input.prepId)
          .order("created_at", { ascending: false })
          .limit(MISCONCEPTION_LIMIT);
        return onlyOpen ? query.is("resolved_at", null) : query;
      }),
      service.from("exam_prep_topic_mastery").select(MASTERY_ROW_COLUMNS).eq("user_id", input.userId).eq("exam_prep_id", input.prepId),
    ]);
    // Kanıt ve yanılgı okunamazsa yazılmaz: eksik veriyle iyi bir puanın üstüne yazılmasın.
    if (evidenceRead.error || misconceptionRead.error) {
      console.error("prep_topic_state_read_failed", {
        prepId: input.prepId,
        message: (evidenceRead.error ?? misconceptionRead.error)?.message,
      });
      return { skipped: "read_failed" };
    }

    const evidence = new Map<string, PolicyEvidence[]>();
    for (const row of (evidenceRead.data ?? []) as Record<string, unknown>[]) {
      const topicId = topicIdForKey(row.topic_key);
      if (!topicId) continue;
      const list = evidence.get(topicId) ?? [];
      list.push({
        sourceKind: String(row.source_kind ?? ""),
        correct: row.correct === true,
        hintAssisted: row.hint_assisted === true,
        isFirstAttempt: row.is_first_attempt !== false,
        attemptId: (row.attempt_id as string | null) ?? null,
        createdAt: String(row.created_at ?? ""),
      });
      evidence.set(topicId, list);
    }

    const spots = new Map<string, OpenWeakSpot[]>();
    for (const row of (misconceptionRead.data ?? []) as Record<string, unknown>[]) {
      const topicId = topicIdForKey(row.topic_label);
      const claim = String(row.claim ?? "").trim();
      if (!topicId || !claim) continue;
      const list = spots.get(topicId) ?? [];
      list.push({ id: String(row.id ?? ""), claim, createdAt: String(row.created_at ?? "") });
      spots.set(topicId, list);
    }

    // Eski ölçü (ekrandaki): okunamazsa karşılaştırma boş kalır, yeni puan yine yazılır.
    const legacy = new Map<string, { pct: number; ready: boolean }>();
    const target = (prep as { target_score?: number | null }).target_score ?? null;
    for (const row of (masteryRead.error ? [] : (masteryRead.data ?? [])) as Record<string, unknown>[]) {
      const topicId = topicIdForKey(row.topic_key);
      if (!topicId || legacy.has(topicId)) continue;
      const view = topicMasteryView(masterySnapshotFromRow(row), target);
      legacy.set(topicId, { pct: view.percent, ready: view.badge === "learned" });
    }

    const computedAt = now.toISOString();
    const rows = topics.map((topic) => {
      const state = computeTopicState({ evidence: evidence.get(topic.id) ?? [], openWeakSpots: spots.get(topic.id) ?? [], now });
      const old = legacy.get(topic.id);
      return {
        prep_id: input.prepId,
        topic_id: topic.id,
        user_id: input.userId,
        version: TOPIC_STATE_VERSION,
        score: state.score,
        status: state.status,
        accuracy: state.accuracy,
        evidence_count: state.evidenceCount,
        open_weak_spots: state.openWeakSpots,
        open_weak_spot_count: state.openWeakSpotCount,
        legacy_pct: old ? old.pct : null,
        legacy_ready: old ? old.ready : null,
        computed_at: computedAt,
      };
    });
    const { error: writeError } = await service.from("prep_topic_state").upsert(rows, { onConflict: "prep_id,topic_id" });
    if (writeError) {
      if (missingTable(writeError)) {
        console.warn("prep_topic_state_table_missing", { prepId: input.prepId });
        return { skipped: "no_table" };
      }
      console.error("prep_topic_state_write_failed", { prepId: input.prepId, message: writeError.message });
      return { skipped: "write_failed" };
    }
    return { written: rows.length };
  } catch (error) {
    console.error("prep_topic_state_failed", { prepId: input.prepId, message: error instanceof Error ? error.message : String(error) });
    return { skipped: "read_failed" };
  }
}

/**
 * Günlük gölge raporu (günlük bakım turu çağırır): son 24 saatte hesaplanan ünitelerde yeni puan ile ekrandaki eski
 * ölçünün farkı. Kişisel veri yazılmaz (yalnız sayılar). Tablo yoksa ya da satır yoksa null.
 */
export async function reportTopicStateShadow(service: SupabaseClient, now: Date = new Date()): Promise<ShadowSummary | null> {
  try {
    const since = new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString();
    const { data, error } = await service
      .from("prep_topic_state")
      .select("prep_id, score, status, legacy_pct, legacy_ready")
      .gte("computed_at", since)
      .limit(REPORT_LIMIT);
    if (error) {
      if (!missingTable(error)) console.error("prep_topic_state_report_failed", { message: error.message });
      return null;
    }
    if (!data?.length) return null;
    const pairs: ShadowPair[] = (data as Record<string, unknown>[]).map((row) => ({
      prepId: String(row.prep_id ?? ""),
      score: Number(row.score ?? 0),
      status: row.status as TopicStatus,
      legacyPct: row.legacy_pct == null ? null : Number(row.legacy_pct),
      legacyReady: typeof row.legacy_ready === "boolean" ? row.legacy_ready : null,
    }));
    const summary = summarizeTopicStateShadow(pairs);
    console.info("prep_topic_state_shadow_report", summary);
    return summary;
  } catch (error) {
    console.error("prep_topic_state_report_failed", { message: error instanceof Error ? error.message : String(error) });
    return null;
  }
}
