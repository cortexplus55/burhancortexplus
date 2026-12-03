/**
 * Havuzdan açılış: model çağrısı yok (2 Kasım 2026). Merkezi Kredi (3 Aralık 2026): türüne göre ücretli (ders 5, kartlar
 * 3, test 4, Soru-Cevap 4, sözlü 4; `poolActionForKind`), kayıt açılmadan önce ayrılır (`chargeNodeOpen`).
 */
import "server-only";
import { after, NextResponse } from "next/server";
import { recordLessonTiming } from "@/lib/admin/beta-metrics";
import { poolPayload, poolUnitForTopic, type PoolDifficulty } from "@/lib/content-pool/serve";
import { sharedUnitEnsurer } from "@/lib/content-pool/ensure";
import { supplementScreens, unitSupplement } from "@/lib/content-pool/supplement";
import { prepLanguage } from "@/lib/learning/teacher-brain";
import { attemptStartResponse, upsertGenerationJob } from "@/lib/learning/attempt-lifecycle-persist";
import { awaitLoggedWrite, countTotal, onNodeFailure, poolActionForKind, readWalletBalance } from "@/lib/learning/node/shared";
import { chargeNodeOpen } from "@/lib/learning/node/open-charge";
import { publicPayloadForUser } from "@/lib/learning/node/payload";
import { saveTopicLesson } from "@/lib/learning/node/lesson-store";
import type { NodeContext } from "./context";
import { stampOralQuestions, type OralQuestionDraft } from "@/lib/learning/oral-exam";
import { teachingActivityForKind } from "@/lib/learning/teaching-standards";
import type { StartLocals } from "./start-types";

export async function servePoolContent(
  context: NodeContext,
  state: Pick<StartLocals, "topic" | "topicLabel" | "title" | "clientRequestId" | "voiceSession">,
): Promise<NextResponse | null> {
  const { userId, service, prepId, prefetch, teachingV2, prep, kind, difficulty } = context;
  const { topicLabel, title, voiceSession } = state;
  const level: PoolDifficulty | null = difficulty === "kolay" || difficulty === "orta" || difficulty === "ileri" ? difficulty : null;
  if (!teachingV2 || voiceSession) return null;
  // Hazır ünitede arka planda önceden yazım yok (2 Kasım 2026): havuzdaki türler anında açılır; havuzda olmayan
  // türler (ör. Doğru/Yanlış) öğrenci açınca yazılır. Canlıda Doğru/Yanlış önceden yazımı CONTENT_PREFETCH düşürüyordu.
  if (prefetch && poolUnitForTopic(prep.learning_preferences, topicLabel)) return NextResponse.json({ ok: true, skipped: "pool" });
  const payload = await poolPayload(service, { kind, prefs: prep.learning_preferences, topicLabel, title, userId, prepId, difficulty: level, ensure: sharedUnitEnsurer(service, userId) }).catch(() => null);
  if (!payload) return null;
  // Öğrenci belge eklediyse: havuz dersi kalır, belgenin kapsadığı üniteye "Senin belgenden ek" (bir kez 15 kredi).
  if (kind === "lesson") {
    const unit = poolUnitForTopic(prep.learning_preferences, topicLabel);
    const lesson = payload.lesson as { screens: Record<string, unknown>[] };
    if (unit) {
      const supplement = await unitSupplement(service, {
        userId,
        prepId,
        unit,
        topicLabel,
        lessonOutline: lesson.screens.map((s) => String(s.heading ?? "")).join("\n"),
      }).catch(() => ({ state: "failed" as const }));
      lesson.screens.push(...supplementScreens(supplement, 16 - lesson.screens.length));
      if (supplement.state === "ready") payload.supplement = { charged: supplement.charged, sections: supplement.sections.length };
    }
  }
  return insertPoolAttempt(context, state, payload);
}

/** Havuz gövdesini deneme kaydına yazar ve açılış yanıtını döner (ders, test, kartlar, sözlü). */
async function insertPoolAttempt(
  context: NodeContext,
  state: Pick<StartLocals, "topic" | "topicLabel" | "title" | "clientRequestId">,
  payload: Record<string, unknown>,
): Promise<NextResponse | null> {
  const { userId, service, requestStarted, prepId, nodeId, lessonFormat, prep, node, kind, difficulty, familiarity, mood, lessonReviewCards } = context;
  const { topic, topicLabel, title, clientRequestId } = state;
  const requestId = clientRequestId ?? crypto.randomUUID();
  const charge = await chargeNodeOpen(service, { userId, nodeId, requestId, actionCode: poolActionForKind(kind), site: "pool" });
  if (!charge.ok) return charge.response;
  const { data: row, error } = await service
    .from("exam_prep_node_attempts")
    .insert({
      node_id: nodeId,
      exam_prep_id: prepId,
      user_id: userId,
      topic_id: topic?.id ?? null,
      difficulty,
      voice_mode: false,
      payload,
      total: countTotal(kind, payload),
      status: "active",
      generation_id: crypto.randomUUID(),
      client_request_id: requestId,
      familiarity,
      mood,
      content_version: 1,
      updated_at: new Date().toISOString(),
    })
    .select(
      "id, status, payload, answers, answer_meta, score, total, generation_id, client_request_id, complete_request_id, content_version, updated_at, difficulty, voice_mode, started_at, expires_at",
    )
    .single();
  if (error || !row) {
    await charge.settle(false);
    return null;
  }
  await charge.settle(true);
  // Paket 1b: üç bağımsız yazım paralel (sırayla ~3 gidiş-dönüş ekliyordu).
  await Promise.all([
    upsertGenerationJob(service, { userId, prepId, nodeId, attemptId: row.id as string, clientRequestId: requestId, generationId: row.generation_id as string, status: "ready" }),
    kind === "lesson" && topic?.id ? saveTopicLesson(service, { prepId, topicId: topic.id, payload }).catch(onNodeFailure("node_topic_lesson_save_failed", { prepId, topicId: topic.id })) : null,
    node.status !== "done"
      ? awaitLoggedWrite("node_status_ready_failed", { nodeId }, service.from("exam_prep_nodes").update({ status: "ready" }).eq("id", nodeId))
      : null,
  ]);
  const unitId = (payload.pool as { unitId?: string } | undefined)?.unitId ?? null;
  console.info("pool_served", { nodeId, kind, unit: unitId });
  {
    const ms = Date.now() - requestStarted;
    after(() => recordLessonTiming(service, { userId, kind, path: "pool", openMs: ms, meta: { unitId } }));
  }
  const [publicPayload, wallet] = await Promise.all([
    publicPayloadForUser(service, userId, payload, lessonReviewCards, kind, prepLanguage(prep.learning_preferences), lessonFormat),
    readWalletBalance(service, userId),
  ]);
  return NextResponse.json({
    ...attemptStartResponse(row, { kind, title, topicLabel, publicPayload, resumed: false }),
    ...wallet,
  });
}

/**
 * Belgesiz sözlü sınav havuzdan anında (3 Kasım 2026, t260u; ölçüm: öğretmen motoru tüm soruları yazıp
 * doğrularken ilk soru ~30 sn). Sorular doğrulanmış havuz bölümlerinden; model çağrısı yok. Merkezi Kredi: sözlü
 * tarifesi (4). Yeterli soru yoksa null: bugünkü üretim yolu.
 */
export async function servePoolOral(
  context: NodeContext,
  state: Pick<StartLocals, "topic" | "topicLabel" | "title" | "clientRequestId">,
  drafts: readonly OralQuestionDraft[],
): Promise<NextResponse | null> {
  const wanted = context.oralCount ?? 5;
  if (context.kind !== "oral" || drafts.length < Math.min(wanted, 3)) return null;
  const scope = context.parsed.data.oralScope === "all" ? "all" : context.oralMultiTopic ? "topics" : undefined;
  const payload: Record<string, unknown> = {
    type: "oral",
    testedTopic: state.topicLabel,
    questions: stampOralQuestions(drafts.slice(0, wanted), { file: "Doğrulanmış konu anlatımı", pages: [] }),
    teachingStandard: teachingActivityForKind("oral"),
    engine: "pool",
    ...(scope ? { scope } : {}),
  };
  return insertPoolAttempt(context, state, payload);
}
