import { expect, it, vi } from "vitest";
import { VoiceOutputLevel } from "@/lib/tutor/realtime/voice-level";

function tone(rate: number, peak: number, seconds = 1): Int16Array {
  return Int16Array.from({ length: rate * seconds }, (_, i) =>
    Math.round(peak * Math.sin(2 * Math.PI * 200 * i / rate)));
}

function render(pcm: Int16Array, rate: number, packet = pcm.length) {
  const level = new VoiceOutputLevel(rate);
  const output = new Float32Array(pcm.length);
  for (let i = 0; i < pcm.length; i += packet) {
    level.write(pcm.subarray(i, i + packet), output.subarray(i, i + packet));
  }
  return output;
}

function db(samples: Float32Array) {
  return 10 * Math.log10(samples.reduce((power, x) => power + x * x, 0) / samples.length);
}

it.each([16_000, 24_000, 48_000])("kısık ses %i Hz'de ağ paketlerinin sınırından bağımsız düzelir", rate => {
  const pcm = tone(rate, 1_600);
  const reference = pcm.slice();
  const output = render(pcm, rate, 317);
  const renderWhole = render(pcm, rate);
  expect(output.every((x, i) => x === renderWhole[i])).toBe(true);
  expect(pcm.every((x, i) => x === reference[i])).toBe(true);
  const difference = db(output) - db(Float32Array.from(pcm, x => x / 32768));
  expect(difference).toBeGreaterThan(8);
  expect(difference).toBeLessThanOrEqual(10);
  expect(output.length).toBe(pcm.length);
  expect(output[1]).toBe(pcm[1]! / 32768);
});

it.each([0, 75, 8_000, 32_000])("sessizlik, dip ses ve yeterli ses aynen korunur (%i)", peak => {
  const pcm = tone(24_000, peak);
  expect(render(pcm, 24_000).every((x, i) => x === pcm[i]! / 32768)).toBe(true);
});

it("kısık heceden güçlü sese geçiş kırpılmaz, aradaki sessizlik kazancı sıfırlamaz", () => {
  const segment = tone(24_000, 1_600);
  const pcm = new Int16Array(segment.length * 3);
  pcm.set(segment);
  pcm.set(segment, segment.length * 2);
  const peak = segment.length * 2 + 900;
  pcm[peak] = 31_000;
  pcm[peak + 1] = -32_768;
  const out = render(pcm, 24_000, 960);
  expect(out[segment.length * 2 + 30]).toBeCloseTo(out[segment.length - 90]!, 5);
  expect(out[peak]).toBe(31_000 / 32768);
  expect(out[peak + 1]).toBe(-1);
  expect(out.every(x => x >= -1 && x < 1)).toBe(true);
});

it("ilk PCM cümlesi erkenden çalar, sonraki WAV ve Opus cümlelerine sesi taşınmaz", async () => {
  const buffers: Float32Array[] = [];
  const sources: { onended?: () => void }[] = [];
  class PlaybackContext {
    state = "running";
    currentTime = 0;
    createBuffer(_: number, length: number, rate: number) {
      const values = new Float32Array(length);
      buffers.push(values);
      return { duration: length / rate, getChannelData: () => values };
    }
    createBufferSource() {
      const source = { onended: undefined, connect() {}, start() {}, stop() {} };
      sources.push(source);
      return source;
    }
  }
  vi.stubGlobal("window", { AudioContext: PlaybackContext });
  try {
    const { wavFromPcm16 } = await import("@/lib/ai/realtime-speech");
    const { elementSink, PcmStream } = await import("@/lib/tutor/realtime/voice-playback");
    const sink = elementSink();
    const handlers = { onStart: vi.fn(), onError: vi.fn(), onEnd: vi.fn() };
    const stream = new PcmStream();
    sink.playStream!(stream, handlers);
    const pcm = tone(24_000, 1_600);
    stream.push(pcm.subarray(0, 480));
    expect(handlers.onStart).toHaveBeenCalledWith(null);
    stream.push(pcm.subarray(480));
    stream.end();
    sources[0]!.onended!();
    sources[1]!.onended!();
    const stored = tone(16_000, 6_400);
    sink.play({ data: wavFromPcm16(Buffer.from(stored.buffer), 16_000), mime: "audio/wav" }, 1, handlers);
    sources[2]!.onended!();
    const decoded = new PcmStream(48_000);
    sink.playStream!(decoded, handlers);
    decoded.push(tone(48_000, 6_400));
    decoded.end();
    sources[3]!.onended!();
    const first = new Float32Array([...buffers[0]!, ...buffers[1]!]);
    expect(db(buffers[2]!) - db(first)).toBeLessThan(3.5);
    expect(buffers[2]!.every((x, i) => x === stored[i]! / 32768)).toBe(true);
    expect(db(buffers[3]!)).toBeCloseTo(db(buffers[2]!), 3);
    expect(handlers.onEnd).toHaveBeenCalledTimes(3);
    expect(handlers.onError).not.toHaveBeenCalled();
  } finally {
    vi.unstubAllGlobals();
    vi.resetModules();
  }
});
