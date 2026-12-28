/*
  Devam eden uzun işler (3 Aralık 2026, Merkezi Kredi): 1 Dk Çizimli Video, Video ders, Podcast ve Yazılı Deneme
  kalıcı arka plan işidir (sunucuda `after()`; sayfadan ayrılınca iptal olmaz). Öğrenci başka konuya ya da sohbete
  geçebilir: köşedeki küçük gösterge (`RunningJobsIndicator`) bu listeyi okur, işi sunucudan yoklar ve bitince
  "Hazır · Aç (0 Kredi)" der; düşerse işlem geçmişine yönlendirir.

  Liste yalnız bu tarayıcıda (localStorage); sunucu işin kendisini tutar (iş kaydı / "hazırlanıyor" kaydı), liste
  kaybolsa da iş sürer ve bildirim çanına düşer. Saf okuma/yazma; tarayıcı dışında boş.
*/

export type RunningJobPoll =
  /** Kart çağrısının sonucunu ilk isteğin kendisi bildirir. İkinci bir üretim veya yoklama yok. */
  | { type: "cards" }
  /** Yol adımı (podcast): düğüm ucunun salt okuyan `resume` yoklaması. */
  | { type: "node"; prepId: string; nodeId: string; attemptId: string }
  /** Hazırlığın podcast sayfası: podcast iş kaydı (`?job=`). */
  | { type: "podcast"; jobId: string }
  /** Video ders / 1 Dk Çizimli Video: video iş kaydı (konu + tarz). */
  | { type: "video"; prepId: string; topicId: string; mode: string; style: string }
  /** Yazılı deneme: deneme durum ucu (kâğıt yayımlandı / sürüyor / düştü). */
  | { type: "mock"; prepId: string; since: string; jobId?: string | null };

export type RunningJobState = "running" | "done" | "failed";

export type RunningJob = {
  id: string;
  /** Kısa ad: "Podcast", "1 Dk Çizimli Video". */
  label: string;
  /** Hazır olunca açılacak adres (0 Kredi: içerik kayıtlı). */
  href: string;
  /** "Ort. ~45–60 sn" */
  estimate: string | null;
  poll: RunningJobPoll;
  startedAt: number;
  state: RunningJobState;
};

export const RUNNING_JOBS_KEY = "cp:running-jobs";
export const RUNNING_JOBS_EVENT = "cp:running-jobs";
/** Bitmiş ya da düşmüş iş bu kadar sonra listeden kendiliğinden düşer. */
export const RUNNING_JOB_KEEP_MS = 30 * 60_000;
/** Çalışıyor görünen iş bu süreyi aşarsa (sunucu işlevi en çok 300 sn) ölü sayılır, listeden düşer. */
export const RUNNING_JOB_STALE_MS = 8 * 60_000;
export const RUNNING_JOBS_POLL_MS = 4_000;

export const RUNNING_JOB_COPY = {
  running: "hazırlanıyor",
  ready: "Hazır · Aç (0 Kredi)",
  failed: "Hazırlanamadı · İşlem geçmişini kontrol et",
  leaveOk: "Sayfadan ayrılabilirsin; hazırlanmaya devam eder, bitince haber veririz.",
} as const;

function storage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

function isJob(value: unknown): value is RunningJob {
  if (!value || typeof value !== "object") return false;
  const job = value as Partial<RunningJob>;
  return typeof job.id === "string" && typeof job.href === "string" && typeof job.label === "string" && Boolean(job.poll);
}

/** Saf: süresi geçmiş kayıtlar ayıklanmış liste. */
export function pruneRunningJobs(jobs: readonly RunningJob[], now = Date.now()): RunningJob[] {
  return jobs.filter((job) =>
    job.state === "running" ? now - job.startedAt < RUNNING_JOB_STALE_MS : now - job.startedAt < RUNNING_JOB_KEEP_MS,
  );
}

export function readRunningJobs(now = Date.now()): RunningJob[] {
  const store = storage();
  if (!store) return [];
  try {
    const parsed = JSON.parse(store.getItem(RUNNING_JOBS_KEY) ?? "[]") as unknown;
    return pruneRunningJobs(Array.isArray(parsed) ? parsed.filter(isJob) : [], now);
  } catch {
    return [];
  }
}

function writeRunningJobs(jobs: RunningJob[]): void {
  const store = storage();
  if (!store) return;
  try {
    store.setItem(RUNNING_JOBS_KEY, JSON.stringify(jobs.slice(-6)));
    window.dispatchEvent(new Event(RUNNING_JOBS_EVENT));
  } catch {
    // Depolama kapalı: gösterge yok, iş sunucuda sürer.
  }
}

/** İşi listeye ekler (aynı kimlik varsa yeniler). */
export function trackRunningJob(job: Omit<RunningJob, "state" | "startedAt"> & { startedAt?: number }): void {
  const next: RunningJob = { ...job, startedAt: job.startedAt ?? Date.now(), state: "running" };
  writeRunningJobs([...readRunningJobs().filter((item) => item.id !== job.id), next]);
}

/** İş bitti ya da düştü; bitince açılacak adres değişebilir (ör. yayımlanan deneme kâğıdı). */
export function settleRunningJob(id: string, state: Exclude<RunningJobState, "running">, href?: string): void {
  const jobs = readRunningJobs();
  if (!jobs.some((job) => job.id === id)) return;
  writeRunningJobs(jobs.map((job) => (job.id === id ? { ...job, state, ...(href ? { href } : {}) } : job)));
}

export function dropRunningJob(id: string): void {
  writeRunningJobs(readRunningJobs().filter((job) => job.id !== id));
}

/** Süre tahminini ilerleme sanmayalım. Yayımlanma onayı gelmeden %100 yok. */
export function jobProgress(job: RunningJob, now: number, measured?: number) {
  if (job.state === "done") return "%100";
  if (job.state !== "running") return null;
  const seconds = Number(job.estimate?.match(/(\d+)\s*sn/)?.[1]);
  const elapsed = Math.max(0, (now - job.startedAt) / 1000);
  if (!seconds || !Number.isFinite(elapsed)) return job.estimate;
  const left = Math.ceil(seconds - elapsed);
  const part = measured != null && Number.isFinite(measured)
    ? "%" + Math.max(0, Math.min(99, Math.floor(measured)))
    : "Tahmini %" + Math.min(95, Math.floor(elapsed / seconds * 100));
  return part + (left > 0 ? " · Yaklaşık " + left + " sn kaldı" : " · Beklenenden uzun sürüyor");
}

// Hesaptan çıkış yalnız bu cihazın göstergesini temizler. Arka plandaki sunucu işi sürer.
export function clearRunningJobs(): void {
  const store = storage();
  if (!store) return;
  try {
    store.removeItem(RUNNING_JOBS_KEY);
    window.dispatchEvent(new Event(RUNNING_JOBS_EVENT));
  } catch { /* Cihazda depolama kapalı olabilir. */ }
}
