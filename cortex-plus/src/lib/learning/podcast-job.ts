import "server-only";
import type { PodcastSettlement } from "@/lib/learning/podcast-settlement";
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

/** Kayıt ömrü: üretimin tavanından (300 sn) uzun; bitmiş ya da düşmüş iş bir süre okunabilsin. */
export const PODCAST_JOB_TTL_MS = 20 * 60_000;
/** Çalışıyor görünen ama bu süreyi aşmış iş ölüdür (işlev çökmüş). */
export const PODCAST_JOB_STALE_MS = 330_000;

const memory = new Map<string, { job: PodcastJob; until: number }>();

export function podcastJobKey(input: { userId: string; jobId: string }): string {
  return `podcast-job:${input.userId}:${input.jobId}`;
}

export async function readPodcastJob(key: string, now = Date.now()): Promise<PodcastJob | null> {
  const result = await redisPipeline([["GET", key]]).catch(() => null);
  if (result) {
    const raw = result[0];
    if (typeof raw !== "string") return null;
    try {
      return JSON.parse(raw) as PodcastJob;
    } catch {
      return null;
    }
  }
  const hit = memory.get(key);
  return hit && hit.until > now ? hit.job : null;
}

export async function writePodcastJob(key: string, job: PodcastJob, now = Date.now()): Promise<void> {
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
