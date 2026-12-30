import { EventEmitter } from "node:events";
import { readFileSync } from "node:fs";
import type { WebSocket as Peer } from "ws";
import { expect, it, vi } from "vitest";
import { beginListening } from "@/lib/tutor/realtime/live-voice-client";
import { serveLiveVoice } from "@/lib/tutor/realtime/live-voice-server";
import { LIVE_STT, PCM_BYTES_PER_SECOND, transcribeLive } from "@/lib/tutor/realtime/live-transcription";
import { CaptureCore } from "@/lib/tutor/realtime/voice-capture";
import { VoiceConversation } from "@/lib/tutor/realtime/voice-conversation";
import type { VoiceTurnDeps } from "@/lib/tutor/realtime/voice-turn";
import type { RealtimeSessionState } from "@/lib/tutor/realtime/store";

function socket() {
  const raw = {
    readyState: 1, bufferedAmount: 0, send: vi.fn(), close: vi.fn(),
    onmessage: null as null | ((event: { data: string }) => void),
    onopen: null as null | (() => void),
    receive(event: object) { this.onmessage?.({ data: JSON.stringify(event) }); },
  };
  return { raw, ws: raw as unknown as WebSocket };
}
const options = { sessionId: crypto.randomUUID(), history: [], speed: 1 };
const pcm = new Uint8Array(4800);

it.each(["listen", "turn"])("%s sunucu paketi Opus kodlayıcının WASM dosyasını da içerir", path => {
  const config = readFileSync("next.config.ts", "utf8");
  expect(config).toContain(`"/api/tutor/realtime-session/${path}": ["./node_modules/opusscript/**/*"]`);
});

it("selamlama çalarken yalnız kimlikle hazırlık yapar, henüz ses ve geçmiş göndermez", async () => {
  const sent = vi.fn();
  const closed = vi.fn();
  const opened = vi.fn();
  const status = vi.fn();
  vi.stubGlobal("location", new URL("https://test.invalid/"));
  vi.stubGlobal("WebSocket", class {
    readyState = 1;
    send = sent;
    close = closed;
    addEventListener(name: string, callback: () => void) {
      if (name === "open") { opened(); queueMicrotask(callback); }
    }
  });
  const chat = new VoiceConversation({
    sessionId: options.sessionId, endpoint: "/test", speed: () => 1, liveInput: true,
    sleep: async () => {}, now: Date.now,
    sink: { play: (_, __, events) => { events.onStart(4000); return () => {}; } },
    fetch: async () => new Response([
      { t: "sentence", index: 0, text: "Merhaba." },
      { t: "audio", index: 0, audio: "AA==" },
      { t: "done", text: "Merhaba." },
    ].map(e => JSON.stringify(e)).join("\n") + "\n"),
    callbacks: { status, transcript() {}, card() {}, researching() {}, retrying() {}, echo() {}, wake() {}, fatal() {}, notice() {} },
  });
  try {
    chat.greet();
    await vi.waitFor(() => expect(sent).toHaveBeenCalled());
    expect(status).toHaveBeenLastCalledWith("speaking");
    expect(opened).toHaveBeenCalledTimes(1);
    expect(sent.mock.calls).toEqual([[options.sessionId]]);
  } finally {
    chat.close();
    vi.unstubAllGlobals();
  }
  expect(closed).toHaveBeenCalledTimes(1);
});

it.each([880, 1350, 1490])("hazır yanıt %i ms düşünme arasında başlamaz, iki söz tek tur olur", async pause => {
  let now = 600;
  const play = vi.fn();
  const transcript = vi.fn();
  const sleep = vi.fn((ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms)));
  const parts: number[] = [];
  const chat = new VoiceConversation({
    sessionId: options.sessionId, endpoint: "/test", speed: () => 1, liveInput: true, sleep, now: () => now,
    sink: { play: (...args) => { play(); args[2].onStart(500); return () => {}; } },
    fetch: async (_, init) => {
      const n = (init!.body as FormData).getAll("audio").length;
      parts.push(n);
      const events = [
        { t: "stt", text: n === 1 ? "Yarım" : "Tam söz", uncertain: [] },
        { t: "sentence", index: 0, text: "Yanıt." },
        { t: "audio", index: 0, audio: "AA==" },
        { t: "done", text: "Yanıt." },
      ];
      return new Response(events.map(e => JSON.stringify(e)).join("\n") + "\n");
    },
    callbacks: { status() {}, transcript, card() {}, researching() {}, retrying() {}, echo() {}, wake() {}, fatal() {}, notice() {} },
  });
  vi.useFakeTimers();
  try {
    const segment = { startedAt: -1000, endedAt: 0, durationMs: 1000, source: "vad" as const, wav: pcm };
    chat.speechStart(segment.startedAt);
    chat.segment(segment);
    await vi.advanceTimersByTimeAsync(0);
    expect(parts).toEqual([1]);
    expect(sleep).toHaveBeenCalledWith(1000);
    now = pause + 100;
    await vi.advanceTimersByTimeAsync(now - 600);
    expect(play).not.toHaveBeenCalled();
    expect(transcript).not.toHaveBeenCalled();
    chat.speechStart(pause);
    now = pause + 1400;
    chat.segment({ ...segment, startedAt: pause, endedAt: now - 600 });
    await vi.advanceTimersByTimeAsync(1650);
    expect(parts).toEqual([1, 2]);
    expect(play).toHaveBeenCalledTimes(1);
    expect(transcript).toHaveBeenCalledTimes(1);
    expect(transcript).toHaveBeenCalledWith(expect.objectContaining({ text: "Tam söz" }));
  } finally {
    chat.close();
    vi.useRealTimers();
  }
});

it("mikrofon söz boyunca akarken 300 ms ara turu bitirmez, sessiz mikrofon veri göndermez", () => {
  const end = vi.fn();
  const audio = vi.fn();
  const capture = new CaptureCore(48000, { onSpeechStart: vi.fn(), onSpeechAudio: audio, onSegment: end });
  let now = 0;
  function feed(n: number, level: number) {
    for (let i = 0; i < n; i++) capture.process(new Float32Array(960).fill(level * (1 + (i % 2))), now += 20);
  }
  feed(20, 0);
  expect(audio).not.toHaveBeenCalled();
  feed(40, 0.09);
  expect(audio).toHaveBeenCalled();
  feed(15, 0);
  expect(end).not.toHaveBeenCalled();
  feed(45, 0.1);
  feed(60, 0);
  expect(end).toHaveBeenCalledTimes(1);
  expect(end.mock.calls[0][0].durationMs).toBeGreaterThan(1800);
  audio.mockClear();
  capture.setMuted(true);
  feed(20, 0.12);
  expect(audio).not.toHaveBeenCalled();
});

it("erken gelen ses bile bekler, öğrenci devam edince eski yanıt tamamen atılır", async () => {
  const { raw, ws } = socket();
  const draft = vi.fn();
  const turn = beginListening(ws, { ...options, draft });
  await Promise.resolve();
  for (let i = 0; i < 16; i++) turn.audio(pcm, 0);
  raw.receive({ t: "draft", text: "Güneş" });
  expect(draft).toHaveBeenCalledWith("Güneş");
  turn.audio(pcm, 220);
  expect(raw.send).toHaveBeenCalledWith("seal");
  raw.receive({ t: "stt", text: "Güneş" });
  raw.receive({ t: "audio_chunk", pcm: "AA==" });
  raw.receive({ t: "done", text: "Erken cevap" });
  turn.audio(pcm, 0);
  expect(await turn.response(new AbortController().signal)).toBeNull();
  expect(draft).toHaveBeenLastCalledWith(null);
});

it("ilk sözcüğün ardından duraklama, devam eden giriş ve kesin döküm ayrılır", async () => {
  const { raw, ws } = socket();
  const turn = beginListening(ws, { ...options, draft: vi.fn() });
  await Promise.resolve();
  for (let i = 0; i < 11; i++) turn.audio(pcm, i >= 8 ? 300 : 0);
  expect(raw.send).not.toHaveBeenCalledWith("seal");
  for (let i = 0; i < 10; i++) turn.audio(pcm, 0);
  turn.audio(pcm, 220);
  raw.receive({ t: "draft", text: "Yarım" });
  const response = turn.response(new AbortController().signal);
  raw.receive({ t: "stt", text: "Tam cümle" });
  raw.receive({ t: "done", text: "Yanıt" });
  const body = await (await response)?.text();
  expect(body).toContain("Tam cümle");
  expect(body).not.toContain("Yarım");
  expect(raw.send.mock.calls.filter(([data]) => data === "seal")).toHaveLength(1);
});

it("mikrofon iptalinde bekleyen işlem serbest kalır", async () => {
  const { raw, ws } = socket();
  const turn = beginListening(ws, { ...options, draft: vi.fn() });
  const abort = new AbortController();
  const pending = turn.response(abort.signal);
  abort.abort();
  expect(await pending).toBeNull();
  expect(raw.close).toHaveBeenCalledTimes(1);
});

it("etkin süreli bağlantı düşünme boşluğunda ücretli üretim isteği göndermez", async () => {
  const { raw, ws } = socket();
  const turn = beginListening(ws, { ...options, draft: vi.fn(), metered: true });
  await Promise.resolve();
  for (let i = 0; i < 25; i++) turn.audio(pcm, i > 20 ? 400 : 0);
  expect(raw.send).not.toHaveBeenCalledWith("seal");
  turn.audio(pcm, 0);
  const response = turn.response(new AbortController().signal);
  expect(raw.send.mock.calls.filter(([data]) => data === "seal")).toHaveLength(1);
  raw.receive({ t: "stt", text: "Dur." });
  raw.receive({ t: "done", text: "" });
  expect(await (await response)?.text()).toContain("Dur.");
});

it("canlı dökümde yalnız doğru ses kimliğinin kesin metni geçerlidir", async () => {
  const { raw, ws } = socket();
  const draft = vi.fn();
  const stt = transcribeLive(draft, new AbortController().signal, () => ws);
  stt.push(Buffer.from(pcm));
  raw.onopen?.();
  raw.receive({ type: "session.updated" });
  raw.receive({ type: "conversation.item.input_audio_transcription.delta", delta: " Bir" });
  expect(draft).toHaveBeenCalledWith("Bir");
  stt.finish();
  raw.receive({ type: "input_audio_buffer.committed", item_id: "ok" });
  raw.receive({ type: "conversation.item.input_audio_transcription.completed", item_id: "other", transcript: "Başka" });
  expect(await stt.result).toBeNull();
  expect(raw.send.mock.calls.map(([s]) => JSON.parse(s).type)).toEqual(["session.update", "input_audio_buffer.append", "input_audio_buffer.commit"]);
});

it("onaylanmamış oturum mikrofondan gelen veriyi sağlayıcıya aktaramaz", async () => {
  const peer = Object.assign(new EventEmitter(), { readyState: 1, close: vi.fn() });
  const transcribe = vi.fn();
  const engine = vi.fn();
  const done = serveLiveVoice(peer as unknown as Peer, { session: async () => null, engine, transcribe });
  peer.emit("message", Buffer.from(options.sessionId), false);
  peer.emit("message", Buffer.from(JSON.stringify({ ...options, opus: true })), false);
  peer.emit("message", Buffer.from(pcm), true);
  await done;
  expect(peer.close).toHaveBeenCalled();
  expect(transcribe).not.toHaveBeenCalled();
  expect(engine).not.toHaveBeenCalled();
});

it("oturumu tekrar denetler, yalnız tamamlanan sözü denetimden ve ses sırasından geçirir", async () => {
  const peer = Object.assign(new EventEmitter(), { readyState: 1, bufferedAmount: 0, close: vi.fn(), send: vi.fn() });
  const session = vi.fn(async () => ({ connectedAt: Date.now(), minutes: [{}], voice: "marin" } as RealtimeSessionState));
  const { raw, ws } = socket();
  const screen = vi.fn(async () => "Güvenli yanıt.");
  const prepareVoice = vi.fn();
  const stt = vi.fn();
  const llm = vi.fn();
  const flushUsage = vi.fn(async () => {});
  const deps = { now: Date.now, screen, prepareVoice, stt, llm, tts: async () => ({ audio: Buffer.alloc(100), chars: 14 }),
    usage: vi.fn(), log: vi.fn() } as unknown as VoiceTurnDeps;
  const done = serveLiveVoice(peer as unknown as Peer, {
    session, engine: async () => ({ deps, flushUsage }),
    transcribe: (partial, signal) => transcribeLive(partial, signal, () => ws),
  });
  peer.emit("message", Buffer.from(options.sessionId), false);
  peer.emit("message", Buffer.from(JSON.stringify({ ...options, opus: false })), false);
  peer.emit("message", Buffer.alloc(PCM_BYTES_PER_SECOND), true);
  await vi.waitFor(() => expect(raw.onopen).toBeTypeOf("function"));
  raw.onopen?.();
  raw.receive({ type: "session.updated" });
  raw.receive({ type: "conversation.item.input_audio_transcription.delta", delta: "Taslak" });
  expect(screen).not.toHaveBeenCalled();
  expect(peer.send).toHaveBeenCalledTimes(1);
  expect(prepareVoice).not.toHaveBeenCalled();
  peer.emit("message", Buffer.from("seal"), false);
  expect(prepareVoice).toHaveBeenCalledTimes(1);
  expect(llm).not.toHaveBeenCalled();
  raw.receive({ type: "input_audio_buffer.committed", item_id: "one" });
  raw.receive({ type: "conversation.item.input_audio_transcription.completed", item_id: "one", transcript: "Tam metin." });
  await done;
  expect(session).toHaveBeenCalledTimes(2);
  expect(stt).not.toHaveBeenCalled();
  expect(deps.usage).toHaveBeenCalledWith({ kind: "stt", model: LIVE_STT, tokensIn: 3, tokensOut: 0 });
  expect(screen).toHaveBeenCalledWith("Tam metin.");
  expect(llm).not.toHaveBeenCalled();
  expect(peer.send.mock.calls.map(([s]) => JSON.parse(s).t)).toEqual(["draft", "stt", "sentence", "audio", "timing", "done"]);
  expect(flushUsage).toHaveBeenCalledTimes(1);
});

it("PDF kart komutunun ücret kararını canlı taslakla almaz, dosya doğrulamasına bırakır", async () => {
  const peer = Object.assign(new EventEmitter(), { readyState: 1, bufferedAmount: 0, close: vi.fn(), send: vi.fn() });
  const { raw, ws } = socket();
  const session = async () => ({ connectedAt: Date.now(), minutes: [{}], voice: "marin" } as RealtimeSessionState);
  const screen = vi.fn(async () => "Açıklama.");
  const deps = { now: Date.now, screen, usage: vi.fn(), log: vi.fn() } as unknown as VoiceTurnDeps;
  const done = serveLiveVoice(peer as unknown as Peer, {
    session, engine: async () => ({ deps, flushUsage: async () => {} }),
    transcribe: (partial, signal) => transcribeLive(partial, signal, () => ws),
  });
  peer.emit("message", Buffer.from(options.sessionId), false);
  peer.emit("message", Buffer.from(JSON.stringify({ ...options, opus: false })), false);
  peer.emit("message", Buffer.alloc(PCM_BYTES_PER_SECOND), true);
  await vi.waitFor(() => expect(raw.onopen).toBeTypeOf("function"));
  raw.onopen?.();
  raw.receive({ type: "session.updated" });
  peer.emit("message", Buffer.from("seal"), false);
  raw.receive({ type: "input_audio_buffer.committed", item_id: "one" });
  raw.receive({ type: "conversation.item.input_audio_transcription.completed", item_id: "one", transcript: "Bu PDF’den 5 kart hazırla." });
  await done;
  expect(screen).not.toHaveBeenCalled();
  expect(deps.usage).toHaveBeenCalledWith({ kind: "stt", model: LIVE_STT, tokensIn: 3, tokensOut: 0 });
  expect(peer.send).not.toHaveBeenCalled();
  expect(peer.close).toHaveBeenCalled();
});

it("Bilge etkin sürede erken bağlantı yalnız dinler, üretim öncesi duraklama geçişini tekrar denetler", async () => {
  const peer = Object.assign(new EventEmitter(), { readyState: 1, bufferedAmount: 0, close: vi.fn(), send: vi.fn() });
  const session = vi.fn(async () => ({
    connectedAt: Date.now(), minutes: [], activity: { elapsedMs: 0, since: null, sequence: 0 },
  } as unknown as RealtimeSessionState));
  const { raw, ws } = socket();
  const screen = vi.fn();
  const llm = vi.fn();
  const deps = { now: Date.now, screen, llm, usage: vi.fn(), log: vi.fn() } as unknown as VoiceTurnDeps;
  const done = serveLiveVoice(peer as unknown as Peer, {
    session, engine: async () => ({ deps, flushUsage: async () => {} }),
    transcribe: (partial, signal) => transcribeLive(partial, signal, () => ws),
  });
  peer.emit("message", Buffer.from(options.sessionId), false);
  peer.emit("message", Buffer.from(JSON.stringify({ ...options, opus: false })), false);
  peer.emit("message", Buffer.alloc(PCM_BYTES_PER_SECOND), true);
  await vi.waitFor(() => expect(raw.onopen).toBeTypeOf("function"));
  raw.onopen?.();
  raw.receive({ type: "session.updated" });
  peer.emit("message", Buffer.from("seal"), false);
  raw.receive({ type: "input_audio_buffer.committed", item_id: "one" });
  raw.receive({ type: "conversation.item.input_audio_transcription.completed", item_id: "one", transcript: "Ders anlat." });
  await done;
  expect(session).toHaveBeenNthCalledWith(1, options.sessionId, "listen");
  expect(session).toHaveBeenNthCalledWith(2, options.sessionId, "reply");
  expect(screen).not.toHaveBeenCalled();
  expect(llm).not.toHaveBeenCalled();
  expect(peer.send).not.toHaveBeenCalled();
  expect(peer.close).toHaveBeenCalled();
});

it.each(["Dur.", "Alan nasıl hesaplanır?"])("canlı çözümleme komutu ücretsiz işler ve izinsiz yanıtı durdurur • %s", async transcript => {
  const peer = Object.assign(new EventEmitter(), { readyState: 1, bufferedAmount: 0, close: vi.fn(), send: vi.fn() });
  const session = vi.fn(async () => ({
    connectedAt: Date.now(), minutes: [], voice:"marin", activity:{elapsedMs:0,since:null,sequence:0},
  } as unknown as RealtimeSessionState));
  const { raw, ws } = socket();
  const authorizeReply = vi.fn(async () => ({ok:false as const,code:"spend_limit" as const,message:"Sınır"}));
  const deps = { now:Date.now, llm:vi.fn(), tts:vi.fn(), usage:vi.fn(), log:vi.fn() } as unknown as VoiceTurnDeps;
  const done = serveLiveVoice(peer as unknown as Peer, {
    session, authorizeReply, engine:async () => ({deps, flushUsage:async () => {}}),
    transcribe:(partial,signal) => transcribeLive(partial,signal,() => ws),
  });
  peer.emit("message", Buffer.from(options.sessionId), false);
  peer.emit("message", Buffer.from(JSON.stringify({ ...options, opus:false, metered:true })), false);
  peer.emit("message", Buffer.alloc(PCM_BYTES_PER_SECOND), true);
  await vi.waitFor(() => expect(raw.onopen).toBeTypeOf("function"));
  raw.onopen?.();
  raw.receive({type:"session.updated"});
  peer.emit("message", Buffer.from("seal"), false);
  raw.receive({type:"input_audio_buffer.committed", item_id:"one"});
  raw.receive({type:"conversation.item.input_audio_transcription.completed", item_id:"one", transcript});
  await done;
  expect(authorizeReply).toHaveBeenCalledTimes(transcript === "Dur." ? 0 : 1);
  expect(deps.llm).not.toHaveBeenCalled();
  expect(deps.tts).not.toHaveBeenCalled();
  const events = peer.send.mock.calls.map(([data]) => JSON.parse(data));
  expect(events.map(e => e.t)).toEqual(["stt", transcript === "Dur." ? "done" : "error"]);
  if (transcript !== "Dur.") expect(events.at(-1).code).toBe("spend_limit");
});

it("K094 · açık soket doğrulanmış oturumla kurulur, yarım söz tek iptal kaydı bırakır", async () => {
  const peer = Object.assign(new EventEmitter(), { readyState: 1, bufferedAmount: 0, close: vi.fn(), send: vi.fn() });
  const state = { id: options.sessionId, access: "gift", connectedAt: Date.now(), minutes: [{}] } as RealtimeSessionState;
  const {raw,ws} = socket();
  const meterLive = vi.fn();
  const flushUsage = vi.fn(async () => {});
  const engine = vi.fn(async () => ({ deps: {} as VoiceTurnDeps, flushUsage, meterLive }));
  const done = serveLiveVoice(peer as unknown as Peer, {
    session: async () => state, engine,
    transcribe: (partial, signal, _connect, meter) => transcribeLive(partial, signal, () => ws, meter),
  });
  peer.emit("message",Buffer.from(options.sessionId),false);
  peer.emit("message",Buffer.from(JSON.stringify({ ...options, opus:false })),false);
  peer.emit("message",Buffer.alloc(PCM_BYTES_PER_SECOND),true);
  await vi.waitFor(() => expect(raw.onopen).toBeTypeOf("function"));
  raw.onopen?.();
  raw.receive({type:"session.updated"});
  peer.emit("close");
  await done;
  expect(engine).toHaveBeenCalledWith(state);
  expect(meterLive).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({outcome:"cancelled",seconds:undefined}));
  expect(flushUsage).toHaveBeenCalledOnce();
});
