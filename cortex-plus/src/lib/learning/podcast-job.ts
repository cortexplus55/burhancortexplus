import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { podcastRefundState, type PodcastSettlement } from "@/lib/learning/podcast-settlement";
import { redisPipeline } from "@/lib/rate-limit";

/*
  Hazırlığın podcast'inin kalıcı iş kaydı (3 Aralık 2026, Merkezi Kredi; video işiyle aynı kalıp, `video-job.ts`).
  Podcast uzun adımdır (ort. ~45–60 sn): üretim yanıttan SONRA sunucuda sürer (`after()`), sayfadan ayrılınca iptal
  olmaz. Kayıt: çalışıyor / bitti (bölüm önbelleğe yazıldı; aynı istek 0 Kredi ile önbellekten açılır) / düştü (motor
  kredi sonucu ayrıca doğrulanır). Ekran kaydı `GET ?job=` ile sorar; köşedeki gösterge de. Redis yoksa bu sunucunun belleği.
*/

export type PodcastJob =
  | { status: "running"; startedAt: number }
  | { status: "done"; startedAt: number; finishedAt: number }
  | { status: "failed"; error: string; refunded: boolean; settlement?: PodcastSettlement; startedAt: number; finishedAt: number };

// Kredi denemesi sunucuda kalır. Aynı bölüm için sonraki üretim,
// önceki denemenin iadesini kendi iadesi gibi gösteremez.
type StoredPodcastJob = PodcastJob & { creditAttempt?: string };

/** Kayıt ömrü: üretimin tavanından (300 sn) uzun; bitmiş ya da düşmüş iş bir süre okunabilsin. */
export const PODCAST_JOB_TTL_MS = 20 * 60_000;
/** Çalışıyor görünen ama bu süreyi aşmış iş ölüdür (işlev çökmüş). */
export const PODCAST_JOB_STALE_MS = 330_000;

const memory = new Map<string, { job: StoredPodcastJob; until: number }>();

export function podcastJobKey(input: { userId: string; jobId: string }): string {
  return `podcast-job:${input.userId}:${input.jobId}`;
}

export async function readPodcastJob(key: string, now = Date.now()): Promise<StoredPodcastJob | null> {
  const result = await redisPipeline([["GET", key]]).catch(() => null);
  if (result) {
    const raw = result[0];
    if (typeof raw !== "string") return null;
    try {
      return JSON.parse(raw) as StoredPodcastJob;
    } catch {
      return null;
    }
  }
  const hit = memory.get(key);
  return hit && hit.until > now ? hit.job : null;
}

export async function writePodcastJob(key: string, job: StoredPodcastJob, now = Date.now()): Promise<void> {
  memory.set(key, { job, until: now + PODCAST_JOB_TTL_MS });
  await redisPipeline([["SET", key, JSON.stringify(job), "PX", String(PODCAST_JOB_TTL_MS)]]).catch(() => null);
}

/** Ekrana giden durum: ölü "çalışıyor" kaydı düşmüş sayılır (öğrenci yeniden dener; zaman aşımı iade kanıtı değildir). */
export function podcastJobView(job: PodcastJob | null, now = Date.now()): PodcastJob | null {
  if (job?.status === "running" && now - job.startedAt >= PODCAST_JOB_STALE_MS) {
    return { status: "failed", error: "generation_failed", refunded: false, settlement: "pending", startedAt: job.startedAt, finishedAt: now };
  }
  if (job?.status === "failed" && job.settlement === undefined) {
    // Older records inferred a refund from the absence of a response.
    return { ...job, refunded: false, settlement: "pending" };
  }
  return job;
}

/** İlk yanıt kaybolsa da aynı işe bağlı cüzdan hareketini yeniden oku.
 * Durum sorgusu kredi ayırmaz, iade başlatmaz ve iş kaydını değiştirmez. */
export async function verifiedPodcastJobView(
  service: SupabaseClient, userId: string, stored: StoredPodcastJob | null, now = Date.now(),
): Promise<PodcastJob | null> {
  if (!stored) return null;
  const { creditAttempt, ...job } = stored;
  const view = podcastJobView(job, now);
  if (view?.status !== "failed" || view.settlement === "not_charged") return view;
  const unresolved = { ...view, settlement: "pending" as const, refunded: false };
  if (!creditAttempt) return unresolved;
  try {
    const { data, error } = await service.from("credit_ledger").select("reference_id")
      .eq("user_id", userId).eq("entry_type", "debit").eq("action_code", "PODCAST_GENERATE")
      .eq("metadata->>podcast_attempt", creditAttempt).maybeSingle();
    if (error || !data?.reference_id) return unresolved;
    const settlement = await podcastRefundState(service, userId, data.reference_id, creditAttempt);
    return { ...view, settlement, refunded: settlement === "refunded" };
  } catch {
    return unresolved;
  }
}

export function podcastFailureJob(
  body: { code?: unknown; settlement?: unknown } | null,
  startedAt: number,
  finishedAt: number,
): PodcastJob {
  const settlement = body?.settlement === "refunded" || body?.settlement === "not_charged" ? body.settlement : "pending";
  return {
    status: "failed",
    error: typeof body?.code === "string" ? body.code : "generation_failed",
    settlement,
    refunded: settlement === "refunded",
    startedAt,
    finishedAt,
  };
}

export function resetPodcastJobsForTests(): void {
  memory.clear();
}
