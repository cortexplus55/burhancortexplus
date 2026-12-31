// @vitest-environment node
import { afterEach, expect, it, vi } from "vitest";

const clip = { mime: "audio/mpeg", data: new Uint8Array([1]) };

function events() {
  const log: string[] = [];
  return {
    log,
    onBuffering: vi.fn<(waiting:boolean) => void>(),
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
  const elements: Media[] = [];
  vi.stubGlobal("window", {});
  vi.stubGlobal("Audio", class extends Media { constructor() { super(); elements.push(this); } });
  const sink = elementSink();
  const handlers = events();
  sink.play(clip, 1, handlers);
  sink.pause!();
  sink.resume!();
  first.reject(new Error("iptal"));
  await Promise.resolve();
  elements[0]!.onplaying?.();
  elements[0]!.onended?.();
  sink.resume!();
  expect(calls).toBe(2);
  expect(handlers.log).toEqual(["start:1000", "end"]);
});

async function playback(state = "running", resume = () => Promise.resolve()) {
  const api = await import("@/lib/tutor/realtime/voice-playback");
  const sources: { onended?: (() => void) | null }[] = [];
  const buffers: Float32Array[] = [];
  const context = { state };
  class Context {
    get state() { return context.state; }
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
  return { stream, handlers, stop, sink, sources, buffers, context };
}

it("akışta son örnek bitince beklemeyi, sonraki örnek gelince yeniden çalmayı bildirir", async () => {
  const { stream, handlers, sources } = await playback();
  stream.push(Int16Array.of(512));
  sources[0]!.onended?.();
  expect(handlers.onBuffering).toHaveBeenLastCalledWith(true);
  stream.push(Int16Array.of(256));
  expect(handlers.onBuffering).toHaveBeenLastCalledWith(false);
  stream.end();
  sources[1]!.onended?.();
  expect(handlers.log).toEqual(["start:null", "end"]);
});

it("arka plandan dönünce kesilen çıkışı uyandırır, ilk heceyi yinelemez ve öğrenci konuşurken başlatmaz", async () => {
  const page = Object.assign(new EventTarget(), { visibilityState: "hidden" });
  vi.stubGlobal("document", page);
  const resume = vi.fn(async () => { context.state = "running"; });
  const { context, stream, buffers, handlers, sources, sink } = await playback("running", resume);
  stream.push(Int16Array.of(1024));
  context.state = "interrupted";
  page.dispatchEvent(new Event("visibilitychange"));
  expect(resume).not.toHaveBeenCalled();
  page.visibilityState = "visible";
  page.dispatchEvent(new Event("visibilitychange"));
  await Promise.resolve();
  expect(resume).toHaveBeenCalledTimes(1);
  sink.pause!();
  context.state = "suspended";
  page.dispatchEvent(new Event("visibilitychange"));
  expect(resume).toHaveBeenCalledTimes(1);
  stream.push(Int16Array.of(2048));
  stream.end();
  sink.resume!();
  await Promise.resolve();
  for (const source of sources) source.onended?.();
  expect(buffers.map(row => row[0])).toEqual([1024 / 32768, 2048 / 32768]);
  expect(handlers.log).toEqual(["start:null", "end"]);
  context.state = "interrupted";
  page.dispatchEvent(new Event("visibilitychange"));
  expect(resume).toHaveBeenCalledTimes(2);
});

it("telefon kendi uyandıysa arka planda tamamlanan söz sıradan kaybolmaz", async () => {
  const page = Object.assign(new EventTarget(), { visibilityState: "hidden" });
  vi.stubGlobal("document", page);
  const { context, stream, handlers, sources } = await playback();
  context.state = "interrupted";
  stream.push(Int16Array.of(1024));
  stream.end();
  expect(sources).toHaveLength(0);
  context.state = "running";
  page.visibilityState = "visible";
  page.dispatchEvent(new Event("visibilitychange"));
  expect(sources).toHaveLength(1);
  sources[0].onended?.();
  expect(handlers.log).toEqual(["start:" + 1000 / 24000, "end"]);
});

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

it("çalıcı reddettiği son cümleyi yeniden oynatmayı önermez", async () => {
  const { SentenceAudioQueue } = await import("@/lib/tutor/realtime/voice-playback");
  const play = vi.fn<import("@/lib/tutor/realtime/voice-playback").PlaybackSink["play"]>();
  play.mockImplementation((_clip, _rate, handlers) => {
    handlers.onError();
    return () => {};
  });
  const queue = new SentenceAudioQueue({ play }, { onStart() {}, onEnd() {}, onSkip() {}, onIdle() {} });
  queue.push(0, "a_1#0", clip);
  expect(queue.canReplay).toBe(false);
  expect(queue.replay()).toBe(false);
  expect(play).toHaveBeenCalledOnce();
});

it("telefonun durdurduğu medya sesi süreyi durdurur, dokunmak kaydı sessizlikle değiştirmez", async () => {
  const { elementSink, primeVoiceEngine } = await import("@/lib/tutor/realtime/voice-playback");
  class Media {
    duration = 2;
    paused = true;
    src = "";
    onplaying: (() => void) | null = null;
    onpause: (() => void) | null = null;
    onended: (() => void) | null = null;
    play = vi.fn(async () => { this.paused = false; });
    pause() { this.paused = true; this.onpause?.(); }
  }
  const audio = new Media();
  vi.stubGlobal("window", {});
  vi.stubGlobal("Audio", class { constructor() { return audio; } });
  const page = Object.assign(new EventTarget(), { visibilityState: "hidden" });
  vi.stubGlobal("document", page);
  const sink = elementSink();
  const handlers = events();
  sink.play(clip, 1, handlers);
  audio.onplaying?.();
  const src = audio.src;
  audio.pause();
  expect(handlers.onBuffering).toHaveBeenLastCalledWith(true);
  primeVoiceEngine();
  expect(audio.src).toBe(src);
  expect(audio.play).toHaveBeenCalledOnce();
  page.visibilityState = "visible";
  page.dispatchEvent(new Event("visibilitychange"));
  expect(audio.play).toHaveBeenCalledTimes(2);
  expect(handlers.onBuffering).toHaveBeenLastCalledWith(true);
  audio.onplaying?.();
  expect(handlers.onBuffering).toHaveBeenLastCalledWith(false);
  sink.pause!();
  page.dispatchEvent(new Event("visibilitychange"));
  expect(audio.play).toHaveBeenCalledTimes(2);
  sink.resume!();
  expect(handlers.onBuffering).toHaveBeenLastCalledWith(true);
  audio.onplaying?.();
  expect(handlers.onBuffering).toHaveBeenLastCalledWith(false);
  audio.onended?.();
  audio.pause();
  page.dispatchEvent(new Event("visibilitychange"));
  expect(audio.play).toHaveBeenCalledTimes(3);
  expect(handlers.log).toEqual(["start:2000", "end"]);
});

it("ses bağlamı henüz uyanmadıysa beklemeyi etkin süre saymaz", async () => {
  const gate = Promise.withResolvers<void>();
  const { stream, handlers, sink, sources } = await playback("running", () => gate.promise);
  stream.push(Int16Array.of(1));
  sink.pause!();
  sink.resume!();
  expect(handlers.onBuffering).toHaveBeenLastCalledWith(true);
  gate.resolve();
  await Promise.resolve();
  expect(handlers.onBuffering).toHaveBeenLastCalledWith(false);
  stream.end();
  sources[0].onended?.();
  expect(handlers.log).toEqual(["start:null", "end"]);
});
