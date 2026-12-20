// @vitest-environment node
import { expect, it, vi } from "vitest";
import { CaptureCore } from "@/lib/tutor/realtime/voice-capture";
import { VoiceConversation } from "@/lib/tutor/realtime/voice-conversation";
import { postVoiceTurn } from "@/lib/tutor/realtime/voice-turn-client";
import { runVoiceTurn, type VoiceTurnDeps } from "@/lib/tutor/realtime/voice-turn";
import type { VoiceTurnEvent } from "@/lib/tutor/realtime/config";

function capture() {
  const log: string[] = [];
  const core = new CaptureCore(16_000, {
    onSpeechStart: () => log.push("start"),
    onSegment: () => log.push("sent"),
    onDiscard: () => log.push("discard"),
  });
  core.setMode("ptt");
  return { core, log };
}

it("bas-konuş sessizliğini göndermez, mikrofon kapatılırsa yarım kayıt silinir", () => {
  const { core, log } = capture();
  core.pressStart(0);
  core.process(new Float32Array(6400), 400);
  core.pressEnd(400);
  core.process(new Float32Array(3200), 600);
  core.pressStart(700);
  core.process(new Float32Array(6400).fill(0.3), 1100);
  core.setMuted(true);
  core.pressEnd(1150);
  core.pressStart(1190);
  core.process(new Float32Array(6400).fill(0.3), 1590);
  expect(core.speaking).toBe(false);
  expect(core.inputLevel).toBe(0);
  expect(log).toEqual(["start", "discard", "start"]);
});

it("son hece beklerken yeni kare gelmezse kayıt yalnız bir kez tamamlanır", () => {
  const { core, log } = capture();
  core.pressStart(0);
  core.process(new Float32Array(8000).fill(0.2), 500);
  core.pressEnd(500);
  core.finishPress(710);
  core.process(new Float32Array(3200), 800);
  expect(core.speaking).toBe(false);
  expect(log).toEqual(["start", "sent"]);
});

async function turn(text: string, uncertain: string[], aborted = false, screen?: VoiceTurnDeps["screen"]) {
  const requests: string[] = [];
  const speech: string[] = [];
  const deps: VoiceTurnDeps = {
    now: () => 0, usage() {}, log() {}, ttsModel: "test", screen,
    stt: async () => {
      requests.push("stt");
      return { text, uncertain, seconds: 1.4, model: "test", fallback: false };
    },
    llm: async () => { requests.push("model"); },
    searchWeb: async () => { requests.push("web"); return null; },
    searchDocuments: async () => { requests.push("docs"); return []; },
    filler: async () => null,
    tts: async (input) => {
      speech.push(input.text);
      return { audio: Buffer.from([0]), chars: input.text.length };
    },
  };
  const signal = new AbortController();
  if (aborted) signal.abort();
  await runVoiceTurn({
    kind: "speech", audioParts: [new File(["test"], "sample.wav")], priorText: [], imageDataUrl: null,
    voice: "marin", speed: 1, instructions: "", seedHistory: [], history: [], greeting: "",
  }, deps, () => {}, signal.signal);
  return { requests, speech };
}

it.each(["Sen kimsin?", "Salak!"])("belirsiz dökümü kesin niyete dönüştürmez (%s)", async (text) => {
  const { requests, speech } = await turn(text, [text.split(" ").at(-1)!]);
  expect(requests).toEqual(["stt"]);
  expect(speech).toHaveLength(1);
  expect(speech[0]).toContain("tekrar eder misin?");
});

it("güvenli yanıt önceliklidir, açık kimlik sorusunun öğretmeni değişmez", async () => {
  expect((await turn("Sen kimsin?", ["kimsin"], false, async () => "Güvenli metin.")).speech).toEqual(["Güvenli metin."]);
  expect((await turn("Sen kimsin?", [])).speech[0]).toContain("Bilge");
});

it("kapatılan tur yazıya döküm veya seslendirme başlatmaz", async () => {
  expect(await turn("Sen kimsin?", [], true)).toEqual({ requests: [], speech: [] });
});

const line = (events: VoiceTurnEvent[]) => events.map(e => JSON.stringify(e)).join("\n") + "\n";

it("bitişten sonraki ses veya kart aynı pakette gelse de öğrenciye iletilmez", async () => {
  const seen: string[] = [];
  await postVoiceTurn({
    fetch: async () => new Response(line([{ t: "done", text: "" }, { t: "audio", index: 0, audio: "AA==" }])),
    url: "/turn", signal: new AbortController().signal, body: new FormData(),
    onEvent: event => seen.push(event.t),
  });
  expect(seen).toEqual(["done"]);
});

function lesson(fetch: typeof globalThis.fetch) {
  const log: string[] = [];
  const conversation = new VoiceConversation({
    endpoint: "/lesson", sessionId: "lesson", fetch, speed: () => 1, now: () => 0,
    sink: {
      play: (_clip, _rate, h) => { h.onStart(1200); return () => {}; },
      pause: () => log.push("pause"), resume: () => log.push("resume"),
    },
    callbacks: {
      status() {}, transcript() {}, card() {}, researching() {}, retrying() {},
      echo() {}, wake() {}, fatal() {}, notice() {},
    },
  });
  return { conversation, log };
}

const flush = () => new Promise<void>(resolve => setTimeout(resolve, 0));

it("söz araya girme kontrolü sırasında yarım kalırsa anlatım devam eder", async () => {
  let calls = 0;
  const { conversation, log } = lesson(async () => new Response(++calls === 1
    ? line([{ t: "sentence", index: 0, text: "Örnek." }, { t: "audio", index: 0, audio: "AA==" }, { t: "done", text: "Örnek." }])
    : ""));
  conversation.greet();
  await flush();
  conversation.speechStart(10);
  conversation.segment({ wav: new Uint8Array([0]), startedAt: 10, endedAt: 610, durationMs: 600, source: "vad" });
  await flush();
  expect(log).toEqual(["pause", "resume"]);
  expect(conversation.holding).toBe(false);
  conversation.close();
});

it("ses paketi eksik biten cümle yazıyla tamamlanır", async () => {
  const { conversation } = lesson(async () => new Response(line([
    { t: "sentence", index: 0, text: "Payda eş parçaların sayısıdır." },
    { t: "done", text: "Payda eş parçaların sayısıdır." },
  ])));
  conversation.greet();
  await flush();
  expect(conversation.drain(0).at(-1)?.text).toBe("Payda eş parçaların sayısıdır.");
  expect(conversation.busy).toBe(false);
  expect(conversation.pacing).toBe(false);
});

it("yanıtsız tur ikinci bir istek göndermeden kapanır", async () => {
  vi.useFakeTimers();
  try {
    let calls = 0;
    const { conversation } = lesson(async () => { calls++; return new Promise<Response>(() => {}); });
    conversation.greet();
    vi.advanceTimersByTime(62_000);
    expect(calls).toBe(1);
    expect(conversation.busy).toBe(false);
  } finally {
    vi.useRealTimers();
  }
});
