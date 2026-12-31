import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/*
  L-0 ses modeli ve model geçişi (10 Aralık 2026). OpenAI'nin kullanımdan kaldırma sayfasına göre gpt-4o-mini-tts
  6 Ocak 2027'de kapanıyor; yerine geçen gpt-realtime-2.1-mini yalnız Realtime ucunda çalışıyor. Aynı turda 90 gün
  içinde kapanan öbür modeller de geçti (gpt-4.1/4o/4o-mini → luna/terra, gpt-4o-transcribe → gpt-transcribe,
  gpt-image-1.5 → gpt-image-2.6-flare). Bu dosya beş şeyi tutar:
  1. emeklilik haritası rol korur ve tarihli anlık görüntüleri tanır;
  2. ortamda yazılı eski ad isteğe gitmez (env + istek yakalayıcısı, parametreler uyarlanır);
  3. Realtime seslendirme istemcisi olayları doğru gönderir, sesi toplar, hatayı ayırır;
  4. eski modelde ücreti ödenmiş bölüm ücretsiz çalar, iki model bir bölümde karışmaz;
  5. bekçi: seslendirme yalnız speech.ts'ten, emekli ad yalnız izin verilen dosyalarda.
*/

describe("emeklilik haritası", async () => {
  const { liveModel, retiredModel, daysUntilShutdown, retiredEnvSettings, isRealtimeModel } = await import("@/lib/ai/model-retirement");

  it("rol korunur: standart → luna, güçlü → terra, ses → Realtime, yazıya döküm → gpt-transcribe, görsel → flare", () => {
    expect(liveModel("gpt-4o-mini")).toBe("gpt-6-luna");
    expect(liveModel("gpt-4.1-mini")).toBe("gpt-6-luna");
    expect(liveModel("gpt-4.1")).toBe("gpt-6.1-terra");
    expect(liveModel("gpt-4o")).toBe("gpt-6.1-terra");
    expect(liveModel("gpt-4o-mini-tts")).toBe("gpt-realtime-2.1-mini");
    expect(liveModel("tts-1-hd")).toBe("gpt-realtime-2.1-mini");
    expect(liveModel("gpt-4o-transcribe")).toBe("gpt-transcribe");
    expect(liveModel("gpt-4o-mini-transcribe")).toBe("gpt-transcribe");
    expect(liveModel("gpt-image-1.5")).toBe("gpt-image-2.6-flare");
    expect(liveModel("gpt-image-2")).toBe("gpt-image-2.6-flare");
  });

  it("uzun ad kısasıyla karışmaz; tarihli anlık görüntü ana ada düşer; canlı model değişmez", () => {
    expect(retiredModel("gpt-4o-mini-tts")?.kind).toBe("speech");
    expect(retiredModel("gpt-4.1-mini")?.replacement).toBe("gpt-6-luna");
    expect(liveModel("gpt-4o-mini-2024-07-18")).toBe("gpt-6-luna");
    expect(liveModel("gpt-4.1-2025-04-14")).toBe("gpt-6.1-terra");
    expect(liveModel("gpt-4o-mini-tts-2025-12-15")).toBe("gpt-realtime-2.1-mini");
    for (const model of ["gpt-6-luna", "gpt-6.1-terra", "gpt-realtime-2.1-mini", "gpt-transcribe", "gpt-image-2.6-flare", "text-embedding-3-small"]) {
      expect(liveModel(model)).toBe(model);
    }
    expect(liveModel("")).toBe("");
  });

  it("kapanışa kalan gün ve ortamdaki emekli ayarlar", () => {
    expect(daysUntilShutdown("2027-01-06", new Date("2026-12-10T12:00:00Z"))).toBe(27);
    expect(daysUntilShutdown("2026-12-01", new Date("2026-12-10T12:00:00Z"))).toBe(-9);
    const rows = retiredEnvSettings({ OPENAI_STANDARD_MODEL: "gpt-4o-mini", OPENAI_ADVANCED_MODEL: "gpt-4.1", OPENAI_CONTENT_MODEL: "gpt-6-luna" });
    expect(rows.map((row) => [row.key, row.replacement])).toEqual([
      ["OPENAI_STANDARD_MODEL", "gpt-6-luna"],
      ["OPENAI_ADVANCED_MODEL", "gpt-6.1-terra"],
    ]);
    expect(isRealtimeModel("gpt-realtime-2.1-mini")).toBe(true);
    expect(isRealtimeModel("gpt-4o-mini-tts")).toBe(false);
  });
});

describe("ortamdaki eski ad isteğe gitmez", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it("Vercel'deki gpt-4o-mini / gpt-4.1 ayarları yerine geçen modele çevrilir", async () => {
    vi.stubEnv("OPENAI_STANDARD_MODEL", "gpt-4o-mini");
    vi.stubEnv("OPENAI_ADVANCED_MODEL", "gpt-4.1");
    vi.stubEnv("OPENAI_TTS_MODEL", "gpt-4o-mini-tts");
    vi.stubEnv("OPENAI_IMAGE_MODEL", "gpt-image-1.5");
    vi.stubEnv("OPENAI_STT_MODEL", "gpt-4o-mini-transcribe");
    vi.resetModules();
    const { env } = await import("@/lib/env");
    expect(env.OPENAI_STANDARD_MODEL).toBe("gpt-6-luna");
    expect(env.OPENAI_ADVANCED_MODEL).toBe("gpt-6.1-terra");
    expect(env.OPENAI_TTS_MODEL).toBe("gpt-realtime-2.1-mini");
    expect(env.OPENAI_TTS_FALLBACK_MODEL).toBe("gpt-realtime-2.1");
    expect(env.OPENAI_IMAGE_MODEL).toBe("gpt-image-2.6-flare");
    expect(env.OPENAI_STT_MODEL).toBe("gpt-transcribe");
  });
});

describe("istek yakalayıcısı (`withLiveModel`)", async () => {
  const { withLiveModel } = await import("@/lib/ai/openai-client");
  const CHAT = "https://api.openai.com/v1/chat/completions";
  const send = (url: string, body: Record<string, unknown>) =>
    JSON.parse(String(withLiveModel(url, { method: "POST", body: JSON.stringify(body), headers: { "content-length": "9" } })?.body));

  beforeEach(() => vi.spyOn(console, "warn").mockImplementation(() => undefined));
  afterEach(() => vi.restoreAllMocks());

  it("akıl yürütmeyen eski model → luna: max_tokens çevrilir, örnekleme alanları çıkar, düşük düzey", () => {
    expect(send(CHAT, { model: "gpt-4o-mini", messages: [], temperature: 0.2, top_p: 0.9, max_tokens: 300 })).toEqual({
      model: "gpt-6-luna",
      messages: [],
      max_completion_tokens: 2400,
      reasoning_effort: "low",
    });
  });

  it("araçlı sohbet isteğinde luna yalnız 'none' kabul ediyor", () => {
    const out = send(CHAT, { model: "gpt-4o-mini", messages: [], tools: [{ type: "function", function: { name: "f" } }] });
    expect(out.reasoning_effort).toBe("none");
  });

  it("terra düşünme düzeyi verilmeden çağrılırsa düşük alır; verilmişse dokunulmaz", () => {
    expect(send(CHAT, { model: "gpt-6.1-terra", messages: [] }).reasoning_effort).toBe("low");
    expect(send(CHAT, { model: "gpt-6.1-terra", messages: [], reasoning_effort: "high" }).reasoning_effort).toBe("high");
    expect(send("https://api.openai.com/v1/responses", { model: "gpt-4.1", input: "x" })).toEqual({
      model: "gpt-6.1-terra",
      input: "x",
      reasoning: { effort: "low" },
    });
  });

  it("görsel ucunda eski model çevrilir; canlı model ve bilinmeyen uç dokunulmaz", () => {
    expect(send("https://api.openai.com/v1/images/generations", { model: "gpt-image-1.5", prompt: "p" }).model).toBe("gpt-image-2.6-flare");
    const luna = { method: "POST", body: JSON.stringify({ model: "gpt-6-luna", messages: [] }) };
    expect(withLiveModel(CHAT, luna)).toBe(luna);
    const speech = { method: "POST", body: JSON.stringify({ model: "gpt-4o-mini-tts", input: "x" }) };
    expect(withLiveModel("https://api.openai.com/v1/audio/speech", speech)).toBe(speech);
  });
});

/** Yerleşik WebSocket'in yerine: gönderilenleri tutar, sunucu olaylarını elle oynatır. */
function fakeSocket() {
  const sent: Record<string, unknown>[] = [];
  const socket = {
    readyState: 1,
    sent,
    closed: false,
    send: (data: string) => sent.push(JSON.parse(data)),
    close: () => {
      socket.closed = true;
    },
    onopen: null as ((event: unknown) => void) | null,
    onmessage: null as ((event: { data: unknown }) => void) | null,
    onerror: null as ((event: unknown) => void) | null,
    onclose: null as ((event: { code?: number; reason?: string }) => void) | null,
    emit(event: Record<string, unknown>) {
      socket.onmessage?.({ data: JSON.stringify(event) });
    },
  };
  return socket;
}

describe("Realtime seslendirme istemcisi", async () => {
  const rt = await import("@/lib/ai/realtime-speech");

  it("açılışta üç olay: oturum (ses, hız, 24 kHz PCM, birebir okuma talimatı), metin, cevap", () => {
    const events = rt.realtimeSpeechEvents({ text: "Merhaba.", voice: "marin", style: "Sıcak.", speed: 2 });
    expect(events.map((event) => event.type)).toEqual(["session.update", "conversation.item.create", "response.create"]);
    const session = (events[0] as { session: Record<string, unknown> }).session as {
      output_modalities: string[];
      instructions: string;
      audio: { input: { turn_detection: null }; output: { format: { type: string; rate: number }; voice: string; speed: number } };
    };
    expect(session.output_modalities).toEqual(["audio"]);
    expect(session.audio.output).toEqual({ format: { type: "audio/pcm", rate: 24_000 }, voice: "marin", speed: 1.5 });
    expect(session.audio.input.turn_detection).toBeNull();
    expect(session.instructions).toContain("hiçbir kelimesini değiştirmeden");
    expect(session.instructions).toContain("Okuma üslubu: Sıcak.");
  });

  it("ses parçalarını toplar, dökümü ve kullanımı döner, bağlantıyı kapatır", async () => {
    const socket = fakeSocket();
    let url = "";
    let headers: Record<string, string> = {};
    const promise = rt.speakWithRealtime({
      apiKey: "k",
      model: "gpt-realtime-2.1-mini",
      text: "Mitoz.",
      voice: "marin",
      timeoutMs: 5_000,
      socketFactory: (u, init) => {
        url = u;
        headers = init.headers;
        return socket;
      },
    });
    socket.onopen?.({});
    expect(socket.sent).toHaveLength(3);
    socket.emit({ type: "response.output_audio.delta", delta: Buffer.from([1, 0, 2, 0]).toString("base64") });
    socket.emit({ type: "response.audio.delta", delta: Buffer.from([3, 0]).toString("base64") });
    socket.emit({ type: "response.output_audio_transcript.done", transcript: "Mitoz." });
    socket.emit({
      type: "response.done",
      response: {
        status: "completed",
        usage: { input_token_details: { text_tokens: 40 }, output_token_details: { audio_tokens: 25, text_tokens: 6 } },
      },
    });
    const result = await promise;
    expect(url).toBe("wss://api.openai.com/v1/realtime?model=gpt-realtime-2.1-mini");
    expect(headers.Authorization).toBe("Bearer k");
    expect([...result.pcm]).toEqual([1, 0, 2, 0, 3, 0]);
    expect(result.transcript).toBe("Mitoz.");
    expect(result.usage).toEqual({ textIn: 40, audioOut: 25, textOut: 6 });
    expect(socket.closed).toBe(true);
  });

  it("K094 · boş ses başarı sayılmaz, önbellek metin girdisine ikinci kez eklenmez", async () => {
    const socket = fakeSocket();
    const onResponse = vi.fn();
    const promise = rt.speakWithRealtime({ apiKey:"k", model:"x", text:"a", voice:"marin",
      timeoutMs:5000, socketFactory:()=>socket, onResponse });
    socket.onopen?.({});
    socket.emit({ type:"response.done", response:{id:"r",status:"completed",usage:{
      input_token_details:{text_tokens:16,cached_tokens:10},output_token_details:{text_tokens:4,audio_tokens:0},
    }} });
    await expect(promise).rejects.toMatchObject({code:"empty_audio"});
    expect(onResponse).toHaveBeenCalledExactlyOnceWith({textIn:16,cachedTextIn:10,textOut:4,audioOut:0},"r","failed");
  });

  it("K094 · kısmi PCM ve kayıp bağlantı, kullanım olmadan başarı veya mükerrer gider yazmaz", async () => {
    const socket = fakeSocket();
    const onResponse = vi.fn();
    const promise = rt.speakWithRealtime({ apiKey:"k", model:"x", text:"a", voice:"marin",
      timeoutMs:5000, socketFactory:()=>socket, onResponse });
    socket.onopen?.({});
    socket.emit({ type:"response.created", response:{ id:"r" } });
    socket.emit({ type:"response.output_audio.delta", delta:"AAAA" });
    socket.onerror?.({});
    socket.emit({ type:"response.done", response:{id:"r",status:"completed"} });
    await expect(promise).rejects.toThrow();
    expect(onResponse).toHaveBeenCalledExactlyOnceWith({ textIn:0, textOut:0, audioOut:0 }, "r", "failed");
  });

  it.each([
    [{ output_tokens: 16 }, 0, 0],
    [{ output_tokens: 16, output_token_details: { text_tokens: 5 } }, 11, 5],
    [{ output_token_details: { audio_tokens: 11, text_tokens: 5 } }, 11, 5],
  ] as const)("ses ve metni çift fiyatlamaz, başarısız yanıtın ölçüsünü saklar (%j)", async (usage, audioOut, textOut) => {
    const socket = fakeSocket();
    const onResponse = vi.fn();
    const promise = rt.speakWithRealtime({ apiKey: "k", model: "x", text: "a", voice: "marin",
      timeoutMs: 5_000, socketFactory: () => socket, onResponse });
    socket.onopen?.({});
    socket.emit({ type: "response.done", response: { id: "r", status: "failed", usage } });
    await expect(promise).rejects.toThrow();
    expect(onResponse).toHaveBeenCalledExactlyOnceWith({ textIn: 0, audioOut, textOut }, "r", "failed");
  });

  it("'model yok' hatası ayrı kodla döner (yedeğe geçiş için); ayar reddi de isteği düşürür", async () => {
    const socket = fakeSocket();
    const promise = rt.speakWithRealtime({ apiKey: "k", model: "x", text: "a", voice: "marin", timeoutMs: 5_000, socketFactory: () => socket });
    socket.onopen?.({});
    socket.emit({ type: "error", error: { code: "model_not_found", message: "The model x does not exist" } });
    await expect(promise).rejects.toMatchObject({ code: "model_unavailable" });

    const second = fakeSocket();
    const rejected = rt.speakWithRealtime({ apiKey: "k", model: "m", text: "a", voice: "marin", timeoutMs: 5_000, socketFactory: () => second });
    second.onopen?.({});
    // Ayar reddedilirse model metni okumak yerine sohbet eder (10 Aralık 2026'da görüldü): ses kullanılmamalı.
    second.emit({ type: "error", error: { code: "integer_below_min_value", message: "rate" } });
    second.emit({ type: "response.output_audio.delta", delta: "AAAA" });
    await expect(rejected).rejects.toMatchObject({ code: "provider_error" });
  });

  it("süre dolunca ve iptal edilince düşer; boş ses kabul edilmez", async () => {
    vi.useFakeTimers();
    const slow = fakeSocket();
    const timed = rt.speakWithRealtime({ apiKey: "k", model: "m", text: "a", voice: "marin", timeoutMs: 1_000, socketFactory: () => slow });
    const assertion = expect(timed).rejects.toMatchObject({ code: "timeout" });
    await vi.advanceTimersByTimeAsync(1_001);
    await assertion;
    vi.useRealTimers();

    const controller = new AbortController();
    const aborted = rt.speakWithRealtime({ apiKey: "k", model: "m", text: "a", voice: "marin", timeoutMs: 5_000, signal: controller.signal, socketFactory: () => fakeSocket() });
    controller.abort();
    await expect(aborted).rejects.toMatchObject({ code: "aborted" });

    const empty = fakeSocket();
    const none = rt.speakWithRealtime({ apiKey: "k", model: "m", text: "a", voice: "marin", timeoutMs: 5_000, socketFactory: () => empty });
    empty.emit({ type: "response.done", response: { status: "completed" } });
    await expect(none).rejects.toMatchObject({ code: "empty_audio" });
  });

  it("birebir okuma ölçüsü, WAV başlığı, örnek hızı dönüşümü", () => {
    expect(rt.verbatimScore("Mitoz bölünmede sayı değişmez.", "Mitoz bölünmede sayı değişmez")).toBe(1);
    expect(rt.verbatimScore("Mitoz bölünmede sayı değişmez.", "Merhaba! Size nasıl yardımcı olabilirim?")).toBeLessThan(rt.VERBATIM_MIN_SCORE);
    expect(rt.verbatimScore("Bir şey.", "")).toBe(1);
    // Model rakamı okunuşuyla yazabilir (10 Aralık 2026 ölçümünde tek düşük skorun sebebi buydu).
    expect(rt.verbatimScore("E k eşittir 1 bölü 2 m v kare.", "E k eşittir bir bölü iki m v kare.")).toBe(1);
    const pcm = Buffer.alloc(48_000);
    const wav = rt.wavFromPcm16(pcm, 16_000);
    expect(wav.subarray(0, 4).toString("ascii")).toBe("RIFF");
    expect(wav.readUInt32LE(24)).toBe(16_000);
    expect(wav.readUInt32LE(40)).toBe(48_000);
    expect(rt.pcm16DurationMs(48_000, 24_000)).toBe(1000);
    const down = rt.resamplePcm16(pcm, 24_000, 16_000);
    expect(down.length).toBe(32_000);
    expect(rt.STORED_PCM_RATE).toBe(16_000);
  });
});

describe("speech.ts: yedek model ve birebir okuma", () => {
  afterEach(() => {
    vi.doUnmock("@/lib/ai/realtime-speech");
    vi.doUnmock("@/lib/ai/speech-health");
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  async function loadSpeech(speak: ReturnType<typeof vi.fn>, missing = vi.fn(async () => "noted" as const)) {
    vi.resetModules();
    vi.stubEnv("OPENAI_API_KEY", "test");
    vi.doMock("@/lib/ai/speech-health", () => ({ noteSpeechModelMissing: missing, noteSpeechSuccess: vi.fn() }));
    vi.doMock("@/lib/ai/realtime-speech", async () => {
      const actual = await vi.importActual<typeof import("@/lib/ai/realtime-speech")>("@/lib/ai/realtime-speech");
      return { ...actual, speakWithRealtime: speak };
    });
    return { speech: await import("@/lib/ai/speech"), missing };
  }

  it.each(["cedar", "marin", "coral"])("ilk bayttan önceki yedek ses, ton ve hızı korur • %s", async (voice) => {
    const { teacherCharacterByVoice } = await import("@/lib/teacher/characters");
    const instructions = teacherCharacterByVoice(voice).speechInstructions;
    const speak = vi.fn().mockRejectedValueOnce(Object.assign(new Error("model_not_found"), { status: 404 }))
      .mockResolvedValue({ pcm: Buffer.alloc(4800), transcript: "Devam.", usage: { textIn: 1, audioOut: 2, textOut: 0 } });
    const { speech } = await loadSpeech(speak);
    await speech.speakText({ text: "Devam.", voice, speed: 1.15, instructions });
    expect(speak).toHaveBeenCalledTimes(2);
    for (const [args] of speak.mock.calls) expect(args).toMatchObject({ voice, style: instructions, speed: 1.15 });
  });

  it("ses başladıktan sonra yedek modelle aynı cümleyi ikinci kez başlatmaz", async () => {
    const speak = vi.fn(async (input: { onAudioDelta?: (b: Buffer) => void }) => {
      input.onAudioDelta?.(Buffer.from([1, 2]));
      throw Object.assign(new Error("model_not_found"), { status: 404 });
    });
    const { speech } = await loadSpeech(speak);
    const onAudioChunk = vi.fn();
    await expect(speech.speakText({ text: "Devam.", voice: "cedar", instructions: "net", onAudioChunk }))
      .rejects.toThrow();
    expect(onAudioChunk).toHaveBeenCalledTimes(1);
    expect(speak).toHaveBeenCalledTimes(1);
  });

  it("asıl model 'kapatıldı' derse aynı istek bir kez yedek modelle, kurucuya uyarı", async () => {
    const { RealtimeSpeechError } = await vi.importActual<typeof import("@/lib/ai/realtime-speech")>("@/lib/ai/realtime-speech");
    const speak = vi.fn(async (input: { model: string }) => {
      if (input.model === "gpt-realtime-2.1-mini") throw new RealtimeSpeechError("model_unavailable", "deprecated");
      return { pcm: Buffer.alloc(4800), transcript: "", usage: { textIn: 1, audioOut: 2, textOut: 0 } };
    });
    const { speech, missing } = await loadSpeech(speak);
    const result = await speech.speakText({ text: "Merhaba.", voice: "marin", instructions: "x" });
    expect(speak.mock.calls.map((call) => (call[0] as { model: string }).model)).toEqual(["gpt-realtime-2.1-mini", "gpt-realtime-2.1"]);
    expect(missing).toHaveBeenCalledWith(expect.objectContaining({ model: "gpt-realtime-2.1-mini", fallback: "gpt-realtime-2.1" }));
    expect(result.model).toBe("gpt-realtime-2.1");
    expect(result.format).toEqual({ mime: "audio/wav", ext: "wav" });
    // 24 kHz 4.800 bayt = 100 ms; 16 kHz'e inince süre aynı.
    expect(result.durationMs).toBe(100);
    expect(result.usage).toEqual([
      { model: "gpt-realtime-2.1", tokensIn: 1, tokensOut: 0 },
      { model: "gpt-realtime-2.1-audio", tokensIn: 0, tokensOut: 2 },
    ]);
  });

  it("başka hatada yedeğe geçilmez; döküm metinle tutmazsa bir kez daha okutulur", async () => {
    const speak = vi
      .fn()
      .mockResolvedValueOnce({ pcm: Buffer.alloc(480), transcript: "Size nasıl yardımcı olabilirim?", usage: { textIn: 1, audioOut: 1, textOut: 1 } })
      .mockResolvedValueOnce({ pcm: Buffer.alloc(960), transcript: "Mitoz ikiye bölünür.", usage: { textIn: 1, audioOut: 2, textOut: 1 } });
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const { speech, missing } = await loadSpeech(speak);
    const result = await speech.speakText({ text: "Mitoz ikiye bölünür.", voice: "marin", instructions: "x" });
    expect(speak).toHaveBeenCalledTimes(2);
    expect(result.durationMs).toBe(20);
    expect(result.usage).toHaveLength(4);
    expect(missing).not.toHaveBeenCalled();

    const failing = vi.fn(async () => {
      throw new Error("network");
    });
    const loaded = await loadSpeech(failing);
    await expect(loaded.speech.speakText({ text: "a", voice: "marin", instructions: "x" })).rejects.toThrow("network");
    expect(failing).toHaveBeenCalledTimes(1);
  });
});

describe("eski modelin sesleri: ücretsiz çalar, karışmaz", () => {
  type Row = { storage_path: string; duration_ms: number };

  async function load() {
    vi.resetModules();
    const credits = { reserveCredits: vi.fn(async () => ({ ok: true, reservationId: "r", cost: 1 })), commitCredits: vi.fn(), refundCredits: vi.fn(), recordUsage: vi.fn(async () => undefined) };
    const synthesizeLine = vi.fn(async (text: string) => ({
      audio: Buffer.from("wav"),
      durationMs: 900,
      chars: text.length,
      model: "gpt-realtime-2.1-mini",
      format: { mime: "audio/wav", ext: "wav" },
      usage: [{ model: "gpt-realtime-2.1-mini-audio", tokensIn: 0, tokensOut: 7 }],
    }));
    vi.doMock("@/lib/credits/service", () => credits);
    vi.doMock("@/lib/ai/speech", () => ({
      audioHash: (text: string, speaker: string) => createHash("sha256").update(`new|${speaker}|${text}`).digest("hex"),
      legacyAudioHash: (text: string, speaker: string) => createHash("sha256").update(`old|${speaker}|${text}`).digest("hex"),
      synthesizeLine,
    }));
    const cache = await import("@/lib/learning/audio-cache");
    return { cache, credits, synthesizeLine };
  }

  afterEach(() => {
    vi.doUnmock("@/lib/credits/service");
    vi.doUnmock("@/lib/ai/speech");
    vi.resetModules();
  });

  const key = (tag: string, text: string) => createHash("sha256").update(`${tag}|ada|${text}`).digest("hex");

  function service(rows: Map<string, Row>) {
    const uploads: { path: string; type: string }[] = [];
    return {
      uploads,
      from: () => ({
        select: () => ({
          in: (_c: string, hashes: string[]) =>
            Promise.resolve({ data: hashes.filter((h) => rows.has(h)).map((h) => ({ hash: h, ...rows.get(h)! })), error: null }),
        }),
        upsert: (incoming: { hash: string; storage_path: string; duration_ms: number }[]) => {
          for (const row of incoming) rows.set(row.hash, { storage_path: row.storage_path, duration_ms: row.duration_ms });
          return Promise.resolve({ error: null });
        },
        update: () => ({ in: () => Promise.resolve({ error: null }) }),
      }),
      storage: {
        from: () => ({
          upload: (p: string, _b: unknown, o: { contentType: string }) => {
            uploads.push({ path: p, type: o.contentType });
            return Promise.resolve({ error: null });
          },
          createSignedUrls: (paths: string[]) => Promise.resolve({ data: paths.map((p) => ({ signedUrl: `https://cdn/${p}` })), error: null }),
        }),
      },
    };
  }

  const lines = [
    { text: "Birinci satır.", speaker: "ada" as const },
    { text: "İkinci satır.", speaker: "ada" as const },
  ];

  it("bölümün bütün satırları eski önbellekteyse: yeniden seslendirme yok, kredi yok, eski dosya çalar", async () => {
    const { cache, credits, synthesizeLine } = await load();
    const rows = new Map<string, Row>(lines.map((l) => [key("old", l.text), { storage_path: `aa/${key("old", l.text)}.mp3`, duration_ms: 800 }]));
    const svc = service(rows);
    expect(await cache.countNewAudioChars(svc as never, lines)).toBe(0);
    const charged = await cache.synthesizeCharged(svc as never, "u", lines);
    expect(charged).toMatchObject({ ok: true, creditsSpent: 0 });
    expect(synthesizeLine).not.toHaveBeenCalled();
    expect(credits.reserveCredits).not.toHaveBeenCalled();
    expect(charged.ok && charged.tracks.every((t) => t.url.endsWith(".mp3"))).toBe(true);
    const radio = await cache.cachedAudioOnly(svc as never, lines);
    expect(radio.ok).toBe(true);
  });

  it("bir kısmı eksikse bölümün tamamı yeni modelle seslendirilir; eskiden ödenen satır ücretlenmez, TTS_MIGRATION yazılır", async () => {
    const { cache, credits, synthesizeLine } = await load();
    const rows = new Map<string, Row>([[key("old", lines[0]!.text), { storage_path: "aa/old.mp3", duration_ms: 800 }]]);
    const svc = service(rows);
    expect(await cache.countNewAudioChars(svc as never, lines)).toBe(lines[1]!.text.length);
    expect((await cache.cachedAudioOnly(svc as never, lines)).ok).toBe(false);
    const charged = await cache.synthesizeCharged(svc as never, "u", lines);
    expect(charged.ok).toBe(true);
    expect(synthesizeLine).toHaveBeenCalledTimes(2);
    expect(credits.reserveCredits).toHaveBeenCalledTimes(1);
    const codes = credits.recordUsage.mock.calls.map((call) => (call as unknown as [unknown, { actionCode: string }])[1].actionCode).sort();
    expect(codes).toEqual(["TTS_MIGRATION", "TTS_SYNTHESIZE"]);
    expect(svc.uploads.every((u) => u.path.endsWith(".wav") && u.type === "audio/wav")).toBe(true);
    expect(charged.ok && charged.tracks.every((t) => t.url.endsWith(".wav"))).toBe(true);
  });
});

describe("bölümü indir: WAV satırları tek başlık altında", async () => {
  const { joinAudio, parseWav } = await import("@/lib/audio/concat-audio");
  const { wavFromPcm16 } = await import("@/lib/ai/realtime-speech");

  it("WAV birleşir, mp3 uç uca, karışık biçim birleşmez", () => {
    const a = new Uint8Array(wavFromPcm16(Buffer.from([1, 0, 2, 0]), 16_000));
    const b = new Uint8Array(wavFromPcm16(Buffer.from([3, 0]), 16_000));
    const joined = joinAudio([a, b])!;
    expect(joined.ext).toBe("wav");
    expect([...parseWav(joined.bytes)!.data]).toEqual([1, 0, 2, 0, 3, 0]);
    const mp3 = joinAudio([new Uint8Array([0xff, 0xfb, 1]), new Uint8Array([0xff, 0xfb, 2])])!;
    expect(mp3).toMatchObject({ ext: "mp3", mime: "audio/mpeg" });
    expect(mp3.bytes.length).toBe(6);
    expect(joinAudio([a, new Uint8Array([0xff, 0xfb])])).toBeNull();
    const other = new Uint8Array(wavFromPcm16(Buffer.from([1, 0]), 24_000));
    expect(joinAudio([a, other])).toBeNull();
  });
});

describe("yönetim: Ses modeli satırı", async () => {
  const { speechModelStatus } = await import("@/lib/admin/speech-model-status");
  const now = new Date("2026-12-10T12:00:00Z");

  it("sağlıklı, emekli ayar uyarısı, 'bulunamadı' ve yedeksiz kapanış", () => {
    const base = { model: "gpt-realtime-2.1-mini", fallback: "gpt-realtime-2.1", lastOk: { at: "2026-12-10T11:00:00Z", model: "gpt-realtime-2.1-mini" }, missing: null, retiredSettings: [], now };
    expect(speechModelStatus(base).health.state).toBe("ok");
    expect(speechModelStatus(base).shutdownLabel).toBe("Kapanış tarihi ilan edilmedi");
    expect(speechModelStatus({ ...base, retiredSettings: [{ key: "OPENAI_TTS_MODEL", value: "gpt-4o-mini-tts", replacement: "gpt-realtime-2.1-mini", shutdown: "2027-01-06" }] }).health.state).toBe("warn");
    expect(speechModelStatus({ ...base, missing: { at: "2026-12-10T11:30:00Z", model: "gpt-realtime-2.1-mini" } }).health.state).toBe("critical");
    expect(speechModelStatus({ ...base, fallback: null, missing: { at: "2026-12-10T11:30:00Z", model: "gpt-realtime-2.1-mini" } }).health.state).toBe("down");
    const old = speechModelStatus({ ...base, model: "gpt-4o-mini-tts" });
    expect(old.shutdownLabel).toBe("27 gün kaldı (2027-01-06)");
    expect(old.health.state).toBe("critical");
  });
});

describe("bekçi", () => {
  const SRC = path.resolve(__dirname, "../../src");
  function files(dir: string): string[] {
    return readdirSync(dir).flatMap((name) => {
      const full = path.join(dir, name);
      return statSync(full).isDirectory() ? files(full) : /\.(ts|tsx)$/.test(name) ? [full] : [];
    });
  }
  const all = files(SRC);
  const rel = (file: string) => path.relative(path.resolve(__dirname, "../.."), file).replaceAll("\\", "/");

  it("seslendirme yalnız speech.ts'ten: konuşma ucu ve ses modeli adı başka dosyada yok", () => {
    const offenders = all.filter((file) => {
      const r = rel(file);
      if (["src/lib/ai/speech.ts", "src/lib/ai/realtime-speech.ts", "src/lib/ai/model-retirement.ts"].includes(r)) return false;
      const text = readFileSync(file, "utf8");
      // Yorumda anmak serbest; tırnak içindeki ad ve gerçek çağrı yasak.
      return /audio\.speech\.create|["'`](gpt-realtime-|gpt-4o-mini-tts|tts-1)/.test(text);
    });
    expect(offenders.map(rel)).toEqual([]);
  });

  it("emekli model adı yalnız izinli dosyalarda (uyarlamalı motorun kademe etiketleri dahil)", () => {
    const RETIRED = /"(gpt-4o-mini-tts|tts-1(-hd)?|gpt-4\.1(-mini)?|gpt-4o(-mini)?|gpt-4o(-mini)?-transcribe|whisper-1|gpt-image-1(\.5|-mini)?|gpt-image-2|gpt-realtime(-mini)?)"/;
    // Uyarlamalı motor "gpt-4o"/"gpt-4o-mini"yi kademe ETİKETİ olarak taşıyor (gerçek model ortamdan, `env.ts` çevirir);
    // speech.ts eski önbellek anahtarı için; openai-client.ts yorumda anar.
    const allowed = /^src\/(lib\/adaptive\/|app\/api\/adaptive\/|app\/admin\/adaptive\/)|^src\/lib\/ai\/(model-retirement|speech|openai-client)\.ts$/;
    const offenders = all.filter((file) => !allowed.test(rel(file)) && RETIRED.test(readFileSync(file, "utf8")));
    expect(offenders.map(rel)).toEqual([]);
  });

  it("envanter belgesi tablodaki her emekli modeli anar", async () => {
    const { RETIRED_MODELS } = await import("@/lib/ai/model-retirement");
    const doc = readFileSync(path.resolve(__dirname, "../../../docs/ops/model-envanteri.md"), "utf8");
    for (const row of RETIRED_MODELS) expect(doc, row.model).toContain(`\`${row.model}\``);
  });
});

describe("göç sürüm numarası benzersiz", () => {
  it("10 Aralık 2026'dan sonraki her göçün sürümü tek (aynı gün iki dal aynı numarayı yazmıştı)", async () => {
    const { readdirSync } = await import("node:fs");
    const versions = readdirSync("supabase/migrations")
      .filter((name) => name.endsWith(".sql"))
      .map((name) => name.split("_")[0]!)
      .filter((version) => version >= "20261210000000");
    expect(versions.length).toBeGreaterThan(0);
    expect(new Set(versions).size).toBe(versions.length);
  });
});
