import type { SupabaseClient } from "@supabase/supabase-js";
import { topicFromMeta, topicIdsOf, topicLabelKey } from "@/lib/learning/topic-identity";

type Topic = { id: string; label: string; document_topic_node_id?: string | null };
type Prep = { intro_deferred_at?: string | null; intro_completed_at?: string | null };

// Yalnız tanıyı erteleyen öğrenci için. null = kısıt yok, [] = doğrulanmış ders yok.
// Düğümde belge konusunun kimliği de bulunabilir. Eski, kimliksiz kayıtta yalnız
// birebir ve tekil bir ada güven. Başka kimlikteki aynı başlığa geçme.
export async function studiedShortTopics(
  service: SupabaseClient, prepId: string, prep: Prep, topics: Topic[],
): Promise<string[] | null> {
  if (!prep.intro_deferred_at || prep.intro_completed_at) return null;
  const { data, error } = await service.from("exam_prep_nodes")
    .select("session_meta").eq("exam_prep_id", prepId).eq("kind", "lesson").eq("status", "done");
  if (error || !data) throw new Error("short_scope_unavailable");
  const completed = new Set<string>();
  for (const node of data) {
    const ref = topicFromMeta(node.session_meta);
    if (!ref.id && !ref.label) continue;
    const matches = topics.filter(topic => ref.id
      ? topicIdsOf({ id: topic.id, documentTopicNodeId: topic.document_topic_node_id }).includes(ref.id)
      : topicLabelKey(topic.label) === topicLabelKey(ref.label));
    if (matches.length === 1) completed.add(matches[0].id);
  }
  return topics.filter(t => completed.has(t.id)).map(t => t.id);
}

// Sunucuda havuz, arka plan ve doğrudan üretim aynı doğrulanmış kapsamı kullanır.
export async function shortExamScope(
  service: SupabaseClient, userId: string,
  request: { prepId: string; scope?: "all" | "topics"; topicIds?: string[] },
) {
  const { data: prep, error } = await service.from("exam_preps").select("intro_deferred_at, intro_completed_at")
    .eq("id", request.prepId).eq("user_id", userId).maybeSingle();
  if (error || !prep) throw new Error("short_scope_unavailable");
  if (!prep.intro_deferred_at || prep.intro_completed_at) return null;
  const { data: topics, error: topicError } = await service.from("exam_prep_topics")
    .select("id, label, document_topic_node_id").eq("exam_prep_id", request.prepId).order("sort_order");
  if (topicError || !topics) throw new Error("short_scope_unavailable");
  const studied = await studiedShortTopics(service, request.prepId, prep, topics);
  const selected = request.scope === "topics" ? new Set(request.topicIds) : null;
  return studied?.filter(id => !selected || selected.has(id)) ?? [];
}
