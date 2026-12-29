import { NextResponse } from "next/server";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { withUser, errorResponse } from "@/lib/api/guards";
import { examPrepHomeHref, examPrepNodeHref, examPrepPodcastHref } from "@/lib/learning/exam-prep-hrefs";
import { parsePodcastLength } from "@/lib/learning/podcast-formats";
import { NOT_STUDIO_EXAM_FILTER } from "@/lib/learning/studio-exam";
import { groupLibrary, prepSources, quoteText, type LibraryEntry, type QuoteTarget } from "@/lib/learning/library";

const uuid = z.string().uuid();
const page = z.number().int().min(1).max(100_000);
const notePage = z.number().int().min(1).max(999);
const save = z.object({
  course: uuid, topic: uuid, doc: uuid, page, target: notePage,
  start: z.number().int().nonnegative(), end: z.number().int().positive(),
  text: z.string().min(1).max(2000),
}).strict();
const move = z.object({ id: uuid, target: notePage }).strict();
const reply = (body: unknown) => NextResponse.json(body, { headers: { "Cache-Control": "private, no-store" } });
const unavailable = () => errorResponse(503, "library_unavailable");

type Prep = { id: string; title: string | null; exam_type: string; document_id: string | null; source_document_ids: string[] | null };
const name = (prep: Prep) => prep.title || prep.exam_type || "Ders";
const prepFields = "id,title,exam_type,document_id,source_document_ids";
async function readPage(service: SupabaseClient, userId: string, doc: string, n: number) {
  const document = await service.from("documents").select("id").eq("user_id", userId).eq("id", doc)
    .is("deleted_at", null).eq("status", "completed").maybeSingle();
  if (!document.data || document.error) return null;
  const source = await service.from("document_pages").select("clean_text,text_content")
    .eq("document_id", doc).eq("page_number", n).maybeSingle();
  if (!source.data || source.error) return null;
  return String(source.data.clean_text || source.data.text_content || "").replace(/\r\n?/g, "\n").trim().slice(0, 60_000);
}

const types: Record<string, string> = {
  flashcards: "Kartlar", quiz: "Test", lesson: "Ders", podcast: "Podcast", true_false: "Doğru / yanlış",
  written_exam: "Deneme", video: "Video",
};

export async function GET(request: Request) {
  const guard = await withUser(request, { scope: "library-search", limit: 60 });
  if (!guard.ok) return guard.response;
  const { userId, service } = guard.ctx;
  const params = new URL(request.url).searchParams;
  const query = params.get("q")?.trim() ?? "";
  const doc = params.get("doc");
  const readyOnly = params.get("ready") === "1";
  const all = !query && !readyOnly && params.get("saved") === "1";
  const n = Number(params.get("page"));
  if (query.length > 100 || (doc !== null && (!uuid.safeParse(doc).success || !page.safeParse(n).success))) {
    return errorResponse(400, "invalid_input");
  }

  const prepResult = await service.from("exam_preps").select(prepFields).eq("user_id", userId)
    .or(NOT_STUDIO_EXAM_FILTER).order("created_at", { ascending: false }).limit(100);
  if (prepResult.error) return unavailable();
  const preps = ((prepResult.data ?? []) as Prep[]).filter(prep => !doc || prepSources(prep).includes(doc));
  if (!preps.length) return reply(doc ? { targets: [] } : { groups: [] });
  const ids = preps.map(item => item.id);
  const topics = await service.from("exam_prep_topics").select("id,exam_prep_id,label,lesson_id")
    .in("exam_prep_id", ids).order("sort_order").limit(1000);
  if (topics.error) return unavailable();
  if (doc) {
    const text = await readPage(service, userId, doc, n);
    if (text === null) return errorResponse(404, "not_found");
    const targets: QuoteTarget[] = preps.flatMap(prep => (topics.data ?? [])
      .filter(item => item.exam_prep_id === prep.id)
      .map(item => ({ course: prep.id, name: name(prep), topic: item.id, label: item.label })));
    return reply({ text, targets });
  }

  const sourceIds = [...new Set(preps.flatMap(prepSources))];
  const [activity, docs, nodes, podcasts, exams, videos, quotes, repeats] = await Promise.all([
    service.from("exam_prep_node_attempts").select("id,exam_prep_id,node_id,created_at,topic_id,material:payload->>type,duration:payload->>length,building:payload->>building")
      .eq("user_id", userId).in("exam_prep_id", ids).order("created_at", { ascending: false }).limit(500),
    sourceIds.length ? service.from("documents").select("id,file_name").eq("user_id", userId).is("deleted_at", null)
      .in("id", sourceIds).limit(500) : Promise.resolve({ data: [], error: null }),
    service.from("exam_prep_nodes").select("id,exam_prep_id,title,kind,status")
      .in("exam_prep_id", ids).in("status", ["ready", "done"]).order("created_at", { ascending: false }).limit(1000),
    service.from("exam_prep_podcasts").select("id,exam_prep_id,topic_label,length,title")
      .eq("user_id", userId).in("exam_prep_id", ids).order("created_at", { ascending: false }).limit(500),
    service.from("practice_exams").select("id,exam_prep_id,title,practice_exam_questions!inner(id)")
      .eq("user_id", userId).in("exam_prep_id", ids).limit(1, { referencedTable: "practice_exam_questions" }).limit(500),
    service.from("prep_videos").select("id,exam_prep_id,topic_label,title")
      .eq("user_id", userId).in("exam_prep_id", ids).order("created_at", { ascending: false }).limit(500),
    service.from("topic_quotes").select("id,exam_prep_id,topic_id,document_id,source_page,notebook_page,start_char,end_char,quote")
      .eq("user_id", userId).in("exam_prep_id", ids).order("created_at", { ascending: false }).limit(500),
    service.from("adaptive_learning_events").select("exam_prep_id,created_at,payload")
      .eq("user_id", userId).eq("event_type", "offline_repeat").in("exam_prep_id", ids)
      .order("created_at", { ascending: false }).limit(500),
  ]);
  if (quotes.error && !query && !readyOnly && !all) return unavailable();
  const courses = preps.map(prep => ({
    id: prep.id, name: name(prep),
    last: [
      activity.data?.find(row => row.exam_prep_id === prep.id)?.created_at,
      repeats.data?.find(row => row.exam_prep_id === prep.id)?.created_at,
    ].filter(Boolean).sort().pop() ?? null,
  }));
  const items: LibraryEntry[] = [];
  for (const prep of preps) {
    const courseId = prep.id;
    const base = examPrepHomeHref(courseId);
    const repeated = new Set((repeats.data ?? []).filter(item => item.exam_prep_id === courseId)
      .map(item => item.payload?.source).filter(Boolean));
    const sources = prepSources(prep);
    const materials = (docs.data ?? []).filter(item => sources.includes(item.id));
    const source = materials.length === 1 ? materials[0].file_name || name(prep) : name(prep);
    const courseTopics = (topics.data ?? []).filter(row => row.exam_prep_id === courseId);
    for (const row of quotes.data ?? []) {
      if (row.exam_prep_id !== courseId) continue;
      const file = materials.find(item => item.id === row.document_id)?.file_name;
      if (!file) continue;
      const topic = courseTopics.find(item => item.id === row.topic_id);
      items.push({ courseId, key: row.id, title: row.quote, type: topic?.label ?? "Alıntı",
        source: `${file} · s. ${row.source_page}`, quote: { id: row.id, doc: row.document_id, file,
          page: row.source_page, target: row.notebook_page, start: row.start_char, end: row.end_char } });
    }
    for (const row of courseTopics) {
      items.push({ courseId, key: row.id, title: row.label, type: row.lesson_id ? "Ders" : "Konu", ready: Boolean(row.lesson_id),
        source, href: row.lesson_id ? `${base}/ders/${row.lesson_id}` : base });
    }
    for (const row of nodes.data ?? []) {
      if (row.exam_prep_id !== courseId) continue;
      const attempt = activity.data?.find(item => item.node_id === row.id && item.exam_prep_id === courseId);
      const saved = attempt && attempt.building !== "true" && ["cards", "quiz", "true_false", "podcast", "lesson"].includes(attempt.material ?? "");
      if (row.status !== "done" && !saved) continue;
      const topic = courseTopics.find(item => item.id === attempt?.topic_id);
      if (row.kind === "podcast" && topic && podcasts.data?.some(item =>
        item.exam_prep_id === courseId && item.topic_label === topic.label && item.length === parsePodcastLength(attempt?.duration)
      )) continue;
      items.push({ courseId, key: row.id, title: row.title, type: types[row.kind] ?? "Çalışma", source: topic?.label || source, ready: true,
        ...(row.kind==="podcast" ? {resumeKey:`${courseId}:${topic?.id ?? row.id}:${parsePodcastLength(attempt?.duration)}`} : {}),
        repeated: repeated.has(attempt?.id), href: examPrepNodeHref(courseId, row.id) });
    }
    for (const row of podcasts.data ?? []) {
      if (row.exam_prep_id !== courseId) continue;
      const topic = courseTopics.find(item => item.label === row.topic_label);
      if (!topic) continue;
      items.push({ courseId, key: row.id, title: row.title, type: "Podcast", source: row.topic_label, ready: true,
        resumeKey:`${courseId}:${topic.id}:${parsePodcastLength(row.length)}`,
        repeated: repeated.has(row.id), href: examPrepPodcastHref(courseId, topic.id, parsePodcastLength(row.length)) + "&kayitli=1" });
    }
    for (const row of videos.data ?? []) {
      if (row.exam_prep_id !== courseId) continue;
      items.push({ courseId, key: row.id, title: row.title, type: "Video", source: row.topic_label || source,
        href: `${base}/video?v=${row.id}`, ready: true });
    }
    for (const row of exams.data ?? []) {
      if (row.exam_prep_id !== courseId) continue;
      items.push({ courseId, key: row.id, title: row.title, type: "Deneme", source, ready: true, href: `${base}/deneme/${row.id}` });
    }
  }
  const groups = groupLibrary(courses, items, query, readyOnly, all);
  return reply({
    groups,
    partial: [activity, docs, nodes, podcasts, exams, videos, quotes, repeats].some(result => Boolean(result.error) || result.data?.length === 500) ||
      preps.length >= 100 || topics.data?.length === 1000 || nodes.data?.length === 1000 || quotes.data?.length === 500,
  });
}

export async function POST(request: Request) {
  const guard = await withUser(request, { scope: "library-quote", limit: 24 });
  if (!guard.ok) return guard.response;
  const { service, userId } = guard.ctx;
  const parsed = save.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return errorResponse(400, "invalid_input");
  const data = parsed.data;
  const { data: prep } = await service.from("exam_preps").select(prepFields)
    .eq("user_id", userId).eq("id", data.course).maybeSingle();
  if (!prep || !prepSources(prep).includes(data.doc)) return errorResponse(404, "not_found");
  const { data: topic } = await service.from("exam_prep_topics").select("id")
    .eq("exam_prep_id", prep.id).eq("id", data.topic).maybeSingle();
  if (!topic) return errorResponse(404, "not_found");
  const text = await readPage(service, userId, data.doc, data.page);
  const quote = text ? quoteText(text, data.start, data.end) : null;
  if (!quote || quote !== data.text) return errorResponse(409, "source_changed");
  const result = await service.from("topic_quotes").insert({
    user_id: userId, exam_prep_id: prep.id, topic_id: topic.id, document_id: data.doc,
    source_page: data.page, start_char: data.start, end_char: data.end, quote, notebook_page: data.target,
  });
  if (result.error?.code === "23505") return reply({ saved: true, duplicate: true });
  return result.error ? unavailable() : reply({ saved: true });
}

export async function PATCH(request: Request) {
  const guard = await withUser(request, { scope: "library-move", limit: 24 });
  if (!guard.ok) return guard.response;
  const { service, userId } = guard.ctx;
  const parsed = move.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return errorResponse(400, "invalid_input");
  const result = await service.from("topic_quotes").update({ notebook_page: parsed.data.target })
    .eq("id", parsed.data.id).eq("user_id", userId).select("id").maybeSingle();
  if (result.error) return unavailable();
  return result.data ? reply({ moved: true }) : errorResponse(404, "not_found");
}
