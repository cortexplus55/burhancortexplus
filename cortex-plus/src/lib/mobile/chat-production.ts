import { actionCreditCost } from "@/lib/credits/config";
import {
  PODCAST_STATUS_LABEL,
  parsePodcastStatus,
} from "@/lib/learning/podcast-status";
import { readStudioTopics, topicsDisplayLabel } from "@/lib/learning/studio-topics";
import {
  videoJobStages,
  type VideoJobStageView,
} from "@/lib/learning/video-job-view";

/**
 * Sohbette üretim isteği kartı (10 Aralık 2026, mobil PR-6): saf kurallar. Öğretmen "bana podcast hazırla" gibi bir
 * istekte bugünkü araç bağlantısını yazar (`[[arac:podcast|…|…|/deneme-sinavlari/<hazırlık>/podcast?topicId=…]]`).
 * Uygulamada bu bağlantı konuyla birlikteyse kart olur: iş, hazırlık, konu ve "Oluştur · X Kredi". Kart bugünkü uçları
 * çağırır (podcast arka plan işi, video kalıcı işi); aşama satırı yalnız iş kaydından okunur, süreyle uydurulmaz.
 */
export type ProductionJob = "podcast" | "video";

export type ProductionTarget = {
  job: ProductionJob;
  prepId: string;
  topicId: string;
};

const PREP_PATH =
  /^\/deneme-sinavlari\/([0-9a-f-]{36})\/(podcast|video)(?:\?(.*))?$/i;

/** Bağlantı hazırlığın podcast ya da çizimli video sayfasını bir konuyla açıyorsa kartın hedefi; değilse null. */
export function productionTarget(href: string): ProductionTarget | null {
  const match = PREP_PATH.exec(href.trim());
  if (!match) return null;
  const params = new URLSearchParams(match[3] ?? "");
  const topicId = params.get("topicId")?.trim();
  if (!topicId) return null;
  const job = match[2].toLowerCase() as ProductionJob;
  // Videoda yalnız çizimli 1 dakikalık özet (resimli video ayrı seçimler ister: stil).
  if (job === "video" && params.get("mode") !== "sketch_reel") return null;
  return { job, prepId: match[1], topicId };
}

export const PRODUCTION_NAME: Record<ProductionJob, string> = {
  podcast: "Podcast",
  video: "1 Dk Çizimli Video",
};

/** Kartın bedeli tek kaynaktan (`config.ts`). */
export function productionCost(job: ProductionJob): number {
  return (
    actionCreditCost(
      job === "podcast" ? "PODCAST_GENERATE" : "SKETCH_VIDEO_GENERATE",
    ) ?? 0
  );
}

export function productionCreateLabel(job: ProductionJob): string {
  return `Oluştur · ${productionCost(job)} Kredi`;
}

export const PRODUCTION_READY_LABEL = "Hazır · Aç (0 Kredi)";
export const PRODUCTION_STARTING = "Başlatılıyor…";
export const PRODUCTION_FAILED =
  "Bu sefer hazırlanamadı. Kredin iade edildi; yeniden deneyebilirsin.";

/** Podcast aşaması: durum kaydının adımı (`podcast_generation_status`). Kayıt yoksa ya da bilinmiyorsa null. */
export function podcastStageLine(status: unknown): string | null {
  const parsed = parsePodcastStatus(status);
  if (!parsed || parsed === "failed") return null;
  return PODCAST_STATUS_LABEL[parsed];
}

/** Video aşaması: kalıcı iş kaydının aşaması (`video-job.ts`). Kayıt yoksa null. */
export function videoStageLine(stage: unknown): string | null {
  const found = videoJobStages(true).find(
    (item) => item.stage === (stage as VideoJobStageView),
  );
  return found ? found.label : null;
}

/** Hazır içeriği açan bağlantı (aynı istek 0 Kredi ile önbellekten / kayıttan açılır). */
export function productionReadyHref(
  target: ProductionTarget,
  videoId?: string | null,
): string {
  if (target.job === "video") {
    return videoId
      ? `/deneme-sinavlari/${target.prepId}/video?v=${encodeURIComponent(videoId)}`
      : `/deneme-sinavlari/${target.prepId}/video?topicId=${encodeURIComponent(target.topicId)}&mode=sketch_reel`;
  }
  return `/deneme-sinavlari/${target.prepId}/podcast?topicId=${encodeURIComponent(target.topicId)}&kayitli=1`;
}

/**
 * Birden çok konulu podcast isteği (10 Aralık 2026): öğretmen bağlantısı Çalışma Stüdyosu'nun podcast sayfasını konu
 * listesiyle açıyorsa (`/studio/podcast?topic=…&topics=A&topics=B[&documentId=…]`) kart stüdyo ucunu çağırır. O uç
 * eşzamanlıdır ve iş kaydı tutmaz: kart yalnız "Hazırlanıyor" ve ortalama süreyi söyler, aşama uydurmaz.
 */
export type StudioPodcastTarget = {
  job: "podcast";
  topics: string[];
  documentId: string | null;
};

const UUID = /^[0-9a-f-]{36}$/i;
const STUDIO_PODCAST_PATH = /^\/studio\/podcast\?(.*)$/;

export function studioProductionTarget(href: string): StudioPodcastTarget | null {
  const match = STUDIO_PODCAST_PATH.exec(href.trim());
  if (!match) return null;
  const params = new URLSearchParams(match[1] ?? "");
  const topics = readStudioTopics(params.getAll("topics"));
  if (topics.length < 2) return null;
  const documentId = params.get("documentId");
  return { job: "podcast", topics, documentId: documentId && UUID.test(documentId) ? documentId : null };
}



/** Stüdyo podcast ucunun gövdesi (konu listesi + varsa belge). */
export function studioPodcastBody(target: StudioPodcastTarget, length: string): Record<string, unknown> {
  return {
    topic: topicsDisplayLabel(target.topics),
    topics: target.topics,
    length,
    ...(target.documentId ? { documentId: target.documentId } : {}),
  };
}

/** Hazır stüdyo podcast'ini kayıttan açan bağlantı (0 Kredi); kayıt yazılamadıysa stüdyonun kendisi. */
export function studioPodcastReadyHref(podcastId: string | null): string {
  return podcastId ? `/studio/podcast?podcastId=${encodeURIComponent(podcastId)}` : "/studio/podcast";
}

export const PRODUCTION_PREPARING = "Hazırlanıyor";
