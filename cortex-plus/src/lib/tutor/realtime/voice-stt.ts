import "server-only";
import { failedRequestId } from "@/lib/billing/usage-meter";
import type OpenAI from "openai";
import {
  VOICE_STT_FALLBACK_MODEL,
  VOICE_STT_LANGUAGE,
  VOICE_STT_MODEL,
  VOICE_UNCERTAIN_MAX,
  VOICE_UNCERTAIN_PROBABILITY,
} from "@/lib/tutor/realtime/config";
import { meanTokenProbability } from "@/lib/tutor/realtime/listen-guard";
import { buildTranscriptionPrompt } from "@/lib/tutor/realtime/stt-prompt";

/*
  Canlı sesli öğretmende öğrencinin sözünü yazıya döker (4 Aralık 2026, yazı tabanlı ses motoru). Model bu yolda SABİT:
  VOICE_STT_MODEL (gpt-4o-transcribe), dil "tr", ipucu yalnız evrensel ve dersten bağımsız (`buildTranscriptionPrompt`:
  ders adı, konu başlığı, hazırlık adı ya da örnek terim YOK). Genel OPENAI_STT_MODEL ayarı (varsayılanı mini) burada
  kullanılmaz. Yalnız VOICE_STT_MODEL hata verirse VOICE_STT_FALLBACK_MODEL denenir ve bu kayda geçer
  (`voice_stt_fallback`).

  Düşük güvenli kelimeler: model `logprobs` döndürür (gpt-4o-transcribe ve mini destekler, `include: ["logprobs"]`). Bir
  kelimenin en düşük jeton olasılığı VOICE_UNCERTAIN_PROBABILITY'nin altındaysa kelime "belirsiz" sayılır ve öğretmene
  "[belirsiz: kelime]" notuyla gider (ekranda görünmez). Döndürmezse liste boş kalır.
*/

export type SttResult = {
  text: string;
  uncertain: string[];
  model: string;
  fallback: boolean;
  /** Sesin süresi (sn); gider kaydı için. */
  seconds: number;
  /** Dökümün ortalama belirteç olasılığı (0-1); model döndürmediyse null. Dinleme bekçisi okur. */
  confidence: number | null;
  /** Yalnız sunucudaki gider kaydı için. */
  requestId?: string;
  reportedSeconds?: number;
};

export class SttFailedError extends Error {
  constructor() {
    super("stt_failed");
  }
}

type Logprob = { token?: unknown; logprob?: unknown };

/** Jeton olasılıklarından düşük güvenli kelimeler (saf). Harf taşımayan ve 3 harften kısa kelime sayılmaz. */
export function uncertainWords(
  logprobs: readonly Logprob[] | null | undefined,
  options: { threshold?: number; max?: number } = {},
): string[] {
  if (!Array.isArray(logprobs) || !logprobs.length) return [];
  const threshold = Math.log(options.threshold ?? VOICE_UNCERTAIN_PROBABILITY);
  const max = options.max ?? VOICE_UNCERTAIN_MAX;
  const words: { text: string; min: number }[] = [];
  let current: { text: string; min: number } | null = null;
  for (const entry of logprobs) {
    const token = typeof entry?.token === "string" ? entry.token : "";
    const logprob = typeof entry?.logprob === "number" && Number.isFinite(entry.logprob) ? entry.logprob : 0;
    if (!token) continue;
    if (!current || /^\s/.test(token)) {
      current = { text: "", min: 0 };
      words.push(current);
    }
    current.text += token;
    current.min = Math.min(current.min, logprob);
  }
  const out: string[] = [];
  const seen = new Set<string>();
  for (const word of words) {
    const clean = word.text.trim().replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");
    const letters = clean.replace(/[^\p{L}]/gu, "");
    if (letters.length < 3 || word.min >= threshold) continue;
    const key = clean.toLocaleLowerCase("tr");
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
    if (out.length >= max) break;
  }
  return out;
}

/** 16 kHz, 16 bit, tek kanal WAV'ın süresi (sn); başka biçimde bilinmiyorsa kaba tahmin. */
export function audioSeconds(file: { size: number; type?: string }): number {
  if (/wav/i.test(file.type ?? "")) return Math.max(0, (file.size - 44) / 32_000);
  return Math.max(0, file.size / 4_000);
}

export const STT_TIMEOUT_MS = 15_000;

async function transcribeWith(
  client: OpenAI,
  model: string,
  file: File,
  signal: AbortSignal,
): Promise<{ text: string; logprobs: Logprob[] | null; requestId?: string; reportedSeconds?: number }> {
  const result = (await client.audio.transcriptions.create(
    {
      model,
      file,
      language: VOICE_STT_LANGUAGE,
      prompt: buildTranscriptionPrompt(),
      response_format: "json",
      include: ["logprobs"],
    },
    { signal, timeout: STT_TIMEOUT_MS, maxRetries: 0 },
  )) as { text?: string; logprobs?: Logprob[]; _request_id?: string; usage?: { seconds?: number } };
  const duration = result.usage?.seconds;
  return { requestId: result._request_id,
    reportedSeconds: typeof duration === "number" && Number.isFinite(duration) && duration > 0 ? duration : undefined,
    text: String(result.text ?? "").trim(), logprobs: Array.isArray(result.logprobs) ? result.logprobs : null };
}

/**
 * Yazıya döküm: önce VOICE_STT_MODEL; o hata verirse VOICE_STT_FALLBACK_MODEL (kayda geçer). İkisi de düşerse
 * `SttFailedError`. Çağıranın iptali (öğrenci yeniden konuştu, Durdur) yedeğe geçirmez.
 */
export async function transcribeVoice(
  client: OpenAI,
  file: File,
  input: { signal: AbortSignal; onFailure?: (model: string, requestId?: string) => void; log?: (event: string, data: Record<string, unknown>) => void },
): Promise<SttResult> {
  const seconds = audioSeconds(file);
  try {
    const primary = await transcribeWith(client, VOICE_STT_MODEL, file, input.signal);
    return {
      text: primary.text, requestId: primary.requestId, reportedSeconds: primary.reportedSeconds,
      uncertain: uncertainWords(primary.logprobs),
      model: VOICE_STT_MODEL,
      fallback: false,
      seconds,
      confidence: meanTokenProbability(primary.logprobs as { logprob?: number }[] | null),
    };
  } catch (error) {
    input.onFailure?.(VOICE_STT_MODEL, failedRequestId(error));
    if (input.signal.aborted) throw error;
    input.log?.("voice_stt_fallback", {
      model: VOICE_STT_MODEL,
      fallback: VOICE_STT_FALLBACK_MODEL,
      cause: error instanceof Error ? error.name : "unknown",
    });
  }
  try {
    const backup = await transcribeWith(client, VOICE_STT_FALLBACK_MODEL, file, input.signal);
    return {
      text: backup.text, requestId: backup.requestId, reportedSeconds: backup.reportedSeconds,
      uncertain: uncertainWords(backup.logprobs),
      model: VOICE_STT_FALLBACK_MODEL,
      fallback: true,
      seconds,
      confidence: meanTokenProbability(backup.logprobs as { logprob?: number }[] | null),
    };
  } catch (error) {
    input.onFailure?.(VOICE_STT_FALLBACK_MODEL, failedRequestId(error));
    if (input.signal.aborted) throw error;
    throw new SttFailedError();
  }
}
