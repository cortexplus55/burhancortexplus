import { describe, expect, it, vi } from "vitest";
import { type VoiceTurnEvent } from "@/lib/tutor/realtime/config";
import {
  classifyHeard,
  ECHO_SCORE_SURE,
  echoScore,
  meanTokenProbability,
  sameHeardWord,
} from "@/lib/tutor/realtime/listen-guard";
import { SpeechPacer } from "@/lib/tutor/realtime/speech-pacer";
import { STT_UNIVERSAL_TERMS } from "@/lib/tutor/realtime/stt-prompt";
import { CaptureCore, type CapturedSegment } from "@/lib/tutor/realtime/voice-capture";
import { VoiceConversation } from "@/lib/tutor/realtime/voice-conversation";
import { SentenceAudioQueue, type PlaybackHandlers, type PlaybackSink } from "@/lib/tutor/realtime/voice-playback";
import { runVoiceTurn, type VoiceTurnDeps, type VoiceTurnInput } from "@/lib/tutor/realtime/voice-turn";
import { parseVoiceTurnForm, TEACHER_RECENT_MAX_CHARS } from "@/lib/tutor/realtime/voice-turn-request";
import { ECHO_FACTOR, ECHO_GUARD_MAX, ECHO_GUARD_STEP, EnergyVad } from "@/lib/tutor/realtime/voice-vad";

/*
  Dinleme sağlamlığı (10 Aralık 2026). Canlı kayıtta öğretmenin kendi sesi ve iki harflik bir kırıntı öğrenci sözü olarak
  yazılmış, öğretmen bunlara cevap vermişti. Bekçiler:
    - dinleme bekçisi (saf): yankı, gürültü, gerçek söz ayrımı; şüphede söz kazanır,
    - sunucu turu: söz değilse model ve seslendirme çağrılmaz, hata gösterilmez; birleşen gerçek söz cevapsız kalmaz,
    - istemci: öğretmen konuşurken ses algılanınca kesilmez, bekletilir; yankıysa kaldığı yerden sürer, gerçek sözse
      araya girme kesinleşir,
    - ses kuyruğu ve söz hızı ayarlayıcısı bekletme / sürdürme,
    - yankı koruması: boşuna bekletmeden sonra öğretmen konuşurkenki eşik yükselir (sınırlı),
    - yazıya döküm ipucunda yalnız kısaltma.
  Örnekler farklı derslerden.
*/

describe("dinleme bekçisi", () => {
  const teacher = "Fotosentezin ışığa bağlı tepkimeleri tilakoit zarında gerçekleşir. Sence oksijen hangi molekülden gelir?";

  it("öğretmenin sözünün aynısı ya da bozuk duyulmuş hâli yankıdır", () => {
    expect(classifyHeard({ text: "Sence oksijen hangi molekülden gelir?", confidence: 0.9, seconds: 2, teacherRecent: teacher }).verdict).toBe("echo");
    expect(classifyHeard({ text: "sence oksijen hangi molekülde geliyor", confidence: 0.6, seconds: 2, teacherRecent: teacher }).verdict).toBe("echo");
    expect(echoScore("tilakoit zarında gerçekleşir", teacher)).toBeGreaterThanOrEqual(ECHO_SCORE_SURE);
  });

  it("yarı benzeyen söz ancak ses öğretmenle birlikte kesildiyse yankıdır; öğrenci konuşmayı sürdürdüyse sözdür", () => {
    const heard = "hangi molekül bu acaba";
    expect(classifyHeard({ text: heard, confidence: 0.7, seconds: 1, teacherRecent: teacher, afterHoldMs: 80 }).verdict).toBe("echo");
    expect(classifyHeard({ text: heard, confidence: 0.7, seconds: 1, teacherRecent: teacher, afterHoldMs: 1_400 }).verdict).toBe("speech");
    expect(classifyHeard({ text: heard, confidence: 0.7, seconds: 1, teacherRecent: teacher }).verdict).toBe("speech");
  });

  it("öğretmen konuşmuyorsa yankı aranmaz; araya girme sözleri öğretmenin metninde geçse de sözdür", () => {
    expect(classifyHeard({ text: "Sence oksijen hangi molekülden gelir?", confidence: 0.9, seconds: 2, teacherRecent: "" }).verdict).toBe("speech");
    const withStop = "Tamam, şimdi dur ve düşün. Devam edelim mi?";
    expect(classifyHeard({ text: "Dur, devam etme", confidence: 0.9, seconds: 1, teacherRecent: withStop, afterHoldMs: 50 }).verdict).toBe("speech");
    expect(classifyHeard({ text: "Bir dakika hocam", confidence: 0.9, seconds: 1, teacherRecent: teacher, afterHoldMs: 50 }).verdict).toBe("speech");
  });

  it("öğrencinin gerçek sorusu (öğretmenin sözüyle ilgisiz) öğretmen konuşurken de sözdür", () => {
    const result = classifyHeard({ text: "Peki kloroplast kaç zarlıdır?", confidence: 0.8, seconds: 2, teacherRecent: teacher, afterHoldMs: 1_200 });
    expect(result.verdict).toBe("speech");
  });

  it("kırıntı ve çok düşük güvenli kısa döküm gürültüdür; kısa gerçek cevaplar sözdür", () => {
    expect(classifyHeard({ text: "uz.", confidence: 0.9, seconds: 0.3 }).verdict).toBe("noise");
    expect(classifyHeard({ text: "", confidence: null, seconds: 0.4 }).verdict).toBe("noise");
    expect(classifyHeard({ text: "Hmm şey", confidence: 0.2, seconds: 0.5 }).verdict).toBe("noise");
    for (const answer of ["B", "Evet", "Hayır", "5", "On", "Üç", "Ne?", "Kim?"]) {
      expect(classifyHeard({ text: answer, confidence: 0.9, seconds: 0.5 }).verdict, answer).toBe("speech");
    }
    // Güven bilinmiyorsa (model döndürmedi) kısa söz gürültü sayılmaz.
    expect(classifyHeard({ text: "Anlat", confidence: null, seconds: 0.5 }).verdict).toBe("speech");
    // Uzun söz düşük güvenle de sözdür (belirsiz kelime öğretmene ayrıca bildirilir).
    expect(classifyHeard({ text: "Bana ceza hukukunun genel ilkelerini anlat", confidence: 0.2, seconds: 3 }).verdict).toBe("speech");
  });

  it("bulanık kelime eşitliği ve ortalama olasılık", () => {
    expect(sameHeardWord("molekülden", "molekülde")).toBe(true);
    expect(sameHeardWord("türev", "türev")).toBe(true);
    expect(sameHeardWord("türev", "tümör")).toBe(false);
    expect(sameHeardWord("integral", "integrali")).toBe(true);
    expect(sameHeardWord("asit", "baz")).toBe(false);
    expect(meanTokenProbability(null)).toBeNull();
    expect(meanTokenProbability([{ logprob: Math.log(0.5) }, { logprob: Math.log(0.5) }])).toBeCloseTo(0.5, 5);
  });
});

/* ----------------------------------------------------------------------------------------------------------------- */

function turnHarness(stt: (text: string) => { text: string; confidence?: number | null }) {
  const events: VoiceTurnEvent[] = [];
  const logs: { event: string; data: Record<string, unknown> }[] = [];
  const llm = vi.fn(async (input: Parameters<VoiceTurnDeps["llm"]>[0]) => {
    input.onEvent({ type: "text", text: "Cevap şudur." });
    input.onEvent({ type: "usage", model: "metin-modeli", tokensIn: 10, tokensOut: 5 });
  });
  const tts = vi.fn(async ({ text }: { text: string }) => ({ audio: Buffer.from(text), chars: text.length }));
  let clock = 0;
  const deps: VoiceTurnDeps = {
    now: () => (clock += 5),
    stt: async (file) => {
      const heard = stt((await file.text()).trim());
      return { text: heard.text, uncertain: [], model: "stt-modeli", fallback: false, seconds: 1, confidence: heard.confidence ?? 0.9 };
    },
    llm,
    tts,
    filler: async () => null,
    searchDocuments: async () => [],
    searchWeb: async () => null,
    ttsModel: "tts-modeli",
    usage: () => undefined,
    log: (event, data) => logs.push({ event, data }),
    groundingTimeoutMs: 20,
  };
  return { deps, events, logs, llm, tts };
}

const input = (over: Partial<VoiceTurnInput> = {}): VoiceTurnInput => ({
  kind: "speech",
  audioParts: [new File(["Sorum bu"], "a.wav", { type: "audio/wav" })],
  priorText: [],
  imageDataUrl: null,
  history: [],
  speed: 1,
  voice: "marin",
  instructions: "YÖNERGE",
  seedHistory: [],
  greeting: "Merhaba!",
  ...over,
});

describe("sunucu turu: söz değilse cevap yok", () => {
  const teacherRecent = "Bileşik faizde anapara her dönem büyür. Sence ikinci yılın faizi neden daha fazladır?";

  it("yankı: stt olayı ignored ile gider; model ve seslendirme çağrılmaz, hata olayı yok", async () => {
    const h = turnHarness(() => ({ text: "Sence ikinci yılın faizi neden daha fazladır?" }));
    await runVoiceTurn(input({ teacherRecent, afterHoldMs: 60 }), h.deps, (event) => h.events.push(event), new AbortController().signal);
    expect(h.events.map((event) => event.t)).toEqual(["stt", "timing", "done"]);
    expect(h.events[0]).toMatchObject({ t: "stt", text: "", ignored: "echo" });
    expect(h.llm).not.toHaveBeenCalled();
    expect(h.tts).not.toHaveBeenCalled();
    expect(h.logs.some((entry) => entry.event === "voice_turn_ignored")).toBe(true);
    const heard = h.logs.find((entry) => entry.event === "voice_heard")!.data as { parts: { verdict: string }[]; duringPlayback: boolean };
    expect(heard.parts[0]!.verdict).toBe("echo");
    expect(heard.duringPlayback).toBe(true);
    // Kayıtta söz metni yok (yalnız ölçü).
    expect(JSON.stringify(heard)).not.toContain("faizi");
  });

  it("gürültü (kırıntı): öğretmen konuşmuyorken de cevap yok", async () => {
    const h = turnHarness(() => ({ text: "uz." }));
    await runVoiceTurn(input(), h.deps, (event) => h.events.push(event), new AbortController().signal);
    expect(h.events[0]).toMatchObject({ t: "stt", ignored: "noise" });
    expect(h.llm).not.toHaveBeenCalled();
  });

  it("gerçek söz öğretmen konuşurken de cevaplanır (araya girme)", async () => {
    const h = turnHarness(() => ({ text: "Anapara ne demek?" }));
    await runVoiceTurn(input({ teacherRecent, afterHoldMs: 900 }), h.deps, (event) => h.events.push(event), new AbortController().signal);
    expect(h.events[0]).toMatchObject({ t: "stt", text: "Anapara ne demek?" });
    expect((h.events[0] as { ignored?: string }).ignored).toBeUndefined();
    expect(h.llm).toHaveBeenCalledTimes(1);
    expect(h.events.at(-1)!.t).toBe("done");
  });

  it("birleşen sözde yeni parça gürültüyse önceki gerçek söz yine cevaplanır; yankı parçası mesaja girmez", async () => {
    const h = turnHarness(() => ({ text: "uz." }));
    await runVoiceTurn(input({ priorText: ["Türevin tanımını anlat"] }), h.deps, (event) => h.events.push(event), new AbortController().signal);
    expect(h.events[0]).toMatchObject({ t: "stt", text: "Türevin tanımını anlat" });
    expect((h.events[0] as { ignored?: string }).ignored).toBeUndefined();
    expect(h.llm).toHaveBeenCalledTimes(1);

    const mixed = turnHarness((text) => ({ text }));
    await runVoiceTurn(
      input({
        audioParts: [
          new File(["Sence ikinci yılın faizi neden daha fazladır"], "a.wav", { type: "audio/wav" }),
          new File(["Çünkü faiz de faiz kazanıyor"], "b.wav", { type: "audio/wav" }),
        ],
        teacherRecent,
      }),
      mixed.deps,
      (event) => mixed.events.push(event),
      new AbortController().signal,
    );
    expect(mixed.events[0]).toMatchObject({ t: "stt", text: "Çünkü faiz de faiz kazanıyor" });
  });

  it("istek ayrıştırıcı öğretmenin sözünü ve süreyi alır; uzun metnin sonu tutulur", () => {
    const form = new FormData();
    form.set("sessionId", "0b0e6a0a-3c0b-4f4e-9d53-0d6b2f6f8a11");
    form.set("kind", "speech");
    form.append("audio", new File([new Uint8Array(64)], "a.wav", { type: "audio/wav" }));
    form.set("teacherRecent", `${"x".repeat(TEACHER_RECENT_MAX_CHARS)} son cümle`);
    form.set("afterHoldMs", "120");
    const parsed = parseVoiceTurnForm(form);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.value.teacherRecent!.length).toBe(TEACHER_RECENT_MAX_CHARS);
    expect(parsed.value.teacherRecent!.endsWith("son cümle")).toBe(true);
    expect(parsed.value.afterHoldMs).toBe(120);
    const plain = new FormData();
    plain.set("sessionId", "0b0e6a0a-3c0b-4f4e-9d53-0d6b2f6f8a11");
    plain.set("kind", "speech");
    plain.append("audio", new File([new Uint8Array(64)], "a.wav", { type: "audio/wav" }));
    const bare = parseVoiceTurnForm(plain);
    expect(bare.ok && bare.value.teacherRecent).toBeNull();
    expect(bare.ok && bare.value.afterHoldMs).toBeNull();
  });
});

/* ----------------------------------------------------------------------------------------------------------------- */

type Play = { key: string; handlers: PlaybackHandlers; stopped: boolean; paused: boolean };

function fakeSink() {
  const plays: Play[] = [];
  const sink: PlaybackSink = {
    play: (clip, _rate, handlers) => {
      const entry: Play = { key: new TextDecoder().decode(clip.data), handlers, stopped: false, paused: false };
      plays.push(entry);
      return () => {
        entry.stopped = true;
      };
    },
    pause: () => {
      const current = plays.at(-1);
      if (current && !current.stopped) current.paused = true;
    },
    resume: () => {
      const current = plays.at(-1);
      if (current && !current.stopped) current.paused = false;
    },
  };
  return { sink, plays };
}

type Stream = { send: (event: VoiceTurnEvent) => void; form: FormData; signal: AbortSignal };

function harness() {
  let now = 1_000;
  const streams: Stream[] = [];
  const encoder = new TextEncoder();
  const fetchMock = vi.fn(async (_url: string, init: RequestInit) => {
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
    streams.push({ send: (event) => controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`)), form: init.body as FormData, signal });
    return new Response(body, { status: 200 });
  });
  const { sink, plays } = fakeSink();
  const lines: { id: string; role: string; text: string; final: boolean }[] = [];
  const statuses: string[] = [];
  const notices: (string | null)[] = [];
  const echo: boolean[] = [];
  const falseTriggers: string[] = [];
  const conversation = new VoiceConversation({
    endpoint: "/api/tutor/realtime-session",
    sessionId: "sess",
    fetch: fetchMock as unknown as typeof fetch,
    now: () => now,
    sink,
    speed: () => 1,
    sleep: async () => undefined,
    callbacks: {
      status: (status) => statuses.push(status),
      transcript: (update) => lines.push(update),
      card: () => undefined,
      researching: () => undefined,
      retrying: () => undefined,
      notice: (text) => notices.push(text),
      fatal: () => undefined,
      echo: (on) => echo.push(on),
      falseTrigger: (why) => falseTriggers.push(why),
      wake: () => undefined,
    },
  });
  const tick = async () => {
    for (let index = 0; index < 6; index += 1) await new Promise((resolve) => setTimeout(resolve, 0));
  };
  const segment = (endedAt: number): CapturedSegment => ({ wav: new Uint8Array(64), startedAt: endedAt - 500, endedAt, durationMs: 500, source: "vad" });
  const b64 = (text: string) => Buffer.from(text).toString("base64");
  /** Öğrenci sorar, öğretmen iki cümleyle cevaplar ve ilk cümlenin sesi çalmaya başlar. */
  const teacherSpeaking = async () => {
    conversation.speechStart(500);
    conversation.segment(segment(1_000));
    await tick();
    streams[0]!.send({ t: "stt", text: "Soru", uncertain: [], model: "m", fallback: false });
    streams[0]!.send({ t: "sentence", index: 0, text: "Birinci cümle burada biter." });
    streams[0]!.send({ t: "audio", index: 0, audio: b64("c0"), mime: "audio/mpeg" });
    streams[0]!.send({ t: "sentence", index: 1, text: "İkinci cümle de var." });
    streams[0]!.send({ t: "audio", index: 1, audio: b64("c1"), mime: "audio/mpeg" });
    streams[0]!.send({ t: "done", text: "Birinci cümle burada biter. İkinci cümle de var." });
    await tick();
    now = 2_000;
    plays[0]!.handlers.onStart(2_000);
  };
  return {
    conversation,
    streams,
    plays,
    lines,
    statuses,
    notices,
    echo,
    falseTriggers,
    tick,
    segment,
    teacherSpeaking,
    clock: { get now() { return now; }, set now(value: number) { now = value; } },
    assistant: () => conversation.drain(now).filter((update) => update.role === "assistant"),
  };
}

describe("istemci: beklet, dinle, karar ver", () => {
  it("yankı: öğretmen kesilmez, bekletilir ve kaldığı yerden sürer; satır görünmez; yankı eşiği yükseltilir", async () => {
    const h = harness();
    await h.teacherSpeaking();
    h.clock.now = 2_800;
    const before = h.assistant().at(-1)!.text;
    // Ses algılandı: öğretmen bekletilir.
    h.conversation.speechStart(2_800);
    expect(h.conversation.holding).toBe(true);
    expect(h.streams[0]!.signal.aborted).toBe(false);
    expect(h.plays[0]!.stopped).toBe(false);
    expect(h.plays[0]!.paused).toBe(true);
    expect(h.echo.at(-1)).toBe(false);
    // Bekletilirken kelimeler ilerlemez.
    h.clock.now = 4_000;
    expect(h.assistant()).toEqual([]);
    h.conversation.segment(h.segment(2_850));
    await h.tick();
    // Yoklama sunucuya öğretmenin sözüyle ve sesin ne kadar sürdüğüyle gider.
    const probe = h.streams[1]!;
    expect(String(probe.form.get("teacherRecent"))).toContain("Birinci cümle burada biter.");
    expect(probe.form.get("afterHoldMs")).toBe("50");
    probe.send({ t: "stt", text: "", uncertain: [], model: "m", fallback: false, ignored: "echo" });
    await h.tick();
    expect(h.conversation.holding).toBe(false);
    expect(h.plays[0]!.paused).toBe(false);
    expect(h.plays[0]!.stopped).toBe(false);
    expect(h.streams[0]!.signal.aborted).toBe(false);
    expect(h.falseTriggers).toEqual(["echo"]);
    expect(h.echo.at(-1)).toBe(true);
    expect(h.statuses.at(-1)).toBe("speaking");
    expect(h.notices.filter(Boolean)).toEqual([]);
    // Öğretmen cevabını tamamlar: metin bekletildiği yerden sürer ve tamamı kaydedilir.
    h.clock.now = 4_700;
    const after = h.assistant().at(-1)!.text;
    expect(after.startsWith(before)).toBe(true);
    expect(after.length).toBeGreaterThan(before.length);
    h.plays[0]!.handlers.onEnd();
    h.plays[1]!.handlers.onStart(1_000);
    h.clock.now = 6_000;
    h.plays[1]!.handlers.onEnd();
    h.assistant();
    expect(h.conversation.transcriptForEnd().turns).toEqual([
      { role: "user", text: "Soru" },
      { role: "assistant", text: "Birinci cümle burada biter. İkinci cümle de var." },
    ]);
    expect(h.conversation.busy).toBe(false);
  });

  it("gerçek söz: yoklama cevaba dönüşür (ikinci istek yok), eski cevap bekletildiği kelimede donar", async () => {
    const h = harness();
    await h.teacherSpeaking();
    h.clock.now = 2_800;
    const before = h.assistant().at(-1)!.text;
    h.conversation.speechStart(2_800);
    h.clock.now = 4_500;
    h.conversation.segment(h.segment(4_400));
    await h.tick();
    h.streams[1]!.send({ t: "stt", text: "Bir saniye, ilk cümleyi anlamadım", uncertain: [], model: "m", fallback: false });
    h.streams[1]!.send({ t: "sentence", index: 0, text: "Tabii, baştan alalım." });
    h.streams[1]!.send({ t: "audio", index: 0, audio: Buffer.from("n0").toString("base64"), mime: "audio/mpeg" });
    await h.tick();
    expect(h.streams).toHaveLength(2);
    expect(h.streams[0]!.signal.aborted).toBe(true);
    expect(h.plays[0]!.stopped).toBe(true);
    expect(h.falseTriggers).toEqual([]);
    const frozen = h.assistant().find((update) => update.final)!;
    expect(frozen.text).toBe(before);
    expect(h.plays.at(-1)!.key).toBe("n0");
    expect(h.lines.at(-1)).toMatchObject({ role: "user", text: "Bir saniye, ilk cümleyi anlamadım", final: true });
  });

  it("karar beklerken öğrenci yeniden konuşursa yoklama bırakılır, sözler tek yoklamada birleşir", async () => {
    const h = harness();
    await h.teacherSpeaking();
    h.clock.now = 2_800;
    h.conversation.speechStart(2_800);
    h.conversation.segment(h.segment(3_200));
    await h.tick();
    h.clock.now = 3_600;
    h.conversation.speechStart(3_600);
    expect(h.streams[1]!.signal.aborted).toBe(true);
    expect(h.conversation.holding).toBe(true);
    expect(h.streams[0]!.signal.aborted).toBe(false);
    h.conversation.segment(h.segment(4_200));
    await h.tick();
    expect(h.streams[2]!.form.getAll("audio")).toHaveLength(2);
    // Öğrenci konuşmayı sürdürdü: süre uzun, zaman kuralı yankı demez.
    expect(Number(h.streams[2]!.form.get("afterHoldMs"))).toBe(1_400);
  });

  it("yoklama boş ya da hatalı dönerse uyarı gösterilmez, öğretmen sürdürür", async () => {
    const h = harness();
    await h.teacherSpeaking();
    h.conversation.speechStart(2_500);
    h.conversation.segment(h.segment(2_600));
    await h.tick();
    h.streams[1]!.send({ t: "stt", text: "", uncertain: [], model: "m", fallback: false });
    h.streams[1]!.send({ t: "error", code: "stt_empty", message: "Sesini net duyamadım.", stage: "stt" });
    await h.tick();
    expect(h.conversation.holding).toBe(false);
    expect(h.plays[0]!.stopped).toBe(false);
    expect(h.notices.filter(Boolean)).toEqual([]);
    expect(h.falseTriggers).toEqual(["noise"]);
  });

  it("öğretmen konuşmuyorken gürültü: satır görünmez, uyarı yok, dinleme sürer", async () => {
    const h = harness();
    h.conversation.speechStart(500);
    h.conversation.segment(h.segment(1_000));
    await h.tick();
    expect(h.streams[0]!.form.get("teacherRecent")).toBeNull();
    h.streams[0]!.send({ t: "stt", text: "", uncertain: [], model: "m", fallback: false, ignored: "noise" });
    await h.tick();
    expect(h.conversation.busy).toBe(false);
    expect(h.statuses.at(-1)).toBe("listening");
    expect(h.notices.filter(Boolean)).toEqual([]);
    expect(h.conversation.transcriptForEnd().turns).toEqual([]);
    expect(h.lines.every((line) => !line.text)).toBe(true);
  });
});

describe("bekletme parçaları", () => {
  it("ses kuyruğu: bekletilirken çalan durur, yeni cümle başlamaz, hiçbir şey atılmaz; sürdürünce sıra devam eder", () => {
    const { sink, plays } = fakeSink();
    const log: string[] = [];
    const queue = new SentenceAudioQueue(sink, {
      onStart: (key) => log.push(`start:${key}`),
      onEnd: (key) => log.push(`end:${key}`),
      onSkip: (key) => log.push(`skip:${key}`),
      onIdle: () => log.push("idle"),
    });
    const clip = (text: string) => ({ data: new TextEncoder().encode(text), mime: "audio/mpeg" });
    queue.begin();
    queue.push(0, "s0", clip("a"));
    queue.hold();
    expect(queue.onHold).toBe(true);
    expect(plays[0]!.paused).toBe(true);
    queue.push(1, "s1", clip("b"));
    expect(plays).toHaveLength(1);
    queue.release();
    expect(plays[0]!.paused).toBe(false);
    plays[0]!.handlers.onEnd();
    expect(plays).toHaveLength(2);
    // Cümle arasında bekletme: sıradaki cümle sürdürünce başlar.
    queue.hold();
    plays[1]!.handlers.onEnd();
    queue.push(2, "s2", clip("c"));
    expect(plays).toHaveLength(2);
    queue.release();
    expect(plays).toHaveLength(3);
    // Temizleme bekletmeyi de bitirir.
    queue.hold();
    queue.clear();
    expect(queue.onHold).toBe(false);
    expect(plays[2]!.stopped).toBe(true);
  });

  it("söz hızı ayarlayıcısı: bekletilirken kelimeler ilerlemez; sürdürünce kaldığı yerden; kesilirse bekletildiği kelimede donar", () => {
    const pacer = new SpeechPacer();
    pacer.text({ id: "a", role: "assistant", text: "Bir iki üç dört beş altı yedi sekiz dokuz on.", final: false }, 0);
    pacer.audioStarted(0, 4_000);
    const at1s = pacer.visible("a", 1_000)!.text;
    pacer.pause(1_000);
    expect(pacer.visible("a", 3_000)!.text).toBe(at1s);
    pacer.resume(3_000);
    expect(pacer.visible("a", 3_000)!.text).toBe(at1s);
    expect(pacer.visible("a", 4_000)!.text.length).toBeGreaterThan(at1s.length);
    pacer.pause(4_000);
    const at2s = pacer.visible("a", 4_000)!.text;
    pacer.interrupt(9_000);
    expect(pacer.frozenText("a")).toBe(at2s);
  });

  it("yankı koruması: her boşuna bekletmede öğretmen konuşurkenki eşik yükselir, sınırı aşmaz; normal eşik değişmez", () => {
    const vad = new EnergyVad();
    const quiet = vad.threshold(false);
    const base = vad.threshold(true);
    expect(base).toBeCloseTo(quiet * ECHO_FACTOR, 6);
    expect(vad.raiseEchoGuard()).toBeCloseTo(ECHO_GUARD_STEP, 6);
    expect(vad.threshold(true)).toBeCloseTo(base * ECHO_GUARD_STEP, 6);
    for (let index = 0; index < 6; index += 1) vad.raiseEchoGuard();
    expect(vad.threshold(true)).toBeCloseTo(base * ECHO_GUARD_MAX, 6);
    expect(vad.threshold(false)).toBe(quiet);
    const core = new CaptureCore(16_000, { onSpeechStart: () => undefined, onSegment: () => undefined });
    expect(core.raiseEchoGuard()).toBeCloseTo(ECHO_GUARD_STEP, 6);
  });

  it("yazıya döküm ipucunda yalnız kısaltma var (sıradan kelime uydurmaya yol açıyordu)", () => {
    for (const term of STT_UNIVERSAL_TERMS) {
      expect(term, term).toMatch(/^[A-ZÇĞİÖŞÜ]{2,5}$|^pH$/u);
    }
  });
});
