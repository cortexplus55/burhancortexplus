/**
 * `generation_jobs` yokken yazılı deneme `practice_exams.blueprint` içinde sürer.
 *
 * Sorular kapıdan geçene kadar `practice_exam_questions`'a yazılmaz. İstek düşünce
 * biten konular kalır; sonraki istek aynı satırı sürdürür, sayaç sıfırdan başlamaz.
 */
import "server-only";
import { examReviewDigest } from "./independent-review";
import { originalForPlan } from "./source-originality";
import { mockDraftHasAnswerKey } from "./publication-key";
import { singleChoiceSlots } from "./blueprint";
import type { SupabaseClient } from "@supabase/supabase-js";
import { releaseVerifiedCredits } from "@/lib/credits/settlement";
import { commitCredits, refusalCode, reserveCredits } from "@/lib/credits/service";
import type { DeliveryItem } from "@/lib/learning/deliverable";
import {
  EXAM_BUILD_VERSION,
  MOCK_EXAM_BUDGET_MS,
  MOCK_EXAM_WAVE_CAP,
  STALE_CHECKPOINT_MS,
  checkpointDecision,
  countAccepted,
  nextCheckpointAction,
  publishReady,
  slotsFromPlan,
  topicCountsMatch,
} from "@/lib/learning/exam-assembly";
import type { MockExamBlueprint, MockExamQuestionDraft, MockLengthPreset } from "@/lib/learning/mock-exam";
import {
  assembleMockExamQuestions,
  insertMockExamQuestions,
  planMockExam,
  type CreateMockExamInput,
} from "@/lib/learning/mock-exam/create";
import {
  PUBLISHED_GRACE_MS,
  pumpFallbackChunk,
  type ChunkOutcome,
  type ChunkProgress,
  type FallbackRecord,
  type FallbackStore,
} from "@/lib/learning/mock-exam/fallback-chunk";

type TopicRow = { id: string; label: string; status: string | null; source_refs: unknown };

type StoredBuild = {
  v: number;
  prepKey: string;
  specKey: string;
  items: MockExamQuestionDraft[];
  topicsAttempted: string[];
  topicTotal: number;
  promised: number;
  reservationId: string | null;
  startedAt: number;
  leaseUntil: number;
  leaseToken: string;
  refunded: boolean;
  failed: boolean;
  building: boolean;
  examId: string | null;
  publishedAt: number | null;
  modelIndexes: Record<string, number>;
  wave: number;
  forced: boolean;
  failError: string | null;
  attempts: number;
  prepTitle: string;
  documentId: string | null;
  topics: TopicRow[];
  plan: MockExamBlueprint | null;
  blocks: Record<string, string>;
  scope: "all" | "topics" | null;
  topicIds: string[] | null;
  userId: string;
  prepId: string;
};

export type FallbackExamInput = Omit<CreateMockExamInput, "onProgress"> & {
  resumeId?: string | null;
  explicitRetry?: boolean;
  signal?: AbortSignal;
  onProgress?: (progress: ChunkProgress) => void;
};

const LOOKBACK_MS = 2 * 24 * 60 * 60 * 1000;

export function mockExamSpecKey(input: {
  preset?: MockLengthPreset;
  scope?: "all" | "topics";
  topicIds?: string[];
  durationMinutes?: number;
  topicLabel?: string;
  questionCount?: number;
  twin?: boolean;
}): string {
  return JSON.stringify({
    preset: input.preset ?? null,
    scope: input.scope ?? "all",
    topicIds: [...(input.topicIds ?? [])].sort(),
    durationMinutes: input.durationMinutes ?? null,
    topicLabel: input.topicLabel ?? null,
    questionCount: input.questionCount ?? null,
    // İkiz sınav ayrı kâğıt; eski anahtarlar değişmesin diye yalnız açıkken yazılır.
    ...(input.twin ? { twin: true } : {}),
  });
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" ? (value as Record<string, unknown>) : null;
}

function readBuild(blueprint: unknown): StoredBuild | null {
  const host = asRecord(blueprint);
  const raw = asRecord(host?.cpBuild);
  if (!raw || typeof raw.v !== "number" || typeof raw.prepKey !== "string") return null;
  const plan = asRecord(raw.plan) as MockExamBlueprint | null;
  return {
    v: raw.v,
    prepKey: raw.prepKey,
    specKey: typeof raw.specKey === "string" ? raw.specKey : "",
    items: Array.isArray(raw.items) ? (raw.items as MockExamQuestionDraft[]).filter(mockDraftHasAnswerKey).filter(originalForPlan(plan)) : [],
    topicsAttempted: Array.isArray(raw.topicsAttempted) ? raw.topicsAttempted.filter((item) => typeof item === "string") : [],
    topicTotal: typeof raw.topicTotal === "number" ? raw.topicTotal : 0,
    promised: typeof raw.promised === "number" ? raw.promised : 0,
    reservationId: typeof raw.reservationId === "string" ? raw.reservationId : null,
    startedAt: typeof raw.startedAt === "number" ? raw.startedAt : 0,
    leaseUntil: typeof raw.leaseUntil === "number" ? raw.leaseUntil : 0,
    leaseToken: typeof raw.leaseToken === "string" ? raw.leaseToken : "",
    refunded: raw.refunded === true,
    failed: raw.failed === true,
    building: raw.building !== false,
    examId: typeof raw.examId === "string" ? raw.examId : null,
    publishedAt: typeof raw.publishedAt === "number" ? raw.publishedAt : null,
    modelIndexes: (() => {
      const indexes = asRecord(raw.modelIndexes);
      return indexes
        ? Object.fromEntries(Object.entries(indexes).filter((entry): entry is [string, number] => typeof entry[1] === "number"))
        : {};
    })(),
    wave: typeof raw.wave === "number" ? raw.wave : 0,
    forced: raw.forced === true,
    failError: typeof raw.failError === "string" ? raw.failError : null,
    attempts: typeof raw.attempts === "number" ? raw.attempts : 0,
    prepTitle: typeof raw.prepTitle === "string" ? raw.prepTitle : "",
    documentId: typeof raw.documentId === "string" ? raw.documentId : raw.documentId === null ? null : null,
    topics: Array.isArray(raw.topics) ? (raw.topics as TopicRow[]) : [],
    plan: plan && Array.isArray(plan.slots) ? { ...plan, slots: singleChoiceSlots(plan.slots) } : plan,
    blocks: (() => {
      const blocks = asRecord(raw.blocks);
      return blocks
        ? Object.fromEntries(Object.entries(blocks).filter((entry): entry is [string, string] => typeof entry[1] === "string"))
        : {};
    })(),
    scope: raw.scope === "topics" ? "topics" : raw.scope === "all" ? "all" : null,
    topicIds: Array.isArray(raw.topicIds) ? raw.topicIds.filter((item): item is string => typeof item === "string") : null,
    userId: typeof raw.userId === "string" ? raw.userId : "",
    prepId: typeof raw.prepId === "string" ? raw.prepId : "",
  };
}

function pack(build: StoredBuild): Record<string, unknown> {
  const plan = build.plan ?? {
    preset: "standard" as const,
    questionCount: build.promised,
    durationMinutes: 40,
    slots: [],
    formatSummary: null,
    fromSyllabus: false,
    allocation: [],
    allowNumeric: false,
  };
  return { ...plan, cpBuild: build, ...(!build.building && !build.failed && !build.refunded && build.reservationId
    ? { cpQuestionCharge: { policy: "equal-v1", reservationId: build.reservationId } } : {}) };
}

function toRecord(id: string, build: StoredBuild): FallbackRecord<MockExamQuestionDraft> {
  return {
    id,
    prepKey: build.prepKey,
    items: build.items,
    topicsAttempted: build.topicsAttempted,
    topicTotal: build.topicTotal,
    promised: build.promised,
    reservationId: build.reservationId,
    startedAt: build.startedAt,
    leaseUntil: build.leaseUntil,
    leaseToken: build.leaseToken,
    refunded: build.refunded,
    failed: build.failed,
    building: build.building,
    examId: build.examId,
    publishedAt: build.publishedAt,
    modelIndexes: build.modelIndexes,
    wave: build.wave,
    forced: build.forced,
    failError: build.failError,
  };
}

function unionItems(left: MockExamQuestionDraft[], right: MockExamQuestionDraft[]): MockExamQuestionDraft[] {
  const seen = new Set<string>();
  const out: MockExamQuestionDraft[] = [];
  for (const item of [...left, ...right]) {
    const key = JSON.stringify(item);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(item);
  }
  return out;
}

function applyPatch(current: StoredBuild, patch: Partial<FallbackRecord<MockExamQuestionDraft>>): StoredBuild {
  const items = patch.items ? unionItems(current.items, patch.items) : current.items;
  const topicsAttempted = patch.topicsAttempted
    ? [...new Set([...current.topicsAttempted, ...patch.topicsAttempted])]
    : current.topicsAttempted;
  return {
    ...current,
    ...patch,
    items,
    topicsAttempted,
    modelIndexes: patch.modelIndexes ? { ...current.modelIndexes, ...patch.modelIndexes } : current.modelIndexes,
    plan: current.plan,
    topics: current.topics,
    blocks: current.blocks,
    specKey: current.specKey,
    prepKey: current.prepKey,
    userId: current.userId,
    prepId: current.prepId,
    attempts: current.attempts,
    scope: current.scope,
    topicIds: current.topicIds,
    prepTitle: current.prepTitle,
    documentId: current.documentId,
  };
}

// Okunamayan taslak yeni bir üretim ve yeni bir ücret başlatmamalı.
export class MockBuildReadError extends Error {}

async function listRecent(
  service: SupabaseClient,
  userId: string,
  prepId: string,
  now: number,
): Promise<Array<{ id: string; build: StoredBuild }>> {
  const since = new Date(now - LOOKBACK_MS).toISOString();
  const { data, error } = await service
    .from("practice_exams")
    .select("id, blueprint, created_at")
    .eq("user_id", userId)
    .eq("exam_prep_id", prepId)
    .gte("created_at", since)
    .order("created_at", { ascending: false })
    .limit(20);
  if (error || !Array.isArray(data)) throw new MockBuildReadError("mock_build_list_failed");
  const rows: Array<{ id: string; build: StoredBuild }> = [];
  for (const row of data) {
    const build = readBuild(row.blueprint);
    if (!build || typeof row.id !== "string") continue;
    rows.push({ id: row.id, build });
  }
  return rows;
}

async function loadStored(service: SupabaseClient, id: string, userId: string, prepId: string): Promise<StoredBuild | null> {
  const { data, error } = await service
    .from("practice_exams")
    .select("id, user_id, exam_prep_id, blueprint")
    .eq("id", id)
    .maybeSingle();
  if (error) throw new MockBuildReadError("mock_build_read_failed");
  if (!data) return null;
  if (data.user_id !== userId || data.exam_prep_id !== prepId) return null;
  return readBuild(data.blueprint);
}

/** Yayın, iade ve yeni deneme aynı sürümde tek bir koşullu yazmayla yarışır. */
async function writeBuild(
  service: SupabaseClient, userId: string, id: string, previous: StoredBuild, next: StoredBuild,
): Promise<boolean> {
  let query = service.from("practice_exams").update({ blueprint: pack(next) })
    .eq("id", id).eq("user_id", userId)
    .eq("blueprint->cpBuild->>building", "true")
    .eq("blueprint->cpBuild->>failed", String(previous.failed))
    .eq("blueprint->cpBuild->>startedAt", String(previous.startedAt))
    .eq("blueprint->cpBuild->>leaseToken", previous.leaseToken)
    .eq("blueprint->cpBuild->>leaseUntil", String(previous.leaseUntil));
  query = previous.reservationId ? query.eq("blueprint->cpBuild->>reservationId", previous.reservationId)
    : query.is("blueprint->cpBuild->>reservationId", null);
  const { data, error } = await query.select("id");
  return !error && Boolean(data?.length);
}

function draftView(question: MockExamQuestionDraft): DeliveryItem {
  return {
    topicId: question.topicId,
    topicLabel: question.topicLabel,
    type: question.type,
    text: question.text,
    options: question.options,
    correctAnswers: question.correctAnswers,
    explanation: question.explanation,
    sourceLabel: question.source?.label,
  };
}

function slotsForBuild(build: StoredBuild) {
  const promised = build.promised || build.plan?.questionCount || 0;
  if (build.plan && promised > 0) {
    return slotsFromPlan({
      questionCount: promised,
      slots: build.plan.slots,
      allocation: build.plan.allocation,
    });
  }
  return slotsFromPlan({ questionCount: promised, slots: [], allocation: [] });
}

function buildIsFresh(build: StoredBuild, now: number): boolean {
  if (!build.building || build.examId) return false;
  return (
    checkpointDecision({
      version: build.v,
      startedAt: build.startedAt,
      now,
      accepted: build.items.length,
      promised: build.promised,
    }) === "resume"
  );
}

function activeRow(row: { id: string; build: StoredBuild }, prepKey: string, now: number): boolean {
  if (row.build.prepKey !== prepKey) return false;
  if (buildIsFresh(row.build, now)) return true;
  return Boolean(row.build.examId && row.build.publishedAt && now - row.build.publishedAt < PUBLISHED_GRACE_MS);
}

/** Aynı hazırlıkta süren ya da az önce yayımlanmış bir kâğıt var. İkinci ücret açılmasın. */
export async function hasInFlightMockBuild(
  service: SupabaseClient,
  userId: string,
  prepId: string,
  now = Date.now(),
): Promise<boolean> {
  const rows = await listRecent(service, userId, prepId, now);
  return rows.some((row) => {
    if (buildIsFresh(row.build, now)) return true;
    return Boolean(row.build.examId && row.build.publishedAt && now - row.build.publishedAt < PUBLISHED_GRACE_MS);
  });
}

async function reserveMockExam(
  service: SupabaseClient,
  userId: string,
  key: string,
): Promise<{ ok: true; reservationId: string } | { ok: false; status: number; error: string }> {
  const charge = await reserveCredits(service, userId, "PRACTICE_EXAM_GENERATE", key);
  if (charge.ok) return { ok: true, reservationId: charge.reservationId };
  if (charge.reason === "operation_in_progress" || charge.reason === "operation_completed") {
    const { data } = await service
      .from("credit_reservations")
      .select("id, status")
      .eq("user_id", userId)
      .eq("idempotency_key", key)
      .maybeSingle();
    const status = data?.status;
    if (typeof data?.id === "string" && (status === "pending" || status === "committed")) {
      return { ok: true, reservationId: data.id };
    }
  }
  return {
    ok: false,
    status: charge.reason === "insufficient_credits" ? 402 : 409,
    error: refusalCode(charge),
  };
}

function examStore(
  service: SupabaseClient,
  scope: { userId: string; prepId: string; prepKey: string },
): FallbackStore<MockExamQuestionDraft> {
  let ownerToken: string | null = null;
  return {
    async findActive(prepKey, now) {
      const rows = await listRecent(service, scope.userId, scope.prepId, now);
      const hit = rows.find((row) => activeRow(row, prepKey, now));
      return hit ? toRecord(hit.id, hit.build) : null;
    },
    async load(id) {
      const build = await loadStored(service, id, scope.userId, scope.prepId);
      return build ? toRecord(id, build) : null;
    },
    async create() {
      return { ok: false, status: 500, error: "generation_failed" };
    },
    async save(id, patch) {
      const current = await loadStored(service, id, scope.userId, scope.prepId);
      // Yayın zaten tamamlandıysa eski bir dalga kaydı tekrar açamaz.
      if (current?.examId && !current.building && patch.examId === current.examId) return;
      if (!current?.building || !ownerToken || current.leaseToken !== ownerToken ||
          !(await writeBuild(service, scope.userId, id, current, applyPatch(current, patch)))) {
        throw new Error("mock_exam_lease_lost");
      }
    },
    async acquire(id, now, leaseMs, token) {
      const current = await loadStored(service, id, scope.userId, scope.prepId);
      if (!current?.building || current.failed || current.examId || current.prepKey !== scope.prepKey) return false;
      if (current.leaseUntil > now && current.leaseToken) return false;
      const won = await writeBuild(service, scope.userId, id, current, {
        ...current, leaseUntil: now + leaseMs, leaseToken: token,
      });
      if (won) ownerToken = token;
      return won;
    },
  };
}

// Tamamlanmamış iadeyi kayıtta tut. Aynı kâğıdın daha yeni bir ayırması
// ortaya çıktıysa önceki isteğin kapanış yazısı onu ezemez.
async function closeBuild(
  service: SupabaseClient, userId: string, id: string, build: StoredBuild,
  reason: "abandoned" | "stale" | "budget_exceeded",
): Promise<boolean> {
  // Önce yayına kapat. Koşul kaybedilirse iade RPC'sine hiç dokunma.
  const closed = {
    ...build, failed: true, building: Boolean(build.reservationId) || reason !== "abandoned",
    failError: build.reservationId ? "refund_pending" : reason,
    leaseUntil: 0, leaseToken: reason,
  };
  if (!(await writeBuild(service, userId, id, build, closed))) return false;
  if (!build.reservationId) return true;
  const settlement = await releaseVerifiedCredits(service, userId, build.reservationId);
  if (settlement === "pending") return false;
  return writeBuild(service, userId, id, closed, {
    ...closed, building: reason !== "abandoned", failError: reason,
    refunded: settlement === "refunded", reservationId: null,
  });
}

async function abandonOtherSpecs(
  service: SupabaseClient,
  userId: string,
  prepId: string,
  specKey: string,
  now: number,
): Promise<boolean> {
  const rows = await listRecent(service, userId, prepId, now);
  for (const row of rows) {
    if (!row.build.building || row.build.examId || row.build.specKey === specKey) continue;
    if (row.build.leaseToken && row.build.leaseUntil > now) return false;
    if (!(await closeBuild(service, userId, row.id, row.build, "abandoned"))) return false;
  }
  return true;
}

async function createExam(
  input: FallbackExamInput,
  prepKey: string,
  specKey: string,
  now: number,
): Promise<FallbackRecord<MockExamQuestionDraft> | { ok: false; status: number; error: string }> {
  const planned = await planMockExam({
    service: input.service,
    userId: input.userId,
    isPremium: input.isPremium,
    prepId: input.prepId,
    preset: input.preset,
    scope: input.scope,
    topicIds: input.topicIds,
    durationMinutes: input.durationMinutes,
    topicLabel: input.topicLabel,
    questionCount: input.questionCount,
    twin: input.twin,
  });
  if (!planned.ok) return planned;
  const allocation = planned.plan.blueprint.allocation.filter((row) => row.count > 0);
  const build: StoredBuild = {
    v: EXAM_BUILD_VERSION,
    prepKey,
    specKey,
    items: [],
    topicsAttempted: [],
    topicTotal: allocation.length,
    promised: planned.plan.blueprint.questionCount,
    reservationId: null,
    startedAt: now,
    leaseUntil: 0,
    leaseToken: "",
    refunded: false,
    failed: false,
    building: true,
    examId: null,
    publishedAt: null,
    modelIndexes: {},
    wave: 0,
    forced: false,
    failError: null,
    attempts: 0,
    prepTitle: planned.plan.prepTitle,
    documentId: planned.plan.documentId,
    topics: planned.plan.topics,
    plan: planned.plan.blueprint,
    blocks: Object.fromEntries(planned.plan.blocks),
    scope: input.scope ?? "all",
    topicIds: input.topicIds ?? null,
    userId: input.userId,
    prepId: input.prepId,
  };
  const { data, error } = await input.service
    .from("practice_exams")
    .insert({
      user_id: input.userId,
      title: `${planned.plan.prepTitle} · yazılı deneme`,
      duration_minutes: planned.plan.blueprint.durationMinutes,
      exam_prep_id: input.prepId,
      blueprint: pack(build),
      scope: input.scope ?? "all",
      topic_ids: input.topicIds ?? null,
    })
    .select("id")
    .single();
  if (error || !data || typeof data.id !== "string") return { ok: false, status: 500, error: "generation_failed" };
  return toRecord(data.id, build);
}

async function publishExam(
  input: { service: SupabaseClient; userId: string; prepId: string },
  record: FallbackRecord<MockExamQuestionDraft>,
  options?: { allowFailed?: boolean },
): Promise<{ ok: true; examId: string } | { ok: false }> {
  const stored = await loadStored(input.service, record.id, input.userId, input.prepId);
  if (!stored || !stored.building) return { ok: false };
  if (stored.failed && (!options?.allowFailed || stored.reservationId || stored.refunded)) return { ok: false };
  if (record.leaseToken !== stored.leaseToken || record.reservationId !== stored.reservationId) return { ok: false };
  if (stored.examId) return { ok: true, examId: stored.examId };
  const bag = (record.items.length ? record.items : stored.items)
    .filter(mockDraftHasAnswerKey).filter(originalForPlan(stored.plan));
  const paper = publishReady(slotsForBuild({ ...stored, promised: record.promised || stored.promised }), bag, draftView);
  if (!paper.ok) return { ok: false };
  const questions = paper.items.map((item, index) => ({
    ...item,
    points: paper.slots[index]?.points ?? item.points,
  }));
  if (record.promised < 1 || questions.length !== record.promised) return { ok: false };
  if (stored.plan && !topicCountsMatch(stored.plan.allocation, questions)) return { ok: false };
  const { count, error, data: existing } = await input.service
    .from("practice_exam_questions")
    .select("question_type,question_text,options,correct_answer,correct_answers,explanation,option_why", { count: "exact" })
    .eq("exam_id", record.id);
  if (error) return { ok: false };
  // Yazma ile yayımlama arasında kesilen eski işte yalnız sayı yetmez.
  // Kayıtlı anahtarın elenmiş bir soruya ait olmasına izin verme.
  if ((count ?? 0) >= record.promised) {
    if (count !== record.promised || existing?.length !== count) return { ok: false };
    const validated = new Map(questions.map(item => [item.text, item]));
    for (const row of existing) {
      const item = validated.get(row.question_text);
      if (!item || item.type !== row.question_type) return { ok: false };
      validated.delete(item.text);
      if (item.type === "mcq") {
        if (!Array.isArray(row.correct_answers) || row.correct_answers.length !== 1 ||
          row.correct_answer !== item.correctAnswers[0] || row.correct_answers[0] !== row.correct_answer ||
          !Array.isArray(row.options) || !row.options.every((option: unknown) => typeof option === "string")) return { ok: false };
        const digest = examReviewDigest({
          text: row.question_text, options: row.options, explanation: row.explanation, optionWhy: row.option_why ?? [],
        }, row.correct_answer);
        if (item.examReview !== digest) return { ok: false };
      }
    }
  }
  if ((count ?? 0) > 0 && (count ?? 0) < record.promised) {
    const { error: deleteError } = await input.service.from("practice_exam_questions").delete().eq("exam_id", record.id);
    if (deleteError) return { ok: false };
  }
  if ((count ?? 0) < record.promised) {
    const inserted = await insertMockExamQuestions(input.service, record.id, questions);
    if (!inserted) return { ok: false };
  }
  const published: StoredBuild = {
    ...stored,
    v: EXAM_BUILD_VERSION,
    items: [],
    topics: [],
    blocks: {},
    building: false,
    failed: false,
    examId: record.id,
    publishedAt: Date.now(),
    leaseUntil: 0,
    leaseToken: "",
    failError: null,
    reservationId: stored.reservationId,
  };
  if (!(await writeBuild(input.service, input.userId, record.id, stored, published))) return { ok: false };
  if (stored.reservationId && !stored.refunded) await commitCredits(input.service, stored.reservationId).catch(() => undefined);
  return { ok: true, examId: record.id };
}

function logCheckpoint(fields: {
  action: string;
  version: number;
  accepted: number;
  promised: number;
  ageMs: number;
  examId: string;
}): void {
  console.info("mock_exam_checkpoint", { event: "recover", ...fields });
}

/**
 * Eski sürüm ya da 15 dakikayı geçmiş kayıt sürdürülmez.
 * Kabul edilen soru söz verilene yetiyorsa hemen yayımlanır; yetmiyorsa atılır.
 * Canlı kira bu kararı değiştirmez.
 */
export async function recoverStaleMockBuilds(input: {
  service: SupabaseClient;
  userId: string;
  prepId: string;
  resumeId?: string | null;
  now?: number;
  /** İstenen kâğıdın ayarları. Verilirse yalnız aynı ayarlı eski kâğıt yayımlanır. */
  specKey?: string;
}): Promise<
  | { kind: "published"; examId: string; planned: number; topicTotal: number; resumeId: string }
  | { kind: "cleared"; droppedResume: boolean }
  | { kind: "refund_pending"; droppedResume: false }
> {
  const now = input.now ?? Date.now();
  const rows = await listRecent(input.service, input.userId, input.prepId, now);
  let droppedResume = false;
  for (const row of rows) {
    if (!row.build.building || row.build.examId) continue;
    if (row.build.failed && row.build.reservationId) {
      if (!(await closeBuild(input.service, input.userId, row.id, row.build, "budget_exceeded"))) {
        return { kind: "refund_pending", droppedResume: false };
      }
      continue;
    }
    if (row.build.failed && row.build.refunded) continue;
    const slots = slotsForBuild(row.build);
    let decision = nextCheckpointAction({
      version: row.build.v,
      startedAt: row.build.startedAt,
      now,
      promised: row.build.promised,
      slots,
      items: row.build.items,
      read: draftView,
    });
    if (decision.action === "resume") continue;
    // Başka uzunluk/kapsamla kurulmuş eski kâğıt öğrencinin şimdi istediği kâğıt değil (Paket A): yayımlanmaz, atılır.
    if (decision.action === "publish" && input.specKey && row.build.specKey !== input.specKey) {
      decision = { action: "discard" };
    }
    const ageMs = row.build.startedAt > 0 ? now - row.build.startedAt : STALE_CHECKPOINT_MS + 1;
    logCheckpoint({
      action: decision.action,
      version: row.build.v,
      accepted: countAccepted(slots, row.build.items, draftView),
      promised: row.build.promised,
      ageMs,
      examId: row.id,
    });
    if (decision.action === "publish") {
      const published = await publishExam(input, toRecord(row.id, { ...row.build, failed: false, building: true }), {
        allowFailed: true,
      });
      if (published.ok) {
        return {
          kind: "published",
          examId: published.examId,
          planned: row.build.promised,
          topicTotal: row.build.topicTotal,
          resumeId: row.id,
        };
      }
      continue;
    }
    if (!(await closeBuild(input.service, input.userId, row.id, row.build, "stale"))) {
      return { kind: "refund_pending", droppedResume: false };
    }
    if (input.resumeId && input.resumeId === row.id) droppedResume = true;
  }
  return { kind: "cleared", droppedResume };
}

/** Tablo olsun olmasın: bir HTTP parçası, kayıt `practice_exams` satırında. */
export async function runFallbackMockExam(input: FallbackExamInput): Promise<ChunkOutcome> {
  try {
    return await runFallbackChunk(input);
  } catch (error) {
    if (!(error instanceof MockBuildReadError)) throw error;
    return { ok: false, status: 503, error: "generation_failed", resumeId: input.resumeId ?? undefined };
  }
}

async function runFallbackChunk(input: FallbackExamInput): Promise<ChunkOutcome> {
  const now = Date.now();
  const recovery = await recoverStaleMockBuilds({
    service: input.service,
    userId: input.userId,
    prepId: input.prepId,
    resumeId: input.resumeId,
    now,
    specKey: mockExamSpecKey(input),
  });
  if (recovery.kind === "refund_pending") return { ok: false, status: 409, error: "refund_pending" };
  if (recovery.kind === "published") {
    return {
      ok: true,
      resumeId: recovery.resumeId,
      examId: recovery.examId,
      topicsReady: recovery.topicTotal,
      topicTotal: recovery.topicTotal,
      promised: recovery.planned,
      done: true,
      running: false,
    };
  }
  const resumeId = recovery.droppedResume ? undefined : input.resumeId;
  const specKey = mockExamSpecKey(input);
  const prepKey = `${input.userId}:${input.prepId}:${specKey}`;
  if (input.explicitRetry && resumeId) {
    const stored = await loadStored(input.service, resumeId, input.userId, input.prepId);
    if (stored?.failed) {
      if (stored.reservationId || stored.prepKey !== prepKey) return { ok: false, status: 409, error: "refund_pending", resumeId };
      const reset: StoredBuild = {
        ...stored, attempts: stored.attempts + 1, reservationId: null, refunded: false, failed: false,
        failError: null, startedAt: now, forced: false, wave: 0, leaseUntil: 0, leaseToken: "",
      };
      const claim = await input.service.from("practice_exams").update({ blueprint: pack(reset) })
        .eq("user_id", input.userId).eq("id", resumeId).eq("exam_prep_id", input.prepId)
        .eq("blueprint->cpBuild->>failed", "true").is("blueprint->cpBuild->>reservationId", null)
        .eq("blueprint->cpBuild->>startedAt", String(stored.startedAt)).select("id");
      if (claim.error || !claim.data?.length) return { ok: false, status: 409, error: "generation_in_progress", resumeId };
    }
  } else if (!resumeId) {
    if (!(await abandonOtherSpecs(input.service, input.userId, input.prepId, specKey, now))) {
      return { ok: false, status: 409, error: "refund_pending" };
    }
  }
  const store = examStore(input.service, { userId: input.userId, prepId: input.prepId, prepKey });
  return pumpFallbackChunk({
    now,
    prepKey,
    resumeId,
    explicitRetry: false, // Tekrar, yukarıdaki koşullu yazmayla alındı.
    signal: input.signal,
    budgetMs: MOCK_EXAM_BUDGET_MS,
    store,
    onProgress: input.onProgress,
    charge: async (record) => {
      const stored = await loadStored(input.service, record.id, input.userId, input.prepId);
      if (!stored || stored.failed || stored.leaseToken !== record.leaseToken) {
        return { ok: false, status: 409, error: "generation_in_progress" };
      }
      const attempts = stored.attempts;
      const key =
        attempts > 0
          ? `practice-exam:${input.prepId}:${input.userId}:${record.id}:r${attempts}`
          : `practice-exam:${input.prepId}:${input.userId}:${record.id}`;
      return reserveMockExam(input.service, input.userId, key);
    },
    refund: (reservationId) => releaseVerifiedCredits(input.service, input.userId, reservationId),
    create: () => createExam(input, prepKey, specKey, now),
    runWave: async (ctx) => {
      const stored = await loadStored(input.service, ctx.record.id, input.userId, input.prepId);
      if (!stored?.plan || !stored.prepTitle) throw new Error("missing_plan");
      const assembled = await assembleMockExamQuestions({
        service: input.service,
        userId: input.userId,
        isPremium: input.isPremium,
        prepTitle: stored.prepTitle,
        documentId: stored.documentId,
        topics: stored.topics,
        blueprint: stored.plan,
        reservationId: ctx.record.reservationId ?? stored.reservationId ?? "",
        chargeKey: `practice-exam:${input.prepId}:${input.userId}:${ctx.record.id}` +
          (stored.attempts > 0 ? `:r${stored.attempts}` : ""),
        prior: ctx.record.items,
        maxWaves: 1,
        examId: ctx.record.id,
        wave: ctx.record.wave ?? 0,
        startedAt: ctx.record.startedAt,
        forced: ctx.record.forced === true,
        blocks: new Map(Object.entries(stored.blocks)),
        initialTopics: ctx.record.topicsAttempted,
        modelIndexes: ctx.record.modelIndexes,
        signal: ctx.signal,
        onCheckpoint: async (snapshot) => {
          await ctx.checkpoint({
            items: snapshot.items,
            topicsAttempted: snapshot.topicsAttempted,
            wave: snapshot.wave,
          });
        },
        onProgress: (progress) =>
          input.onProgress?.({
            done: progress.done,
            total: progress.total,
            resumeId: ctx.record.id,
            label: progress.label,
          }),
      });
      return {
        items: assembled.questions,
        topicsAttempted: assembled.topicsAttempted,
        done: assembled.ok,
        promised: assembled.planned,
        topicTotal: assembled.topicTotal,
        modelIndexes: assembled.modelIndexes,
        wave: assembled.wave,
        forced: assembled.forced,
        stopped: !assembled.ok && assembled.forced && assembled.wave >= MOCK_EXAM_WAVE_CAP,
      };
    },
    publish: (record) => publishExam(input, record),
  });
}

/**
 * Kirası düşmüş ve bütçesi bitmiş taslaklar. Model çağırmaz.
 * Süre içindeyse istemci aynı satırı sürdürür; bütçe bitince iade bir kez, sorular durur.
 */
export async function sweepAbandonedMockBuilds(service: SupabaseClient, now = Date.now()): Promise<number> {
  const since = new Date(now - LOOKBACK_MS).toISOString();
  const { data, error } = await service
    .from("practice_exams")
    .select("id, user_id, blueprint, created_at")
    .gte("created_at", since)
    .order("created_at", { ascending: false })
    .limit(100);
  if (error || !Array.isArray(data)) return 0;
  let swept = 0;
  for (const row of data) {
    if (swept >= 20) break;
    if (typeof row.id !== "string") continue;
    const build = readBuild(row.blueprint);
    if (!build?.building || build.examId || build.publishedAt) continue;
    const action = nextCheckpointAction({
      version: build.v,
      startedAt: build.startedAt,
      now,
      promised: build.promised,
      slots: slotsForBuild(build),
      items: build.items,
      read: draftView,
    });
    if (!build.failed && (action.action === "publish" || action.action === "resume")) continue;
    if (build.failed && !build.reservationId) continue;
    if (typeof row.user_id !== "string" || !(await closeBuild(service, row.user_id, row.id, build, "budget_exceeded"))) continue;
    swept += 1;
  }
  return swept;
}
