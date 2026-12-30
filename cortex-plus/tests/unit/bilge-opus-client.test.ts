import { afterEach, expect, it, vi } from "vitest";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.resetModules();
});

function browser(mode: "float" | "empty" | "hang" | "reject") {
  const released = vi.fn();
  const closed = vi.fn();
  vi.stubGlobal("EncodedAudioChunk", class {});
  vi.stubGlobal("AudioDecoder", class {
    static async isConfigSupported() { return { supported: true }; }
    state = "configured";
    constructor(readonly init: AudioDecoderInit) {}
    configure() { if (mode === "reject") throw new Error("unsupported"); }
    decode() {
      if (mode !== "float") return;
      this.init.output({
        numberOfChannels: 1, numberOfFrames: 960, sampleRate: 48_000,
        copyTo(chunk: Float32Array, options: AudioDataCopyToOptions) {
          if (options.format !== "f32-planar") throw new DOMException("format", "NotSupportedError");
          chunk.set([-1.2, -0.5, 0, 0.5, 1.2]);
        },
        close: released,
      } as unknown as AudioData);
    }
    async flush() { if (mode === "hang") await new Promise(() => {}); }
    close() { this.state = "closed"; closed(); }
  });
  return { released, closed };
}

it("yalnız standart kayan nokta dönüşümünü açan telefonda Bilge'nin sesini mono PCM'e çevirir", async () => {
  const { released, closed } = browser("float");
  const { openOpus } = await import("@/lib/tutor/realtime/voice-opus-client");
  const receive = vi.fn();
  const speaker = openOpus(receive);
  speaker.push(["2P/+"]);
  expect(await speaker.finish()).toBe(true);
  expect(Array.from(receive.mock.calls[0]![0].slice(0, 5))).toEqual([-32768, -16384, 0, 16384, 32767]);
  expect(released).toHaveBeenCalledTimes(1);
  expect(closed).toHaveBeenCalledTimes(1);
});

it.each(["empty", "reject", "hang"] as const)(
  "Opus var görünüp ses üretemeyen aygıtta ilk istekten itibaren PCM ister (%s)", async mode => {
    vi.useFakeTimers();
    const { closed } = browser(mode);
    const { postVoiceTurn } = await import("@/lib/tutor/realtime/voice-turn-client");
    const fetch = vi.fn(async () => new Response('{"t":"done"}\n'));
    for (let i = 0; i < 2; i++) {
      const body = new FormData();
      body.set("stream", "1");
      const done = postVoiceTurn({ fetch, url: "/test", signal: new AbortController().signal,
        body, onSamples: vi.fn(), onEvent: vi.fn() });
      await vi.advanceTimersByTimeAsync(500);
      await done;
      expect(body.has("codec")).toBe(false);
    }
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(closed).toHaveBeenCalledTimes(1);
  },
);

it("çalışan çözücünün uyumluluğunu eşzamanlı sorgularda bir kez dener", async () => {
  const { closed } = browser("float");
  const { acceptsOpus } = await import("@/lib/tutor/realtime/voice-opus-client");
  expect(await Promise.all([acceptsOpus(), acceptsOpus()])).toEqual([true, true]);
  expect(closed).toHaveBeenCalledTimes(1);
});

it("ilk sekiz kareyi tek ses kaynağına verir, sonraki kareyi bekletmez", async () => {
  vi.useFakeTimers();
  browser("float");
  const { openOpus } = await import("@/lib/tutor/realtime/voice-opus-client");
  const blocks: Int16Array[] = [];
  const speaker = openOpus(pcm => blocks.push(pcm));
  const frame = "2P/+";
  speaker.push([frame, frame]);
  expect(blocks).toHaveLength(0);
  speaker.push(Array(6).fill(frame));
  expect(blocks.map(pcm => pcm.length)).toEqual([8 * 960]);
  for (let i = 0; i < 8; i++) {
    expect(Array.from(blocks[0]!.slice(i * 960, i * 960 + 5))).toEqual([-32768, -16384, 0, 16384, 32767]);
  }
  speaker.push([frame]);
  expect(await speaker.finish()).toBe(true);
  await vi.runAllTimersAsync();
  expect(blocks.map(pcm => pcm.length)).toEqual([8 * 960, 960]);
});

it("ağ durursa en geç 40 ms sonra başlar, kesilen veya biten cümleyi yeniden başlatmaz", async () => {
  vi.useFakeTimers();
  browser("float");
  const { openOpus } = await import("@/lib/tutor/realtime/voice-opus-client");
  const blocks: number[] = [];
  const first = openOpus(pcm => blocks.push(pcm.length));
  first.push(["2P/+", "2P/+"]);
  await vi.advanceTimersByTimeAsync(39);
  expect(blocks).toEqual([]);
  await vi.advanceTimersByTimeAsync(1);
  expect(blocks).toEqual([1920]);
  expect(await first.finish()).toBe(true);
  const stopped = openOpus(pcm => blocks.push(pcm.length));
  stopped.push(["2P/+"]);
  stopped.close();
  const short = openOpus(pcm => blocks.push(pcm.length));
  short.push(["2P/+"]);
  expect(await short.finish()).toBe(true);
  expect(blocks).toEqual([1920, 960]);
  await vi.runAllTimersAsync();
  expect(blocks).toEqual([1920, 960]);
});
