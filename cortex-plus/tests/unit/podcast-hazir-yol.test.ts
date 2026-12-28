import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
// Redis yok: iş kaydı bu sunucunun belleğinde (üretimdeki yedek yol).
vi.mock("@/lib/rate-limit", () => ({ redisPipeline: async () => null }));

/*
  3 Aralık 2026 (Merkezi Kredi): önceden yazım kalktı. Hazırlığın podcast'i artık talep anında üretilir ve
  uzun adım olduğu için kalıcı arka plan işidir (video işiyle aynı kalıp): üretim yanıttan sonra sunucuda sürer,
  sayfadan ayrılınca iptal olmaz, ekran `GET ?job=` ile sorar, bitince "Hazır · Aç (0 Kredi)". Eski "yolda hazır
  bekleyen podcast'e yönlendir" kuralı (30 Ekim 2026) önceden yazılmış içerik olmadığı için anlamsız; kalktı.
*/

const lib = await import("@/lib/learning/podcast-job");

beforeEach(() => lib.resetPodcastJobsForTests());

describe("hazırlık podcast'inin iş kaydı", () => {
  it("anahtar öğrenciye bağlıdır: başka öğrencinin iş kimliği aynı kaydı okumaz", () => {
    expect(lib.podcastJobKey({ userId: "u1", jobId: "j1" })).not.toBe(lib.podcastJobKey({ userId: "u2", jobId: "j1" }));
  });

  it("çalışıyor → bitti; kayıt okunur", async () => {
    const key = lib.podcastJobKey({ userId: "u1", jobId: "j1" });
    const now = 1_000_000;
    await lib.writePodcastJob(key, { status: "running", startedAt: now }, now);
    expect(await lib.readPodcastJob(key, now + 1_000)).toEqual({ status: "running", startedAt: now });
    await lib.writePodcastJob(key, { status: "done", startedAt: now, finishedAt: now + 50_000 }, now + 50_000);
    expect((await lib.readPodcastJob(key, now + 51_000))?.status).toBe("done");
  });

  it("ölü 'çalışıyor' kaydı düşmüş sayılır ve kredi iadesi varsayılmaz", () => {
    const startedAt = 0;
    expect(lib.podcastJobView({ status: "running", startedAt }, lib.PODCAST_JOB_STALE_MS - 1)?.status).toBe("running");
    const stale = lib.podcastJobView({ status: "running", startedAt }, lib.PODCAST_JOB_STALE_MS);
    expect(stale).toMatchObject({ status: "failed", refunded: false, settlement: "pending" });
  });

  it("kayıt ömrü dolunca okunmaz", async () => {
    const key = lib.podcastJobKey({ userId: "u1", jobId: "j2" });
    await lib.writePodcastJob(key, { status: "running", startedAt: 0 }, 0);
    expect(await lib.readPodcastJob(key, lib.PODCAST_JOB_TTL_MS + 1)).toBeNull();
  });
});

describe("hazırlık podcast sayfası: talep anında, arka planda", () => {
  const route = readFileSync("src/app/api/learning/exam-prep/podcast/route.ts", "utf8");
  const page = readFileSync("src/components/parity/prep-podcast-session.tsx", "utf8");

  it("uç hazır yol podcast'ine yönlendirmez; arka plan isteği 202 ile iş kimliği döner, durum GET ile okunur", () => {
    expect(route).not.toContain("readyPathPodcastNode");
    expect(route).not.toContain("openNode");
    expect(route).toContain("background: z.boolean().optional(),");
    expect(route).toContain('return NextResponse.json({ ok: true, pending: true, job: statusId }, { status: 202 });');
    expect(route).toContain("export async function GET(");
    expect(route).toContain("verifiedPodcastJobView(service, userId, await readPodcastJob(podcastJobKey({ userId, jobId })))");
    expect(route).toContain("verifiedPodcastJobView(service, userId, previous)");
    expect(route).toContain('writePodcastJob(jobKey, { status: "running", startedAt, creditAttempt })');
    expect(route).toContain("...podcastFailureJob(body, startedAt, finishedAt), creditAttempt");
  });

  it("sayfa arka plan isteği atar, işi köşedeki göstergeye kaydeder ve hazır olunca önbellekten açar", () => {
    expect(page).toContain("background: true");
    expect(page).toContain("trackRunningJob(");
    expect(page).not.toContain("router.replace(data.openNode)");
  });
});
