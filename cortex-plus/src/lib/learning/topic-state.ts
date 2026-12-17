/**
 * Hazırlık Motoru Aşama 6 (17 Aralık 2026): tek hazırlık puanı. Saf modül (sorgu yok, saat dışarıdan).
 *
 * Bir ünitenin (hazırlığın konu satırı) durumu tek sayıdır: 0-100 puan, üç durum ve açık zayıf noktalar.
 *
 *   taban     = ipucusuz doğruluk (mastery-policy.ts: kaynak ağırlıkları, 14 günlük yarılanma, son yanlış cezası)
 *               × kanıt payı (`policyConfidence`: kanıt yeterliyse 1, değilse ipucusuz cevap / 10)
 *   ceza      = açık yanılgı başına 10 puan, en çok 30
 *   puan      = taban − ceza (0-100)
 *   durum     = kanıt yoksa "başlanmadı"; puan ≥ 75 ve açık zayıf nokta yoksa "hazır"; değilse "çalışılıyor"
 *
 * Tek eşik 75'tir (`READY_SCORE`). Var olan 55 ("Gelişiyor" tabanı) ve 70 (hedef puan girilmemişse varsayılan hedef)
 * eşiklerine dokunulmaz; bu modül onları okumaz.
 *
 * Gölge mod: ekranlar bugünkü ölçüyü (`topicMasteryPercent`, adım kapsamı × doğruluk) göstermeye devam eder. Bu puan
 * `prep_topic_state` tablosuna yazılır ve günlük rapor eski ölçüyle farkını sayar (`summarizeTopicStateShadow`).
 * Aşama 7 (sıradaki adım kararı) bu puanı okuyacak.
 */
import {
  computeTopicPolicy,
  policyConfidence,
  type PolicyEvidence,
} from "@/lib/learning/mastery-policy";

export const PREP_ENGINE_STATE_FLAG = "prep_engine_state";
export const TOPIC_STATE_VERSION = 1;
/** Tek eşik: bu puan ve üstü "hazır". */
export const READY_SCORE = 75;
export const WEAK_SPOT_PENALTY = 10;
export const WEAK_SPOT_PENALTY_CAP = 30;
/** Kayda yazılan açık zayıf nokta sayısı (en yeniler). Ceza bütün açık yanılgılardan sayılır. */
export const WEAK_SPOT_LIST_MAX = 5;
const CLAIM_MAX = 160;

export type TopicStatus = "not_started" | "studying" | "ready";

export const TOPIC_STATUS_LABEL: Record<TopicStatus, string> = {
  not_started: "Başlanmadı",
  studying: "Çalışılıyor",
  ready: "Hazır",
};

export type OpenWeakSpot = { id: string; claim: string; createdAt: string };

export type TopicState = {
  version: typeof TOPIC_STATE_VERSION;
  score: number;
  status: TopicStatus;
  openWeakSpots: OpenWeakSpot[];
  /** Açık yanılgıların toplamı (listede en çok `WEAK_SPOT_LIST_MAX` görünür). */
  openWeakSpotCount: number;
  evidenceCount: number;
  /** Kanıt payı uygulanmadan, cezadan önceki doğruluk (rapor ve karar için). */
  accuracy: number;
};

function clampScore(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(100, Math.round(value)));
}

export function weakSpotPenalty(count: number): number {
  return Math.min(WEAK_SPOT_PENALTY_CAP, Math.max(0, Math.floor(count)) * WEAK_SPOT_PENALTY);
}

export function computeTopicState(input: {
  evidence: readonly PolicyEvidence[];
  openWeakSpots: readonly OpenWeakSpot[];
  now?: Date;
}): TopicState {
  const now = input.now ?? new Date();
  const spots = [...input.openWeakSpots]
    .sort((a, b) => (Date.parse(b.createdAt) || 0) - (Date.parse(a.createdAt) || 0))
    .map((spot) => ({ ...spot, claim: spot.claim.replace(/\s+/g, " ").trim().slice(0, CLAIM_MAX) }));
  const evidenceCount = input.evidence.length;
  if (evidenceCount === 0) {
    return {
      version: TOPIC_STATE_VERSION,
      score: 0,
      status: "not_started",
      openWeakSpots: spots.slice(0, WEAK_SPOT_LIST_MAX),
      openWeakSpotCount: spots.length,
      evidenceCount: 0,
      accuracy: 0,
    };
  }
  const policy = computeTopicPolicy(input.evidence, now);
  const base = policy.pct * policyConfidence(policy);
  const score = clampScore(base - weakSpotPenalty(spots.length));
  const status: TopicStatus = score >= READY_SCORE && spots.length === 0 ? "ready" : "studying";
  return {
    version: TOPIC_STATE_VERSION,
    score,
    status,
    openWeakSpots: spots.slice(0, WEAK_SPOT_LIST_MAX),
    openWeakSpotCount: spots.length,
    evidenceCount,
    accuracy: clampScore(policy.pct),
  };
}

/** Kayıttan okunan durum (Aşama 7 okur); bozuk satırda null. */
export function readTopicState(row: Record<string, unknown> | null | undefined): TopicState | null {
  if (!row) return null;
  const status = row.status;
  if (status !== "not_started" && status !== "studying" && status !== "ready") return null;
  const spots = Array.isArray(row.open_weak_spots) ? (row.open_weak_spots as unknown[]) : [];
  return {
    version: TOPIC_STATE_VERSION,
    score: clampScore(Number(row.score ?? 0)),
    status,
    openWeakSpots: spots
      .map((spot) => spot as Partial<OpenWeakSpot>)
      .filter((spot) => typeof spot.id === "string" && typeof spot.claim === "string")
      .map((spot) => ({ id: spot.id as string, claim: spot.claim as string, createdAt: String(spot.createdAt ?? "") })),
    openWeakSpotCount: Math.max(0, Number(row.open_weak_spot_count ?? spots.length) || 0),
    evidenceCount: Math.max(0, Number(row.evidence_count ?? 0) || 0),
    accuracy: clampScore(Number(row.accuracy ?? 0)),
  };
}

/** Gölge rapor için bir ünitenin iki ölçüsü. */
export type ShadowPair = { prepId: string; score: number; status: TopicStatus; legacyPct: number | null; legacyReady: boolean | null };

export type ShadowSummary = {
  rows: number;
  preps: number;
  /** Eski ölçüsü olan satırlar (karşılaştırılan). */
  compared: number;
  meanAbsDiff: number;
  maxAbsDiff: number;
  /** |yeni − eski| ≥ 10. */
  bigDiff: number;
  readyNew: number;
  readyLegacy: number;
  /** Biri "hazır/öğrendin" derken öbürü demiyor. */
  readyMismatch: number;
  byStatus: Record<TopicStatus, number>;
};

export const SHADOW_BIG_DIFF = 10;

export function summarizeTopicStateShadow(pairs: readonly ShadowPair[]): ShadowSummary {
  const byStatus: Record<TopicStatus, number> = { not_started: 0, studying: 0, ready: 0 };
  let compared = 0;
  let sumDiff = 0;
  let maxDiff = 0;
  let bigDiff = 0;
  let readyLegacy = 0;
  let readyMismatch = 0;
  for (const pair of pairs) {
    byStatus[pair.status] += 1;
    if (pair.legacyReady === true) readyLegacy += 1;
    if (pair.legacyReady != null && pair.legacyReady !== (pair.status === "ready")) readyMismatch += 1;
    if (pair.legacyPct == null) continue;
    compared += 1;
    const diff = Math.abs(pair.score - pair.legacyPct);
    sumDiff += diff;
    maxDiff = Math.max(maxDiff, diff);
    if (diff >= SHADOW_BIG_DIFF) bigDiff += 1;
  }
  return {
    rows: pairs.length,
    preps: new Set(pairs.map((pair) => pair.prepId)).size,
    compared,
    meanAbsDiff: compared ? Math.round((sumDiff / compared) * 10) / 10 : 0,
    maxAbsDiff: maxDiff,
    bigDiff,
    readyNew: byStatus.ready,
    readyLegacy,
    readyMismatch,
    byStatus,
  };
}
