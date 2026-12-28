import { describe, expect, it, vi } from "vitest";
import {
  REALTIME_IMAGE_MAX,
  VOICE_PTT_TAIL_MS,
  VOICE_TTS_FAILED_NOTICE,
  VOICE_TURN_ERROR_MESSAGE,
  type VoiceTurnEvent,
} from "@/lib/tutor/realtime/config";
import { CaptureCore, type CapturedSegment } from "@/lib/tutor/realtime/voice-capture";
import { VoiceConversation, type ClientTiming, type VoiceConversationCallbacks } from "@/lib/tutor/realtime/voice-conversation";
import { SentenceAudioQueue, type PlaybackHandlers, type PlaybackSink } from "@/lib/tutor/realtime/voice-playback";
import { ECHO_MIN_SPEECH_MS, EnergyVad, encodeWav, VAD_MIN_SPEECH_MS, VAD_PREFIX_MS, VAD_SILENCE_MS } from "@/lib/tutor/realtime/voice-vad";
import { IMAGE_TURN_TEXT, type TranscriptUpdate } from "@/lib/tutor/realtime/voice-types";

/*
  Yazı tabanlı ses motoru, istemci (4 Aralık 2026): ses etkinliği algılayıcısı (450 ms baş payı, 1100 ms sessizlik, öğretmen
  konuşurken yükselen eşik), bas-konuşta mikrofon yalıtımı ve 150 ms son hece payı, WAV kodlayıcı, cümle sırasını koruyan
  ses kuyruğu ve konuşma yöneticisi (birleşen sözler, araya girmede AbortController iptali ve kelimede donma, yeniden
  deneme, oturum sonu, fotoğraf, ses hatası). Ağ, saat ve çalıcı sahte.
*/

const RATE = 16_000;
const FRAME = 320; // 20 ms

function frames(level: number, ms: number): Float32Array[] {
  const out: Float32Array[] = [];
  for (let elapsed = 0; elapsed < ms; elapsed += 20) out.push(new Float32Array(FRAME).fill(level));
  return out;
}

/* --------------------------------------------------------------------------------------------------------------- */
/* Ses etkinliği algılayıcısı ve yakalama                                                                           */
/* --------------------------------------------------------------------------------------------------------------- */

describe("istemci VAD", () => {
  it("söz en kısa süreyi geçince başlar; 1100 ms sessizlikte biter", () => {
    const vad = new EnergyVad();
    let now = 0;
    const events: string[] = [];
    const feed = (rms: number, ms: number, echo = false) => {
      for (let elapsed = 0; elapsed < ms; elapsed += 20) {
        now += 20;
        const event = vad.frame(rms, 20, now, { echo });
        if (event) events.push(`${event.type}@${now}`);
      }
    };
    feed(0.002, 500);
    feed(0.2, 300);
    expect(events).toEqual([`start@${500 + VAD_MIN_SPEECH_MS}`]);
    feed(0.002, VAD_SILENCE_MS - 20);
    expect(events).toHaveLength(1);
    feed(0.002, 40);
    expect(events[1]).toMatch(/^end@/);
  });

  it("öğretmen konuşurken eşik yükselir: hoparlörden sızan zayıf ses sözü başlatmaz, gerçek söz uzunca sürerse başlatır", () => {
    const vad = new EnergyVad();
    let now = 0;
    let started = false;
    for (let elapsed = 0; elapsed < 1000; elapsed += 20) {
      now += 20;
      if (vad.frame(0.03, 20, now, { echo: true })) started = true;
    }
    expect(started).toBe(false);
    const begin = now;
    while (!started) {
      now += 20;
      if (vad.frame(0.2, 20, now, { echo: true })) started = true;
    }
    expect(now - begin).toBeGreaterThanOrEqual(ECHO_MIN_SPEECH_MS);
  });
});

describe("söz yakalama", () => {
  function capture() {
    const segments: CapturedSegment[] = [];
    const starts: number[] = [];
    const discards: number[] = [];
    const core = new CaptureCore(RATE, {
      onSpeechStart: (at) => starts.push(at),
      onSegment: (segment) => segments.push(segment),
      onDiscard: () => discards.push(1),
    });
    let now = 0;
    const feed = (list: Float32Array[]) => {
      for (const frame of list) {
        now += 20;
        core.process(frame, now);
      }
    };
    return { core, segments, starts, discards, feed, clock: () => now };
  }
  const seconds = (wav: Uint8Array) => (wav.length - 44) / 2 / RATE;

  it("serbest konuşma: sözden önceki 450 ms kayda girer, sondaki sessizlik kırpılır", () => {
    const c = capture();
    c.feed(frames(0.001, 1000));
    c.feed(frames(0.3, 400));
    c.feed(frames(0.001, VAD_SILENCE_MS + 200));
    expect(c.starts).toHaveLength(1);
    expect(c.segments).toHaveLength(1);
    const length = seconds(c.segments[0]!.wav) * 1000;
    expect(length).toBeGreaterThanOrEqual(400 + VAD_PREFIX_MS - 40);
    expect(length).toBeLessThanOrEqual(400 + VAD_PREFIX_MS + 300 + 60);
    expect(c.segments[0]!.source).toBe("vad");
  });

  it("Bas-Konuş: basılı değilken hiçbir ses saklanmaz; basış süresi + 150 ms son hece payı; kısa basış atılır", () => {
    const c = capture();
    c.core.setMode("ptt");
    // Basmadan önceki konuşma (öğretmenin sesi, ortam) kayda GİRMEZ.
    c.feed(frames(0.3, 1000));
    expect(c.starts).toHaveLength(0);
    c.core.pressStart(c.clock());
    c.feed(frames(0.3, 500));
    c.core.pressEnd(c.clock());
    c.feed(frames(0.3, VOICE_PTT_TAIL_MS - 40));
    expect(c.segments).toHaveLength(0);
    c.feed(frames(0.3, 60));
    expect(c.segments).toHaveLength(1);
    const length = seconds(c.segments[0]!.wav) * 1000;
    expect(length).toBeGreaterThanOrEqual(500 + VOICE_PTT_TAIL_MS - 20);
    expect(length).toBeLessThan(800);
    c.core.pressStart(c.clock());
    c.feed(frames(0.3, 100));
    c.core.pressEnd(c.clock());
    c.feed(frames(0.3, 200));
    expect(c.discards).toHaveLength(1);
    expect(c.segments).toHaveLength(1);
  });

  it("WAV: 16 kHz, 16 bit, tek kanal; 48 kHz kaynak yeniden örneklenir", () => {
    const wav = encodeWav([new Float32Array(48_000).fill(0.5)], 48_000);
    const view = new DataView(wav.buffer);
    expect(String.fromCharCode(...wav.slice(0, 4))).toBe("RIFF");
    expect(view.getUint32(24, true)).toBe(16_000);
    expect(view.getUint16(22, true)).toBe(1);
    expect(view.getUint32(40, true)).toBe(16_000 * 2);
  });
});

/* --------------------------------------------------------------------------------------------------------------- */
/* Sıralı ses kuyruğu                                                                                               */
/* --------------------------------------------------------------------------------------------------------------- */

function fakeSink() {
  const plays: { key: string; rate: number; handlers: PlaybackHandlers; stopped: boolean }[] = [];
  const sink: PlaybackSink = {
    play: (clip, rate, handlers) => {
      const entry = { key: new TextDecoder().decode(clip.data), rate, handlers, stopped: false };
      plays.push(entry);
      return () => {
        entry.stopped = true;
      };
    },
  };
  return { sink, plays };
}

const clip = (text: string) => ({ data: new TextEncoder().encode(text), mime: "audio/mpeg" });

describe("cümle ses kuyruğu", () => {
  it("sesler sırasız gelse de sırayla çalar; üretilemeyen cümle atlanır; temizleme çalanı keser", () => {
    const { sink, plays } = fakeSink();
    const log: string[] = [];
    const queue = new SentenceAudioQueue(sink, {
      onStart: (key) => log.push(`start:${key}`),
      onEnd: (key) => log.push(`end:${key}`),
      onSkip: (key) => log.push(`skip:${key}`),
      onIdle: () => log.push("idle"),
    });
    queue.begin();
    queue.push(1, "c1", clip("c1"));
    expect(plays).toHaveLength(0);
    queue.push(0, "c0", clip("c0"));
    expect(plays.map((entry) => entry.key)).toEqual(["c0"]);
    plays[0]!.handlers.onStart(500);
    plays[0]!.handlers.onEnd();
    expect(plays.map((entry) => entry.key)).toEqual(["c0", "c1"]);
    queue.push(2, "c2", null);
    plays[1]!.handlers.onEnd();
    expect(log).toContain("skip:c2");
    queue.push(3, "c3", clip("c3"));
    queue.clear();
    expect(plays.at(-1)!.stopped).toBe(true);
    plays.at(-1)!.handlers.onEnd();
    expect(log.filter((entry) => entry === "end:c3")).toHaveLength(0);
  });

  it("bekleme cümlesi yalnız sıra boşken çalar", () => {
    const { sink, plays } = fakeSink();
    const queue = new SentenceAudioQueue(sink, { onStart: () => undefined, onEnd: () => undefined, onSkip: () => undefined, onIdle: () => undefined });
    queue.begin();
    queue.pushFiller(clip("filler"));
    expect(plays.map((entry) => entry.key)).toEqual(["filler"]);
    queue.begin();
    queue.push(0, "c0", clip("c0"));
    queue.pushFiller(clip("filler"));
    expect(plays.map((entry) => entry.key)).toEqual(["filler", "c0"]);
  });
});

/* --------------------------------------------------------------------------------------------------------------- */
/* Konuşma yöneticisi                                                                                               */
/* --------------------------------------------------------------------------------------------------------------- */

type Stream = { send: (event: VoiceTurnEvent) => void; close: () => void; form: FormData; signal: AbortSignal };

function harness(options: {
  fail?: (attempt: number) => Response | Error | null;
  deckRequest?: VoiceConversationCallbacks["deckRequest"];
} = {}) {
  let now = 1_000;
  const streams: Stream[] = [];
  let attempts = 0;
  const encoder = new TextEncoder();
  const fetchMock = vi.fn(async (_url: string, init: RequestInit) => {
    attempts += 1;
    const failure = options.fail?.(attempts) ?? null;
    if (failure instanceof Error) throw failure;
    if (failure) return failure;
    let controller!: ReadableStreamDefaultController<Uint8Array>;
    const body = new ReadableStream<Uint8Array>({
      start(value) {
        controller = value;
      },
    });
    const signal = init.signal as AbortSignal;
    signal.addEventListener("abort", () => {
      try {
        controller.error(new DOMException("aborted", "AbortError"));
      } catch {
        // kapanmış
      }
    });
    streams.push({
      send: (event) => controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`)),
      close: () => controller.close(),
      form: init.body as FormData,
      signal,
    });
    return new Response(body, { status: 200 });
  });
  const { sink, plays } = fakeSink();
  const user: TranscriptUpdate[] = [];
  const statuses: string[] = [];
  const notices: (string | null)[] = [];
  const fatal: string[] = [];
  const retrying: boolean[] = [];
  const cards: unknown[] = [];
  const timings: ClientTiming[] = [];
  const conversation = new VoiceConversation({
    endpoint: "/api/tutor/realtime-session",
    sessionId: "sess",
    fetch: fetchMock as unknown as typeof fetch,
    now: () => now,
    sink,
    speed: () => 1.15,
    sleep: async () => undefined,
    callbacks: {
      status: (status) => statuses.push(status),
      transcript: (update) => user.push(update),
      card: (card) => cards.push(card),
      deckRequest: options.deckRequest,
      researching: () => undefined,
      retrying: (on) => retrying.push(on),
      notice: (text) => notices.push(text),
      fatal: (code) => fatal.push(code),
      echo: () => undefined,
      wake: () => undefined,
      timing: (timing) => timings.push(timing),
    },
  });
  const tick = async () => {
    for (let index = 0; index < 6; index += 1) await new Promise((resolve) => setTimeout(resolve, 0));
  };
  const segment = (endedAt: number): CapturedSegment => ({ wav: new Uint8Array(64), startedAt: endedAt - 500, endedAt, durationMs: 500, source: "vad" });
  return {
    conversation,
    streams,
    fetchMock,
    plays,
    user,
    statuses,
    notices,
    fatal,
    retrying,
    cards,
    timings,
    tick,
    segment,
    clock: { get now() { return now; }, set now(value: number) { now = value; } },
    assistant: () => conversation.drain(now).filter((update) => update.role === "assistant"),
  };
}

const b64 = (text: string) => Buffer.from(text).toString("base64");

describe("konuşma yöneticisi", () => {
  it("söz gönderilir; öğrencinin satırı yazıya dökümle, öğretmeninki çalan sesle kelime kelime gelir", async () => {
    const h = harness();
    h.conversation.speechStart(500);
    h.conversation.segment(h.segment(1_000));
    await h.tick();
    expect(h.fetchMock).toHaveBeenCalledTimes(1);
    const form = h.streams[0]!.form;
    expect(form.get("kind")).toBe("speech");
    expect(form.has("deckOperationId")).toBe(false);
    expect(form.get("speed")).toBe("1.15");
    expect(form.getAll("audio")).toHaveLength(1);
    h.streams[0]!.send({ t: "stt", text: "Sorum şu", uncertain: [], model: "m", fallback: false });
    h.streams[0]!.send({ t: "sentence", index: 0, text: "Bir iki üç dört." });
    h.streams[0]!.send({ t: "audio", index: 0, audio: b64("c0"), mime: "audio/mpeg" });
    await h.tick();
    expect(h.user.at(-1)).toMatchObject({ role: "user", text: "Sorum şu", final: true });
    expect(h.assistant()).toEqual([]);
    h.clock.now = 1_600;
    h.plays[0]!.handlers.onStart(1_000);
    expect(h.statuses.at(-1)).toBe("speaking");
    h.clock.now = 2_100;
    const half = h.assistant().at(-1)!;
    expect(half.final).toBe(false);
    expect(half.text.split(" ").length).toBeLessThan(4);
    h.streams[0]!.send({ t: "done", text: "Bir iki üç dört." });
    h.streams[0]!.close();
    await h.tick();
    h.clock.now = 2_700;
    h.plays[0]!.handlers.onEnd();
    const last = h.assistant().at(-1)!;
    expect(last).toMatchObject({ text: "Bir iki üç dört.", final: true });
    expect(h.statuses.at(-1)).toBe("listening");
    expect(h.timings.find((timing) => timing.speechEndToFirstAudioMs !== null)?.speechEndToFirstAudioMs).toBe(600);
  });

  it("bölünmüş konuşma: öğretmen konuşmadan 1,5 sn içinde gelen söz öncekiyle tek mesajda birleşir", async () => {
    const h = harness();
    h.conversation.speechStart(500);
    h.conversation.segment(h.segment(1_000));
    await h.tick();
    h.streams[0]!.send({ t: "stt", text: "Birinci kısım", uncertain: [], model: "m", fallback: false });
    await h.tick();
    h.conversation.speechStart(1_000 + 1_200);
    expect(h.streams[0]!.signal.aborted).toBe(true);
    h.conversation.segment(h.segment(3_000));
    await h.tick();
    const form = h.streams[1]!.form;
    expect(JSON.parse(String(form.get("priorText")))).toEqual(["Birinci kısım"]);
    expect(form.getAll("audio")).toHaveLength(1);
    h.streams[1]!.send({ t: "stt", text: "Birinci kısım ikinci kısım", uncertain: [], model: "m", fallback: false });
    await h.tick();
    const userIds = new Set(h.user.filter((update) => update.text).map((update) => update.id));
    expect(userIds.size).toBe(1);
    expect(h.user.at(-1)!.text).toBe("Birinci kısım ikinci kısım");
  });

  it("önceki sözün metni gelmeden yeni söz başlarsa ara uzun olsa da birleşir (iki ses parçası); metni gelmişse ve ara uzunsa ayrı mesaj", async () => {
    const h = harness();
    h.conversation.speechStart(500);
    h.conversation.segment(h.segment(1_000));
    await h.tick();
    h.conversation.speechStart(5_000);
    h.conversation.segment(h.segment(6_000));
    await h.tick();
    expect(h.streams[1]!.form.getAll("audio")).toHaveLength(2);

    const g = harness();
    g.conversation.speechStart(500);
    g.conversation.segment(g.segment(1_000));
    await g.tick();
    g.streams[0]!.send({ t: "stt", text: "Birinci soru", uncertain: [], model: "m", fallback: false });
    await g.tick();
    g.conversation.speechStart(5_000);
    g.conversation.segment(g.segment(6_000));
    await g.tick();
    expect(JSON.parse(String(g.streams[1]!.form.get("priorText")))).toEqual([]);
    expect(JSON.parse(String(g.streams[1]!.form.get("history")))).toEqual([{ role: "user", text: "Birinci soru" }]);
  });

  it.each(["stt_empty", "stt_failed", "noise", "discard"] as const)(
    "ilk sesten önce %s, hazırlanan cevabı silmez ve yeniden ürettirmez", async (why) => {
      const h = harness();
      h.conversation.speechStart(500);
      h.conversation.segment(h.segment(1_000));
      const first = h.streams[0]!;
      first.send({ t: "stt", text: "Örneği açıklar mısın?", uncertain: [], model: "m", fallback: false });
      first.send({ t: "sentence", index: 0, text: "İlk adım." });
      await h.tick();
      h.clock.now = 3_000;
      h.conversation.speechStart(3_000);
      expect(first.signal.aborted).toBe(false);
      if (why !== "discard") h.conversation.segment(h.segment(3_500));
      first.send({ t: "audio", index: 0, audio: b64("ilk"), mime: "audio/wav" });
      first.send({ t: "done", text: "İlk adım." });
      await h.tick();
      expect(h.plays).toHaveLength(0);
      if (why === "discard") h.conversation.discardSpeech();
      else {
        const probe = h.streams[1]!;
        expect(probe.form.has("teacherRecent")).toBe(false);
        expect(probe.form.has("afterHoldMs")).toBe(false);
        if (why !== "stt_failed") probe.send({ t: "stt", text: "", uncertain: [], model: "m", fallback: false,
          ...(why === "noise" ? { ignored: "noise" as const } : {}) });
        if (why !== "noise") probe.send({ t: "error", code: why, stage: "stt", message: "Ses yok" });
      }
      await h.tick();
      expect(h.conversation.holding).toBe(false);
      expect(h.plays.map(p => p.key)).toEqual(["ilk"]);
      expect(h.fetchMock).toHaveBeenCalledTimes(why === "discard" ? 1 : 2);
      expect(h.notices.filter(Boolean)).toEqual([]);
      h.plays[0]!.handlers.onStart(500);
      h.clock.now += 600;
      h.plays[0]!.handlers.onEnd();
      h.assistant();
      expect(h.conversation.transcriptForEnd().turns).toEqual([
        { role: "user", text: "Örneği açıklar mısın?" }, { role: "assistant", text: "İlk adım." },
      ]);
      expect(h.conversation.busy).toBe(false);
    },
  );

  it("ilk sesten önce gerçek bir yeni söz, yalnız döküm gelince eski cevabı keser", async () => {
    const h = harness();
    h.conversation.sendText("Bir örnek ver");
    const first = h.streams[0]!;
    h.conversation.speechStart(3_000);
    h.conversation.segment(h.segment(3_600));
    expect(first.signal.aborted).toBe(false);
    const next = h.streams[1]!;
    next.send({ t: "stt", text: "Vazgeçtim", uncertain: [], model: "m", fallback: false });
    next.send({ t: "done", text: "" });
    await h.tick();
    expect(first.signal.aborted).toBe(true);
    expect(h.user.at(-1)?.text).toBe("Vazgeçtim");
    expect(h.plays).toHaveLength(0);
    expect(h.conversation.busy).toBe(false);
  });

  it("araya girme: model ve ses isteği AbortController ile kesilir, ses kuyruğu boşalır, söz okunan kelimede donar", async () => {
    const h = harness();
    h.conversation.speechStart(500);
    h.conversation.segment(h.segment(1_000));
    await h.tick();
    h.streams[0]!.send({ t: "stt", text: "Soru", uncertain: [], model: "m", fallback: false });
    h.streams[0]!.send({ t: "sentence", index: 0, text: "Bir iki üç dört beş altı yedi sekiz." });
    h.streams[0]!.send({ t: "audio", index: 0, audio: b64("c0"), mime: "audio/mpeg" });
    h.streams[0]!.send({ t: "sentence", index: 1, text: "Duyulmayan ikinci cümle." });
    await h.tick();
    h.clock.now = 2_000;
    h.plays[0]!.handlers.onStart(2_000);
    h.clock.now = 2_900;
    h.assistant();
    // Ses algılandı: öğretmen önce bekletilir (10 Aralık 2026); söz gerçek çıkınca araya girme kesinleşir.
    h.conversation.speechStart(2_900);
    expect(h.streams[0]!.signal.aborted).toBe(false);
    expect(h.conversation.holding).toBe(true);
    h.clock.now = 3_600;
    h.conversation.segment(h.segment(3_500));
    await h.tick();
    h.streams[1]!.send({ t: "stt", text: "Dur", uncertain: [], model: "m", fallback: false });
    await h.tick();
    expect(h.streams[0]!.signal.aborted).toBe(true);
    expect(h.plays[0]!.stopped).toBe(true);
    expect(h.conversation.holding).toBe(false);
    const frozen = h.assistant().find((update) => update.final)!;
    expect(frozen.final).toBe(true);
    expect(frozen.text.length).toBeGreaterThan(0);
    expect(frozen.text).not.toContain("ikinci");
    expect("Bir iki üç dört beş altı yedi sekiz.".startsWith(frozen.text)).toBe(true);
    const saved = h.conversation.transcriptForEnd().turns;
    expect(saved).toEqual([
      { role: "user", text: "Soru" },
      { role: "assistant", text: frozen.text },
      { role: "user", text: "Dur" },
    ]);
  });

  it("deste kimliği ağ denemesinde korunur, yalnız eşleşen döküm için tek işlem başlatılır", async () => {
    const deckRequest = vi.fn();
    const h = harness({ deckRequest, fail: (n) => n === 1 ? new TypeError("network") : null });
    h.conversation.speechStart(500);
    h.conversation.segment(h.segment(1_000));
    await h.tick();
    const stream = h.streams[0]!;
    const operationId = String(stream.form.get("deckOperationId"));
    expect(operationId).toMatch(/^[\da-f-]{36}$/u);
    expect((h.fetchMock.mock.calls[0]![1].body as FormData).get("deckOperationId")).toBe(operationId);
    const message = "Fotosentez için 5 kart hazırla.";
    const request = { operationId, message, history: [] };
    stream.send({ t: "deck_request", request });
    stream.send({ t: "stt", text: message, uncertain: [], model: "m", fallback: false });
    stream.send({ t: "deck_request", request: { ...request, operationId: "başka" } });
    stream.send({ t: "deck_request", request: { ...request, message: "7 kart hazırla." } });
    await h.tick();
    expect(deckRequest).not.toHaveBeenCalled();
    stream.send({ t: "deck_request", request });
    stream.send({ t: "deck_request", request });
    await h.tick();
    expect(deckRequest).toHaveBeenCalledExactlyOnceWith(request);
    h.conversation.speechStart(1_200);
    h.conversation.segment(h.segment(1_800));
    await h.tick();
    expect(h.streams[1]!.form.get("deckOperationId")).not.toBe(operationId);
    expect(h.streams[1]!.form.get("priorText")).toBe("[]");
    h.streams[1]!.send({ t: "done", text: "" });
    await h.tick();
  });

  async function explaining(message: string, deckUncertain = false) {
    const deckRequest = vi.fn();
    const h = harness({ deckRequest });
    h.conversation.setPushToTalk(true);
    h.conversation.speechStart(500);
    h.conversation.segment({ ...h.segment(1_000), source: "ptt" });
    await h.tick();
    const stream = h.streams[0]!;
    const request = { operationId: String(stream.form.get("deckOperationId")), message, history: [] };
    stream.send({ t: "stt", text: message, uncertain: [], deckUncertain: deckUncertain || undefined, model: "m", fallback: false });
    stream.send({ t: "sentence", index: 0, text: "İki üssü üç, üç tane ikinin çarpımıdır." });
    stream.send({ t: "audio", index: 0, audio: b64("c0"), mime: "audio/mpeg" });
    await h.tick();
    h.plays[0]!.handlers.onStart(1_000);
    expect(h.statuses.at(-1)).toBe("speaking");
    return { ...h, deckRequest, stream, request };
  }

  it.each(["Daha basit anlat ve bu konudan bana beş kart oluştur.", "Anlamadım, bir de kısa bir podcast hazırla."])(
    "Bas Konuş · açıklamanın ilk sesi başladıktan sonra eşleşen teklifi yalnız bir defa gösterir · %s", async message => {
      const h = await explaining(message);
      const { stream, request } = h;
      stream.send({ t: "deck_request", request: { ...request, operationId: "başka" } });
      stream.send({ t: "deck_request", request: { ...request, message: "7 kart hazırla." } });
      await h.tick();
      expect(h.deckRequest).not.toHaveBeenCalled();
      stream.send({ t: "deck_request", request });
      stream.send({ t: "deck_request", request });
      stream.send({ t: "done", text: "Bitti." });
      await h.tick();
      expect(h.deckRequest).toHaveBeenCalledExactlyOnceWith(request);
    },
  );

  it.each(["belirsiz", "iptal", "yeni söz", "bitmiş"])("Bas Konuş · %s durumunda geciken teklif açılmaz", async state => {
    const h = await explaining("Daha basit anlat ve beş kart hazırla.", state === "belirsiz");
    if (state === "yeni söz") {
      h.conversation.speechStart(1_300);
      h.conversation.segment({ ...h.segment(1_800), source: "ptt" });
    }
    if (state === "bitmiş") h.stream.send({ t: "done", text: "Bitti." });
    h.stream.send({ t: "deck_request", request: h.request });
    if (state === "iptal") expect(h.conversation.interruptNow()).toBe(true);
    await h.tick();
    expect(h.deckRequest).not.toHaveBeenCalled();
    if (state === "yeni söz") {
      const current = h.streams[1]!;
      const message = "Fotosentez için 5 kart hazırla.";
      const request = { operationId: String(current.form.get("deckOperationId")), message, history: [] };
      current.send({ t: "stt", text: message, uncertain: [], model: "m", fallback: false });
      current.send({ t: "deck_request", request });
      await h.tick();
      expect(h.deckRequest).toHaveBeenCalledExactlyOnceWith(request);
    }
  });

  it("parçalı komut birleşirken düşük güven kaybolmaz", async () => {
    const deckRequest = vi.fn();
    const h = harness({ deckRequest });
    h.conversation.speechStart(500);
    h.conversation.segment(h.segment(1_000));
    await h.tick();
    const first = h.streams[0]!;
    first.send({ t: "stt", text: "Fotosentez için", uncertain: [], deckUncertain: true, model: "m", fallback: false });
    await h.tick();
    h.conversation.speechStart(1_200);
    h.conversation.segment(h.segment(1_800));
    await h.tick();
    const second = h.streams[1]!;
    expect(second.form.get("priorDeckUncertain")).toBe("1");
    expect(second.form.get("deckOperationId")).toBe(first.form.get("deckOperationId"));
    const message = "Fotosentez için 5 kart hazırla.";
    second.send({ t: "stt", text: message, uncertain: [], model: "m", fallback: false });
    second.send({ t: "deck_request", request: { operationId: String(second.form.get("deckOperationId")), message, history: [] } });
    second.send({ t: "done", text: "" });
    await h.tick();
    expect(deckRequest).not.toHaveBeenCalled();
    expect(h.conversation.transcriptForEnd().turns).toHaveLength(0);
    h.conversation.sendText("Bu konudan beş kart oluştur");
    await h.tick();
    expect(JSON.parse(String(h.streams[2]!.form.get("history")))).toEqual([]);
    h.streams[2]!.send({ t: "done", text: "" });
    await h.tick();
  });

  it("ağ hatasında söz en çok 3 kez gönderilir (ek kredi yok); hep düşerse temiz uyarı, görüşme sürer", async () => {
    const network = new TypeError("fetch failed");
    const h = harness({ fail: (attempt) => (attempt < 3 ? network : null) });
    h.conversation.speechStart(500);
    h.conversation.segment(h.segment(1_000));
    await h.tick();
    expect(h.fetchMock).toHaveBeenCalledTimes(3);
    expect(h.retrying).toContain(true);
    h.streams[0]!.send({ t: "done", text: "" });
    h.streams[0]!.close();
    await h.tick();
    expect(h.retrying.at(-1)).toBe(false);

    const dead = harness({ fail: () => network });
    dead.conversation.speechStart(500);
    dead.conversation.segment(dead.segment(1_000));
    await dead.tick();
    expect(dead.fetchMock).toHaveBeenCalledTimes(3);
    expect(dead.notices).toContain(VOICE_TURN_ERROR_MESSAGE.busy);
    expect(dead.fatal).toEqual([]);
    expect(dead.statuses.at(-1)).toBe("listening");
  });

  it("oturum bittiyse (süre / kredi) kanca görüşmeyi kapatır; yazıya döküm hatası temiz uyarı", async () => {
    const quota = harness({ fail: () => new Response(JSON.stringify({ ok: false, code: "quota" }), { status: 409 }) });
    quota.conversation.speechStart(500);
    quota.conversation.segment(quota.segment(1_000));
    await quota.tick();
    expect(quota.fatal).toEqual(["quota"]);
    expect(quota.fetchMock).toHaveBeenCalledTimes(1);

    const h = harness();
    h.conversation.speechStart(500);
    h.conversation.segment(h.segment(1_000));
    await h.tick();
    h.streams[0]!.send({ t: "error", code: "stt_failed", message: VOICE_TURN_ERROR_MESSAGE.stt_failed, stage: "stt" });
    await h.tick();
    expect(h.notices).toContain(VOICE_TURN_ERROR_MESSAGE.stt_failed);
    expect(h.user.at(-1)).toMatchObject({ role: "user", text: "", final: true });
  });

  it("sesi üretilemeyen cümle: metni gösterilir ve öğrenciye söylenir", async () => {
    const h = harness();
    h.conversation.greet();
    await h.tick();
    h.streams[0]!.send({ t: "sentence", index: 0, text: "Sessiz kalan cümle." });
    h.streams[0]!.send({ t: "audio", index: 0, failed: true });
    h.streams[0]!.send({ t: "done", text: "Sessiz kalan cümle." });
    h.streams[0]!.close();
    await h.tick();
    expect(h.notices).toContain(VOICE_TTS_FAILED_NOTICE);
    expect(h.assistant().at(-1)).toMatchObject({ text: "Sessiz kalan cümle.", final: true });
  });

  it("fotoğraf: satırda adıyla, kendi turuyla gider; sonraki sözde de modele gider; görüşme başına sınır", async () => {
    const h = harness();
    const image = new Blob([new Uint8Array(10)], { type: "image/jpeg" });
    expect(h.conversation.sendImage(image)).toBe("sent");
    await h.tick();
    expect(h.user.at(-1)).toMatchObject({ text: IMAGE_TURN_TEXT, final: true });
    expect(h.streams[0]!.form.get("kind")).toBe("image");
    expect(h.streams[0]!.form.get("image")).toBeTruthy();
    h.streams[0]!.send({ t: "done", text: "" });
    h.streams[0]!.close();
    await h.tick();
    h.conversation.speechStart(5_000);
    h.conversation.segment(h.segment(5_500));
    await h.tick();
    expect(h.streams[1]!.form.get("image")).toBeTruthy();
    for (let index = 1; index < REALTIME_IMAGE_MAX; index += 1) h.conversation.sendImage(image);
    expect(h.conversation.sendImage(image)).toBe("limit");
  });

  it("tahta kartı akışa eklenir; kayıtta cevaba bağlanır", async () => {
    const h = harness();
    h.conversation.speechStart(500);
    h.conversation.segment(h.segment(1_000));
    await h.tick();
    h.streams[0]!.send({ t: "stt", text: "Soru", uncertain: [], model: "m", fallback: false });
    h.streams[0]!.send({ t: "sentence", index: 0, text: "Cevap." });
    h.streams[0]!.send({ t: "card", card: { kind: "formula", title: "Bağıntı", body: "$x+y$" } });
    h.streams[0]!.send({ t: "audio", index: 0, audio: b64("c0"), mime: "audio/mpeg" });
    h.streams[0]!.send({ t: "done", text: "Cevap." });
    h.streams[0]!.close();
    await h.tick();
    h.plays[0]!.handlers.onStart(300);
    h.clock.now += 400;
    h.plays[0]!.handlers.onEnd();
    h.assistant();
    expect(h.cards).toEqual([{ id: "card_1", kind: "formula", title: "Bağıntı", body: "$x+y$" }]);
    expect(h.conversation.transcriptForEnd().cards).toEqual([{ kind: "formula", title: "Bağıntı", body: "$x+y$", afterTurn: 1 }]);
  });
});
