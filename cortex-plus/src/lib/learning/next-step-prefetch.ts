import "server-only";
import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { env } from "@/lib/env";
import { isFeatureEnabled } from "@/lib/admin/feature-flags";
import { spendableCredits } from "@/lib/credits/spendable-server";
import { canIssuePrefetch } from "@/lib/credits/cost-cap";
import { spendBreakerState } from "@/lib/billing/spend-breaker";
import { heavyAiProtectionActive } from "@/lib/founder-cockpit/breaker";
import { poolSliceForTopic } from "@/lib/content-pool/serve";
import { difficultyFromFamiliarity } from "@/lib/learning/lesson-open";
import { DEFAULT_FAMILIARITY, DEFAULT_MOOD } from "@/lib/learning/session-signals";
import { stepCreditCost } from "@/lib/learning/path-step-access";
import { isExpressNodeMeta } from "@/lib/learning/express-mode";
import { FIRST_LESSON_PREFETCH_HEADER, firstLessonPrefetchToken, nodeFamiliarity } from "@/lib/learning/first-lesson-prefetch";
import { prepJobKey } from "@/lib/learning/prep-jobs-core";
import { queuePrepJob } from "@/lib/learning/prep-jobs";
import {
  NEXT_STEP_DAILY_LIMIT,
  NEXT_STEP_KINDS,
  NEXT_STEP_PREFETCH_FLAG,
  NEXT_STEP_PREFETCH_META,
  NEXT_STEP_QUEUED,
} from "@/lib/learning/next-step-prefetch-core";

/*
  Hazırlık Motoru Aşama 5 (17 Aralık 2026): bir sonraki adımı önden üretme. Bayrak `prep_engine_prefetch` ve kuyruk
  bayrağı `prep_engine_jobs` (Aşama 1). İkisi de kapalıyken hiçbir şey yazılmaz: bugünkü kural ("önceden üretim yok",
  tek istisna ilk ders) aynen.

  - Öğrenci bir istasyonu bitirince (öğretim hafızası yazıldıktan SONRA) yalnız yolun bir sonraki adımı için kuyruğa iş
    yazılır; iş koşunca güncel bağlam paketiyle (Aşama 4) yazılır.
  - Yalnız ders, konu testi, doğru/yanlış ve kartlar. Podcast ve video önden üretilmez.
  - Yazım kredisizdir; kredi öğrenci açınca düşer, hiç açılmazsa düşmez (ilk dersin önden yazımıyla aynı yol).
  - Öğrenci başına İstanbul gününde en çok 6 önden üretim; K1'in aylık maliyet tavanına (`canIssuePrefetch`) uyar.
  - Öğrenci iş koşmadan açarsa kuyruktaki iş iptal edilir ve canlı üretim başlar; iş sonradan koşsa da açılmış düğümü
    yazmaz. Yazım sürerken açarsa ders devralınır, öbür türler hazır olmasını bekler: aynı adım iki kez üretilmez.
*/

export type NextStepFacts = {
  /** İç isteği imzalayacak sır var mı. */
  canSign: boolean;
  /** Yolun bir sonraki adımı; yoksa null. */
  next: { id: string; kind: string; status: string | null } | null;
  /** O düğümde kayıt açılmış mı (öğrenci zaten açtı). */
  nodeOpened: boolean;
  /** Ders hazır müfredat havuzundan açılacak mı (model çağrısı yok). */
  poolServed: boolean;
  /** Bugün (İstanbul) kuyruğa yazılmış önden üretim sayısı. */
  todayCount: number;
  /** Öğrencinin harcayabileceği kredi (kurucu: sonsuz). */
  spendable: number;
  breakerTripped: boolean;
  protectionActive: boolean;
  /** K1: aylık maliyet tavanı doldu (yalnız credit_tariff_v2 açıkken). */
  costCapReached: boolean;
  /**
   * K5 Ekspres mod: sıradaki adım ekspres ders (`session_meta.express`). Önden yazılmaz: önden yazım ekspres olmadan
   * (tam uzunlukta) yazardı ve öğrenci açınca kısa ders hiç yazılmazdı. Verilmezse false (işaretsiz yolda karar aynı).
   */
  expressLesson?: boolean;
};

export type NextStepDecision = { ok: true; nodeId: string; kind: string } | { ok: false; reason: string };

/** Saf karar: sıradaki adım önden üretilebilir mi. */
export function decideNextStepPrefetch(facts: NextStepFacts): NextStepDecision {
  if (!facts.canSign) return { ok: false, reason: "no_secret" };
  if (!facts.next) return { ok: false, reason: "no_next_step" };
  if (!NEXT_STEP_KINDS.has(facts.next.kind)) return { ok: false, reason: "kind_not_prefetched" };
  if (facts.expressLesson && facts.next.kind === "lesson") return { ok: false, reason: "express_lesson" };
  if (facts.next.status === "done" || facts.next.status === "hidden" || facts.next.status === "skipped") {
    return { ok: false, reason: "step_closed" };
  }
  if (facts.nodeOpened) return { ok: false, reason: "step_opened" };
  if (facts.next.kind === "lesson" && facts.poolServed) return { ok: false, reason: "pool_lesson" };
  if (facts.todayCount >= NEXT_STEP_DAILY_LIMIT) return { ok: false, reason: "daily_limit" };
  if (!(facts.spendable >= stepCreditCost(facts.next.kind))) return { ok: false, reason: "insufficient_credits" };
  if (facts.breakerTripped) return { ok: false, reason: "spend_cap" };
  if (facts.protectionActive) return { ok: false, reason: "protection_mode" };
  if (facts.costCapReached) return { ok: false, reason: "cost_cap" };
  return { ok: true, nodeId: facts.next.id, kind: facts.next.kind };
}

type PathNode = { id: string; kind: string; status: string | null; sort_order: number | null; session_meta: unknown };

/** Yolun bir sonraki adımı: biten düğümden sonra gelen, bitmemiş ve gizli olmayan ilk düğüm (sıra numarasıyla). */
export function pickNextStep<T extends Pick<PathNode, "id" | "status" | "sort_order">>(nodes: readonly T[], completedNodeId: string): T | null {
  const ordered = [...nodes].sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
  const at = ordered.findIndex((node) => node.id === completedNodeId);
  if (at < 0) return null;
  for (const node of ordered.slice(at + 1)) {
    if (node.status === "done" || node.status === "skipped" || node.status === "hidden") continue;
    return node;
  }
  return null;
}

/** İstanbul gününün başlangıcı (ISO). */
export function istanbulDayStartIso(now = new Date()): string {
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Istanbul" }).format(now);
  return new Date(`${day}T00:00:00+03:00`).toISOString();
}

function metaObject(meta: unknown): Record<string, unknown> {
  return meta && typeof meta === "object" && !Array.isArray(meta) ? (meta as Record<string, unknown>) : {};
}

async function count(query: PromiseLike<{ data: unknown[] | null; error: unknown }>): Promise<number> {
  const { data, error } = await query;
  if (error) throw error;
  return data?.length ?? 0;
}

async function loadPath(service: SupabaseClient, prepId: string): Promise<PathNode[] | null> {
  const { data, error } = await service
    .from("exam_prep_nodes")
    .select("id, kind, status, sort_order, session_meta")
    .eq("exam_prep_id", prepId)
    .order("sort_order");
  if (error) return null;
  return (data ?? []) as PathNode[];
}

async function todayPrefetchCount(service: SupabaseClient, userId: string, now = new Date()): Promise<number> {
  return count(
    service
      .from("prep_jobs")
      .select("id")
      .eq("user_id", userId)
      .eq("kind", "next_step")
      .gte("created_at", istanbulDayStartIso(now))
      .limit(NEXT_STEP_DAILY_LIMIT),
  );
}

/** Kararın bütün okumaları; biri düşerse önden üretim yok. */
export async function loadNextStepFacts(
  service: SupabaseClient,
  input: { userId: string; prepId: string; nodeId: string },
): Promise<{ facts: NextStepFacts; meta: Record<string, unknown> } | null> {
  try {
    const [prepRow, nodeRow] = await Promise.all([
      service.from("exam_preps").select("learning_preferences").eq("id", input.prepId).eq("user_id", input.userId).maybeSingle(),
      service.from("exam_prep_nodes").select("id, kind, status, session_meta").eq("id", input.nodeId).eq("exam_prep_id", input.prepId).maybeSingle(),
    ]);
    if (prepRow.error || !prepRow.data || nodeRow.error) return null;
    const node = nodeRow.data as { id: string; kind: string; status: string | null; session_meta: unknown } | null;
    const meta = metaObject(node?.session_meta);
    const [opened, todayCount, spendable, breaker, protection, prefetchAllowed] = await Promise.all([
      node ? count(service.from("exam_prep_node_attempts").select("id").eq("node_id", node.id).limit(1)) : Promise.resolve(0),
      todayPrefetchCount(service, input.userId),
      spendableCredits(service, input.userId),
      spendBreakerState(service).then((state) => state.tripped),
      heavyAiProtectionActive(service),
      canIssuePrefetch(service, input.userId).catch(() => true),
    ]);
    return {
      facts: {
        canSign: Boolean(env.APP_SECRET),
        next: node ? { id: node.id, kind: node.kind, status: node.status } : null,
        nodeOpened: opened > 0,
        poolServed: Boolean(poolSliceForTopic(prepRow.data.learning_preferences, String(meta.topicTitle ?? ""))),
        // Kuyruktaki bu işin kendisi de sayıldı: sınır onu dışarıda bırakmasın.
        todayCount: Math.max(0, todayCount - 1),
        spendable,
        breakerTripped: breaker,
        protectionActive: protection,
        costCapReached: !prefetchAllowed,
        ...(isExpressNodeMeta(meta) ? { expressLesson: true } : {}),
      },
      meta,
    };
  } catch (error) {
    console.warn("next_step_prefetch_facts_failed", { cause: error instanceof Error ? error.message.slice(0, 120) : "unknown" });
    return null;
  }
}

/**
 * İstasyon bitince (yanıttan sonra, öğretim hafızasından sonra): bayraklar açıksa yolun bir sonraki adımı için kuyruğa
 * iş yazar ve düğümü "kuyrukta" diye işaretler. Asla atmaz.
 */
export async function queueNextStepPrefetch(
  service: SupabaseClient,
  input: { origin: string; userId: string; prepId: string; completedNodeId: string },
): Promise<{ queued: boolean; reason?: string }> {
  try {
    if (!(await isFeatureEnabled(service, NEXT_STEP_PREFETCH_FLAG, input.userId))) return { queued: false, reason: "flag_off" };
    const path = await loadPath(service, input.prepId);
    if (!path) return { queued: false, reason: "path_unavailable" };
    const next = pickNextStep(path, input.completedNodeId);
    if (!next) return { queued: false, reason: "no_next_step" };
    if (!NEXT_STEP_KINDS.has(next.kind)) return { queued: false, reason: "kind_not_prefetched" };
    // K5 Ekspres mod: ekspres ders önden yazılmaz (kısa ders yalnız öğrenci açınca, bayrak açıkken yazılır).
    if (next.kind === "lesson" && isExpressNodeMeta(next.session_meta)) return { queued: false, reason: "express_lesson" };
    if ((await todayPrefetchCount(service, input.userId)) >= NEXT_STEP_DAILY_LIMIT) return { queued: false, reason: "daily_limit" };
    const queued = await queuePrepJob(service, {
      kind: "next_step",
      prepId: input.prepId,
      userId: input.userId,
      step: next.id,
      payload: { origin: input.origin, nodeId: next.id },
      requireFlag: NEXT_STEP_PREFETCH_FLAG,
    });
    if (!queued) return { queued: false, reason: "queue_unavailable" };
    const meta = metaObject(next.session_meta);
    if (meta[NEXT_STEP_PREFETCH_META] !== true) {
      await service
        .from("exam_prep_nodes")
        .update({ session_meta: { ...meta, [NEXT_STEP_PREFETCH_META]: NEXT_STEP_QUEUED } })
        .eq("id", next.id)
        .eq("exam_prep_id", input.prepId);
    }
    console.info("next_step_prefetch_queued", { nodeId: next.id, kind: next.kind });
    return { queued: true };
  } catch (error) {
    console.warn("next_step_prefetch_queue_failed", { cause: error instanceof Error ? error.message.slice(0, 120) : "unknown" });
    return { queued: false, reason: "error" };
  }
}

/** Geçici sonuçlar: iş yeniden denenir. Öbür kararlar işi bitirir. */
export const NEXT_STEP_RETRY_REASONS: readonly string[] = ["facts_unavailable", "flag_failed", "request_failed"];

/**
 * Kuyruk işi: kararı yeniden verir (öğrenci arada açtıysa ya da sınır dolduysa yazmaz), düğümü işaretler ve yazımı
 * imzalı iç istekle başlatır (ilk dersin önden yazımıyla aynı uç ve aynı kredisiz yol). Asla atmaz.
 */
export async function requestNextStepPrefetch(
  service: SupabaseClient,
  input: { origin: string; userId: string; prepId: string; nodeId: string },
  deps: { fetch?: typeof fetch } = {},
): Promise<NextStepDecision> {
  try {
    const loaded = await loadNextStepFacts(service, input);
    if (!loaded) return { ok: false, reason: "facts_unavailable" };
    const decision = decideNextStepPrefetch(loaded.facts);
    if (!decision.ok) {
      console.info("next_step_prefetch_skipped", { reason: decision.reason });
      return decision;
    }
    const { error: flagError } = await service
      .from("exam_prep_nodes")
      .update({ session_meta: { ...loaded.meta, [NEXT_STEP_PREFETCH_META]: true } })
      .eq("id", decision.nodeId)
      .eq("exam_prep_id", input.prepId);
    if (flagError) return { ok: false, reason: "flag_failed" };
    const token = firstLessonPrefetchToken(input.userId, decision.nodeId);
    if (!token) return { ok: false, reason: "no_secret" };
    const familiarity = await nodeFamiliarity(service, input.prepId, loaded.meta).catch(() => DEFAULT_FAMILIARITY);
    const sent = await (deps.fetch ?? fetch)(`${input.origin}/api/learning/exam-prep/node`, {
      method: "POST",
      headers: { "content-type": "application/json", [FIRST_LESSON_PREFETCH_HEADER]: token },
      body: JSON.stringify({
        prepId: input.prepId,
        nodeId: decision.nodeId,
        action: "start",
        familiarity,
        mood: DEFAULT_MOOD,
        difficulty: difficultyFromFamiliarity(familiarity),
        lessonFormat: 3,
        clientRequestId: randomUUID(),
      }),
      // Yazım dakikalar sürebilir; beklemiyoruz. Uç isteği hemen kabul eder (202).
      signal: AbortSignal.timeout(8_000),
    }).then(
      (response) => response.ok,
      () => false,
    );
    if (!sent) return { ok: false, reason: "request_failed" };
    console.info("next_step_prefetch_requested", { nodeId: decision.nodeId, kind: decision.kind });
    return decision;
  } catch (error) {
    console.error("next_step_prefetch_request_failed", { cause: error instanceof Error ? error.message.slice(0, 160) : "unknown" });
    return { ok: false, reason: "request_failed" };
  }
}

/**
 * Öğrenci düğümü açarken kuyruktaki (henüz koşmamış) işi iptal eder: canlı üretim başlar, iş sonradan koşmaz.
 * Yalnız düğüm "kuyrukta" diye işaretliyse çağrılır (başka açılışa sorgu eklenmez). Asla atmaz.
 */
export async function cancelQueuedNextStep(service: SupabaseClient, input: { prepId: string; nodeId: string }): Promise<void> {
  await service
    .from("prep_jobs")
    .update({ status: "done", updated_at: new Date().toISOString() })
    .eq("dedupe_key", prepJobKey(input.prepId, "next_step", input.nodeId))
    .eq("status", "queued")
    .then(undefined, () => undefined);
}
