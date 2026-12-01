import "server-only";
import { redisPipeline } from "@/lib/rate-limit";

/*
  Video üretiminin sunucu tarafı iş kaydı (1 Aralık 2026, canlı stres testi). Önceden video tek uzun isteğe bağlıydı:
  öğrenci sayfadan çıkınca istek kesiliyor, dönünce "Senaryo yazılıyor…" ile sıfırdan başlıyordu; ekrandaki aşamalar
  da süreyle ilerleyen bir tahmindi ("Video birleştiriliyor…" 15. saniyede gelip orada kalıyordu). Şimdi üretim
  yanıttan SONRA sunucuda sürer (`after()`), durumu burada: çalışıyor (gerçek aşamasıyla), bitti (video kimliği),
  düştü (hata kodu). Ekran bu kaydı sorar; sayfadan çıkıp dönen öğrenci aynı işe bağlanır, bitince oynatıcı açılır.
  Redis yoksa ya da ulaşılamıyorsa bu sunucunun belleği (aynı sunucuya düşen istek görür; düşmezse ekran kayıtlı
  videoya bakar).
*/

export type VideoJobStage = "queued" | "script" | "audio" | "saving";
export type VideoJob =
  | { status: "running"; stage: VideoJobStage; startedAt: number }
  | { status: "done"; videoId: string; startedAt: number; finishedAt: number }
  | { status: "failed"; error: string; startedAt: number; finishedAt: number };

/** Kayıt ömrü: üretimin tavanından (300 sn) uzun; bitmiş ya da düşmüş iş bir süre okunabilsin. */
export const VIDEO_JOB_TTL_MS = 20 * 60_000;
/** Çalışıyor görünen ama bu süreyi aşmış iş ölüdür (işlev çökmüş): yeniden başlatılabilir. */
export const VIDEO_JOB_STALE_MS = 330_000;

const memory = new Map<string, { job: VideoJob; until: number }>();

export function videoJobKey(input: { userId: string; prepId: string; topicId: string; style: string }): string {
  return `video-job:${input.userId}:${input.prepId}:${input.topicId}:${input.style}`;
}

export async function readVideoJob(key: string, now = Date.now()): Promise<VideoJob | null> {
  const result = await redisPipeline([["GET", key]]).catch(() => null);
  let job: VideoJob | null = null;
  if (result) {
    const raw = result[0];
    if (typeof raw === "string") {
      try {
        job = JSON.parse(raw) as VideoJob;
      } catch {
        job = null;
      }
    }
  } else {
    const hit = memory.get(key);
    job = hit && hit.until > now ? hit.job : null;
  }
  return job;
}

export async function writeVideoJob(key: string, job: VideoJob, now = Date.now()): Promise<void> {
  memory.set(key, { job, until: now + VIDEO_JOB_TTL_MS });
  await redisPipeline([["SET", key, JSON.stringify(job), "PX", String(VIDEO_JOB_TTL_MS)]]).catch(() => null);
}

/** Çalışıyor ve taze mi (ölü işi yeniden başlatmaya izin ver). */
export function videoJobRunning(job: VideoJob | null, now = Date.now()): boolean {
  return Boolean(job && job.status === "running" && now - job.startedAt < VIDEO_JOB_STALE_MS);
}

export function resetVideoJobsForTests(): void {
  memory.clear();
}
