import { afterEach, expect, it, vi } from "vitest";
import { speakFromServer, startRecording } from "@/lib/learning/voice-recorder";
import { POST } from "@/app/api/learning/speech/route";

const audio = vi.hoisted(() => ({ cached: vi.fn(), charged: vi.fn() }));
vi.mock("@/lib/learning/audio-cache", () => ({ cachedAudioOnly: audio.cached, synthesizeCharged: audio.charged }));
vi.mock("@/lib/api/guards", () => ({
  withUser: async () => ({ ok: true, ctx: { service: {}, userId: "learner" } }),
  errorResponse: (status: number) => Response.json({}, { status }),
  creditRefusalResponse: () => Response.json({}, { status: 402 }),
}));

afterEach(() => { vi.unstubAllGlobals(); vi.resetAllMocks(); });

it("ücretsiz komutun ses kaydı yoksa ücretli üretim başlatmaz, olağan seslendirme aynı ücretli yoldadır", async () => {
  audio.cached.mockResolvedValue({ ok: false, reason: "not_cached" });
  audio.charged.mockResolvedValue({ ok: false, reason: "insufficient_credits" });
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => POST(new Request("https://example.invalid" + url, init)));
  expect(await speakFromServer("Yeni soru?", "ada", vi.fn(), undefined, undefined, true)).toBeNull();
  expect(audio.cached).toHaveBeenCalledOnce();
  expect(audio.charged).not.toHaveBeenCalled();
  await speakFromServer("Örnek ver.", "ada", vi.fn());
  expect(audio.charged).toHaveBeenCalledOnce();
});

it("önbellekten oynatılan soru için yeni ses üretmez", async () => {
  audio.cached.mockResolvedValue({ ok: true, tracks: [{ url: "/ses", durationMs: 1500 }] });
  const result = await POST(new Request("https://example.invalid/api/learning/speech", {
    method: "POST", body: JSON.stringify({ text: "Tekrar?", cacheOnly: true }),
  }));
  expect(await result.json()).toEqual({ creditsSpent: 0, parts: [{ text: "Tekrar?", url: "/ses", durationMs: 1500 }] });
  expect(audio.charged).not.toHaveBeenCalled();
});

it("ses hatası veya iptal, dinleme sırasını başlatan doğal bitiş değildir", async () => {
  const end = vi.fn(), failed = vi.fn(), pause = vi.fn();
  const audio = { play: async () => {}, pause, removeAttribute: vi.fn(), src: "",
    onended: null as null | (() => void), onerror: null as null | (() => void) };
  vi.stubGlobal("Audio", function () { return audio; });
  vi.stubGlobal("fetch", async () => Response.json({ parts: [{ url: "/a" }, { url: "/b" }] }));
  for (const mode of ["failed", "aborted", "complete"]) {
    const signal = new AbortController();
    await speakFromServer("İki bölüm", "ada", end, signal.signal, failed);
    expect(audio.src).toBe("/a");
    audio.onended?.();
    expect(audio.src).toBe("/b");
    const late = audio.onended;
    if (mode === "failed") audio.onerror?.();
    if (mode === "aborted") signal.abort();
    late?.();
    late?.();
    expect(end).toHaveBeenCalledTimes(mode === "complete" ? 1 : 0);
  }
  expect(failed).toHaveBeenCalledTimes(1);
  expect(pause).toHaveBeenCalledTimes(3);
});

it("kayıt açılamazsa alınmış mikrofonu serbest bırakır", async () => {
  const stop = vi.fn();
  class Broken { constructor() { throw new Error("unsupported"); } }
  vi.stubGlobal("window", { MediaRecorder: Broken });
  vi.stubGlobal("navigator", { mediaDevices: { getUserMedia: async () => ({ getTracks: () => [{ stop }] }) } });
  vi.stubGlobal("MediaRecorder", Broken);
  expect(await startRecording()).toBeNull();
  expect(stop).toHaveBeenCalledTimes(1);
});

it("sabit gürültü kaydı bitirmez, kısık konuşma ve sessizlik sonunda tek duruş bildirir", async () => {
  const track = { stop: vi.fn() };
  let level = 0, now = 0;
  let tick = () => {};
  class Media {
    state = "recording";
    start() {}
    stop() { this.state = "inactive"; }
  }
  const resume = vi.fn(async () => {});
  class Context {
    state = "suspended";
    resume = resume;
    close = async () => {};
    createMediaStreamSource = () => ({ connect() {}, disconnect() {} });
    createAnalyser = () => ({ getFloatTimeDomainData: (buffer: Float32Array) => buffer.fill(level) });
  }
  vi.stubGlobal("window", { MediaRecorder: Media, AudioContext: Context, setTimeout, clearTimeout });
  vi.stubGlobal("navigator", { mediaDevices: { getUserMedia: async () => ({ getTracks: () => [track] }) } });
  vi.stubGlobal("MediaRecorder", Media);
  vi.stubGlobal("performance", { now: () => now });
  vi.stubGlobal("requestAnimationFrame", (next: () => void) => { tick = next; return 1; });
  vi.stubGlobal("cancelAnimationFrame", vi.fn());
  const onAutoStop = vi.fn();
  const recording = await startRecording({ onAutoStop });
  expect(recording).toBeTruthy();
  expect(resume).toHaveBeenCalledTimes(1);
  const frames = (count: number, rms: (i: number) => number) => {
    for (let i = 0; i < count; i++) {
      level = rms(i);
      now += 20;
      tick();
    }
  };
  frames(80, () => 0.018);
  frames(120, () => 0);
  expect(onAutoStop).not.toHaveBeenCalled();
  frames(25, i => i % 2 ? 0.006 : 0.011);
  frames(24, () => 0);
  expect(onAutoStop).not.toHaveBeenCalled();
  frames(75, () => 0);
  expect(onAutoStop).toHaveBeenCalledTimes(1);
  recording?.cancel();
  expect(track.stop).toHaveBeenCalledTimes(1);
});
