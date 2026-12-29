// Ortak ses turu. Canlı anahtar denetimi ve dosya çıktısı yalnız bilge.live.ts içindedir.
import { limits } from "./bilge-budget";
import { shortMultiplicationAnswer } from "./bilge-pedagogy";
import { randomUUID } from "node:crypto";
import { expect, vi } from "vitest";
import { contentModel } from "@/lib/ai/model-router";
import { LIVE_MODELS } from "@/lib/ai/model-retirement";
import {
  REALTIME_PCM_RATE, RealtimeSpeechError, STORED_PCM_RATE, VERBATIM_MIN_SCORE,
  resamplePcm16, verbatimScore, wavFromPcm16,
} from "@/lib/ai/realtime-speech";
import { speechFallbackModel } from "@/lib/ai/speech";
import { teacherCharacter } from "@/lib/teacher/characters";
import { buildVoiceInstructions, type VoiceHistoryTurn } from "@/lib/tutor/realtime-instructions";
import { REALTIME_DEFAULT_SPEED, VOICE_STT_MODEL, type VoiceTurnEvent } from "@/lib/tutor/realtime/config";
import type { RealtimeSessionState } from "@/lib/tutor/realtime/store";
import type { UsageRow, VoiceTurnDeps } from "@/lib/tutor/realtime/voice-turn";
import { postVoiceTurn } from "@/lib/tutor/realtime/voice-turn-client";
import { voiceTurnDeps } from "@/lib/tutor/realtime/voice-turn-deps";
import { parseVoiceTurnForm } from "@/lib/tutor/realtime/voice-turn-request";
import { voiceTurnStream } from "@/lib/tutor/realtime/voice-turn-response";

// Next'in istek sonu işini bekle. Yapay zekâ bağdaştırıcılarına dokunma.
const pending = vi.hoisted(() => [] as Promise<void>[]);
vi.mock("next/server", () => ({ after: (job: () => Promise<void>) => pending.push(job()) }));
vi.mock("@/lib/ai/speech-health", () => ({ noteSpeechSuccess() {}, noteSpeechModelMissing: async () => {} }));
vi.mock("@/lib/ai/retired-model-alert", () => ({ reportRetiredEnvSettings() {}, reportRetiredModelMapping() {} }));
vi.mock("@/lib/ai/provider-quota", () => ({ noteProviderQuotaExhausted() {} }));
vi.mock("@/lib/credits/service", () => ({}));
vi.mock("@/lib/rag/pipeline", () => ({}));
vi.mock("@/lib/ai/student-input-guard", () => ({}));

const question = "Yedi kere altı kaç eder? İki kısa cümleyle önce sonucu, sonra nasıl bulduğunu söyler misin?";

function checkAnswer(raw: string) {
  if (!shortMultiplicationAnswer(raw)) throw new Error("bilge_wrong_answer");
  // "42'dir" ve "kırk ikidir" aynı okunuş. "42 değil" ve "142" geçmemeli.
  const text = raw.toLocaleLowerCase("tr")
    .replace(/(^|[^\p{L}\d])(?:42|kırk\s+iki)(?:['’]?dir)?(?![\p{L}\d])/gu, "$1kırk iki");
  if (!/(?:^|[^\p{L}\d-])kırk iki(?:\s+(?:eder|olur|çıkar))?\s*(?:[.!]|$)/u.test(text)) throw new Error("bilge_wrong_answer");
  return text;
}

function asFile(wav: Buffer) {
  return new File([Uint8Array.from(wav)], "ses.wav", { type: "audio/wav" });
}

function wavPcm(wav: Buffer) {
  const pcm = wav.subarray(44);
  expect(wav.subarray(0, 44).equals(wavFromPcm16(pcm, STORED_PCM_RATE).subarray(0, 44))).toBe(true);
  return pcm;
}

// Sayısal sinyal seviyesi cihazın hoparlör sesini ölçmez. Ham parçaları değiştirme.
function levelDbfs(pcm: Buffer) {
  let sum = 0;
  for (let i = 0; i < pcm.length; i += 2) sum += (pcm.readInt16LE(i) / 32768) ** 2;
  if (sum === 0) throw new Error("bilge_silent_audio");
  return Number((10 * Math.log10(sum / (pcm.length / 2))).toFixed(2));
}

// İlk cümle ham PCM olarak akar, diğerlerinin WAV dosyaları sıra dışı gelebilir.
export type LessonTrial = { prompt: string; history: VoiceHistoryTurn[] };
function collectAnswer(events: VoiceTurnEvent[], trial?: LessonTrial) {
  const failure = events.find((e) => e.t === "error");
  if (failure) throw new Error(failure.code);
  const stt = events.find((e) => e.t === "stt");
  expect(stt?.model).toBe(VOICE_STT_MODEL);
  expect(stt?.fallback).toBe(false);
  expect(stt?.ignored).toBeUndefined();
  expect(stt?.text.trim().length).toBeGreaterThan(0);
  expect(verbatimScore(trial?.prompt ?? question, stt!.text)).toBeGreaterThanOrEqual(VERBATIM_MIN_SCORE);

  const done = events.at(-1);
  if (done?.t !== "done") throw new Error("voice_done_missing");
  const sentences = events.filter((e) => e.t === "sentence");
  const clips = events.filter((e) => e.t === "audio");
  const chunks = events.filter((e) => e.t === "audio_chunk");
  expect(done.text).toBe(sentences.map((s) => s.text).join(" "));
  const text = trial ? done.text : checkAnswer(done.text);
  if (trial) expect(sentences.length).toBeGreaterThan(0);
  else expect(sentences).toHaveLength(2);
  expect(clips.length).toBe(sentences.length);
  expect(chunks.length).toBeGreaterThan(0);
  expect(chunks.every((c) => c.index === 0 && c.pcm.length > 0)).toBe(true);
  const parts = sentences.map((sentence, index) => {
    expect(sentence.index).toBe(index);
    const clip = clips.find((c) => c.index === index);
    if (!clip || clip.failed || clip.mime !== "audio/wav") throw new Error("voice_audio_missing");
    expect(Boolean(clip.streamed)).toBe(index === 0);
    const pcm = index === 0
      ? resamplePcm16(Buffer.concat(chunks.map((c) => Buffer.from(c.pcm, "base64"))), REALTIME_PCM_RATE, STORED_PCM_RATE)
      : wavPcm(Buffer.from(clip.audio ?? "", "base64"));
    expect(pcm.length % 2).toBe(0);
    expect(pcm.length).toBeGreaterThan(STORED_PCM_RATE * 0.2); // en az 100 ms, 16 bit
    return pcm;
  });
  return { text, levelsDbfs: parts.map(levelDbfs), wav: wavFromPcm16(Buffer.concat(parts), STORED_PCM_RATE) };
}

export async function runBilgeTurn(trial?: LessonTrial) {
  const bilge = teacherCharacter("bilge");
  expect(bilge.voice).toBe("marin");
  const now = Date.now();
  const state: RealtimeSessionState = {
    id: randomUUID(), userId: randomUUID(), access: "paid", status: "active", billing: 2, engine: "text",
    startedAt: now, connectedAt: now, endedAt: null, endReason: null, minutes: [], exempt: false, balance: null,
    conversationId: null, prepId: null, saved: false, savedConversationId: null, voice: bilge.voice,
    instructions: buildVoiceInstructions({ prep: null, character: bilge.id }),
  };
  const rows: UsageRow[] = [];
  const unavailable = new Proxy({} as Parameters<typeof voiceTurnDeps>[0], {
    get() { throw new Error("Bu testte veri tabanı kullanılamaz."); },
  });
  const { deps, flushUsage } = voiceTurnDeps(unavailable, state.userId, {
    documents: false, screen: false, record: async (row) => { rows.push(row); },
  });
  expect(deps.verifiedOpenAI).toBe(true);
  expect(process.env.OPENAI_FAILOVER).toBe("off");
  expect(speechFallbackModel()).toBeNull();
  const models = { stt: VOICE_STT_MODEL, llm: contentModel(), tts: deps.ttsModel };
  expect(models).toEqual({ stt: LIVE_MODELS.transcribe, llm: LIVE_MODELS.content, tts: LIVE_MODELS.speech });
  const signal = AbortSignal.timeout(90_000);
  const speed = REALTIME_DEFAULT_SPEED;
  // Sağlayıcı hatasının gövdesini (başlık, anahtar veya ham ses) rapora yazma.
  const prompt = await deps.tts({ text: trial?.prompt ?? question, voice: bilge.voice, speed, signal })
    .catch((error: unknown) => {
      throw new Error("question_tts_failed_" + (error instanceof RealtimeSpeechError ? error.code : "unknown"));
    });
  expect(prompt.mime).toBe("audio/wav");
  expect(wavPcm(prompt.audio).length).toBeGreaterThan(0);
  const form = new FormData();
  form.set("kind", "speech");
  form.set("sessionId", state.id);
  if (trial) form.set("history", JSON.stringify(trial.history));
  form.set("stream", "1");
  form.set("speed", String(speed));
  form.set("audio", asFile(prompt.audio));

  // Tek ders sorusu. Yeniden deneme, web, bekleme sesi ve uzun yanıt ücretini sınırla.
  let llmCalls = 0;
  let ttsCalls = 0;
  const bounded: VoiceTurnDeps = {
    ...deps, searchWeb: async () => null, filler: async () => null,
    async llm(input) {
      if (++llmCalls > 1) throw new Error("llm_budget");
      return deps.llm(input);
    },
    async tts(input) {
      if (++ttsCalls > (trial ? 4 : 2) || input.text.length > 160 || input.voice !== bilge.voice) throw new Error("tts_budget_or_voice");
      return deps.tts(input);
    },
  };
  const events: VoiceTurnEvent[] = [];
  const start = performance.now();
  let firstAudioMs: number | undefined;
  const timeline: { type: string; ms: number; index?: number }[] = [];
  await postVoiceTurn({
    url: "https://cortex.invalid/api/tutor/realtime-session/turn", body: form, signal,
    onEvent: (event) => {
      const ms = Math.round(performance.now() - start);
      if (event.t === "audio_chunk") firstAudioMs ??= ms;
      if (event.t !== "audio_chunk" || !timeline.some(point => point.type === "audio_chunk")) {
        timeline.push({ type: event.t, ms, ...("index" in event ? { index: event.index } : {}) });
      }
      events.push(event);
    },
    fetch: async (url, init) => {
      const request = new Request(url, init);
      const parsed = parseVoiceTurnForm(await request.formData());
      if (!parsed.ok) throw new Error(parsed.error);
      return voiceTurnStream({ body: parsed.value, state, deps: bounded, flushUsage, requestSignal: request.signal });
    },
  });
  await Promise.all(pending.splice(0));
  const reply = collectAnswer(events, trial);
  expect(llmCalls).toBe(1);
  expect(ttsCalls).toBe(events.filter((e) => e.t === "sentence").length);
  expect(rows.some((r) => r.kind === "stt" && r.model === models.stt && r.tokensIn > 0)).toBe(true);
  const chat = rows.filter((r) => r.kind === "llm");
  expect(chat).toHaveLength(1);
  expect(chat[0].model).toBe(models.llm);
  expect(Number.isSafeInteger(chat[0].tokensIn) && chat[0].tokensIn > 0 && chat[0].tokensIn <= limits.input).toBe(true);
  expect(Number.isSafeInteger(chat[0].tokensOut) && chat[0].tokensOut > 0 && chat[0].tokensOut <= limits.output).toBe(true);
  expect(rows.some((r) => r.kind === "tts" && r.model === models.tts + "-audio" && r.tokensOut > 0)).toBe(true);
  const heard = await deps.stt(asFile(reply.wav), signal);
  expect(heard.fallback).toBe(false);
  const overlap = verbatimScore(reply.text, trial ? heard.text : checkAnswer(heard.text));
  expect(overlap).toBeGreaterThanOrEqual(VERBATIM_MIN_SCORE);
  return {
    id: state.id,
    wav: reply.wav,
    text: reply.text,
    heard: heard.text,
    cards: events.filter(e => e.t === "card").map(e => e.card),
    timeline,
    durationMs: Math.round((reply.wav.length - 44) * 500 / STORED_PCM_RATE),
    summary: { models, voice: bilge.voice, overlap, firstAudioMs, levelsDbfs: reply.levelsDbfs, wavBytes: reply.wav.length, llmCalls, ttsCalls },
  };
}
