import { z } from "zod";
import { errorResponse, withUser, type ApiContext } from "@/lib/api/guards";
import { draftScope } from "@/lib/student/draft-scope";
import { labQuestions, needsReview, parameters, week, type LabKind, type PlanLab } from "@/lib/lab/review";
import { asksProjectile } from "@/lib/lab/projectile";
import { asksPendulum } from "@/lib/lab/pendulum";
import { experimentFor } from "@/lib/lab/lesson-experiment";
import { planetLabFor } from "@/lib/lab/planet-lab";
import { heartLabFor } from "@/lib/lab/heart-atlas";

const uuid = z.string().uuid();
const action = z.discriminatedUnion("type", [
  z.object({ type: z.literal("finish"), attempt: uuid, lessonAttemptId: uuid.optional(), work: z.unknown(),
    time: z.number().int().positive() }).strict(),
  z.object({ type: z.literal("answer"), attempt: uuid, choice: z.number().int().min(0).max(1) }).strict(),
]);
const observed = "lab_observed";
const answered = "lab_answered";
const ok = (data: object) => Response.json(data, { headers: { "Cache-Control": "private, no-store" } });

async function context(request: Request) {
  if (process.env.NEXT_PUBLIC_BILGE_LABS !== "on") return errorResponse(404, "not_found");
  const guard = await withUser(request, { scope: "prep-lab", limit: 60 });
  if (!guard.ok) return guard.response;
  const { service, userId } = guard.ctx;
  // The browser namespace detects a switched session. Only the authenticated owner can read or write.
  if (request.headers.get("x-lab-owner") !== draftScope(userId)) return errorResponse(409, "session_changed");
  const prepId = new URL(request.url).searchParams.get("prepId");
  if (!prepId || !uuid.safeParse(prepId).success) return errorResponse(400, "invalid_input");
  const prep = await service.from("exam_preps").select("id").eq("id", prepId).eq("user_id", userId).maybeSingle();
  if (prep.error) return errorResponse(503, "prep_unavailable");
  if (!prep.data) return errorResponse(404, "not_found");
  const topics = await service.from("exam_prep_topics").select("id, label, document_topic_node_id").eq("exam_prep_id", prepId);
  if (topics.error) return errorResponse(503, "topics_unavailable");
  return { service, userId, prepId, topics: (topics.data ?? []) as Topic[] };
}

type Topic = { id: string; label: string; document_topic_node_id: string | null };
function matches(kind: LabKind, label: string) {
  if (kind === "projectile") return asksProjectile(label);
  if (kind === "pendulum") return asksPendulum(label);
  if (kind === "heart") return heartLabFor(label);
  if (kind === "sky") return planetLabFor(label);
  return experimentFor(label, "", "") === kind;
}

function events(service: ApiContext["service"], userId: string, prepId: string) {
  return service.from("adaptive_learning_events").select("event_type, topic_key, payload")
    .eq("user_id", userId).eq("exam_prep_id", prepId);
}

export async function POST(request: Request) {
  const ctx = await context(request);
  if (ctx instanceof Response) return ctx;
  const { service, userId, prepId, topics } = ctx;
  const parsed = action.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return errorResponse(400, "invalid_input");
  const input = parsed.data;
  const attempt = input.attempt;
  const key = "lab:" + prepId + ":" + attempt;
  let topic: Topic | undefined;
  let payload;
  if (input.type === "finish") {
    const work = parameters(input.work);
    if (!work || input.time > Date.now() + 60_000 || Date.now() - input.time >= week) return errorResponse(400, "invalid_input");
    // LessonV3 knows the exact step. For a prep-only call never guess from a mutable active topic.
    let candidates = topics.filter(row => matches(work.kind, row.label));
    if (input.lessonAttemptId) {
      const lesson = await service.from("exam_prep_node_attempts").select("topic_id")
        .eq("user_id", userId).eq("exam_prep_id", prepId).eq("id", input.lessonAttemptId)
        .eq("payload->>type", "lesson").in("status", ["active", "completed"]).maybeSingle();
      if (lesson.error) return errorResponse(503, "lesson_unavailable");
      if (!lesson.data) return errorResponse(404, "not_found");
      const ref = lesson.data.topic_id;
      candidates = ref ? topics.filter(row => row.id === ref || row.document_topic_node_id === ref) : [];
    }
    if (candidates.length !== 1) return errorResponse(422, "topic_unresolved");
    topic = candidates[0];
    payload = { attempt, work, time: input.time, lessonAttemptId: input.lessonAttemptId ?? null };
  } else {
    const original = await events(service, userId, prepId).eq("idempotency_key", key).eq("event_type", observed).maybeSingle();
    if (original.error) return errorResponse(503, "lab_unavailable");
    const work = parameters(original.data?.payload?.work);
    topic = topics.find(row => row.id === original.data?.topic_key);
    if (!work || !topic || Date.now() - original.data?.payload?.time >= week) return errorResponse(404, "not_found");
    if (!needsReview(work, false) || input.choice !== labQuestions[work.kind].answer) return errorResponse(422, "not_solved");
    payload = { attempt };
  }
  // Append practice only. Never complete a path node, submit a grade or trigger billing.
  const idempotency_key = input.type === "finish" ? key : key + ":answer";
  const event_type = input.type === "finish" ? observed : answered;
  const { error } = await service.from("adaptive_learning_events").insert({
    user_id: userId, exam_prep_id: prepId, topic_key: topic.id, event_type, payload, idempotency_key,
  });
  if (error?.code === "23505") {
    const prior = await events(service, userId, prepId).eq("idempotency_key", idempotency_key).maybeSingle();
    if (prior.error) return errorResponse(503, "lab_unavailable");
    const old = prior.data;
    if (old?.event_type !== event_type || old.topic_key !== topic.id ||
        ("work" in payload && (old.payload.lessonAttemptId !== payload.lessonAttemptId || old.payload.time !== payload.time ||
         JSON.stringify(parameters(old.payload.work)) !== JSON.stringify(payload.work)))) return errorResponse(409, "lab_changed");
  } else if (error) return errorResponse(503, "lab_unavailable");
  return ok({ saved: true });
}

export async function GET(request: Request) {
  const ctx = await context(request);
  if (ctx instanceof Response) return ctx;
  const { service, userId, prepId, topics } = ctx;
  const since = Date.now() - week;
  const { data, error } = await events(service, userId, prepId).in("event_type", [observed, answered])
    .gte("created_at", new Date(since).toISOString()).order("created_at", { ascending: false });
  if (error) return errorResponse(503, "lab_unavailable");
  const solved = new Set((data ?? []).filter(row => row.event_type === answered).map(row => row.payload.attempt));
  const latest = new Map<string, PlanLab>();
  for (const row of data ?? []) {
    if (row.event_type !== observed) continue;
    const topic = topics.find(t => t.id === row.topic_key);
    const work = parameters(row.payload.work);
    const { attempt, time } = row.payload;
    if (!work || !topic || !Number.isSafeInteger(time) || time <= since) continue;
    const key = topic.id + ":" + work.kind;
    if ((latest.get(key)?.time ?? 0) >= time) continue;
    latest.set(key, { work, time, attempt, topicId: topic.id, label: topic.label, lessonAttemptId: row.payload.lessonAttemptId ?? undefined,
      review: needsReview(work, false) && !solved.has(attempt) });
  }
  return ok({ rows: [...latest.values()].sort((a,b) => b.time - a.time) });
}
