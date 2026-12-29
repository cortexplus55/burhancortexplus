/**
 * Yazılı deneme arka plan işi.
 *
 * İstek hemen döner. Parça parça dolar, kira düşünce kaldığı yerden sürer.
 * Kısa kâğıt practice_exams'e yazılmaz. Tablo yoksa çağıran blueprint kaydına döner.
 */
import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { commitCredits, creditShortfallExtras, refusalCode, reserveCredits, type CreditShortfall } from "@/lib/credits/service";
import { releaseVerifiedCredits } from "@/lib/credits/settlement";
import { MOCK_EXAM_BUDGET_MS, MOCK_EXAM_WAVE_CAP } from "@/lib/learning/exam-assembly";
import { pumpJob, type PureJob } from "@/lib/learning/generation-job";
import {
  claimGenerationJob,
  findActivePrepJob,
  generationJobsReady,
  insertGenerationJob,
  listDueGenerationJobs,
  loadGenerationJob,
  patchGenerationJob,
  type GenerationJobRow,
} from "@/lib/learning/generation-jobs";
import {
  assembleMockExamQuestions,
  persistMockExam,
  planMockExam,
  type CreateMockExamInput,
} from "@/lib/learning/mock-exam/create";
import type { MockExamBlueprint, MockExamQuestionDraft, MockLengthPreset } from "@/lib/learning/mock-exam";
import { mockDraftHasAnswerKey } from "@/lib/learning/mock-exam/publication-key";
import { mockExamSpecKey } from "@/lib/learning/mock-exam/fallback-exam";
import { loadPreviousMockQuestions } from "@/lib/learning/regeneration-items";

export type DurableMockStart =
  | {
      ok: true;
      jobId: string;
      progress: { ready: number; promised: number };
      planned: number | null;
    }
  | { ok: false; status: number; error: string; credit?: Partial<CreditShortfall> };

type MockSpec = {
  prepId: string;
  preset?: MockLengthPreset;
  scope?: "all" | "topics";
  topicIds?: string[];
  durationMinutes?: number;
  isPremium: boolean;
  topicLabel?: string;
  questionCount?: number;
  twin?: boolean;
};

type Checkpoint = {
  ready: number;
  promised: number;
  items: MockExamQuestionDraft[];
  startedAt?: number;
  refunded?: boolean;
  refundPending?: boolean;
  retryNo?: number;
  blueprint?: MockExamBlueprint;
  prepTitle?: string;
  documentId?: string | null;
  topics?: Array<{ id: string; label: string; status: string | null; source_refs: unknown }>;
  blocks?: Record<string, string>;
  topicsAttempted?: string[];
  modelIndexes?: Record<string, number>;
  wave?: number;
  forced?: boolean;
};

function specOf(row: GenerationJobRow): MockSpec {
  const spec = row.spec ?? {};
  return {
    prepId: String(spec.prepId ?? row.prep_id ?? ""),
    preset: spec.preset as MockLengthPreset | undefined,
    scope: spec.scope as MockSpec["scope"],
    topicIds: Array.isArray(spec.topicIds) ? (spec.topicIds as string[]) : undefined,
    durationMinutes: typeof spec.durationMinutes === "number" ? spec.durationMinutes : undefined,
    isPremium: spec.isPremium === true,
    topicLabel: typeof spec.topicLabel === "string" ? spec.topicLabel : undefined,
    questionCount: typeof spec.questionCount === "number" ? spec.questionCount : undefined,
    ...(spec.twin === true ? { twin: true } : {}),
  };
}

function checkpointOf(row: GenerationJobRow): Checkpoint {
  const progress = row.progress ?? {};
  const items = Array.isArray(progress.items) ? (progress.items as MockExamQuestionDraft[]).filter(mockDraftHasAnswerKey) : [];
  return {
    ready: Array.isArray(progress.items) ? items.length : typeof progress.ready === "number" ? progress.ready : 0,
    promised: typeof progress.promised === "number" ? progress.promised : 0,
    items,
    startedAt: typeof progress.startedAt === "number" ? progress.startedAt : undefined,
    refunded: progress.refunded === true,
    refundPending: progress.refundPending === true,
    retryNo: typeof progress.retryNo === "number" ? progress.retryNo : 0,
    blueprint: progress.blueprint as MockExamBlueprint | undefined,
    prepTitle: typeof progress.prepTitle === "string" ? progress.prepTitle : undefined,
    documentId: typeof progress.documentId === "string" ? progress.documentId : progress.documentId === null ? null : undefined,
    topics: Array.isArray(progress.topics)
      ? (progress.topics as Checkpoint["topics"])
      : undefined,
    blocks: progress.blocks && typeof progress.blocks === "object" ? (progress.blocks as Record<string, string>) : undefined,
    topicsAttempted: Array.isArray(progress.topicsAttempted)
      ? progress.topicsAttempted.filter((item): item is string => typeof item === "string")
      : undefined,
    modelIndexes:
      progress.modelIndexes && typeof progress.modelIndexes === "object"
        ? Object.fromEntries(
            Object.entries(progress.modelIndexes as Record<string, unknown>).filter(
              (entry): entry is [string, number] => typeof entry[1] === "number",
            ),
          )
        : undefined,
    wave: typeof progress.wave === "number" ? progress.wave : 0,
    forced: progress.forced === true,
  };
}

function pending(row: GenerationJobRow): DurableMockStart {
  const checkpoint = checkpointOf(row);
  return {
    ok: true,
    jobId: row.id,
    progress: { ready: checkpoint.ready, promised: checkpoint.promised },
    planned: checkpoint.promised || null,
  };
}

function toPure(row: GenerationJobRow, checkpoint: Checkpoint, now: number): PureJob<MockExamQuestionDraft> {
  return {
    state: row.state,
    leaseUntil: null,
    chargeReservationId: row.charge_reservation_id,
    refunded: checkpoint.refunded === true,
    startedAt: checkpoint.startedAt && checkpoint.startedAt > 0 ? checkpoint.startedAt : now,
    attempts: row.attempts,
    ready: checkpoint.ready,
    promised: checkpoint.promised,
    items: checkpoint.items,
    resultRef: row.result_ref && row.result_ref !== "pending" ? row.result_ref : null,
    charges: row.charge_reservation_id ? 1 : 0,
  };
}

const REFUND_PENDING = { ok: false, status: 409, error: "refund_pending" } as const;
const CHARGE_LOCK_MS = 60_000;

// Başarısız iş önce kendi ayırma kimliğiyle kapatılır. Yalnızca doğrulanmış
// iade sonrasında o kimlik bırakılabilir. Eşzamanlı bir yeni denemeye dokunma.
async function settleFailed(service: SupabaseClient, row: GenerationJobRow): Promise<boolean> {
  if (!row.charge_reservation_id) return true;
  if (row.kind !== "mock_exam" || row.state !== "failed" || row.result_ref) return false;
  const settlement = await releaseVerifiedCredits(service, row.user_id, row.charge_reservation_id);
  const pendingRefund = settlement === "pending";
  const saved = await patchGenerationJob(service, row.id, {
    progress: { ...row.progress, refunded: settlement === "refunded", refundPending: pendingRefund },
    charge_reservation_id: pendingRefund ? row.charge_reservation_id : null,
  }, { userId: row.user_id, state: "failed", reservation: row.charge_reservation_id, noResult: true });
  return !pendingRefund && saved;
}

async function sweepFailed(service: SupabaseClient, userId?: string, prepId?: string): Promise<boolean> {
  let query = service.from("generation_jobs").select("*").eq("kind", "mock_exam")
    .eq("state", "failed").eq("progress->>refundPending", "true");
  if (userId && prepId) query = query.eq("user_id", userId).eq("prep_id", prepId);
  const { data, error } = await query.order("updated_at").limit(10);
  if (error || !Array.isArray(data)) return false;
  let complete = true;
  for (const row of data) {
    if (row.charge_reservation_id && !(await settleFailed(service, row as GenerationJobRow))) complete = false;
  }
  return complete && (data?.length ?? 0) < 10;
}

function chargeKeyFor(row: GenerationJobRow): string {
  const retry = checkpointOf(row).retryNo ?? 0;
  return `practice-exam:${specOf(row).prepId}:${row.user_id}:${row.id}` + (retry ? `:retry:${retry}` : "");
}

/** Kira varken yalnız kazanan istek kredi ayırır. Yazma yanıtı kaybolursa kimlik aynı anahtardan geri okunur. */
async function reserveJob(service: SupabaseClient, row: GenerationJobRow, leaseUntil: string): Promise<DurableMockStart> {
  const match = { state: "queued", leaseUntil, userId: row.user_id, reservation: null } as const;
  const charge = await reserveCredits(service, row.user_id, "PRACTICE_EXAM_GENERATE", chargeKeyFor(row));
  if (!charge.ok) {
    if (charge.reason !== "error" && charge.reason !== "operation_in_progress" && charge.reason !== "operation_completed") {
      await patchGenerationJob(service, row.id, { state: "failed", lease_until: null }, match);
    }
    return {
      ok: false, status: charge.reason === "insufficient_credits" ? 402 : 409,
      error: refusalCode(charge), credit: creditShortfallExtras(charge),
    };
  }
  const attached = await patchGenerationJob(service, row.id, {
    charge_reservation_id: charge.reservationId, lease_until: null,
  }, match);
  if (!attached) {
    const stored = await loadGenerationJob(service, row.id);
    if (stored?.charge_reservation_id !== charge.reservationId) {
      // Kira bitiminde pompa ayırmayı anahtarından bulacak. Durumu bilinmeyen iş için ikinci kesinti yok.
      return { ok: false, status: 503, error: "generation_failed" };
    }
  }
  return pending({ ...row, charge_reservation_id: charge.reservationId });
}

/** Tablo yoksa null. Varsa bekleyen iş; ikinci ücret yok. */
export async function startDurableMockExam(input: CreateMockExamInput): Promise<DurableMockStart | null> {
  // Geçici okuma hatası önceki işin olmadığını kanıtlamaz. Farklı bir
  // anahtarla ikinci kesinti yapabilecek yedek yolu yalnız tablo yoksa aç.
  const active = await findActivePrepJob(input.service, input.userId, input.prepId, "mock_exam");
  if (active === "unavailable") return { ok: false, status: 503, error: "generation_failed" };
  if (active === "missing") {
    console.info("generation_job", { event: "fallback", reason: "schema_missing" });
    return null;
  }
  const spec: MockSpec = {
    prepId: input.prepId,
    preset: input.preset,
    scope: input.scope,
    topicIds: input.topicIds,
    durationMinutes: input.durationMinutes,
    isPremium: input.isPremium,
    topicLabel: input.topicLabel,
    questionCount: input.questionCount,
    ...(input.twin ? { twin: true } : {}),
  };
  if (!(await sweepFailed(input.service, input.userId, input.prepId))) return REFUND_PENDING;
  if (active) {
    // Aynı ayarla süren iş sürdürülür. Başka uzunluk/kapsamla süren iş öğrencinin seçtiği kâğıt değil
    // (Paket A: "Kısa" seçen öğrenciye süren "Standart" işin 22 sorusu gidiyordu): iade edilip kapanır.
    if (mockExamSpecKey(specOf(active)) === mockExamSpecKey(spec)) return pending(active);
    if (!active.charge_reservation_id || active.result_ref) return { ok: false, status: 409, error: "generation_in_progress" };
    const failed = { ...active, state: "failed" as const, lease_until: null,
      progress: { ...active.progress, refunded: false, refundPending: true } };
    const closed = await patchGenerationJob(input.service, active.id, {
      state: failed.state, lease_until: null, progress: failed.progress,
    }, {
      userId: input.userId, state: active.state, updatedAt: active.updated_at, noResult: true,
      reservation: active.charge_reservation_id,
    });
    if (!closed || !(await settleFailed(input.service, failed))) return REFUND_PENDING;
  }
  const leaseUntil = new Date(Date.now() + CHARGE_LOCK_MS).toISOString();
  const inserted = await insertGenerationJob(input.service, {
    leaseUntil,
    userId: input.userId,
    prepId: input.prepId,
    kind: "mock_exam",
    spec,
  });
  if ("missing" in inserted) {
    console.info("generation_job", { event: "fallback", reason: "schema_missing" });
    return null;
  }
  if ("duplicate" in inserted) {
    const again = await findActivePrepJob(input.service, input.userId, input.prepId, "mock_exam");
    if (again && typeof again !== "string") {
      return mockExamSpecKey(specOf(again)) === mockExamSpecKey(spec)
        ? pending(again) : { ok: false, status: 409, error: "generation_in_progress" };
    }
    return { ok: false, status: 503, error: "generation_failed" };
  }
  // INSERT sunucuda başarılı olup yalnız yanıt kaybolmuş olabilir.
  if ("error" in inserted) return { ok: false, status: 503, error: "generation_failed" };

  return reserveJob(input.service, inserted.row, leaseUntil);
}

function appOrigin(): string | null {
  const explicit = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "");
  if (explicit) return explicit;
  const vercel = process.env.VERCEL_URL?.replace(/\/$/, "");
  if (!vercel) return null;
  return vercel.startsWith("http") ? vercel : `https://${vercel}`;
}

function kickTick(): void {
  const secret = process.env.CRON_SECRET;
  const origin = appOrigin();
  if (!secret || !origin) return;
  void fetch(`${origin}/api/jobs/tick`, {
    method: "POST",
    headers: { Authorization: `Bearer ${secret}` },
  }).catch(() => undefined);
}

export async function pumpMockExamJob(service: SupabaseClient, jobId: string, signal?: AbortSignal): Promise<void> {
  const existing = await loadGenerationJob(service, jobId);
  if (!existing || existing.kind !== "mock_exam") return;
  if (existing.state === "done") return;
  if (existing.state === "failed") {
    if (existing.progress?.refundPending === true) await settleFailed(service, existing);
    return;
  }
  const now = Date.now();
  const claimed = await claimGenerationJob(service, jobId, now);
  if (!claimed) return;

  if (!claimed.row.charge_reservation_id) {
    const previous = await service.from("credit_reservations").select("id,status")
      .eq("user_id", claimed.row.user_id).eq("idempotency_key", chargeKeyFor(claimed.row)).maybeSingle();
    if (previous.error) return;
    if (!previous.data || previous.data.status !== "pending") {
      await patchGenerationJob(service, jobId, { state: "failed", lease_until: null }, { leaseUntil: claimed.leaseUntil });
      return;
    }
    const restored = await patchGenerationJob(service, jobId, { charge_reservation_id: previous.data.id },
      { leaseUntil: claimed.leaseUntil, reservation: null });
    if (!restored) return;
    claimed.row.charge_reservation_id = previous.data.id;
  }
  const checkpoint = checkpointOf(claimed.row);
  const spec = specOf(claimed.row);
  const stash: Checkpoint = { ...checkpoint };
  if (!stash.startedAt) stash.startedAt = checkpoint.startedAt && checkpoint.startedAt > 0 ? checkpoint.startedAt : now;
  const pure = toPure(claimed.row, { ...checkpoint, startedAt: stash.startedAt }, now);
  const reservationId = claimed.row.charge_reservation_id;
  let stopJob = false;

  let next = await pumpJob(pure, {
    now,
    budgetMs: MOCK_EXAM_BUDGET_MS,
    generate: async (items) => {
      const fresh = await loadGenerationJob(service, jobId);
      if (fresh?.result_ref && fresh.result_ref !== "pending") {
        if (reservationId) await commitCredits(service, reservationId).catch(() => undefined);
        return { items, done: true, resultRef: fresh.result_ref, promised: checkpointOf(fresh).promised || undefined };
      }
      if (!reservationId) throw new Error("missing_reservation");
      let blueprint = stash.blueprint;
      let topics = stash.topics;
      let prepTitle = stash.prepTitle;
      let documentId = stash.documentId ?? null;
      let blocks = stash.blocks;
      if (!blueprint || !topics || !prepTitle) {
        const planned = await planMockExam({
          service,
          userId: claimed.row.user_id,
          isPremium: spec.isPremium,
          prepId: spec.prepId,
          preset: spec.preset,
          scope: spec.scope,
          topicIds: spec.topicIds,
          durationMinutes: spec.durationMinutes,
          topicLabel: spec.topicLabel,
          questionCount: spec.questionCount,
          twin: spec.twin,
        });
        if (!planned.ok) throw new Error(planned.error);
        blueprint = planned.plan.blueprint;
        topics = planned.plan.topics;
        prepTitle = planned.plan.prepTitle;
        documentId = planned.plan.documentId;
        blocks = Object.fromEntries(planned.plan.blocks);
        stash.blueprint = blueprint;
        stash.topics = topics;
        stash.prepTitle = prepTitle;
        stash.documentId = documentId;
        stash.blocks = blocks;
        stash.promised = blueprint.questionCount;
      }
      const abort = new AbortController();
      const onAbort = () => abort.abort();
      signal?.addEventListener("abort", onAbort, { once: true });
      let assembled: Awaited<ReturnType<typeof assembleMockExamQuestions>>;
      // Yeni kâğıt eski kâğıtların kalıbını tekrar etmez (3 Aralık 2026, kural D); okuma düşerse boş, istem değişmez.
      const previousQuestions = await loadPreviousMockQuestions(service, { userId: claimed.row.user_id, prepId: spec.prepId });
      try {
        assembled = await assembleMockExamQuestions({
          ...(previousQuestions.length ? { previousQuestions } : {}),
          service,
          userId: claimed.row.user_id,
          isPremium: spec.isPremium,
          prepTitle,
          documentId,
          topics,
          blueprint,
          reservationId,
          chargeKey: chargeKeyFor(claimed.row),
          prior: items,
          maxWaves: 1,
          examId: jobId,
          wave: stash.wave ?? 0,
          startedAt: stash.startedAt,
          forced: stash.forced === true,
          blocks: blocks ? new Map(Object.entries(blocks)) : undefined,
          initialTopics: stash.topicsAttempted,
          modelIndexes: stash.modelIndexes,
          signal: abort.signal,
          onCheckpoint: async (snapshot) => {
            stash.items = snapshot.items;
            stash.topicsAttempted = snapshot.topicsAttempted;
            stash.ready = snapshot.items.length;
            if (typeof snapshot.wave === "number") stash.wave = snapshot.wave;
            const kept = await patchGenerationJob(
              service,
              jobId,
              { progress: { ...stash } },
              { leaseUntil: claimed.leaseUntil },
            );
            if (!kept) abort.abort();
          },
        });
      } finally {
        signal?.removeEventListener("abort", onAbort);
      }
      stash.items = assembled.questions;
      stash.topicsAttempted = assembled.topicsAttempted;
      stash.modelIndexes = assembled.modelIndexes;
      stash.wave = assembled.wave;
      stash.forced = assembled.forced;
      if (!assembled.ok) {
        if (assembled.forced && assembled.wave >= MOCK_EXAM_WAVE_CAP) stopJob = true;
        return { items: assembled.questions, done: false, promised: blueprint.questionCount };
      }
      const locked = await patchGenerationJob(
        service,
        jobId,
        { result_ref: "pending" },
        { leaseUntil: claimed.leaseUntil },
      );
      if (!locked) {
        const raced = await loadGenerationJob(service, jobId);
        if (raced?.result_ref && raced.result_ref !== "pending") {
          return { items: assembled.questions, done: true, resultRef: raced.result_ref, promised: blueprint.questionCount };
        }
        return { items: assembled.questions, done: false, promised: blueprint.questionCount };
      }
      const saved = await persistMockExam({
        service, reservationId,
        userId: claimed.row.user_id,
        prepId: spec.prepId,
        prepTitle,
        blueprint,
        questions: assembled.questions,
        slots: assembled.slots,
        scope: spec.scope,
        topicIds: spec.topicIds,
      });
      if (!saved.ok) {
        await patchGenerationJob(service, jobId, { result_ref: null }, { leaseUntil: claimed.leaseUntil });
        return { items: assembled.questions, done: false, promised: blueprint.questionCount };
      }
      await commitCredits(service, reservationId).catch(() => undefined);
      return { items: assembled.questions, done: true, resultRef: saved.examId, promised: blueprint.questionCount };
    },
    // Kira eşleşmeden iadeyi başlatma. Üretim sırasında kira el değiştirebilir.
    refund: () => undefined,
  });

  if (stopJob && next.state !== "done") next = { ...next, state: "failed", leaseUntil: null };

  const keptItems = stash.items.length >= next.items.length ? stash.items : next.items;
  const savedProgress: Checkpoint = {
    ...stash,
    ready: Math.max(next.ready, keptItems.length),
    promised: next.promised,
    items: keptItems,
    startedAt: next.startedAt,
    refunded: false,
    refundPending: next.state === "failed" && Boolean(next.chargeReservationId),
  };
  const wrote = await patchGenerationJob(
    service,
    jobId,
    {
      state: next.state,
      attempts: next.attempts,
      progress: savedProgress,
      result_ref: next.resultRef,
      // Parça bitti: kira düşsün, sıradaki istek aynı kaydı sürdürsün. Dalga sırasında kira CHUNK_LEASE_MS.
      lease_until: next.state === "running" ? new Date(Date.now()).toISOString() : null,
      charge_reservation_id: next.chargeReservationId,
    },
    { leaseUntil: claimed.leaseUntil },
  );
  if (wrote && savedProgress.refundPending) {
    await settleFailed(service, { ...claimed.row, state: "failed", result_ref: next.resultRef, progress: savedProgress });
  }
  if (wrote && next.state === "running") kickTick();
}

/** Günlük cron ve /api/jobs/tick. Tablo yoksa 0; cron düşmez. */
export async function pumpDueGenerationJobs(service: SupabaseClient, limit = 8): Promise<number> {
  if (!(await generationJobsReady(service))) return 0;
  await sweepFailed(service);
  const due = await listDueGenerationJobs(service, limit);
  let pumped = 0;
  for (const row of due) {
    if (row.kind !== "mock_exam") continue;
    await pumpMockExamJob(service, row.id);
    pumped += 1;
  }
  return pumped;
}

/** Başarısız işi aynı belirtimle yeniden sıraya alır. Önceki ayrılış iade edilmiştir. */
export async function retryGenerationJob(
  service: SupabaseClient,
  userId: string,
  jobId: string,
): Promise<DurableMockStart | { ok: false; status: number; error: string }> {
  const row = await loadGenerationJob(service, jobId);
  if (!row || row.user_id !== userId || row.kind !== "mock_exam") return { ok: false, status: 404, error: "not_found" };
  if (row.state !== "failed") return pending(row);
  if (row.result_ref) return { ok: false, status: 409, error: "generation_in_progress" };
  if (row.charge_reservation_id && !(await settleFailed(service, row))) return REFUND_PENDING;
  const fresh = row.charge_reservation_id ? await loadGenerationJob(service, jobId) : row;
  if (!fresh || fresh.user_id !== userId || fresh.charge_reservation_id || fresh.state !== "failed") return REFUND_PENDING;
  const checkpoint = checkpointOf(fresh);
  const progress = { ...checkpoint, refunded: false, refundPending: false,
    startedAt: Date.now(), retryNo: (checkpoint.retryNo ?? 0) + 1 };
  const leaseUntil = new Date(Date.now() + CHARGE_LOCK_MS).toISOString();
  const cleared = await patchGenerationJob(service, jobId, {
    state: "queued", lease_until: leaseUntil, result_ref: null, progress,
  }, { state: "failed", updatedAt: fresh.updated_at, userId, reservation: null, noResult: true });
  if (!cleared) {
    const current = await loadGenerationJob(service, jobId);
    return current && current.user_id === userId && current.state !== "failed" ? pending(current)
      : { ok: false, status: 409, error: "generation_in_progress" };
  }
  return reserveJob(service, { ...fresh, state: "queued", progress, lease_until: leaseUntil }, leaseUntil);
}
