/**
 * Stage 9 — apply redistributed schedule to exam_prep_nodes (keep done, replace rest).
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import {
  nodeSessionIdentity,
  nodeWorkKey,
  redistributeRemainingSchedule,
  sessionIdentityKey,
  scheduleSessionsToNodeDrafts,
  type CompletedSessionRef,
  type ScheduleBuildResult,
  type ScheduleGrowth,
  type ScheduleSession,
  type ScheduleTopicInput,
} from "@/lib/learning/exam-schedule-v2";
import {
  daysUntilExam,
  withTemplateFillers,
  type PlanNodeDraft,
  type PlanNodeKind,
} from "@/lib/learning/exam-prep-plan";
import { isBonusStep } from "@/lib/learning/topic-step-coverage";
import { isFeatureEnabled } from "@/lib/admin/feature-flags";
import { refreshOfficialOrder } from "@/lib/curriculum/official-plan-priority";
import { reportPrepError } from "@/lib/observability/prep-error";

/**
 * Hazırlık Motoru Aşama 2 (12 Aralık 2026): kalıcı adım anahtarı. Açıkken yeniden planlama bekleyen adımı silip
 * yeniden yazmak yerine aynı iş anahtarlı (`nodeWorkKey`, tarihten bağımsız) düğümü yerinde günceller; adımın kimliği
 * ve ona bağlı kayıtlar korunur. Plandan düşen bitmemiş adım silinmeden önce arşive kopyalanır. Varsayılan kapalı.
 */
export const PREP_ENGINE_STEP_KEYS_FLAG = "prep_engine_step_keys";

type RpcNode = { kind: string; title: string; day_index: number; sort_order: number; session_meta: unknown };
export type StepKeyedRpcNode = RpcNode & { step_key: string | null; reuse_id?: string };

/**
 * Yazılacak düğümleri bekleyen (korunmayan) düğümlerle iş anahtarıyla eşler. Her bekleyen düğüm en çok bir kez
 * kullanılır; anahtarı olmayan (şablon dolgusu, eski kayıt) taslak yeni düğüm olur. Saf.
 */
export function stepKeyedNodes(drafts: readonly RpcNode[], pending: readonly PrepNodeForReschedule[]): StepKeyedRpcNode[] {
  const pool = new Map<string, string[]>();
  for (const node of [...pending].sort((a, b) => a.sort_order - b.sort_order)) {
    const key = nodeWorkKey(node.kind, node.session_meta);
    if (!key) continue;
    const list = pool.get(key) ?? [];
    list.push(node.id);
    pool.set(key, list);
  }
  return drafts.map((draft) => {
    const key = nodeWorkKey(draft.kind, draft.session_meta);
    const reuse = key ? pool.get(key)?.shift() : undefined;
    return { ...draft, step_key: key, ...(reuse ? { reuse_id: reuse } : {}) };
  });
}

function rpcMissing(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const code = String((error as { code?: unknown }).code ?? "");
  const message = String((error as { message?: unknown }).message ?? "");
  return code === "PGRST202" || code === "42883" || /could not find the function|does not exist/i.test(message);
}

export type PrepNodeForReschedule = {
  id: string;
  kind: PlanNodeKind;
  sort_order: number;
  status: string;
  session_meta: unknown;
};

/**
 * Bitmemiş ve başlanmamış düğümlerden yeniden kurulumun girdisi (29 Kasım 2026, canlı P0):
 * - `pendingWork`: takvimin işi olan bekleyen düğümlerin iş anahtarları. Yeniden kurulum bundan fazlasını yazmaz.
 *   Hiçbir bekleyen düğüm kimlik taşımıyorsa (eski hazırlık) null: eski davranış.
 * - `keep`: takvimin işi olmayan bekleyen düğümler (uyarlamalı telafi, öğrencinin eklediği etkinlik, "Materyal ekle"
 *   dersi gibi kimliksiz düğüm). Yeniden kurulum onları SİLMEZ; eskiden takvimde olmadıkları için siliniyorlardı.
 */
export function pendingWorkPlan(pending: readonly PrepNodeForReschedule[]): {
  pendingWork: string[] | null;
  keep: PrepNodeForReschedule[];
} {
  const keys: string[] = [];
  const keep: PrepNodeForReschedule[] = [];
  let identified = 0;
  for (const node of pending) {
    const meta = node.session_meta && typeof node.session_meta === "object" ? (node.session_meta as Record<string, unknown>) : null;
    if (isBonusStep(meta)) {
      keep.push(node);
      continue;
    }
    const key = nodeWorkKey(node.kind, meta);
    if (key) {
      identified += 1;
      keys.push(key);
    } else keep.push(node);
  }
  // Eski hazırlık: bekleyen düğümlerin hiçbiri takvim kimliği taşımıyor; yol eskisi gibi takvimden yeniden yazılır.
  if (!identified && pending.length) {
    return { pendingWork: null, keep: pending.filter((node) => isBonusStep(node.session_meta as never)) };
  }
  return { pendingWork: keys, keep };
}

export function completedRefsFromDoneNodes(nodes: PrepNodeForReschedule[]) {
  const refs: CompletedSessionRef[] = [];
  for (const node of nodes) {
    if (node.status !== "done") continue;
    const meta =
      node.session_meta && typeof node.session_meta === "object"
        ? (node.session_meta as { calendarDate?: string })
        : null;
    const calendarDate = meta?.calendarDate?.trim();
    if (!calendarDate) continue;
    const identity = nodeSessionIdentity(node.kind, node.session_meta);
    refs.push({
      sortOrder: node.sort_order,
      calendarDate,
      kind: node.kind,
      ...(identity ? { identity } : {}),
    });
  }
  return refs;
}

export function sessionsToInsert(
  schedule: ScheduleBuildResult,
  doneNodes: PrepNodeForReschedule[],
): ScheduleSession[] {
  // Bitmiş yazılı deneme varken deneme oturumu yeni düğüm olmaz (20 Ekim 2026): sırası kaymış
  // olsa da (uyarlamalı ekleme) aynı iş; ikinci "Yazılı deneme" yazılmaz.
  const mockDone = doneNodes.some((node) => node.status === "done" && node.kind === "written_exam");
  // Bitmiş düğüm kimliğiyle de tanınır (29 Kasım 2026): sırası kaymış bitmiş iş yeni düğüm olarak yazılmaz.
  const doneIdentities = new Set(
    doneNodes
      .filter((node) => node.status === "done")
      .map((node) => nodeSessionIdentity(node.kind, node.session_meta))
      .filter((key): key is string => key != null),
  );
  return schedule.sessions.filter((session) => {
    if (mockDone && session.role === "mock") return false;
    if (doneIdentities.has(sessionIdentityKey(session))) return false;
    return !doneNodes.some((node) => {
      if (node.status !== "done" || node.kind !== session.kind) return false;
      const meta =
        node.session_meta && typeof node.session_meta === "object"
          ? (node.session_meta as { calendarDate?: string })
          : null;
      const calendarDate = meta?.calendarDate?.trim();
      return (
        calendarDate === session.calendarDate &&
        node.sort_order === session.sortOrder
      );
    });
  });
}

function draftMatchesSession(draft: PlanNodeDraft, session: ScheduleSession) {
  const meta = draft.meta;
  if (!meta) return false;
  return (
    draft.kind === session.kind &&
    meta.topicId === session.topicId &&
    meta.role === session.role &&
    meta.calendarDate === session.calendarDate
  );
}

/**
 * Yeni oturumların sort_order değeri, şablon araya girince kayan düğüm
 * sırasına çekilir. Bitmiş oturum nesnelerine dokunulmaz: onlar önceki
 * takvimin referansıdır, beklenen kayıtla aynı kalmalıdır.
 */
export function alignNewSessionSortOrders(
  sessions: ScheduleSession[],
  drafts: PlanNodeDraft[],
  preservedSessions: ScheduleSession[],
): ScheduleSession[] {
  const preserved = new Set(preservedSessions);
  return sessions.map((session) => {
    if (preserved.has(session)) return session;
    const match = drafts.find((draft) => draftMatchesSession(draft, session));
    if (!match || match.sortOrder === session.sortOrder) return session;
    return { ...session, sortOrder: match.sortOrder };
  });
}

/**
 * Yeniden kurulumun yazacağı düğümler ve kaydedilecek oturum sırası.
 * Şablon türleri (podcast, soru-cevap, sözlü, …) komşunun metasıyla
 * geri gelir. Bitmiş tür ikinci kez eklenmez. Yeni satırlar korunmuş
 * düğümlerin sort_order değerinin üstüne konur.
 */
export function replacementPlanForRebuild(input: {
  sessions: ScheduleSession[];
  previousSessions: ScheduleSession[];
  preservedNodes: { kind: PlanNodeKind; sortOrder: number }[];
  insertSessions: ScheduleSession[];
  /**
   * Korunan ama takvimin işi olmayan bitmemiş düğümler (uyarlamalı telafi, öğrencinin eklediği etkinlik, "Materyal
   * ekle" dersi): yalnız sıralamada sayılır; türleri şablon dolgusunu engellemez (bekleyen bir uyarlamalı odaklı
   * pratik finaldeki odaklı pratiği yoldan düşürmesin).
   */
  keptPendingNodes?: { kind: PlanNodeKind; sortOrder: number }[];
}): { sessions: ScheduleSession[]; drafts: PlanNodeDraft[] } {
  const preservedSessionSort = input.sessions.reduce((max, session) => {
    if (!input.previousSessions.includes(session)) return max;
    return Math.max(max, session.sortOrder);
  }, -1);
  const preservedNodeSort = [...input.preservedNodes, ...(input.keptPendingNodes ?? [])].reduce(
    (max, node) => Math.max(max, node.sortOrder),
    -1,
  );
  const drafts = withTemplateFillers(
    scheduleSessionsToNodeDrafts(input.insertSessions),
    {
      alreadyPresent: input.preservedNodes.map((node) => node.kind),
      sortFloor: Math.max(preservedSessionSort, preservedNodeSort) + 1,
    },
  );
  return {
    drafts,
    sessions: alignNewSessionSortOrders(
      input.sessions,
      drafts,
      input.previousSessions,
    ),
  };
}

export async function rebuildPrepSchedule(
  service: SupabaseClient,
  input: {
    prepId: string;
    userId: string;
    examDate: string;
    dailyMinutes: number;
    studyDays: number[];
    availability?: ScheduleBuildResult["availability"] | null;
    topics: ScheduleTopicInput[];
    previous: ScheduleBuildResult;
    nodes: PrepNodeForReschedule[];
    settings?: { hard_topics_self: string[]; learning_preferences: unknown };
    targetScore?: number | null;
    /** Varsayılan `redistribute`: yeni iş eklenmez. Ayar değişikliği `replan` verir (bkz. `ScheduleGrowth`). */
    growth?: ScheduleGrowth;
  },
): Promise<{ ok: true; summary: string; unchanged?: true } | { ok: false; error: string }> {
  const { data: attempts, error: attemptsError } = await service
    .from("exam_prep_node_attempts").select("node_id").eq("exam_prep_id", input.prepId);
  if (attemptsError) return { ok: false, error: "attempt_lookup_failed" };
  const startedIds = new Set((attempts ?? []).map((a) => a.node_id));
  // Atlanan adım (3 Aralık 2026, `skipped`) geçilmiş sayılır: korunur, yeniden yazılmaz (durumu olduğu gibi kalır).
  const protectedNodes = input.nodes
    .filter((n) => n.status === "done" || n.status === "skipped" || startedIds.has(n.id))
    .map((n) => ({ ...n, status: "done" }));
  if (protectedNodes.some((n) => !completedRefsFromDoneNodes([n]).length)) {
    return { ok: false, error: "schedule_metadata_missing" };
  }
  const plan = pendingWorkPlan(input.nodes.filter((n) => !protectedNodes.some((p) => p.id === n.id)));
  const growth = input.growth ?? "redistribute";
  const completed = completedRefsFromDoneNodes(protectedNodes);
  const topics = await refreshOfficialOrder(service, { ...input, daysToExam: daysUntilExam(input.examDate) }).catch(() => input.topics);
  const rebuilt = redistributeRemainingSchedule({
    previous: input.previous,
    completed,
    dailyMinutes: input.dailyMinutes,
    studyDays: input.studyDays,
    availability: input.availability,
    daysToExam: daysUntilExam(input.examDate),
    topics,
    targetScore: input.targetScore,
    pendingWork: plan.pendingWork,
    growth,
  });

  const insertSessions = sessionsToInsert(rebuilt, protectedNodes);
  // Taşınacak iş yoksa (öğrenci yolun sonuna geldi, ya da yeni iş yazılmıyor) yol olduğu gibi kalır: hiçbir bekleyen
  // adım silinmez. Ayar değişikliği yine kaydedilir (aşağıda bütün düğümler korunur).
  if (!insertSessions.length && growth === "redistribute") {
    return { ok: true, summary: "Yolda taşınacak adım yok; plan olduğu gibi kaldı.", unchanged: true };
  }
  const replacement = replacementPlanForRebuild({
    sessions: rebuilt.sessions,
    previousSessions: input.previous.sessions,
    preservedNodes: protectedNodes.map((node) => ({
      kind: node.kind,
      sortOrder: node.sort_order,
    })),
    keptPendingNodes: plan.keep.map((node) => ({ kind: node.kind, sortOrder: node.sort_order })),
    insertSessions,
  });
  const preservedIds = replacement.drafts.length
    ? [...protectedNodes.map((n) => n.id), ...plan.keep.map((n) => n.id)]
    : input.nodes.map((n) => n.id);
  const rpcArgs = {
    p_user_id: input.userId, p_prep_id: input.prepId,
    p_expected_schedule: input.previous,
    // Anlık görüntü id, sıra, durum ve session_meta tutar. `kind` yalnızca
    // şablon türünü ikinci kez eklememek için okunur; karşılaştırma yüküne
    // girerse kayıt her seferinde bayat sayılır.
    p_expected_nodes: input.nodes.map(({ id, sort_order, status, session_meta }) => ({
      id, sort_order, status, session_meta,
    })),
    p_preserved_ids: preservedIds,
    p_schedule: { ...rebuilt, sessions: replacement.sessions },
    p_settings: { exam_date: input.examDate, daily_minutes: input.dailyMinutes,
      study_days: input.studyDays, ...(input.settings ?? {}) },
    p_nodes: replacement.drafts.map((d) => ({ kind: d.kind, title: d.title,
      day_index: d.dayIndex, sort_order: d.sortOrder, session_meta: d.meta })) as RpcNode[],
  };
  // Bayrak kapalıyken bugünkü yol aynen (aynı işlev, aynı gövde).
  if (await isFeatureEnabled(service, PREP_ENGINE_STEP_KEYS_FLAG, input.userId)) {
    const preserved = new Set(preservedIds);
    const pending = input.nodes.filter((node) => !preserved.has(node.id));
    const keyed = await service.rpc("upsert_exam_prep_schedule", { ...rpcArgs, p_nodes: stepKeyedNodes(rpcArgs.p_nodes, pending) });
    if (!keyed.error && keyed.data) return { ok: true, summary: rebuilt.summary };
    if (!rpcMissing(keyed.error)) {
      reportPrepError(keyed.error ?? new Error("upsert_returned_false"), { step: "reschedule", code: "step_keys_upsert_failed", prepId: input.prepId }, PREP_ENGINE_STEP_KEYS_FLAG);
      return { ok: false, error: "schedule_update_failed" };
    }
  }
  const { data, error } = await service.rpc("replace_exam_prep_schedule", rpcArgs);
  if (error || !data) return { ok: false, error: "schedule_update_failed" };
  return { ok: true, summary: rebuilt.summary };
}
