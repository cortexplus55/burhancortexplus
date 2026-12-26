import { afterEach, expect, it, vi } from "vitest";
import { wavFromPcm16 } from "@/lib/ai/realtime-speech";

const pcm = Buffer.alloc(24_000);
for (let i = 0; i < pcm.length / 2; i++) pcm.writeInt16LE(i % 120 < 60 ? 900 : -900, i * 2);

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.resetModules();
});

// Aynı sayfada mikrofon çalışıyor, ikinci Web Audio bağlamı ise açılamıyor.
async function device(block: "create" | "resume" | "schedule" = "create") {
  const api = await import("@/lib/tutor/realtime/voice-playback");
  let attempts = 0;
  const suspend = vi.fn(async () => {});
  class MicContext {
    state = "running";
    constructor() {
      if (++attempts === 1) return;
      if (block === "create") throw Error("ikinci bağlam yok");
      if (block === "resume") this.state = "suspended";
    }
    createBuffer() { throw Error("engelli bağlama yazılmamalı"); }
    createBufferSource() { throw Error("engelli bağlama yazılmamalı"); }
    suspend = suspend;
    resume = () => Promise.reject(Error("hoparlör engellendi"));
  }
  const blobs = new Map<string, Blob>();
  const plays: Blob[] = [];
  let primer: Blob | undefined;
  vi.spyOn(URL, "createObjectURL").mockImplementation(blob => {
    const key = "blob:" + blobs.size;
    blobs.set(key, blob as Blob);
    return key;
  });
  const revoked = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
  let finish: () => void;
  class Media {
    paused = true;
    src = "";
    onplaying?: () => void;
    onended?: () => void;
    constructor() { finish = () => this.onended?.(); }
    pause() { this.paused = true; }
    async play() {
      const data = blobs.get(this.src)!;
      if (!primer) { primer = data; return; }
      this.paused = false;
      plays.push(data);
      queueMicrotask(() => this.onplaying?.());
    }
  }
  vi.stubGlobal("window", { AudioContext: MicContext });
  vi.stubGlobal("Audio", Media);
  api.primeVoiceEngine();
  return { api, plays, primer, suspend, revoked, finish() { finish(); } };
}

it("dokunuşta açılan WAV çözülebilir, kısa ve tamamen sessizdir", async () => {
  const { primer } = await device();
  const view = new DataView(await primer!.arrayBuffer());
  const bytes = view.getUint32(40, true);
  expect(bytes).toBe(view.byteLength - 44);
  expect(bytes).toBeGreaterThan(0);
  expect(bytes / view.getUint32(28, true)).toBeLessThanOrEqual(0.05);
  expect(new Uint8Array(view.buffer, 44).every(x => x === 0)).toBe(true);
});

it("çalışıyor görünen çıkış ilk parçayı reddederse ilk ve son heceler bir kez WAV olarak çalar", async () => {
  const phone = await device("schedule");
  const sink = phone.api.elementSink();
  const stream = new phone.api.PcmStream();
  const events = { onStart: vi.fn(), onEnd: vi.fn(), onError: vi.fn() };
  sink.playStream!(stream, events);
  stream.push(Int16Array.of(12000, 0));
  stream.push(Int16Array.of(0, -12000));
  stream.end();
  await Promise.resolve();
  expect(phone.plays).toHaveLength(1);
  const view = new DataView(await phone.plays[0]!.arrayBuffer());
  expect(view.byteLength).toBe(52);
  expect(view.getInt16(44, true)).toBeGreaterThan(11000);
  expect(view.getInt16(50, true)).toBeLessThan(-11000);
  phone.finish();
  expect(events.onStart).toHaveBeenCalledTimes(1);
  expect(events.onEnd).toHaveBeenCalledTimes(1);
  expect(events.onError).not.toHaveBeenCalled();
});

it("tek ses bağlamında selam ve iki cümle sırasıyla çalar, söz ve istek yinelenmez", async () => {
  const phone = await device();
  const { elementSink, sharedAudioContext } = phone.api;
  const { VoiceConversation } = await import("@/lib/tutor/realtime/voice-conversation");
  const mic = sharedAudioContext();
  const requests: string[] = [];
  const notices = vi.fn();
  const chat = new VoiceConversation({
    endpoint: "/test", sessionId: crypto.randomUUID(), speed: () => 1, now: Date.now,
    streamAudio: true, sink: elementSink(),
    fetch: async (url, options) => {
      const body = options!.body as FormData;
      requests.push(url + "/" + body.get("kind"));
      expect(body.get("stream")).toBe("1");
      const greeting = body.get("kind") === "greeting";
      return new Response([
        ...(greeting ? [] : [{ t: "stt", text: "Anlat", uncertain: [] }]),
        { t: "sentence", index: 0, text: greeting ? "Merhaba." : "Bir." },
        { t: "audio_chunk", index: 0, pcm: pcm.subarray(0, 4800).toString("base64") },
        { t: "audio_chunk", index: 0, pcm: pcm.subarray(4800).toString("base64") },
        { t: "audio", index: 0, streamed: true },
        ...(greeting ? [] : [
          { t: "sentence", index: 1, text: "İki." },
          { t: "audio", index: 1, audio: wavFromPcm16(pcm, 16_000).toString("base64"), mime: "audio/wav" },
        ]),
        { t: "done", text: greeting ? "Merhaba." : "Bir. İki." },
      ].map(e => JSON.stringify(e)).join("\n"));
    },
    callbacks: { status() {}, transcript() {}, researching() {}, retrying() {}, echo() {}, wake() {}, fatal() {}, card() {}, notice: notices },
  });
  try {
    chat.greet();
    await vi.waitFor(() => expect(phone.plays).toHaveLength(1));
    phone.finish();
    chat.speechStart(0);
    chat.segment({ startedAt: 0, endedAt: 500, durationMs: 500, source: "ptt", wav: new Uint8Array(wavFromPcm16(pcm)) });
    await vi.waitFor(() => expect(phone.plays).toHaveLength(2));
    phone.finish();
    await vi.waitFor(() => expect(phone.plays).toHaveLength(3));
    phone.finish();
    expect(notices.mock.calls.flat().filter(Boolean)).toEqual([]);
    expect(requests).toEqual(["/test/turn/greeting", "/test/turn/speech"]);
    expect(sharedAudioContext()).toBe(mic);
    expect(phone.suspend).not.toHaveBeenCalled();
    expect(phone.revoked).toHaveBeenCalledTimes(3);
    const rates = [];
    for (const clip of phone.plays) {
      const view = new DataView(await clip.arrayBuffer());
      rates.push(view.getUint32(24, true));
      expect(view.byteLength).toBe(pcm.length + 44);
      expect(view.getInt16(44 + 20_000, true)).toBeGreaterThan(2_000);
    }
    expect(rates).toEqual([24_000, 24_000, 16_000]);
  } finally { chat.close(); }
});

it("uyandırılamayan çıkışta 48 kHz cümle bekletilebilir, durdurunca geri gelmez", async () => {
  const phone = await device("resume");
  const sink = phone.api.elementSink();
  const stream = new phone.api.PcmStream(48_000);
  const events = { onStart: vi.fn(), onEnd: vi.fn(), onError: vi.fn() };
  const stop = sink.playStream!(stream, events);
  stream.push(Int16Array.of(9, 25));
  await Promise.resolve();
  sink.pause!();
  stream.end();
  expect(phone.plays).toHaveLength(0);
  sink.resume!();
  await Promise.resolve();
  expect(phone.plays).toHaveLength(1);
  expect(new DataView(await phone.plays[0]!.arrayBuffer()).getUint32(24, true)).toBe(48_000);
  expect(events.onStart).toHaveBeenCalledTimes(1);
  stop();
  phone.finish();
  expect(events.onEnd).not.toHaveBeenCalled();
  expect(events.onError).not.toHaveBeenCalled();
  expect(phone.revoked).toHaveBeenCalledTimes(1);
  expect(phone.suspend).not.toHaveBeenCalled();
});

it("iptal edilen veya yarıda kesilen cümleyi seslendirmez", async () => {
  const phone = await device();
  const sink = phone.api.elementSink();
  const events = { onStart: vi.fn(), onEnd: vi.fn(), onError: vi.fn() };
  const old = new phone.api.PcmStream();
  const stop = sink.playStream!(old, events);
  old.push(Int16Array.of(1));
  stop();
  old.end();
  expect(events.onError).not.toHaveBeenCalled();
  const partial = new phone.api.PcmStream();
  sink.playStream!(partial, events);
  partial.push(Int16Array.of(2));
  partial.end(true);
  expect(events.onError).toHaveBeenCalledTimes(1);
  expect(events.onStart).not.toHaveBeenCalled();
  expect(events.onEnd).not.toHaveBeenCalled();
  expect(phone.plays).toHaveLength(0);
});
