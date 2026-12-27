import { NextResponse } from "next/server";
import { z } from "zod";
import { withUser, errorResponse } from "@/lib/api/guards";
import { linkedChanges, pageChanges, type Revision } from "@/lib/documents/revision";

const respond = (value: Revision) => NextResponse.json(value, { headers: { "Cache-Control": "private, no-store" } });
const failed = () => errorResponse(503, "compare_unavailable");
const typeNames: Record<string, string> = {
  lesson: "Ders ve özet", cards: "Kartlar", quiz: "Test", true_false: "Doğru / yanlış", podcast: "Podcast",
};

// İki tamamlanmış sürümün var olan çözümlemesini okur. Yenileme, ödeme veya ilerleme değişikliği yapmaz.
export async function GET(request: Request) {
  const guard = await withUser(request, { scope: "document-compare", limit: 12 });
  if (!guard.ok) return guard.response;
  const { service, userId } = guard.ctx;
  const params = new URL(request.url).searchParams;
  const ids = z.tuple([z.string().uuid(), z.string().uuid()]).safeParse([params.get("before"), params.get("after")]);
  if (!ids.success || ids.data[0] === ids.data[1]) return errorResponse(400, "invalid_input");
  const [before, after] = ids.data;
  const owned = await service.from("documents").select("id,sha256,source_page_count,file_name")
    .eq("user_id", userId).is("deleted_at", null).eq("status", "completed").in("id", ids.data);
  if (owned.error) return failed();
  const original = owned.data?.find(row => row.id === before);
  const updated = owned.data?.find(row => row.id === after);
  if (!original || !updated || ![original, updated].every(row => /\.pdf$/i.test(row.file_name))) return errorResponse(404, "not_found");
  if (original.sha256 && original.sha256 === updated.sha256) {
    return respond({ identical: true, same: original.source_page_count ?? 0, pages: [], topics: [], citations: [], partial: false });
  }
  const load = (id: string) => service.from("document_pages").select("page_number,text_content,clean_text")
    .eq("document_id", id).order("page_number").limit(1000);
  const [oldRows, newRows] = await Promise.all([load(before), load(after)]);
  if (oldRows.error || newRows.error) return failed();
  const delta = pageChanges(oldRows.data ?? [], newRows.data ?? [], original.source_page_count, updated.source_page_count);
  const report: Revision = {
    ...delta, partial: delta.partial || oldRows.data?.length === 1000 || newRows.data?.length === 1000,
    identical: false, topics: [], citations: [],
  };
  const changed = new Set(delta.pages.filter(page => page.state === "changed" || page.state === "removed").map(page => page.number));
  if (!changed.size) return respond(report);

  const [courses, links, quotes, exams] = await Promise.all([
    service.from("exam_preps").select("id").eq("user_id", userId).order("created_at", { ascending: false }).limit(100),
    service.from("document_topic_page_links").select("topic_id,page_number").eq("document_id", before).limit(1000),
    service.from("topic_quotes").select("source_page,notebook_page").eq("user_id", userId).eq("document_id", before).limit(1000),
    service.from("practice_exam_questions").select("source_page,practice_exams!inner(user_id,title)")
      .eq("practice_exams.user_id", userId).eq("source_document_id", before).limit(1000),
  ]);
  report.partial ||= Boolean(courses.error) || courses.data?.length === 100 ||
    [links, quotes, exams].some(result => Boolean(result.error) || result.data?.length === 1000);
  for (const quote of quotes.data ?? []) {
    if (changed.has(quote.source_page)) report.citations.push({ page: quote.source_page, label: `Defter s. ${quote.notebook_page}` });
  }
  for (const exam of exams.data ?? []) {
    const parent = Array.isArray(exam.practice_exams) ? exam.practice_exams[0] : exam.practice_exams;
    if (parent?.user_id === userId && changed.has(exam.source_page))
      report.citations.push({ page: exam.source_page, label: `Deneme · ${parent.title}` });
  }
  const owners = (courses.data ?? []).map(row => row.id);
  if (!owners.length) return respond(report);
  const [topics, attempts, podcasts, videos] = await Promise.all([
    service.from("exam_prep_topics").select("id,exam_prep_id,label,source_refs,document_topic_node_id").in("exam_prep_id", owners).limit(1000),
    service.from("exam_prep_node_attempts").select("exam_prep_id,topic_id,kind:payload->>type")
      .eq("user_id", userId).in("exam_prep_id", owners).limit(1000),
    service.from("exam_prep_podcasts").select("exam_prep_id,topic_label,title").eq("user_id", userId).in("exam_prep_id", owners).limit(1000),
    service.from("prep_videos").select("exam_prep_id,topic_id,title").eq("user_id", userId).in("exam_prep_id", owners).limit(1000),
  ]);
  report.partial ||= [topics, attempts, podcasts, videos].some(result => Boolean(result.error) || result.data?.length === 1000);
  for (const topic of topics.data ?? []) {
    const nodePages = (links.data ?? []).filter(link => link.topic_id === topic.document_topic_node_id).map(link => link.page_number);
    const pages = linkedChanges(before, changed, topic.source_refs, nodePages);
    if (!pages.length) continue;
    const outputs = new Set<string>();
    for (const row of attempts.data ?? []) {
      if (row.exam_prep_id === topic.exam_prep_id && row.topic_id === topic.id && row.kind && typeNames[row.kind]) outputs.add(typeNames[row.kind]);
    }
    for (const row of podcasts.data ?? []) {
      if (row.exam_prep_id === topic.exam_prep_id && row.topic_label === topic.label) outputs.add("Podcast · " + row.title);
    }
    for (const row of videos.data ?? []) {
      if (row.exam_prep_id === topic.exam_prep_id && row.topic_id === topic.id) outputs.add("Video · " + row.title);
    }
    report.topics.push({ title: topic.label, pages, outputs: [...outputs] });
  }
  return respond(report);
}
