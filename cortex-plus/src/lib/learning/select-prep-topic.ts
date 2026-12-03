import type { SupabaseClient } from "@supabase/supabase-js";
import {
  examPrepHomeHref,
  examPrepIntroHref,
  examPrepNodeHref,
  needsExamIntro,
} from "@/lib/learning/exam-prep-hrefs";
import { nodeForTopic } from "@/lib/learning/exam-prep-ui-path";
import { parseSessionMeta } from "@/lib/learning/teaching-standards";
import { resolvePrepTopicRow } from "@/lib/learning/prep-topic-lookup";
import { activePathNode, mayOpenPathStep } from "@/lib/learning/path-step-access";

/**
 * Hazırlığın etkin konusunu seçer ve öğrencinin gideceği adresi döner.
 *
 * Hem "Konu seç" ucu hem de tek konulu hazırlıkta /konu sayfası kullanır:
 * tek seçenek arasında seçim yaptırmak öğrenciye boş bir tıklama
 * ekletiyordu (29 Eylül, ilk derse kadar giden akış).
 */
export async function selectPrepTopic(
  service: SupabaseClient,
  input: { userId: string; prepId: string; topicId: string },
): Promise<{ ok: true; nextHref: string } | { ok: false }> {
  const { data: prep } = await service
    .from("exam_preps")
    .select("id, intro_completed_at, intro_deferred_at")
    .eq("id", input.prepId)
    .eq("user_id", input.userId)
    .maybeSingle();
  if (!prep) return { ok: false };

  const topic = await resolvePrepTopicRow<{ id: string; label: string; document_topic_node_id: string | null }>(
    service,
    input.prepId,
    input.topicId,
    "id, label, document_topic_node_id",
  );
  if (!topic) return { ok: false };

  await service.from("exam_preps").update({ active_topic_id: topic.id }).eq("id", prep.id);

  const { data: nodes } = await service
    .from("exam_prep_nodes")
    .select("id, status, sort_order, session_meta")
    .eq("exam_prep_id", prep.id)
    .order("sort_order");

  if (needsExamIntro(prep.intro_completed_at, nodes ?? [], prep.intro_deferred_at)) {
    return { ok: true, nextHref: examPrepIntroHref(prep.id) };
  }

  // Seçilen konunun kendi etkinliği; bulunamazsa plandaki ilk hazır düğüm.
  const chosen = nodeForTopic(
    (nodes ?? []).map((row) => ({
      id: row.id as string,
      sortOrder: (row.sort_order as number) ?? 0,
      status: row.status as "locked" | "ready" | "done" | "skipped",
      sessionMeta: parseSessionMeta(row.session_meta),
    })),
    {
      // Aynı konunun iki kimliği: hazırlığa ait olan ve belgeden gelen.
      // Düğümler belgedekini taşıyor.
      ids: [topic.id as string, (topic.document_topic_node_id as string | null) ?? null],
      label: (topic.label as string | null) ?? null,
    },
  );

  // Sıralı yol (3 Aralık 2026): konu seçmek yolda ileri adım açmaz. Seçilen konunun adımı açılabiliyorsa (etkin,
  // açılmış ya da atlanmış) oraya, sırası gelmediyse yolun etkin adımına gidilir.
  const activeId =
    activePathNode((nodes ?? []).map((row) => ({ id: row.id as string, status: row.status as string, sortOrder: (row.sort_order as number) ?? 0 })))
      ?.id ?? null;
  const openable = chosen && mayOpenPathStep({ id: chosen.id as string, status: chosen.status as string }, activeId) ? chosen : null;
  const target = openable ?? (activeId ? { id: activeId } : null);
  return {
    ok: true,
    nextHref: target ? examPrepNodeHref(prep.id, target.id as string) : examPrepHomeHref(prep.id),
  };
}
