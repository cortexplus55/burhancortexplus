import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { isWholeDocumentRequest, titleScore } from "@/lib/documents/generation-context";
import { pickStudyTopics } from "@/lib/learning/diagnostic";
import type { StudioTeacherSource } from "@/lib/learning/studio-teacher-source";

type FocusTopic = { title: string; pages: number[] };
type FocusResult = { topics: FocusTopic[] } | { error: "document_not_ready" | "focus_unavailable" };

// Her iki listede son 80 açık yanlış. Soru, yanıt ve sohbet metnini okumaz.
// Öğrencinin aynı adlı başka dersini yanlışlıkla bu PDF'ye bağlamamak için
// önce gerçek belge ve soru bağlantısı, sonra başlık karşılaştırması yapılır.
async function missedLessonNodes(service: SupabaseClient, userId: string) {
  const misses = await service.from("exam_prep_review_items")
    .select("topic_id,exam_prep_id").eq("user_id", userId).eq("status", "active").eq("reason", "miss")
    .not("topic_id", "is", null).order("updated_at", { ascending: false }).limit(80);
  if (misses.error) return null;
  if (!misses.data.length) return [];
  const preps = await service.from("exam_preps").select("id").eq("user_id", userId)
    .in("id", [...new Set(misses.data.map(row => row.exam_prep_id))]);
  if (preps.error) return null;
  if (!preps.data.length) return [];
  const topics = await service.from("exam_prep_topics").select("id,exam_prep_id,document_topic_node_id")
    .in("exam_prep_id", preps.data.map(row => row.id))
    .in("id", [...new Set(misses.data.map(row => row.topic_id))]);
  if (topics.error) return null;
  const ids = new Map(topics.data.map(row => [row.id, row]));
  return misses.data.flatMap(row => {
    const topic = ids.get(row.topic_id);
    return topic?.document_topic_node_id && topic.exam_prep_id === row.exam_prep_id
      ? [topic.document_topic_node_id as string] : [];
  });
}

async function missedQuizLabels(service: SupabaseClient, userId: string, documentId: string) {
  const [misses, quizzes] = await Promise.all([
    service.from("mistake_entries").select("source_question_id,topic_label")
      .eq("user_id", userId).eq("source", "quiz").is("mastered_at", null)
      .not("source_question_id", "is", null).order("created_at", { ascending: false }).limit(80),
    service.from("quizzes").select("id").eq("user_id", userId).eq("document_id", documentId)
      .order("created_at", { ascending: false }).limit(80),
  ]);
  if (misses.error || quizzes.error) return null;
  if (!misses.data.length || !quizzes.data.length) return [];
  const questions = await service.from("quiz_questions").select("id")
    .in("quiz_id", quizzes.data.map(row => row.id)).in("id", misses.data.map(row => row.source_question_id));
  if (questions.error) return null;
  const ids = new Set(questions.data.map(row => row.id));
  return misses.data.flatMap(row => ids.has(row.source_question_id) && typeof row.topic_label === "string"
    ? [row.topic_label as string] : []);
}

/** Teklifte ve onaydan sonra aynı sorguyu çalıştır. Model yalnız belgenin gerçek başlıklarını görür. */
export async function weakPodcastFocus(service: SupabaseClient, userId: string, documentId: string): Promise<FocusResult> {
  const pdf = await service.from("documents").select("id").eq("id", documentId).eq("user_id", userId)
    .eq("mime_type", "application/pdf").eq("status", "completed").is("deleted_at", null).maybeSingle();
  if (pdf.error) return { error: "focus_unavailable" };
  if (!pdf.data) return { error: "document_not_ready" };
  const [nodes, missedIds, labels] = await Promise.all([
    service.from("document_topic_nodes").select("id,title,parent_id").eq("document_id", documentId)
      .order("sort_order").limit(1000),
    missedLessonNodes(service, userId),
    missedQuizLabels(service, userId, documentId),
  ]);
  if (nodes.error || !missedIds || !labels) return { error: "focus_unavailable" };
  const study = pickStudyTopics(nodes.data.map(row => ({
    id: row.id as string, title: row.title as string, parentId: row.parent_id as string | null,
  })));
  const choices = study.flatMap(({ id, title }) => {
    if (!title || title.length > 120 || title.length < 3 || /[@<>«»\r\n]|https?:|\d{7}/iu.test(title) ||
        isWholeDocumentRequest(title)) return [];
    const count = missedIds.filter(nodeId => nodeId === id).length +
      labels.filter(label => label.trim().toLocaleLowerCase("tr") === title.trim().toLocaleLowerCase("tr")).length;
    // Üretim motorunun aynı saydığı iki başlıkta sayfayı tahmin etme.
    if (!count || study.some(other => other.id !== id && titleScore(other.title, title) === 10)) return [];
    return [{ id, title, count }];
  }).sort((a, b) => b.count - a.count || a.id.localeCompare(b.id)).slice(0, 3);
  if (!choices.length) return { topics: [] };
  const links = await service.from("document_topic_page_links").select("topic_id,page_number")
    .eq("document_id", documentId).in("topic_id", choices.map(item => item.id));
  if (links.error) return { error: "focus_unavailable" };
  return { topics: choices.flatMap(({ id, title }) => {
    const pages = links.data.filter(row => row.topic_id === id).map(row => row.page_number as number);
    return pages.length ? [{ title, pages }] : [];
  }) };
}

// Genel stüdyo kayıp konuda tüm belgeye genişleyebilir. Eksik konularda
// onaylanan her başlığa ait en az bir sayfa ve yalnız o sayfalar gerekir.
export function coversPodcastFocus(source: StudioTeacherSource, topics: FocusTopic[]) {
  const actual = new Set(source.pages.map(page => page.page));
  return source.mode === "document" && !source.wholeDocument && source.matched &&
    topics.every(({ title, pages }) => source.scopeLine.includes("«" + title + "»") && pages.some(page => actual.has(page))) &&
    source.pages.every(({ page }) => topics.some(topic => topic.pages.includes(page)));
}
