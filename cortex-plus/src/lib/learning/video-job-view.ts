/*
  Video iş kaydının ekran tarafı (1 Aralık 2026). Aşamalar sunucunun gerçek aşamasıdır (`video-job.ts`): ekran artık
  süreyle ilerleyen bir tahmin göstermez ("Video birleştiriliyor…" 15. saniyede gelip 55+ sn orada kalıyordu).
  Saf; tarayıcı ve testler okur.
*/

export type VideoJobStageView = "queued" | "script" | "audio" | "saving";
export type VideoJobView =
  | { status: "running"; stage: VideoJobStageView; startedAt: number }
  | { status: "done"; videoId: string; startedAt: number; finishedAt: number }
  | { status: "failed"; error: string; startedAt: number; finishedAt: number };

/** Ekranın işi sorma aralığı. */
export const VIDEO_POLL_MS = 2_500;

export function videoJobStages(sketch: boolean): { stage: VideoJobStageView; label: string }[] {
  return [
    { stage: "queued", label: "Sıraya alındı" },
    { stage: "script", label: "Senaryo yazılıyor ve kaynakla karşılaştırılıyor" },
    { stage: "audio", label: sketch ? "Şema kuruluyor, sesler üretiliyor" : "Sahneler çiziliyor, seslendiriliyor" },
    { stage: "saving", label: "Video kaydediliyor" },
  ];
}

export const VIDEO_WAIT_COPY = {
  sketchTime: "Genelde 1 dakika kadar sürer",
  imageTime: "Genelde 1-2 dakika sürer",
  leaveOk: "Sayfadan çıksan da hazırlanmaya devam eder; bitince bildirim gelir ve buraya dönünce açılır.",
  failedTitle: "Video bu sefer hazırlanamadı",
  failedBody: "Hakkından düşülmedi. Yeniden deneyebilir ya da başka bir konu seçebilirsin.",
} as const;
