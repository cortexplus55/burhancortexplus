import { isInterludeMeta, type PlanNodeKind } from "@/lib/learning/exam-prep-plan";
import { inFinalSection } from "@/lib/learning/final-block";
import { normalizeTopicKey } from "@/lib/learning/learning-tracking";
import type { TopicSteps } from "@/lib/learning/mastery-policy";

/**
 * Konunun kendi yol adımları (29 Kasım 2026, P0; ürün sahibinin formülü):
 *
 *   Konu Hâkimiyeti = (konuda biten adım / konudaki erişilebilir adım) × (konudaki ipucusuz doğruluk)
 *
 * "Konunun adımı" yolda o konunun kartında sayılan adımdır (`path-sections.ts` ile aynı kural): konusu olan,
 * hazırlık geneli olmayan (sınav finali: boşluk, odaklı pratik, son kontrol, yazılı deneme …) ve tarihe bağlı
 * aralıklı tekrar / ara kontrol olmayan düğüm. "Hazırsın" karar ekranı ve ücretsiz hesapta açılamayan Plus adımı
 * (bitmemişse) erişilebilir adım sayılmaz. Düğüm konuya önce kimlikle (`exam_prep_topics.id` ya da belge konu düğümü),
 * yoksa adla bağlanır. Saf modül.
 *
 * Sonradan eklenen adım (zayıf sonuçtan sonraki uyarlamalı odaklı pratik, öğrencinin "+" ile eklediği etkinlik) yalnız
 * bitince sayılır (29 Kasım 2026, canlı denetim): eklenmesi konunun yüzdesini düşürmez, bitirilmesi yükseltir.
 */

export type CoverageNode = {
  id?: string;
  kind: PlanNodeKind | string;
  status: string;
  sessionMeta?: {
    topicId?: unknown;
    topicTitle?: unknown;
    adaptive?: unknown;
    checkpoint?: unknown;
    longReview?: unknown;
    studentPicked?: unknown;
  } | null;
};

/** Takvimin dışında sonradan eklenen adım: uyarlamalı telafi ya da öğrencinin eklediği etkinlik. */
export function isBonusStep(meta: CoverageNode["sessionMeta"]): boolean {
  return meta?.adaptive != null || meta?.studentPicked === true;
}

export type CoverageTopic = { id?: string | null; label: string; documentTopicNodeId?: string | null };

/**
 * Normalize konu anahtarı → { biten, erişilebilir } adım. Adımı olmayan konu haritada yoktur.
 * `undoneNodeId`: bu adım bitmemiş sayılır ("+%X kazandın" kartının "önce"si: az önce biten adımdan önceki durum).
 */
export function topicStepCounts(
  nodes: readonly CoverageNode[],
  topics: readonly CoverageTopic[],
  options: { skipKinds?: ReadonlySet<string>; undoneNodeId?: string | null } = {},
): Record<string, TopicSteps> {
  const byId = new Map<string, string>();
  const byKey = new Set<string>();
  for (const topic of topics) {
    const key = normalizeTopicKey(topic.label);
    byKey.add(key);
    if (topic.id) byId.set(String(topic.id), key);
    if (topic.documentTopicNodeId) byId.set(String(topic.documentTopicNodeId), key);
  }
  const counts: Record<string, TopicSteps> = {};
  for (const node of nodes) {
    const kind = String(node.kind);
    if (kind === "readiness") continue;
    const meta = node.sessionMeta ?? null;
    if (inFinalSection(kind as PlanNodeKind, meta) || isInterludeMeta(meta)) continue;
    const done = node.status === "done" && !(options.undoneNodeId && node.id === options.undoneNodeId);
    if (!done && options.skipKinds?.has(kind)) continue;
    if (!done && isBonusStep(meta)) continue;
    const id = typeof meta?.topicId === "string" ? meta.topicId : null;
    const title = typeof meta?.topicTitle === "string" ? normalizeTopicKey(meta.topicTitle) : null;
    const key = (id ? byId.get(id) : undefined) ?? (title && byKey.has(title) ? title : undefined);
    if (!key) continue;
    const row = counts[key] ?? { done: 0, total: 0 };
    row.total += 1;
    if (done) row.done += 1;
    counts[key] = row;
  }
  return counts;
}

/** Konu anahtarı → adım kapsamı (0–1). */
export function topicStepShares(counts: Readonly<Record<string, TopicSteps>>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [key, row] of Object.entries(counts)) if (row.total > 0) out[key] = row.done / row.total;
  return out;
}
