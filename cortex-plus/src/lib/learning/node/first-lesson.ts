/**
 * İlk dersin önden yazımı, düğüm tarafı (10 Aralık 2026, T-2). Kural ve tablo işlemleri `first-lesson-prefetch.ts`'te.
 *
 * - `runFirstLessonPrefetch`: imzalı iç istekte (öğrencinin çerezi yok) işaretli ders düğümünü kredisiz yazar; kayıt
 *   açmaz, kredi ayırmaz, `exam_prep_prefetch`'te sahiplenir. Yazım `runStartGeneration`'ın önden yazım kolundan.
 * - `serveFirstLessonPrefetch`: öğrencinin açılışı. Hazır ders → 5 Kredi düşer, kayıt açılır; yazım sürüyorsa kayıt
 *   yayımlanmış kısımla açılır, kalanı yazıldıkça gelir (devralma), kredi yazım bitince kesinleşir ya da iade olur.
 *   Yalnız işaretli düğümde çağrılır: öbür açılışların sorgu sırası değişmez.
 */
import "server-only";
import { NextResponse, after } from "next/server";
import { recordLessonTiming, recordOpenTiming } from "@/lib/admin/beta-metrics";
import { creditRefusalResponse, errorResponse } from "@/lib/api/guards";
import { commitCredits, refundCredits, reserveCredits } from "@/lib/credits/service";
import { getUserEntitlements } from "@/lib/billing/entitlements";
import { prepLanguage } from "@/lib/learning/teacher-brain";
import { attemptStartResponse, upsertGenerationJob } from "@/lib/learning/attempt-lifecycle-persist";
import {
  FIRST_LESSON_ADOPT_WAIT_MS,
  claimFirstLessonSlot,
  firstLessonCreditKey,
  isFirstLessonPrefetchNode,
  peekFirstLessonPrefetch,
  takeFirstLessonReady,
} from "@/lib/learning/first-lesson-prefetch";
import { actionForKind, countTotal, onNodeFailure, readWalletBalance } from "@/lib/learning/node/shared";
import { saveTopicLesson } from "@/lib/learning/node/lesson-store";
import { publicPayloadForUser } from "@/lib/learning/node/payload";
import { resolveStartSource } from "@/lib/learning/node/source";
import { runStartGeneration } from "@/lib/learning/node/generation";
import type { NodeContext } from "./context";
import type { StartLocals } from "./start-types";
import { firstTopicFree } from "@/lib/credits/free-plan";
import { difficultyFromFamiliarity } from "@/lib/learning/lesson-open";
import { NEXT_STEP_KINDS, NEXT_STEP_READY_WAIT_MS, isNextStepPrefetchNode } from "@/lib/learning/next-step-prefetch-core";

/**
 * Önden yazılan düğüm mü: ilk dersin önden yazımı (T-2) ya da Aşama 5'in bir sonraki adımı (bayrak prep_engine_prefetch;
 * ders, konu testi, doğru/yanlış, kartlar). Ders her iki yolda da yeni ders motoru (`teachingV2`) ister.
 */
export function prefetchableNode(kind: string, sessionMeta: unknown, teachingV2: boolean): boolean {
  if (kind === "lesson" && !teachingV2) return false;
  if (kind === "lesson" && isFirstLessonPrefetchNode(sessionMeta)) return true;
  return NEXT_STEP_KINDS.has(kind) && isNextStepPrefetchNode(sessionMeta);
}

const ATTEMPT_COLUMNS =
  "id, status, payload, answers, answer_meta, score, total, generation_id, client_request_id, complete_request_id, content_version, updated_at, difficulty, voice_mode, started_at, expires_at";

function skipped(reason: string): NextResponse {
  console.info("first_lesson_prefetch_not_run", { reason });
  return NextResponse.json({ ok: true, prefetched: false, reason });
}

/** İç istek: işaretli ilk dersi kredisiz yazar. Öğrenci düğümü açtıysa ya da yazım sürüyorsa hiçbir şey yapmaz. */
export async function runFirstLessonPrefetch(context: NodeContext): Promise<NextResponse> {
  const { userId, service, prepId, nodeId, node, kind, teachingV2, familiarity, sessionMeta, topic, topicDocumentId, topicNodeId, topicSourceRefs, topicLabel, topicWiden, title } = context;
  if (!prefetchableNode(kind, node.session_meta, teachingV2)) return skipped("not_first_lesson");
  const { data: attempts } = await service.from("exam_prep_node_attempts").select("id").eq("node_id", nodeId).limit(1);
  if (attempts?.length) return skipped("lesson_opened");
  const sourced = await resolveStartSource(context, {
    sessionMeta,
    topic,
    topicDocumentId,
    topicNodeId,
    topicSourceRefs,
    topicLabel,
    topicWiden,
    voiceSession: false,
  });
  if (sourced instanceof Response) return skipped("source_unavailable");
  const claimed = await claimFirstLessonSlot(service, { nodeId, prepId, userId, topicId: topic?.id ?? null, familiarity });
  if (!claimed) return skipped("busy");
  const premium = (await getUserEntitlements(service, userId)).isPremium;
  return runStartGeneration(
    context,
    {
      sessionMeta,
      topic,
      topicLabel,
      topicWiden,
      title,
      voiceSession: false,
      premium,
      practiceTopics: undefined,
      finalFill: null,
      retargetedTopic: null,
      quizLesson: null,
    },
    sourced,
    { clientRequestId: undefined, generationId: undefined, creatingAttemptId: undefined, creditKey: undefined },
    null,
  );
}

type ServeState = Pick<StartLocals, "topic" | "topicLabel" | "title" | "clientRequestId">;

/** Öğrencinin açılışı: önden yazılmış ders varsa onu verir (hazır ya da devralınan); yoksa null (soğuk yazım). */
export async function serveFirstLessonPrefetch(context: NodeContext, state: ServeState): Promise<NextResponse | null> {
  const { userId, service, requestStarted, parsed, prepId, nodeId, lessonFormat, prep, node, kind, difficulty, familiarity, mood, lessonReviewCards, teachingV2 } = context;
  const { topic, topicLabel, title } = state;
  if (!prefetchableNode(kind, node.session_meta, teachingV2)) return null;
  // Test, kart, doğru/yanlış: önden yazım düğümün varsayılan zorluğuyla yazıldı; öğrenci başka zorluk seçtiyse soğuk yazım.
  if (kind !== "lesson" && difficulty !== difficultyFromFamiliarity(familiarity)) return null;
  const row = await peekFirstLessonPrefetch(service, {
    userId,
    nodeId,
    familiarity,
    // Ders: yazım yeni başladıysa ilk ekranı beklenir. Öbür türler parça parça açılmaz: hazır olması beklenir (aynı
    // adım iki kez yazılmasın, Aşama 5).
    waitMs: kind !== "lesson" ? NEXT_STEP_READY_WAIT_MS : parsed.data.lessonStream === true ? FIRST_LESSON_ADOPT_WAIT_MS : 0,
  }).catch(() => null);
  if (!row) return null;
  // Devralma yalnız derste ve parça parça açılan istemcide (ekran `progress` ile yoklar).
  if (row.status === "building" && (kind !== "lesson" || parsed.data.lessonStream !== true || !row.payload)) return null;

  const requestId = state.clientRequestId ?? crypto.randomUUID();
  // K4: ücretsiz planda ilk konu kredisiz (bayrak free_daily_credits; kapalıyken bugünkü 5 kredi).
  const free = await firstTopicFree(service, { userId, prepId, kind, topicId: topic?.id });
  const reservation = free
    ? null
    : await reserveCredits(service, userId, actionForKind(kind), firstLessonCreditKey({ userId, nodeId, clientRequestId: requestId }));
  if (reservation && !reservation.ok) {
    // Kredi yetmiyor: hazır ders yerinde kalır, öğrenci kredi alınca açar.
    return reservation.reason === "insufficient_credits" ? creditRefusalResponse(reservation) : errorResponse(409, "generation_in_progress");
  }
  const settle = async (saved: boolean, site: string) => {
    if (!reservation) return;
    await (saved ? commitCredits : refundCredits)(service, reservation.reservationId).catch(
      onNodeFailure("node_credit_settle_failed", { reservationId: reservation.reservationId, outcome: saved ? "commit" : "refund", site }),
    );
  };

  const taken = row.status === "ready" ? await takeFirstLessonReady(service, { userId, nodeId }) : null;
  if (row.status === "ready" && !taken) {
    // Aynı anda başka bir açılış aldı: bu istek soğuk yazar.
    await settle(false, "first_lesson_race");
    return null;
  }
  const payload = taken ? taken.payload : { ...(row.status === "building" ? row.payload! : {}), adoptedPrefetch: true };
  const { data: attempt, error } = await service
    .from("exam_prep_node_attempts")
    .insert({
      node_id: nodeId,
      exam_prep_id: prepId,
      user_id: userId,
      topic_id: topic?.id ?? taken?.topicId ?? null,
      difficulty,
      voice_mode: false,
      payload,
      total: taken ? countTotal(kind, taken.payload) : 1,
      status: "active",
      generation_id: crypto.randomUUID(),
      client_request_id: requestId,
      familiarity,
      mood,
      content_version: 1,
      updated_at: new Date().toISOString(),
    })
    .select(ATTEMPT_COLUMNS)
    .single();
  if (error || !attempt) {
    await settle(false, "first_lesson_insert");
    return errorResponse(500, "generation_failed", { refunded: true });
  }
  let served = attempt;
  // Yarış: yazım tam bu arada bittiyse ve hazır diye kaydedildiyse, hazır ders bu kayda hemen geçer.
  const finished = taken ?? (await takeFirstLessonReady(service, { userId, nodeId }).catch(() => null));
  if (finished && !taken) {
    const { data: done } = await service
      .from("exam_prep_node_attempts")
      .update({ payload: finished.payload, total: countTotal(kind, finished.payload), updated_at: new Date().toISOString() })
      .eq("id", attempt.id as string)
      .select(ATTEMPT_COLUMNS)
      .single();
    if (done) served = done;
  }
  // Hazır ders: kredi şimdi kesinleşir. Devralınan yazım: kredi yazım bitince (`runStartGeneration`) kesinleşir ya da iade.
  if (finished) {
    await settle(true, taken ? "first_lesson_ready" : "first_lesson_adopt_finished");
    const topicId = topic?.id ?? finished.topicId;
    if (kind === "lesson" && topicId) await saveTopicLesson(service, { prepId, topicId, payload: finished.payload });
  }
  await upsertGenerationJob(service, {
    userId,
    prepId,
    nodeId,
    attemptId: served.id as string,
    clientRequestId: requestId,
    generationId: served.generation_id as string,
    status: "ready",
  });
  if (topic?.id) await service.from("exam_prep_topics").update({ familiarity }).eq("id", topic.id);
  await service.from("study_session_moods").insert({ user_id: userId, exam_prep_id: prepId, node_id: nodeId, mood });
  if (node.status !== "done" && node.status !== "skipped") await service.from("exam_prep_nodes").update({ status: "ready" }).eq("id", nodeId);
  const ms = Date.now() - requestStarted;
  const adopted = !finished;
  console.info("first_lesson_prefetch_served", { nodeId, kind, adopted, ms });
  after(() => recordOpenTiming(service, { userId, kind, path: adopted ? "adopted" : "ready", ms }));
  after(() => recordLessonTiming(service, { userId, kind, path: adopted ? "prefetch_adopted" : "prefetch_ready", openMs: ms }));
  return NextResponse.json({
    ...attemptStartResponse(served, {
      kind,
      title,
      topicLabel,
      publicPayload: await publicPayloadForUser(service, userId, served.payload as Record<string, unknown>, lessonReviewCards, kind, prepLanguage(prep.learning_preferences), lessonFormat),
      resumed: false,
    }),
    ...(await readWalletBalance(service, userId)),
  });
}
