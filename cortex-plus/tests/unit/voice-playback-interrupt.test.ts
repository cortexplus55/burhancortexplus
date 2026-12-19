// @vitest-environment node
import { afterEach, expect, it, vi } from "vitest";

const clip = { mime: "audio/mpeg", data: new Uint8Array([1]) };

function events() {
  const log: string[] = [];
  return {
    log,
    onStart: (ms: number | null) => { log.push("start:" + ms); },
    onEnd: () => { log.push("end"); },
    onError: () => { log.push("error"); },
  };
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.resetModules();
});

it("ilk cümle anında hata verirse kesme düğmesi sonraki cümleyi durdurur", async () => {
  const { SentenceAudioQueue } = await import("@/lib/tutor/realtime/voice-playback");
  const log: string[] = [];
  const queue = new SentenceAudioQueue({
    play: (audio, _, handlers) => {
      if (audio === clip) handlers.onError();
      return () => { log.push(audio === clip ? "ilk" : "ikinci"); };
    },
  }, { onStart() {}, onEnd() {}, onSkip: key => log.push(key), onIdle() {} });
  queue.push(1, "2", { ...clip });
  queue.push(0, "1", clip);
  expect(queue.playingKey).toBe("2");
  queue.clear();
  expect(log).toEqual(["1", "ikinci"]);
});

it("başlamadan duraklayan öğenin gecikmiş hatası yeni çalmayı kesmez", async () => {
  const { elementSink } = await import("@/lib/tutor/realtime/voice-playback");
  const first = Promise.withResolvers<void>();
  let calls = 0;
  class Media {
    duration = 1;
    paused = true;
    onplaying: (() => void) | null = null;
    onended: (() => void) | null = null;
    play() { this.paused = false; return ++calls === 1 ? first.promise : Promise.resolve(); }
    pause() { this.paused = true; }
  }
  let audio: Media;
  vi.stubGlobal("window", {});
  vi.stubGlobal("Audio", class extends Media { constructor() { super(); audio = this; } });
  const sink = elementSink();
  const handlers = events();
  sink.play(clip, 1, handlers);
  sink.pause!();
  sink.resume!();
  first.reject(new Error("iptal"));
  await Promise.resolve();
  audio!.onplaying?.();
  audio!.onended?.();
  sink.resume!();
  expect(calls).toBe(2);
  expect(handlers.log).toEqual(["start:1000", "end"]);
});

async function playback(state = "running", resume = () => Promise.resolve()) {
  const api = await import("@/lib/tutor/realtime/voice-playback");
  const sources: { onended?: (() => void) | null }[] = [];
  const buffers: Float32Array[] = [];
  class Context {
    state = state;
    currentTime = 0;
    suspend() { return Promise.resolve(); }
    resume = resume;
    createBuffer(_: number, size: number, rate: number) {
      const samples = new Float32Array(size);
      buffers.push(samples);
      return { duration: size / rate, getChannelData: () => samples };
    }
    createBufferSource() {
      const source = { onended: null, connect() {}, start() {}, stop() {} };
      sources.push(source);
      return source;
    }
  }
  vi.stubGlobal("window", { AudioContext: Context });
  const sink = api.elementSink();
  const stream = new api.PcmStream();
  const handlers = events();
  const stop = sink.playStream!(stream, handlers);
  return { stream, handlers, stop, sink, sources, buffers };
}

it("tarayıcı ses izni vermezse sessiz kalıp kuyruğu kilitlemez", async () => {
  const { handlers, sources } = await playback("suspended", () => Promise.reject(new Error("engel")));
  expect(sources).toEqual([]);
  expect(handlers.log).toEqual(["error"]);
});

it("zaman aşımından sonra gelen ses izni eski cümleyi başlatmaz", async () => {
  vi.useFakeTimers();
  const gate = Promise.withResolvers<void>();
  const { stream, handlers, sources } = await playback("suspended", () => gate.promise);
  stream.push(Int16Array.of(1));
  stream.end();
  vi.advanceTimersByTime(2500);
  gate.resolve();
  await Promise.resolve();
  expect(sources).toEqual([]);
  expect(handlers.log).toEqual(["error"]);
});

it("bekletilen akış yeni sesleri saklar, kesik paketi başarılı saymaz", async () => {
  const { stream, handlers, sink, sources, buffers } = await playback();
  stream.push(Int16Array.of(-32768));
  sink.pause!();
  stream.push(Int16Array.of(16384));
  stream.end(true);
  sources[0].onended?.();
  expect(sources.length).toBe(1);
  sink.resume!();
  await Promise.resolve();
  sources[1].onended?.();
  expect(buffers.map(b => b[0])).toEqual([-1, 0.5]);
  expect(handlers.log).toEqual(["start:null", "error"]);
});

it("bekletme sırasında kullanıcı keserse eski ses geri gelmez", async () => {
  const { stream, handlers, sink, stop, sources } = await playback();
  sink.pause!();
  stream.push(Int16Array.of(1));
  stop();
  sink.resume!();
  stream.end();
  await Promise.resolve();
  expect(sources.length).toBe(0);
  expect(handlers.log).toEqual([]);
});

it("24 kHz WAV ve canlı akış aynı genlikte çalar, bozuk hız alanı reddedilir", async () => {
  const { sink, stream, sources, buffers } = await playback();
  stream.push(Int16Array.of(16384));
  stream.end();
  sources[0].onended?.();
  const data = new Uint8Array(44 + 48);
  const view = new DataView(data.buffer);
  data.set(new TextEncoder().encode("RIFF____WAVEfmt "));
  data.set(new TextEncoder().encode("data"), 36);
  for (const [offset, value] of [[4, 84], [16, 16], [24, 24000], [28, 48000], [40, 48]]) {
    view.setUint32(offset, value, true);
  }
  for (const [offset, value] of [[20, 1], [22, 1], [32, 2], [34, 16], [44, 16384]]) {
    view.setUint16(offset, value, true);
  }
  const wav = { data, mime: "audio/wav" };
  const handlers = events();
  sink.play(wav, 1, handlers);
  sources[1].onended?.();
  expect(buffers.map(b => b[0])).toEqual([0.5, 0.5]);
  expect(handlers.log).toEqual(["start:1", "end"]);
  view.setUint32(28, 32000, true);
  const { storedWavStream } = await import("@/lib/tutor/realtime/voice-playback");
  expect(storedWavStream(wav)).toBe(null);
});

it("devam izni beklenirken önceki parçanın geç bitişi yeni parçayı düşürmez", async () => {
  const gate = Promise.withResolvers<void>();
  const { stream, handlers, sink, sources } = await playback("running", () => gate.promise);
  stream.push(Int16Array.of(1));
  sink.pause!();
  stream.push(Int16Array.of(2));
  stream.end();
  sink.resume!();
  sources[0].onended?.();
  expect(handlers.log).toEqual(["start:null"]);
  gate.resolve();
  await Promise.resolve();
  sources[1].onended?.();
  expect(handlers.log).toEqual(["start:null", "end"]);
});
