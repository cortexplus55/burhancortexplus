import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { withUser, errorResponse } from "@/lib/api/guards";
import { istanbulDay } from "@/lib/istanbul-day";
import { cachedAudioOnly } from "@/lib/learning/audio-cache";
import { readLessonV2 } from "@/lib/learning/lesson-v3";
import { nodeOnTopic, topicLabelKey } from "@/lib/learning/topic-identity";
import { lessonSectionDetails } from "@/lib/learning/lesson-section-text";
import { flattenLines, normalizeChapters } from "@/lib/learning/podcast-script";
import { podcastLineSpeech } from "@/lib/learning/podcast-speech";
import { MAX_PODCAST_AUDIO_LINES } from "@/lib/learning/podcast-audio-contract";
import { tokenCryptoReady, encryptToken, decryptToken } from "@/lib/security/token-crypto";

const purpose = "offline-study:v1";
const kinds = z.enum(["cards", "lesson", "summary", "podcast"]);
const claim = z.object({
  user: z.string().uuid(), prep: z.string().uuid(), source: z.string().uuid(),
  kind: kinds, origin: z.literal("attempt").optional(), day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});
const submission = z.object({ ticket: z.string().max(768).regex(/^v1\.[\w-]+$/) }).strict();
const deck = z.array(z.object({ front: z.string().trim().min(1), back: z.string().trim().min(1) })).min(1).max(100);
const unavailable = () => errorResponse(503, "offline_unavailable");
const response = (value: unknown) => NextResponse.json(value, { headers: { "Cache-Control": "private, no-store" } });

// Kaynak, hesap ve başlık cihazdaki eşitleme kuyruğuna açık olarak yazılmaz.
export async function GET(request: Request) {
  const guard = await withUser(request, { scope: "offline-study", limit: 8 });
  if (!guard.ok) return guard.response;
  if (!tokenCryptoReady()) return unavailable();
  const { service, userId: user } = guard.ctx;
  const day = istanbulDay();
  const preps = await service.from("exam_preps").select("id,title").eq("user_id", user)
    .order("created_at", { ascending: false }).limit(50);
  if (preps.error) return unavailable();
  const courses = (preps.data ?? []).map(row => row.id);
  if (!courses.length) return response({ entries: [], today: false });
  const nodes = await service.from("exam_prep_nodes").select("id,exam_prep_id,title,session_meta")
    .in("exam_prep_id", courses).in("status", ["ready", "done"])
    .eq("session_meta->>calendarDate", day).order("sort_order").limit(32);
  if (nodes.error) return unavailable();
  const scheduled = (nodes.data ?? []).filter(row=>row.session_meta?.outsideWindow !== true);
  const today = Boolean(scheduled.length);
  const nodeIds = scheduled.map(row => row.id);
  const targets = today ? [...new Set(scheduled.map(row => row.exam_prep_id))] : courses;
  const fields = "id,node_id,exam_prep_id,topic_id,payload";
  let attempts = service.from("exam_prep_node_attempts").select(fields)
    .eq("user_id", user).in("exam_prep_id", targets).in("payload->>type", ["lesson", "cards", "podcast"]);
  if (today) attempts = attempts.in("node_id", nodeIds);
  const [saved, topics] = await Promise.all([
    attempts.order("created_at", { ascending: false }).limit(32),
    today ? service.from("exam_prep_topics").select("id,exam_prep_id,label,document_topic_node_id")
      .in("exam_prep_id",targets).limit(1000) : Promise.resolve({data:[],error:null}),
  ]);
  if (saved.error || topics.error) return unavailable();
  const rows = (saved.data ?? []).filter(row=>!today || scheduled.some(node=>
    node.id===row.node_id && node.exam_prep_id===row.exam_prep_id));
  // A document's schedule uses the document topic id. A card attempt uses
  // the preparation topic id. Resolve both inside the same owned course.
  const focus = (topics.data ?? []).filter(topic=>scheduled.some(node=>
    node.exam_prep_id===topic.exam_prep_id && nodeOnTopic(node.session_meta,{
      id:topic.id, documentTopicNodeId:topic.document_topic_node_id, label:topic.label,
    })) || rows.some(row=>row.exam_prep_id===topic.exam_prep_id && row.topic_id===topic.id && !row.payload?.building));
  // Use the schedule label only on legacy rows without an id. Never let
  // stale text override a conflicting document topic id.
  const legacy = scheduled.filter(node=>!node.session_meta?.topicId && typeof node.session_meta?.topicTitle==="string");
  const [related,podcasts] = await Promise.all([
    focus.length ? service.from("exam_prep_node_attempts").select(fields).eq("user_id", user).in("exam_prep_id",targets)
      .in("topic_id",focus.slice(0,64).map(topic=>topic.id)).eq("payload->>type","cards")
      .order("created_at",{ascending:false}).limit(32) : Promise.resolve({data:[],error:null}),
    today && !focus.length && !legacy.length ? Promise.resolve({data:[],error:null}) :
      service.from("exam_prep_podcasts").select("id,exam_prep_id,topic_label")
        .eq("user_id",user).in("exam_prep_id",targets).order("created_at",{ascending:false}).limit(today ? 500 : 4),
  ]);
  if (related.error || podcasts.error) return unavailable();
  const matching = (podcasts.data ?? []).filter(episode=>!today || (
    !!topicLabelKey(episode.topic_label) && (
      focus.some(topic=>topic.exam_prep_id===episode.exam_prep_id && topicLabelKey(topic.label)===topicLabelKey(episode.topic_label)) ||
      legacy.some(node=>node.exam_prep_id===episode.exam_prep_id &&
        topicLabelKey(node.session_meta?.topicTitle)===topicLabelKey(episode.topic_label))
    )
  ));
  const selected = matching.length ? await service.from("exam_prep_podcasts").select("id,exam_prep_id,title,chapters")
    .eq("user_id",user).in("exam_prep_id",targets).in("id",matching.slice(0,4).map(row=>row.id))
    .order("created_at",{ascending:false}) : {data:[],error:null};
  if (selected.error) return unavailable();
  const entries: Record<string, unknown>[] = [];
  const seen = new Set<string>();
  const cardTopics = new Set<string>();
  const embedded: { prep:string; source:string; title:string; topic:string; cards:z.infer<typeof deck> }[] = [];
  const ticket = (prep: string, source: string, kind: z.infer<typeof kinds>, origin?:"attempt") =>
    encryptToken(JSON.stringify({ user, prep, source, kind, day, origin }), purpose);
  for (const row of rows) {
    const payload = row.payload;
    const prep = row.exam_prep_id;
    if (!payload || payload.type==="podcast" || payload.building || seen.has(row.node_id) || entries.length >= 12) continue;
    if (!today && seen.has(payload.type)) continue;
    if (payload.type === "lesson") {
      const lesson = readLessonV2(payload.lesson);
      if (!lesson) continue;
      const lines = lesson.sections.flatMap(section => [section.heading, section.body, ...lessonSectionDetails(section)])
        .map(line => line.trim()).filter(Boolean);
      if (!lines.length) continue;
      entries.push({ kind: "lesson", title: lesson.title, lines, ticket: ticket(prep, row.id, "lesson") });
      const pairs = deck.safeParse(lesson.sections.flatMap(section=>
        (section.cards ?? []).map(card=>({front:card.title, back:card.body}))));
      if (pairs.success) embedded.push({prep,source:row.id,title:lesson.title,topic:row.topic_id,cards:pairs.data});
      if (lesson.summary?.length) entries.push({
        kind: "summary", title: lesson.title, lines: lesson.summary, ticket: ticket(prep, row.id, "summary"),
      });
    } else if (payload.type === "cards") {
      const cards = deck.safeParse(payload.cards);
      if (!cards.success) continue;
      cardTopics.add(prep + ":" + row.topic_id);
      const title = scheduled.find(item => item.id === row.node_id)?.title || preps.data?.find(item => item.id === prep)?.title;
      entries.push({ kind: "cards", title: title || "Tekrar kartları", cards: cards.data, ticket: ticket(prep, row.id, "cards") });
    }
    seen.add(row.node_id);
    seen.add(payload.type);
  }
  // Prefer an existing deck for the exact same topic. If none exists,
  // the lesson's visible concept cards can be reviewed as-is. Never read
  // checks, exam answers or any unclaimed prefetched generation.
  for (const row of related.data ?? []) {
    const key = row.exam_prep_id + ":" + row.topic_id;
    if (cardTopics.has(key) || entries.length>=12 || row.payload?.building || row.payload?.type!=="cards") continue;
    const topic = focus.find(topic=>topic.id===row.topic_id && topic.exam_prep_id===row.exam_prep_id);
    const cards = deck.safeParse(row.payload.cards);
    if (!topic || !cards.success) continue;
    entries.push({kind:"cards",title:topic.label,cards:cards.data,ticket:ticket(row.exam_prep_id,row.id,"cards")});
    cardTopics.add(key);
  }
  for (const item of embedded) {
    const key = item.prep + ":" + item.topic;
    if (entries.length>=12 || cardTopics.has(key) || (!today && seen.has("cards"))) continue;
    entries.push({kind:"cards",title:item.title,cards:item.cards,ticket:ticket(item.prep,item.source,"cards")});
    cardTopics.add(key);
  }
  const episodes = [
    ...rows.filter(row=>row.payload?.type==="podcast" && !row.payload.building).map(row=>({
      id:row.id,exam_prep_id:row.exam_prep_id,title:row.payload.title,chapters:row.payload.chapters,origin:"attempt" as const,
    })),
    ...(selected.data ?? []).map(row=>({...row,origin:undefined})),
  ];
  // The reader holds one encrypted soundtrack. If the latest version is
  // incomplete, try another eligible cached episode, never generate audio.
  for (const podcast of episodes.slice(0,4)) {
    if (typeof podcast.title!=="string" || !podcast.title.trim()) continue;
    const lines = flattenLines(normalizeChapters(Array.isArray(podcast.chapters) ? podcast.chapters : []));
    if (!lines.length || lines.length>MAX_PODCAST_AUDIO_LINES) continue;
    const speech = lines.map(line => ({ text: podcastLineSpeech(line), speaker: line.speaker }));
    const audio = await cachedAudioOnly(service, speech).catch(() => null);
    if (!audio?.ok || audio.tracks.length !== lines.length) continue;
    entries.push({
      kind: "podcast", title: podcast.title, lines: lines.map(line => line.text),
      tracks: audio.tracks.map(track => track.url),
      ticket: ticket(podcast.exam_prep_id, podcast.id, "podcast", podcast.origin),
    });
    break;
  }
  const owner = createHash("sha256").update("cp.offline.owner:" + user).digest("hex");
  return response({ owner, today, entries, missingAudio: Boolean(episodes.length && !entries.some(entry => entry.kind === "podcast")) });
}

// İlerleme ücretsiz bir tekrar olayıdır. Sınav yanıtı, puan veya öğrenme kanıtı üretmez.
// Aynı öğrenci, kaynak, tür ve paket günü için cihazlar arası ortak benzersiz anahtar.
export async function POST(request: Request) {
  const guard = await withUser(request, { scope: "offline-progress", limit: 48 });
  if (!guard.ok) return guard.response;
  const { service, userId } = guard.ctx;
  if (!tokenCryptoReady()) return unavailable();
  const parsed = submission.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return errorResponse(400, "invalid_input");
  const raw = decryptToken(parsed.data.ticket, purpose);
  const body = claim.safeParse(raw && JSON.parse(raw));
  if (!body.success || body.data.user !== userId) return errorResponse(404, "not_found");
  const { source, kind, day, prep } = body.data;
  const [course, item] = await Promise.all([
    service.from("exam_preps").select("id").eq("id", prep).eq("user_id", userId).maybeSingle(),
    service.from(kind === "podcast" && body.data.origin !== "attempt" ? "exam_prep_podcasts" : "exam_prep_node_attempts")
      .select("id").eq("id", source).eq("user_id", userId).eq("exam_prep_id", prep).maybeSingle(),
  ]);
  if (course.error || item.error) return unavailable();
  if (!course.data || !item.data) return errorResponse(404, "not_found");
  const result = await service.from("adaptive_learning_events").insert({
    user_id: userId, exam_prep_id: prep, event_type: "offline_repeat",
    payload: { source, kind, day }, idempotency_key: `offline:${day}:${kind}:${source}`,
  });
  if (result.error && result.error.code !== "23505") return unavailable();
  return response({ synced: true, duplicate: result.error?.code === "23505" });
}
