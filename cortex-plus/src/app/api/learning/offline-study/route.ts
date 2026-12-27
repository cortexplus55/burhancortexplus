import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { withUser, errorResponse } from "@/lib/api/guards";
import { istanbulDay } from "@/lib/istanbul-day";
import { cachedAudioOnly } from "@/lib/learning/audio-cache";
import { readLessonV2 } from "@/lib/learning/lesson-v3";
import { lessonSectionDetails } from "@/lib/learning/lesson-section-text";
import { flattenLines, normalizeChapters } from "@/lib/learning/podcast-script";
import { podcastLineSpeech } from "@/lib/learning/podcast-speech";
import { MAX_PODCAST_AUDIO_LINES } from "@/lib/learning/podcast-audio-contract";
import { tokenCryptoReady, encryptToken, decryptToken } from "@/lib/security/token-crypto";

const purpose = "offline-study:v1";
const kinds = z.enum(["cards", "lesson", "summary", "podcast"]);
const claim = z.object({
  user: z.string().uuid(), prep: z.string().uuid(), source: z.string().uuid(),
  kind: kinds, day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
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
  const nodes = await service.from("exam_prep_nodes").select("id,exam_prep_id,title")
    .in("exam_prep_id", courses).in("status", ["ready", "done"])
    .eq("session_meta->>calendarDate", day).order("sort_order").limit(32);
  if (nodes.error) return unavailable();
  const today = Boolean(nodes.data?.length);
  const nodeIds = (nodes.data ?? []).map(row => row.id);
  const targets = today ? [...new Set((nodes.data ?? []).map(row => row.exam_prep_id))] : courses;
  let attempts = service.from("exam_prep_node_attempts").select("id,node_id,exam_prep_id,payload")
    .eq("user_id", user).in("exam_prep_id", targets).in("payload->>type", ["lesson", "cards"]);
  if (today) attempts = attempts.in("node_id", nodeIds);
  const [saved, podcasts] = await Promise.all([
    attempts.order("created_at", { ascending: false }).limit(16),
    service.from("exam_prep_podcasts").select("id,exam_prep_id,title,chapters")
      .eq("user_id", user).in("exam_prep_id", targets).order("created_at", { ascending: false }).limit(1),
  ]);
  if (saved.error || podcasts.error) return unavailable();
  const entries: Record<string, unknown>[] = [];
  const seen = new Set<string>();
  const ticket = (prep: string, source: string, kind: z.infer<typeof kinds>) =>
    encryptToken(JSON.stringify({ user, prep, source, kind, day }), purpose);
  for (const row of saved.data ?? []) {
    const payload = row.payload;
    const prep = row.exam_prep_id;
    if (!payload || payload.building || seen.has(row.node_id) || entries.length >= 12) continue;
    if (!today && seen.has(payload.type)) continue;
    if (payload.type === "lesson") {
      const lesson = readLessonV2(payload.lesson);
      if (!lesson) continue;
      const lines = lesson.sections.flatMap(section => [section.heading, section.body, ...lessonSectionDetails(section)])
        .map(line => line.trim()).filter(Boolean);
      if (!lines.length) continue;
      entries.push({ kind: "lesson", title: lesson.title, lines, ticket: ticket(prep, row.id, "lesson") });
      if (lesson.summary?.length) entries.push({
        kind: "summary", title: lesson.title, lines: lesson.summary, ticket: ticket(prep, row.id, "summary"),
      });
    } else if (payload.type === "cards") {
      const cards = deck.safeParse(payload.cards);
      if (!cards.success) continue;
      const title = nodes.data?.find(item => item.id === row.node_id)?.title || preps.data?.find(item => item.id === prep)?.title;
      entries.push({ kind: "cards", title: title || "Tekrar kartları", cards: cards.data, ticket: ticket(prep, row.id, "cards") });
    }
    seen.add(row.node_id);
    seen.add(payload.type);
  }
  const podcast = podcasts.data?.[0];
  if (podcast) {
    const lines = flattenLines(normalizeChapters(Array.isArray(podcast.chapters) ? podcast.chapters : []));
    if (lines.length && lines.length <= MAX_PODCAST_AUDIO_LINES) {
      const speech = lines.map(line => ({ text: podcastLineSpeech(line), speaker: line.speaker }));
      const audio = await cachedAudioOnly(service, speech).catch(() => null);
      if (audio?.ok && audio.tracks.length === lines.length) entries.push({
        kind: "podcast", title: podcast.title, lines: lines.map(line => line.text),
        tracks: audio.tracks.map(track => track.url),
        ticket: ticket(podcast.exam_prep_id, podcast.id, "podcast"),
      });
    }
  }
  const owner = createHash("sha256").update("cp.offline.owner:" + user).digest("hex");
  return response({ owner, today, entries, missingAudio: Boolean(podcast && !entries.some(entry => entry.kind === "podcast")) });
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
    service.from(kind === "podcast" ? "exam_prep_podcasts" : "exam_prep_node_attempts")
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
