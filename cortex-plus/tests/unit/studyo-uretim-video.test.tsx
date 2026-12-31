// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { readFileSync } from "node:fs";

/*
  Çalışma Stüdyosu üretim takılmaları ve 1 Dk Çizimli Video (1 Aralık 2026, canlı stres testi):
  1. Kartlar / Doğru-Yanlış / Konu Testi bekleme ekranı kör halkaydı ve zaman sınırı yoktu: aşamalı durum, zihin ısıtma,
     45 sn'de uyarı + "Tekrar dene", 120 sn'de kesin durdurma + hata ekranı.
  2. Video: denetçi çizim ölçüsünü (`magnitude`) kaynakta olmayan sayı sayıp videoyu düşürüyordu; üretim tek uzun isteğe
     bağlıydı (sayfadan çıkınca sıfırdan) ve aşamalar süreyle ilerleyen tahmindi. Şimdi kalıcı iş + gerçek aşama.
  3. Envanter: Sınav Radyosu ve Çizimli Video Çalışma Stüdyosu'nda; hazırlığın "Araçlar"ında Podcast da var.
*/

vi.mock("server-only", () => ({}));

const read = (path: string) => readFileSync(path, "utf8");

const { StudioWaiting, STUDIO_WAIT_COPY, studioFailureMessage, studioWaitStage, studioWaitStages, useStudioWait } = await import(
  "@/components/learning/studio/studio-waiting"
);

function Harness({ slowMs, timeoutMs, onRun }: { slowMs?: number; timeoutMs?: number; onRun?: (signal: AbortSignal) => void }) {
  const wait = useStudioWait({ slowMs, timeoutMs });
  return (
    <div>
      <button
        type="button"
        onClick={() => {
          const run = wait.begin();
          onRun?.(run.signal);
        }}
      >
        başlat
      </button>
      {wait.state ? (
        <StudioWaiting
          title="Desten kuruluyor"
          lead="10 kart yazılıyor."
          topic="Basınç"
          documentMode
          state={wait.state}
          onRetry={() => {
            const run = wait.begin();
            onRun?.(run.signal);
          }}
          onBack={() => wait.cancel()}
        />
      ) : null}
    </div>
  );
}

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("1. stüdyo bekleme ekranı", () => {
  it("aşamalar geçen süreyle ilerler; son aşama cevap gelene kadar etkin kalır", () => {
    expect(studioWaitStages(true)[0]).toBe("Notların taranıyor");
    expect(studioWaitStages(false)[0]).toBe("Konu taranıyor");
    expect(studioWaitStage(0)).toBe(0);
    expect(studioWaitStage(5_000)).toBe(1);
    expect(studioWaitStage(30_000)).toBe(2);
    expect(studioWaitStage(10 * 60_000)).toBe(2);
  });

  it("45 sn'de net uyarı ve 'Tekrar dene'; tekrar yeni istek başlatır ve eskisini keser", () => {
    const signals: AbortSignal[] = [];
    render(<Harness onRun={(signal) => signals.push(signal)} />);
    fireEvent.click(screen.getByText("başlat"));
    expect(screen.getByText("Notların taranıyor")).toBeTruthy();
    expect(screen.getByText("Hazırlanırken Hızlı Zihin Isıtma")).toBeTruthy();
    expect(screen.queryByText(STUDIO_WAIT_COPY.slowTitle)).toBeNull();
    act(() => {
      vi.advanceTimersByTime(45_000);
    });
    expect(screen.getByText(STUDIO_WAIT_COPY.slowTitle)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Tekrar dene/ }));
    expect(signals).toHaveLength(2);
    expect(signals[0]!.aborted).toBe(true);
    expect(signals[1]!.aborted).toBe(false);
    expect(screen.queryByText(STUDIO_WAIT_COPY.slowTitle)).toBeNull();
  });

  it("120 sn'de istek kesilir: sonsuz dönme yok, hata ve 'Tekrar dene'", () => {
    const signals: AbortSignal[] = [];
    render(<Harness onRun={(signal) => signals.push(signal)} />);
    fireEvent.click(screen.getByText("başlat"));
    act(() => {
      vi.advanceTimersByTime(120_000);
    });
    expect(signals[0]!.aborted).toBe(true);
    expect(screen.getByRole("alert").textContent).toContain(STUDIO_WAIT_COPY.timeout);
    expect(screen.getByRole("button", { name: /Tekrar dene/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: STUDIO_WAIT_COPY.back })).toBeTruthy();
  });

  it("podcast 503 sonrası aynı iptal sinyali ve kimlikle yalnız durumu sorar", async () => {
    const { postStudio } = await import("@/components/learning/studio/studio-shared");
    const { signal } = new AbortController();
    const calls: RequestInit[] = [];
    vi.stubGlobal("fetch", vi.fn(async (_url: string, init: RequestInit) => {
      calls.push(init);
      return calls.length === 1
        ? Response.json({ code: "generation_failed" }, { status: 503 })
        : Response.json({ code: "operation_pending" }, { status: 409 });
    }));
    try {
      const body = { topic: "Basınç", clientRequestId: crypto.randomUUID() };
      const result = postStudio("/api/learning/podcast/generate", body, { signal });
      await vi.advanceTimersByTimeAsync(1600);
      expect(await result).toMatchObject({ ok: false, code: "operation_pending", refunded: false });
      expect(calls.map(call => new Headers(call.headers).get("X-Podcast-Check"))).toEqual([null, "1"]);
      for (const call of calls) {
        expect(call.signal).toBe(signal);
        expect(JSON.parse(String(call.body))).toEqual(body);
      }
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("sunucu hatası Türkçe cümleye çevrilir", () => {
    expect(studioFailureMessage("document_not_ready")).toBe(STUDIO_WAIT_COPY.notReady);
    expect(studioFailureMessage("Bağlantı hatası.")).toBe(STUDIO_WAIT_COPY.connection);
    expect(studioFailureMessage("generation_failed")).toBe(STUDIO_WAIT_COPY.generic);
  });

  it("üç stüdyo yeni bekleme ekranını kullanır, isteği kesilebilir gönderir, eski cevap ekranı değiştirmez", () => {
    for (const file of ["flashcard-studio", "true-false-studio", "quiz-studio"]) {
      const source = read(`src/components/learning/studio/${file}.tsx`);
      expect(source, file).toContain("<StudioWaiting");
      expect(source, file).not.toContain("<StudioLoading");
      expect(source, file).toContain("{ signal: run.signal }");
      expect(source, file).toContain("if (!wait.isCurrent(run)) return;");
      expect(source, file).toContain("wait.fail(studioFailureMessage(");
    }
    const shared = read("src/components/learning/studio/studio-shared.tsx");
    expect(shared).toContain("options: { signal?: AbortSignal; checkOnly?: boolean } = {}");
    expect(shared).toContain("signal: options.signal,");
    expect(shared).toContain('if (options.signal?.aborted) return { ok: false, error: "aborted" };');
    expect(read("src/lib/learning/generation-retry.ts")).toContain("...(options.signal ? { signal: options.signal } : {})");
  });
});

describe("2. 1 Dk Çizimli Video", () => {
  it("denetçi çizim ölçüsünü (magnitude) görmez; yön ve etiket kalır", async () => {
    const { sketchScriptForReview, sketchVerifyUserPrompt, sketchVerifySystem } = await import("@/lib/learning/video-lesson");
    const script = {
      title: "Katı basıncı",
      scenes: [
        {
          narration: "Aynı kuvvet küçük alanda daha büyük basınç yapar.",
          reel: {
            kind: "archetype",
            scene: {
              archetype: "ENGINEERING_PHYSICS_MECHANICS",
              pedagogicalLevel: 2,
              vectors: [{ symbol: "F", label: "Yüzeye dik kuvvet", direction: "down", magnitude: 3 }],
            },
          },
        },
      ],
    } as never;
    const review = sketchScriptForReview(script);
    expect(review).not.toContain("magnitude");
    expect(review).not.toContain("pedagogicalLevel");
    expect(review).toContain('"direction":"down"');
    expect(review).toContain("Yüzeye dik kuvvet");
    const prompt = sketchVerifyUserPrompt(script, { topicLabel: "Katı Basıncı", prepTitle: "Fizik", mode: "document", pages: [] } as never);
    expect(prompt).not.toContain("magnitude");
    expect(sketchVerifySystem("document")).toContain("çizim bilgisi sayı iddiası değildir");
    expect(read("src/lib/learning/video-run.ts")).toContain("sketchVerifyUserPrompt(draft, input)");
  });

  it("iş kaydı: yazılan okunur; çalışan iş taze, 330 sn'yi aşan ölü sayılır", async () => {
    const { readVideoJob, writeVideoJob, videoJobKey, videoJobRunning, resetVideoJobsForTests, VIDEO_JOB_STALE_MS } = await import(
      "@/lib/learning/video-job"
    );
    resetVideoJobsForTests();
    const key = videoJobKey({ userId: "u1", prepId: "p1", topicId: "t1", style: "sketch_reel" });
    expect(key).toBe("video-job:u1:p1:t1:sketch_reel");
    const startedAt = 1_000_000;
    await writeVideoJob(key, { status: "running", stage: "audio", startedAt }, startedAt);
    const job = await readVideoJob(key, startedAt + 1_000);
    expect(job).toEqual({ status: "running", stage: "audio", startedAt });
    expect(videoJobRunning(job, startedAt + 60_000)).toBe(true);
    expect(videoJobRunning(job, startedAt + VIDEO_JOB_STALE_MS + 1)).toBe(false);
    await writeVideoJob(key, { status: "done", videoId: "v1", startedAt, finishedAt: startedAt + 70_000 }, startedAt);
    expect(await readVideoJob(key, startedAt + 80_000)).toMatchObject({ status: "done", videoId: "v1" });
    expect(videoJobRunning(await readVideoJob(key, startedAt + 80_000))).toBe(false);
  });

  it("uç: async istek işi yanıttan sonra sürdürür (202), GET durumu verir, çalışan iş ikinci kez başlamaz", () => {
    const route = read("src/app/api/learning/exam-prep/video/route.ts");
    expect(route).toContain("async: z.boolean().optional()");
    expect(route).toContain("if (videoJobRunning(current)) return NextResponse.json({ ok: true, pending: true, job: current }, { status: 202 });");
    expect(route).toContain("after(async () => {");
    expect(route).toContain('await record({ status: "done", videoId: outcome.videoId');
    expect(route).toContain('await record({ status: "failed", error: outcome.error');
    expect(route).toContain("export async function GET(request: Request)");
    // Aşamalar sunucunun gerçek aşaması.
    const run = read("src/lib/learning/video-run.ts");
    expect(run).toContain('stage("script");');
    expect(run).toContain('stage("audio");');
    expect(run).toContain('stage("saving");');
  });

  it("ekran: önce iş durumunu sorar, çalışan işe bağlanır, sahte süre aşaması yok, hata ekranında 'Tekrar dene'", async () => {
    const client = read("src/components/parity/video-lesson.tsx");
    expect(client).toContain("async: true,");
    expect(client).toContain("const existing = await readJob(topicId, chosen);");
    expect(client).toContain("VIDEO_POLL_MS");
    expect(client).not.toContain("Video birleştiriliyor");
    expect(client).not.toContain("Yaklaşık yarım dakika sürer");
    expect(client).toContain("Tekrar dene");
    const { videoJobStages, VIDEO_WAIT_COPY } = await import("@/lib/learning/video-job-view");
    expect(videoJobStages(true).map((item) => item.stage)).toEqual(["queued", "script", "audio", "saving"]);
    expect(VIDEO_WAIT_COPY.leaveOk).toContain("Sayfadan çıksan da hazırlanmaya devam eder");
  });
});

describe("3. stüdyo envanteri", () => {
  it("Çalışma Stüdyosu'nda Sınav Radyosu ve 1 Dk Çizimli Video kartı; video son hazırlığa bağlanır", async () => {
    const { STUDIOS } = await import("@/lib/parity/studios");
    const ids = STUDIOS.map((studio) => studio.id);
    expect(ids).toContain("radyo");
    expect(ids).toContain("video");
    expect(STUDIOS.find((studio) => studio.id === "radyo")!.href).toBe("/sinav-radyosu");
    expect(STUDIOS.find((studio) => studio.id === "video")!.action).toBe("SKETCH_VIDEO_GENERATE");
    const page = read("src/app/araclar/page.tsx");
    expect(page).toContain("video: `/deneme-sinavlari/${latestPrep.id}/video?mode=sketch_reel`");
    expect(read("src/components/parity/studio-gallery.tsx")).toContain("href={hrefs[studio.id] ?? studio.href}");
  });

  it("hazırlığın Araçlar penceresinde Podcast ve (konu olmasa da) Çizimli Video var", () => {
    const home = read("src/components/parity/exam-prep-home.tsx");
    expect(home).toContain("<Link href={`/deneme-sinavlari/${prepId}/podcast`}>");
    expect(home).toContain("nextSketchHref || `/deneme-sinavlari/${prepId}/video?mode=sketch_reel`");
  });

  it("Sınav Sabahı Kağıdı kartı hangi hazırlığa ait olduğunu söyler", () => {
    const hub = read("src/components/parity/tools-hub.tsx");
    expect(hub).toContain("Hazırlık: <b>{cram.prepTitle}</b> · son çalıştığın");
  });
});
