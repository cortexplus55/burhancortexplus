import "server-only";
import { failedRequestId } from "@/lib/billing/usage-meter";
import { createHash } from "node:crypto";
import type OpenAI from "openai";
import { openaiClient } from "@/lib/ai/openai-client";
import { isRealtimeModel } from "@/lib/ai/model-retirement";
import {
  REALTIME_PCM_RATE,
  prepareSpeechSocket,
  type PreparedSpeech,
  RealtimeSpeechError,
  pcm16DurationMs,
  resamplePcm16,
  STORED_PCM_RATE,
  speakWithRealtime,
  verbatimScore,
  VERBATIM_MIN_SCORE,
  wavFromPcm16,
  type RealtimeSpeechUsage,
} from "@/lib/ai/realtime-speech";
import { noteSpeechModelMissing, noteSpeechSuccess } from "@/lib/ai/speech-health";
import { env } from "@/lib/env";
import { mp3DurationMs } from "@/lib/audio/mp3-duration";
import type { SpeakerId } from "@/lib/learning/podcast-script";
import { MAX_SPEECH_LINE_CHARS } from "@/lib/learning/podcast-audio-contract";
import { teacherCharacter, TUTOR_SPEECH_STYLE, type TeacherCharacterId } from "@/lib/teacher/characters";

export { TUTOR_SPEECH_STYLE };

/**
 * Sunucu tarafı ses: podcast, sesli oku, video ve sesli öğretmen için seslendirme; sözlü sınav için çözümleme.
 *
 * BÜTÜN seslendirme bu dosyadan geçer (10 Aralık 2026, L-0): model adı başka dosyada yazılmaz (bekçi tarar). Model
 * ortamdan (`OPENAI_TTS_MODEL`, yedek `OPENAI_TTS_FALLBACK_MODEL`); emekli bir ad yazılıysa `env.ts` yerine geçen modele
 * çevirir. gpt-4o-mini-tts 6 Ocak 2027'de kapanıyor; yerine geçen gpt-realtime-2.1-mini yalnız Realtime ucunda çalışır
 * (`realtime-speech.ts`): ses 24 kHz WAV olarak döner. Model "bulunamadı / kapatıldı" derse aynı istek bir kez yedek
 * modelle yinelenir ve kurucuya saatte en çok bir uyarı gider (`speech-health.ts`).
 *
 * Seslendirme cümle başına yapılıyor. Sebebi senkron: her cümlenin süresi kendi dosyasından ölçülüyor, böylece
 * transkript vurgusu tahmine değil gerçek süreye dayanıyor.
 */

/*
  Podcast sesleri. Ada ve Kerem 10 Aralık 2026'ya kadar `nova` ve `onyx` idi; ikisi de Realtime ses listesinde yok
  (alloy, ash, ballad, coral, echo, sage, shimmer, verse, marin, cedar). En yakınları: parlak kadın sesi `shimmer`,
  sakin erkek sesi `ash`. Öğretmen karakterlerinin sesleri (`marin`, `cedar`, `coral`) değişmedi.
*/
const VOICE: Record<SpeakerId, string> = {
  ada: "shimmer",
  kerem: "ash",
};

/** gpt-4o-mini-tts dönemindeki sesler: önbellekteki eski seslerin anahtarı (`legacyAudioHash`). */
const LEGACY_VOICE: Record<SpeakerId, string> = {
  ada: "nova",
  kerem: "onyx",
};

/** 10 Aralık 2026'ya kadar her seslendirmenin modeli; eski önbellek anahtarı bunu taşır. */
export const LEGACY_TTS_MODEL = "gpt-4o-mini-tts";

const SPEAKER_STYLE: Record<SpeakerId, string> = {
  ada: "Sıcak, meraklı ve anlaşılır bir öğretmen tonu. Doğal hızda konuş. Ses yüksekliğini sabit tut.",
  kerem: "Sakin, açıklayıcı ve arkadaşça bir ton. Doğal hızda konuş. Ses yüksekliğini sabit tut.",
};

/**
 * Öğretmen karakterleri (10 Aralık 2026, PR-3): "tutor" varsayılan karakterdir (Bilge: `marin`, `TUTOR_SPEECH_STYLE`).
 * Öbür karakterler kendi üslubunu taşır ("tutor:aras", "tutor:duru"): sesleri ve tonları `characters.ts`'ten; anahtar
 * üslubu içerdiği için önbellek karışmaz.
 */
export type SpeechStyle = "tutor" | `tutor:${Exclude<TeacherCharacterId, "bilge">}`;

/** Karakterin seslendirme üslubu: varsayılanda "tutor" (anahtar değişmez). */
export function tutorSpeechStyle(character?: unknown): SpeechStyle {
  const id = teacherCharacter(character).id;
  return id === "bilge" ? "tutor" : `tutor:${id}`;
}

function styleCharacter(style: SpeechStyle) {
  return teacherCharacter(style === "tutor" ? "bilge" : style.slice("tutor:".length));
}

export function voiceFor(speaker: SpeakerId, style?: SpeechStyle): string {
  if (style) return styleCharacter(style).voice;
  return VOICE[speaker] ?? VOICE.ada;
}

/** Etkin seslendirme modeli (emekli ad `env.ts`'te çevrildi). */
export function speechModel(): string {
  return env.OPENAI_TTS_MODEL;
}

/** Yedek seslendirme modeli; asıl modelle aynıysa yok sayılır. */
export function speechFallbackModel(): string | null {
  const fallback = env.OPENAI_TTS_FALLBACK_MODEL?.trim();
  return fallback && fallback !== speechModel() ? fallback : null;
}

/**
 * Önbellek anahtarı. Modeli ve sesi de içeriyor: model değişirse eski ses sessizce servis edilmesin, yeniden üretilsin.
 * Bir bölümün eski modelle kalmış sesleri ayrıca `legacyAudioHash` ile bulunur (`audio-cache.ts`).
 */
export function audioHash(text: string, speaker: SpeakerId, style?: SpeechStyle): string {
  const head = style ? `${speechModel()}|${voiceFor(speaker, style)}|${style}` : `${speechModel()}|${voiceFor(speaker)}`;
  return createHash("sha256")
    .update(`${head}|${text.trim()}`)
    .digest("hex");
}

/**
 * gpt-4o-mini-tts döneminin anahtarı (10 Aralık 2026'ya kadar yazılan bütün sesler). Öğrencinin ücretini ödediği eski
 * bölüm, model kapandıktan sonra da depodaki dosyasından ücretsiz çalar; formül eskisiyle birebir (bekçi sınar).
 */
export function legacyAudioHash(text: string, speaker: SpeakerId, style?: SpeechStyle): string {
  const head = style
    ? `${LEGACY_TTS_MODEL}|${styleCharacter(style).voice}|${style}`
    : `${LEGACY_TTS_MODEL}|${LEGACY_VOICE[speaker] ?? LEGACY_VOICE.ada}`;
  return createHash("sha256")
    .update(`${head}|${text.trim()}`)
    .digest("hex");
}

export type SpeechAudioFormat = { mime: "audio/wav" | "audio/mpeg"; ext: "wav" | "mp3" };

export type SpeechUsageRow = { model: string; tokensIn: number; tokensOut: number };

/**
 * `chars` = gönderilen karakter sayısı. `usage` = gerçek faturalanan birimler (Realtime: metin girdi jetonu, ses ve
 * döküm çıktı jetonu); kullanım kaydına bu satırlar yazılır (`speechUsageRows`).
 */
export type SynthResult = {
  audio: Buffer;
  durationMs: number;
  chars: number;
  model: string;
  format: SpeechAudioFormat;
  usage: SpeechUsageRow[];
};

/**
 * Satır başına üst sınır (28 Ekim 2026, Paket A). Takılan tek satır bütün podcast'in sesini zaman aşımına düşürmesin.
 * Yeniden denemeyi biz yapıyoruz (`audio-cache.ts`, 3 deneme).
 */
export const TTS_LINE_TIMEOUT_MS = 30_000;

const WAV: SpeechAudioFormat = { mime: "audio/wav", ext: "wav" };
const MP3: SpeechAudioFormat = { mime: "audio/mpeg", ext: "mp3" };

function realtimeUsageRows(model: string, usage: RealtimeSpeechUsage): SpeechUsageRow[] {
  // Fiyat satırları (göç 20261121170000): `<model>` metin, `<model>-audio` ses. Ses girdisi yok.
  return [
    { model, tokensIn: usage.textIn, tokensOut: usage.textOut },
    { model: `${model}-audio`, tokensIn: 0, tokensOut: usage.audioOut },
  ];
}

export function prepareSpeech(signal: AbortSignal) {
  const model = speechModel();
  if (!env.OPENAI_API_KEY || !isRealtimeModel(model)) return;
  return prepareSpeechSocket(model, env.OPENAI_API_KEY, signal);
}

export type SpeechAttempt = {
  usage: SpeechUsageRow[];
  response?: string;
  outcome: "completed" | "cancelled" | "failed" | "unknown";
  characters?: boolean;
  cachedInput?: number;
};

export type SpeakInput = {
  onAttempt?: (result: SpeechAttempt) => void;
  prepared?: PreparedSpeech;
  text: string;
  voice: string;
  /** Ton talimatı. */
  instructions: string;
  speed?: number;
  timeoutMs?: number;
  signal?: AbortSignal;
  /**
   * Akışlı seslendirme (11 Aralık 2026, T-3; yalnız Realtime modeli): ses parçaları geldikçe (ham PCM, 16 bit, 24 kHz).
   * Ses dinleyiciye ulaştığı için birebir okuma kontrolü yeniden okutmaz (yalnız günlüğe yazar). Konuşma ucu modelinde
   * çağrılmaz (bütün ses sonda döner).
   */
  onAudioChunk?: (pcm24k: Buffer) => void;
};

/** Tek modelle tek deneme; birebir okuma kontrolü dahil (Realtime'da tutmazsa bir kez daha; akışlıda yeniden okutmaz). */
async function speakOnce(model: string, input: SpeakInput, apiKey: string): Promise<SynthResult> {
  const timeoutMs = input.timeoutMs ?? TTS_LINE_TIMEOUT_MS;
  if (isRealtimeModel(model)) {
    let best: { pcm: Buffer; score: number } | null = null;
    const usage: SpeechUsageRow[] = [];
    const streaming = typeof input.onAudioChunk === "function";
    for (let attempt = 0; attempt < (streaming ? 1 : 2); attempt += 1) {
      let reported = false;
      const result = await speakWithRealtime({
        onResponse: (units, id, status) => {
          reported = true;
          input.onAttempt?.({
            usage: realtimeUsageRows(model, units), response: id, cachedInput: units.cachedTextIn,
            outcome: status === "completed" || status === "cancelled" || status === "failed" ? status : "unknown",
          });
        },
        apiKey,
        model,
        text: input.text,
        voice: input.voice,
        style: input.instructions,
        speed: input.speed,
        timeoutMs,
        signal: input.signal,
        ...(input.prepared ? { prepared: input.prepared } : {}),
        ...(streaming ? { onAudioDelta: input.onAudioChunk } : {}),
      }).catch(error => {
        if (!reported) input.onAttempt?.({
          usage: realtimeUsageRows(model, { textIn: 0, textOut: 0, audioOut: 0 }),
          outcome: input.signal?.aborted ? "cancelled" : "failed",
        });
        throw error;
      });
      usage.push(...realtimeUsageRows(model, result.usage));
      const score = verbatimScore(input.text, result.transcript);
      if (!best || score > best.score) best = { pcm: result.pcm, score };
      if (score >= VERBATIM_MIN_SCORE) break;
      console.warn("tts_verbatim_mismatch", { model, attempt, streaming, score: Number(score.toFixed(2)), chars: input.text.length });
    }
    // 24 kHz → 16 kHz (`STORED_PCM_RATE`): konuşma için yeterli, dosya üçte bir küçük.
    const pcm = resamplePcm16(best!.pcm, REALTIME_PCM_RATE, STORED_PCM_RATE);
    return {
      audio: wavFromPcm16(pcm, STORED_PCM_RATE),
      durationMs: pcm16DurationMs(pcm.length, STORED_PCM_RATE),
      chars: input.text.length,
      model,
      format: WAV,
      usage,
    };
  }
  // Konuşma ucu (`/v1/audio/speech`) ile çalışan bir model yazılırsa: eski yol (mp3).
  const openai: OpenAI = openaiClient({ apiKey, timeout: timeoutMs, maxRetries: 0 });
  const response = await openai.audio.speech.create(
    {
      model,
      voice: input.voice as "alloy",
      input: input.text,
      instructions: input.instructions,
      response_format: "mp3",
      ...(typeof input.speed === "number" ? { speed: input.speed } : {}),
    },
    { signal: input.signal ?? AbortSignal.timeout(timeoutMs) },
  ).catch(error => {
    input.onAttempt?.({ usage: [{ model, tokensIn: 0, tokensOut: 0 }], characters: true, response: failedRequestId(error),
      outcome: input.signal?.aborted ? "cancelled" : "failed" });
    throw error;
  });
  const responseId = response.headers?.get("x-request-id") ?? undefined;
  let audio: Buffer;
  try {
    audio = Buffer.from(await response.arrayBuffer());
  } catch (error) {
    input.onAttempt?.({ usage: [{ model, tokensIn: 0, tokensOut: 0 }], characters: true,
      response: responseId, outcome: input.signal?.aborted ? "cancelled" : "failed" });
    throw error;
  }
  input.onAttempt?.({ usage: [{ model, tokensIn: input.text.length, tokensOut: 0 }], characters: true,
    response: responseId, outcome: audio.length ? "completed" : "unknown" });
  return {
    audio,
    durationMs: mp3DurationMs(audio),
    chars: input.text.length,
    model,
    format: MP3,
    usage: [{ model, tokensIn: input.text.length, tokensOut: 0 }],
  };
}

function isModelUnavailable(error: unknown): boolean {
  if (error instanceof RealtimeSpeechError) return error.code === "model_unavailable";
  const row = error as { status?: unknown; code?: unknown; message?: unknown } | null;
  const message = typeof row?.message === "string" ? row.message : "";
  return row?.status === 404 || row?.code === "model_not_found" || /does not exist|model_not_found|deprecated|not have access to model/i.test(message);
}

/**
 * Metni seslendirir. Asıl model "bulunamadı / kapatıldı" derse aynı istek bir kez yedek modelle yinelenir ve kurucuya
 * uyarı gider. Başka hatalar çağırana fırlatılır (çağıranın kendi yeniden denemesi var).
 */
export async function speakText(input: SpeakInput): Promise<SynthResult> {
  const apiKey = env.OPENAI_API_KEY;
  if (!apiKey) throw new Error("tts_no_key");
  const primary = speechModel();
  let delivered = false;
  const notify = input.onAudioChunk;
  const request = notify ? { ...input, onAudioChunk: (pcm: Buffer) => {
    if (pcm.length) delivered = true;
    notify(pcm);
  } } : input;
  try {
    const result = await speakOnce(primary, request, apiKey);
    if (result.durationMs > 0) noteSpeechSuccess(primary);
    return result;
  } catch (error) {
    if (!isModelUnavailable(error)) throw error;
    const fallback = speechFallbackModel();
    void noteSpeechModelMissing({
      model: primary,
      fallback,
      message: error instanceof Error ? error.message : String(error),
    }).catch(() => undefined);
    // No second rendering after any audible bytes. The caller can finish the
    // already delivered stream and leave the rest visible as text.
    if (!fallback || delivered || input.signal?.aborted) throw error;
    const result = await speakOnce(fallback, input, apiKey);
    if (result.durationMs > 0) noteSpeechSuccess(fallback);
    return result;
  }
}

/** Podcast, sözlü, video ve sesli oku satırı. Üretilemezse null (çağıran yeniden dener). */
export async function synthesizeLine(
  text: string,
  speaker: SpeakerId,
  style?: SpeechStyle,
  onAttempt?: SpeakInput["onAttempt"],
): Promise<SynthResult | null> {
  if (!env.OPENAI_API_KEY) return null;
  const clean = text.trim();
  if (!clean || clean.length > MAX_SPEECH_LINE_CHARS) return null;
  try {
    const result = await speakText({
      text: clean,
      onAttempt,
      voice: voiceFor(speaker, style),
      instructions: style ? styleCharacter(style).speechInstructions : SPEAKER_STYLE[speaker],
    });
    // Süre ölçülemediyse bu parçayı önbelleğe almıyoruz: sıfır süreli bir satır zaman çizelgesini kaydırır.
    if (!result.durationMs) return null;
    return result;
  } catch {
    return null;
  }
}

/** Çözümleme süre sınırı: rota 60 sn yaşıyor; SDK varsayılanı (10 dk, 2 yeniden deneme) isteği askıda bırakıyordu. */
export const TRANSCRIBE_TIMEOUT_MS = 45_000;

export type FileTranscriptionAttempt = { request?: string; seconds?: number; completed?: boolean };
export async function transcribeAudio(
  file: File, onScores?: (scores: { token?: string; logprob?: number }[]) => void, attempts?: FileTranscriptionAttempt[],
): Promise<string | null> {
  if (!env.OPENAI_API_KEY) return null;
  let current: FileTranscriptionAttempt | undefined;
  try {
    const openai = openaiClient({
      apiKey: env.OPENAI_API_KEY, timeout: TRANSCRIBE_TIMEOUT_MS, maxRetries: 1,
      // Her SDK denemesi ayrı. Dosya, başlıklar ve öğrenci metni bu kayda girmez.
      fetch: async (url, init) => {
        const attempt: FileTranscriptionAttempt = {};
        current = attempt;
        attempts?.push(attempt);
        const response = await fetch(url, init);
        attempt.request = response.headers.get("x-request-id") ?? undefined;
        return response;
      },
    });
    const result = await openai.audio.transcriptions.create({
      model: env.OPENAI_STT_MODEL,
      ...(onScores && env.OPENAI_STT_MODEL === "gpt-transcribe" ? { include: ["logprobs" as const] } : {}),
      file,
      language: "tr",
    });
    if (current) {
      const seconds = (result.usage as { seconds?: number } | undefined)?.seconds;
      if (typeof seconds === "number" && Number.isFinite(seconds) && seconds > 0) current.seconds = seconds;
      current.completed = true;
    }
    if ("logprobs" in result && Array.isArray(result.logprobs)) onScores?.(result.logprobs);
    const text = (result as { text?: string }).text?.trim() ?? "";
    return text || null;
  } catch {
    return null;
  }
}
