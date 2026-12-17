import type { SupabaseClient } from "@supabase/supabase-js";
import { createTopicIndex } from "@/lib/learning/topic-identity";
import { normalizeTopicKey } from "@/lib/learning/learning-tracking";
import { isPremiumUser } from "@/lib/billing/entitlements";
import { istanbulDay } from "@/lib/istanbul-day";
import { readTopicState } from "@/lib/learning/topic-state";
import {
  decideNext,
  summarizeDecisionShadow,
  type DecideNode,
  type DecideState,
  type DecideUnit,
  type Decision,
  type DecisionShadowSummary,
  type DecisionRule,
} from "@/lib/learning/decide-next";

/**
 * Hazırlık Motoru Aşama 7 (17 Aralık 2026): kararın verisi, kaydı ve günlük gölge raporu. Bayrak `prep_engine_decide`
 * (çağıran okur). Gölge mod: karar `prep_decisions`a yazılır, hiçbir ekran okumaz; asla atmaz.
 */

/** Test sayılan adım türleri: (d) kuralı bunların ünitesine bakar. */
export const DECISION_TEST_KINDS: ReadonlySet<string> = new Set(["quiz", "focused", "gaps", "final_check", "true_false", "oral", "qa"]);

function missingTable(error: { code?: string; message?: string } | null | undefined): boolean {
  if (!error) return false;
  return (
    error.code === "42P01" ||
    error.code === "PGRST205" ||
    (/prep_decisions|prep_topic_state/.test(error.message ?? "") && /does not exist|could not find/i.test(error.message ?? ""))
  );
}

function asStrings(value: unknown): string[] {
  return Array.isArray(value) ? value.map((item) => (typeof item === "string" ? item.trim() : "")).filter(Boolean) : [];
}

export type DecisionFacts = Omit<Parameters<typeof decideNext>[0], "lastTestUnitId">;

export async function loadDecisionFacts(
  service: SupabaseClient,
  input: { userId: string; prepId: string; now?: Date },
): Promise<DecisionFacts | null> {
  const today = istanbulDay(input.now ?? new Date());
  const { data: prep, error: prepError } = await service
    .from("exam_preps")
    .select("id, exam_date")
    .eq("id", input.prepId)
    .eq("user_id", input.userId)
    .maybeSingle();
  if (prepError || !prep) return null;

  const [topicsRead, nodesRead, statesRead, reviewsRead, paidPlan] = await Promise.all([
    service.from("exam_prep_topics").select("id, label, sort_order, document_topic_node_id").eq("exam_prep_id", input.prepId),
    service.from("exam_prep_nodes").select("id, kind, title, status, sort_order, session_meta").eq("exam_prep_id", input.prepId),
    service
      .from("prep_topic_state")
      .select("topic_id, score, status, open_weak_spots, open_weak_spot_count, evidence_count, accuracy")
      .eq("prep_id", input.prepId)
      .eq("user_id", input.userId),
    service
      .from("exam_prep_review_items")
      .select("id", { count: "exact", head: true })
      .eq("user_id", input.userId)
      .eq("exam_prep_id", input.prepId)
      .eq("status", "active")
      .lte("due_on", today),
    isPremiumUser(service, input.userId).catch(() => false),
  ]);
  if (topicsRead.error || nodesRead.error) return null;

  const topicRows = ((topicsRead.data ?? []) as Record<string, unknown>[]).map((row) => ({
    id: String(row.id ?? ""),
    label: String(row.label ?? "").trim(),
    sortOrder: Number(row.sort_order ?? 0),
    documentTopicNodeId: (row.document_topic_node_id as string | null) ?? null,
  }));
  const index = createTopicIndex(topicRows);

  // Önkoşullar belge haritasından (başlık listesi); hazırlığın ünitesine adla eşlenir. Belgesiz hazırlıkta yok.
  const docNodeIds = topicRows.map((row) => row.documentTopicNodeId).filter((id): id is string => Boolean(id));
  const prerequisiteTitles = new Map<string, string[]>();
  if (docNodeIds.length) {
    const { data } = await service.from("document_topic_nodes").select("id, prerequisites").in("id", docNodeIds.slice(0, 150));
    for (const row of (data ?? []) as Record<string, unknown>[]) prerequisiteTitles.set(String(row.id ?? ""), asStrings(row.prerequisites));
  }
  const units: DecideUnit[] = topicRows.map((row) => ({
    id: row.id,
    label: row.label,
    sortOrder: row.sortOrder,
    prerequisiteIds: (row.documentTopicNodeId ? (prerequisiteTitles.get(row.documentTopicNodeId) ?? []) : [])
      .map((title) => index.rowForKey(normalizeTopicKey(title))?.id ?? null)
      .filter((id): id is string => Boolean(id) && id !== row.id),
  }));

  const nodes: DecideNode[] = ((nodesRead.data ?? []) as Record<string, unknown>[]).map((row) => {
    const meta = (row.session_meta && typeof row.session_meta === "object" ? row.session_meta : {}) as { topicId?: unknown; topicTitle?: unknown };
    const topic = index.rowFor({
      id: typeof meta.topicId === "string" ? meta.topicId : null,
      label: typeof meta.topicTitle === "string" ? meta.topicTitle : null,
    });
    return {
      id: String(row.id ?? ""),
      kind: String(row.kind ?? ""),
      title: String(row.title ?? ""),
      status: String(row.status ?? ""),
      sortOrder: Number(row.sort_order ?? 0),
      topicId: topic?.id ?? null,
    };
  });

  const states = new Map<string, DecideState>();
  if (!statesRead.error) {
    for (const row of (statesRead.data ?? []) as Record<string, unknown>[]) {
      const state = readTopicState(row);
      if (!state) continue;
      states.set(String(row.topic_id ?? ""), {
        score: state.score,
        status: state.status,
        openWeakSpotCount: state.openWeakSpotCount,
        firstWeakSpot: state.openWeakSpots[0]?.claim ?? null,
      });
    }
  }

  return {
    today,
    examDate: (prep as { exam_date?: string | null }).exam_date ?? null,
    paidPlan,
    nodes,
    units,
    states,
    reviewsDue: reviewsRead.error ? 0 : (reviewsRead.count ?? 0),
  };
}

export type RecordDecisionResult = { decision: Decision } | { skipped: "no_facts" | "no_table" | "write_failed" | "failed" };

/**
 * Kararı hesaplar ve kaydeder (gölge). `lastTestUnitId`: az önce biten test türü adımın ünitesi (yoksa null).
 * Veri okunamazsa kaydedilmez; karar hesaplanamazsa plana düşer (`decideNext` içinde).
 */
export async function recordNextDecision(
  service: SupabaseClient,
  input: { userId: string; prepId: string; lastTestUnitId: string | null; trigger: "complete" | "mock"; now?: Date },
): Promise<RecordDecisionResult> {
  try {
    const facts = await loadDecisionFacts(service, input);
    if (!facts) return { skipped: "no_facts" };
    const decision = decideNext({ ...facts, lastTestUnitId: input.lastTestUnitId });
    const { error } = await service.from("prep_decisions").insert({
      prep_id: input.prepId,
      user_id: input.userId,
      rule: decision.rule,
      chosen_node_id: decision.nodeId,
      chosen_kind: decision.kind,
      topic_id: decision.topicId,
      legacy_node_id: decision.legacyNodeId,
      reason_text: decision.reasonText,
      shadow: true,
      trigger: input.trigger,
    });
    if (error) {
      if (missingTable(error)) {
        console.warn("prep_decisions_table_missing", { prepId: input.prepId });
        return { skipped: "no_table" };
      }
      console.error("prep_decisions_write_failed", { prepId: input.prepId, message: error.message });
      return { skipped: "write_failed" };
    }
    return { decision };
  } catch (error) {
    console.error("prep_decisions_failed", { prepId: input.prepId, message: error instanceof Error ? error.message : String(error) });
    return { skipped: "failed" };
  }
}

/** Günlük gölge raporu: son 24 saatin kararları; kuralların dağılımı ve bugünkü yolla uyuşma. Yalnız sayılar. */
export async function reportDecisionShadow(service: SupabaseClient, now: Date = new Date()): Promise<DecisionShadowSummary | null> {
  try {
    const since = new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString();
    const { data, error } = await service
      .from("prep_decisions")
      .select("prep_id, rule, chosen_node_id, legacy_node_id")
      .gte("created_at", since)
      .limit(20000);
    if (error) {
      if (!missingTable(error)) console.error("prep_decisions_report_failed", { message: error.message });
      return null;
    }
    if (!data?.length) return null;
    const summary = summarizeDecisionShadow(
      (data as Record<string, unknown>[]).map((row) => ({
        prepId: String(row.prep_id ?? ""),
        rule: row.rule as DecisionRule,
        chosenNodeId: (row.chosen_node_id as string | null) ?? null,
        legacyNodeId: (row.legacy_node_id as string | null) ?? null,
      })),
    );
    console.info("prep_decisions_shadow_report", summary);
    return summary;
  } catch (error) {
    console.error("prep_decisions_report_failed", { message: error instanceof Error ? error.message : String(error) });
    return null;
  }
}
