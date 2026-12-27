/**
 * Yazılı denemenin tablo-suz parçası.
 *
 * `generation_jobs` yokken deneme tek istekte yazılıyor, süre dolunca hiçbir şey
 * kalmıyor ve ekran sayacı sıfırdan başlıyordu. Parça biter bitmez kayıt
 * güncellenir; sonraki istek aynı kâğıdı sürdürür. Kısa liste yayımlanmaz.
 */
import { randomUUID } from "node:crypto";
import { JOB_BUDGET_MS } from "@/lib/learning/generation-job";

export const FALLBACK_LEASE_MS = 330_000;
export const PUBLISHED_GRACE_MS = 120_000;

export type FallbackRecord<T> = {
  id: string;
  prepKey: string;
  items: T[];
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
  /** Bu kâğıtta biten dalga. Eski kayıtlarda yoksa 0. */
  wave?: number;
  /** Dalga tavanından sonraki zorlamalı doldurma denendi. */
  forced?: boolean;
  failError: string | null;
};

export type FallbackStore<T> = {
  findActive(prepKey: string, now: number): Promise<FallbackRecord<T> | null>;
  load(id: string): Promise<FallbackRecord<T> | null>;
  create(row: FallbackRecord<T>): Promise<FallbackRecord<T> | { ok: false; status: number; error: string }>;
  save(id: string, patch: Partial<FallbackRecord<T>>): Promise<void>;
  acquire(id: string, now: number, leaseMs: number, token: string): Promise<boolean>;
};

export type ChunkProgress = { done: number; total: number; resumeId: string; label?: string | null };

export type ChunkOutcome =
  | {
      ok: true;
      resumeId: string;
      examId: string | null;
      topicsReady: number;
      topicTotal: number;
      promised: number;
      done: boolean;
      running: boolean;
    }
  | { ok: false; status: number; error: string; resumeId?: string };

export function emptyFallback<T>(prepKey: string, now: number): FallbackRecord<T> {
  return {
    id: "",
    prepKey,
    items: [],
    topicsAttempted: [],
    topicTotal: 0,
    promised: 0,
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
    failError: null,
  };
}

export function topicsReadyOf(record: { topicsAttempted: string[]; topicTotal: number }): number {
  if (record.topicTotal <= 0) return record.topicsAttempted.length;
  return Math.min(record.topicTotal, new Set(record.topicsAttempted).size);
}

function isCreateError<T>(
  value: FallbackRecord<T> | { ok: false; status: number; error: string },
): value is { ok: false; status: number; error: string } {
  return "ok" in value && value.ok === false;
}

function outcomeOf<T>(record: FallbackRecord<T>, running: boolean, done: boolean): ChunkOutcome {
  const topicsReady = topicsReadyOf(record);
  return {
    ok: true,
    resumeId: record.id,
    examId: done ? record.examId : null,
    topicsReady,
    topicTotal: record.topicTotal,
    promised: record.promised,
    done,
    running,
  };
}

/**
 * Bir HTTP parçası. Kira duruyorsa üretim yok. Süre dolunca eldeki sorular kalır.
 * Bütçe bitince iade bir kez; sessiz yeniden istek yeni kâğıt açmaz.
 */
export async function pumpFallbackChunk<T>(input: {
  now: number;
  prepKey: string;
  resumeId?: string | null;
  explicitRetry?: boolean;
  store: FallbackStore<T>;
  budgetMs?: number;
  leaseMs?: number;
  /** İstek düşünce sıradaki konu başlamasın; biten konu kayıtta kalır. */
  signal?: AbortSignal;
  onProgress?: (progress: ChunkProgress) => void;
  charge: (record: FallbackRecord<T>) => Promise<{ ok: true; reservationId: string } | { ok: false; status: number; error: string }>;
  refund: (reservationId: string) => unknown;
  create: (seed: FallbackRecord<T>) => Promise<FallbackRecord<T> | { ok: false; status: number; error: string }>;
  runWave: (ctx: {
    record: FallbackRecord<T>;
    signal: AbortSignal;
    checkpoint: (patch: {
      items: T[];
      topicsAttempted: string[];
      modelIndexes?: Record<string, number>;
      wave?: number;
    }) => Promise<void>;
  }) => Promise<{
    items: T[];
    topicsAttempted: string[];
    done: boolean;
    promised?: number;
    topicTotal?: number;
    modelIndexes?: Record<string, number>;
    wave?: number;
    forced?: boolean;
    /** Tavan doldu ve zorlama da yetmedi. Yeni dalga açılmaz. */
    stopped?: boolean;
  }>;
  publish: (record: FallbackRecord<T>) => Promise<{ ok: true; examId: string } | { ok: false }>;
}): Promise<ChunkOutcome> {
  const budgetMs = input.budgetMs ?? JOB_BUDGET_MS;
  const leaseMs = input.leaseMs ?? FALLBACK_LEASE_MS;
  let record = input.resumeId ? await input.store.load(input.resumeId) : null;
  if (record && record.prepKey !== input.prepKey) record = null;
  if (!record) record = await input.store.findActive(input.prepKey, input.now);
  if (!record) {
    const created = await input.create(emptyFallback(input.prepKey, input.now));
    if (isCreateError(created)) return created;
    record = created;
  }
  if (record.examId) return outcomeOf(record, false, true);

  if (record.failed && !input.explicitRetry) {
    return { ok: false, status: 500, error: record.failError || "budget_exceeded", resumeId: record.id };
  }
  if (record.failed && input.explicitRetry && record.reservationId && !record.refunded) {
    if (!(await refundOnce(input.store, input.refund, record))) {
      return { ok: false, status: 409, error: "refund_pending", resumeId: record.id };
    }
  }
  if (record.failed && input.explicitRetry) {
    record = {
      ...record,
      failed: false,
      failError: null,
      refunded: false,
      startedAt: input.now,
      reservationId: null,
      wave: 0,
      forced: false,
    };
    await input.store.save(record.id, {
      failed: false,
      failError: null,
      refunded: false,
      startedAt: input.now,
      reservationId: null,
      wave: 0,
      forced: false,
    });
  }

  const token = randomUUID();
  const owned = await input.store.acquire(record.id, input.now, leaseMs, token);
  if (!owned) {
    const current = (await input.store.load(record.id)) ?? record;
    input.onProgress?.({ done: topicsReadyOf(current), total: current.topicTotal, resumeId: current.id });
    return outcomeOf(current, true, false);
  }
  record = (await input.store.load(record.id)) ?? { ...record, leaseToken: token, leaseUntil: input.now + leaseMs };

  if (!record.reservationId) {
    const charge = await input.charge(record);
    if (!charge.ok) {
      await input.store.save(record.id, { leaseUntil: 0, leaseToken: "" });
      // Hak yokken satır kilitlenmez. Sonraki istek aynı kâğıda yeniden ücret yazar.
      // Bütçe aşımı ayrı: o `failed` kalır, sessiz istek üretmez.
      return { ok: false, status: charge.status, error: charge.error, resumeId: record.id };
    }
    record = { ...record, reservationId: charge.reservationId, failed: false, failError: null };
    await input.store.save(record.id, { reservationId: charge.reservationId, failed: false, failError: null });
  }

  const report = (current: FallbackRecord<T>) => {
    input.onProgress?.({ done: topicsReadyOf(current), total: current.topicTotal, resumeId: current.id });
  };
  report(record);

  if (record.startedAt > 0 && input.now - record.startedAt >= budgetMs) {
    if (record.promised > 0 && record.items.length >= record.promised) {
      const saved = await input.publish(record);
      if (saved.ok) {
        record = { ...record, examId: saved.examId, building: false, publishedAt: input.now, failed: false };
        await input.store.save(record.id, {
          examId: saved.examId,
          building: false,
          publishedAt: input.now,
          failed: false,
          leaseUntil: 0,
          leaseToken: "",
        });
        return outcomeOf(record, false, true);
      }
    }
    if (record.forced) {
      if (!(await refundOnce(input.store, input.refund, record))) {
        return { ok: false, status: 409, error: "refund_pending", resumeId: record.id };
      }
      return { ok: false, status: 500, error: "budget_exceeded", resumeId: record.id };
    }
  }
  if (input.signal?.aborted) {
    await input.store.save(record.id, { leaseUntil: 0, leaseToken: "" });
    return outcomeOf(record, false, false);
  }

  const abort = new AbortController();
  const onAbort = () => abort.abort();
  input.signal?.addEventListener("abort", onAbort, { once: true });
  let waveItems = record.items;
  let attempted = record.topicsAttempted;
  let done = false;
  let promised = record.promised;
  let topicTotal = record.topicTotal;
  let modelIndexes = record.modelIndexes;
  let buildWave = record.wave ?? 0;
  let forced = record.forced === true;
  let stopped = false;
  try {
    const wave = await input.runWave({
      record,
      signal: abort.signal,
      checkpoint: async (patch) => {
        const fresh = await input.store.load(record!.id);
        if (fresh && fresh.leaseToken && fresh.leaseToken !== token) {
          abort.abort();
          return;
        }
        waveItems = unionItems(fresh?.items ?? waveItems, patch.items);
        attempted = [...new Set([...(fresh?.topicsAttempted ?? attempted), ...patch.topicsAttempted])];
        modelIndexes = { ...(fresh?.modelIndexes ?? modelIndexes), ...(patch.modelIndexes ?? {}) };
        if (typeof patch.wave === "number") buildWave = patch.wave;
        await input.store.save(record!.id, {
          items: waveItems,
          topicsAttempted: attempted,
          modelIndexes,
          wave: buildWave,
          leaseToken: token,
        });
        report({ ...record!, items: waveItems, topicsAttempted: attempted, modelIndexes });
      },
    });
    waveItems = wave.items;
    attempted = wave.topicsAttempted;
    done = wave.done;
    if (wave.promised && wave.promised > 0) promised = wave.promised;
    if (wave.topicTotal && wave.topicTotal > 0) topicTotal = wave.topicTotal;
    if (wave.modelIndexes) modelIndexes = wave.modelIndexes;
    if (typeof wave.wave === "number") buildWave = wave.wave;
    if (wave.forced) forced = true;
    if (wave.stopped) stopped = true;
  } catch {
    const fresh = await input.store.load(record.id);
    if (fresh) {
      waveItems = fresh.items;
      attempted = fresh.topicsAttempted;
      modelIndexes = fresh.modelIndexes;
      if (typeof fresh.wave === "number") buildWave = fresh.wave;
      promised = fresh.promised || promised;
      topicTotal = fresh.topicTotal || topicTotal;
    }
    done = false;
  } finally {
    input.signal?.removeEventListener("abort", onAbort);
  }

  // İade veya yayın tamamlanmadan kilidi düşürme. Bu aralıkta başka
  // bir istek aynı ayırmayla üretime giremez.
  const lease = done || stopped ? {} : { leaseUntil: 0, leaseToken: "" };
  record = {
    ...record,
    items: waveItems,
    topicsAttempted: attempted,
    promised,
    topicTotal,
    modelIndexes,
    wave: buildWave,
    forced,
    ...lease,
  };
  await input.store.save(record.id, {
    items: waveItems,
    topicsAttempted: attempted,
    promised,
    topicTotal,
    modelIndexes,
    wave: buildWave,
    forced,
    ...lease,
  });
  report(record);

  if (stopped && !done) {
    const settled = await refundOnce(input.store, input.refund, record);
    return { ok: false, status: settled ? 500 : 409, error: settled ? "budget_exceeded" : "refund_pending", resumeId: record.id };
  }

  if (!done) return outcomeOf(record, false, false);

  const saved = await input.publish(record);
  if (!saved.ok) {
    await input.store.save(record.id, { leaseUntil: 0, leaseToken: "" });
    return outcomeOf(record, false, false);
  }
  record = { ...record, examId: saved.examId, building: false, publishedAt: input.now, failed: false };
  await input.store.save(record.id, {
    examId: saved.examId,
    building: false,
    publishedAt: input.now,
    failed: false,
    leaseUntil: 0,
  });
  return outcomeOf(record, false, true);
}

async function refundOnce<T>(
  store: FallbackStore<T>,
  refund: (reservationId: string) => unknown,
  record: FallbackRecord<T>,
): Promise<boolean> {
  let settled = true;
  let refunded = record.refunded;
  if (!refunded && record.reservationId) {
    // Yayını kapatıp kimliği kalıcılaştırmadan para hareketi yapma.
    await store.save(record.id, { failed: true, refunded: false, failError: "refund_pending" });
    // Üretim yolu doğrulanmış sonucu döner. Yanıt alınamazsa kimliği sonraki denemeye bırak.
    try {
      const state = await refund(record.reservationId);
      settled = state === "refunded" || state === "not_charged";
      refunded = state === "refunded";
    } catch { settled = false; }
  }
  await store.save(record.id, {
    refunded,
    failed: true,
    failError: settled ? "budget_exceeded" : "refund_pending",
    reservationId: settled ? null : record.reservationId,
    leaseUntil: 0,
    leaseToken: "",
    building: true,
  });
  return settled;
}

function unionItems<T>(left: T[], right: T[]): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const item of [...left, ...right]) {
    const key = JSON.stringify(item);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(item);
  }
  return out;
}
