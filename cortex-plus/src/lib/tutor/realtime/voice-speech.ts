import "server-only";
import type OpenAI from "openai";
import type { SupabaseClient } from "@supabase/supabase-js";
import { env } from "@/lib/env";
import { TUTOR_SPEECH_STYLE } from "@/lib/ai/speech";
import { searchDocumentChunks } from "@/lib/rag/pipeline";
import { verbalizeAcademicTextForTurkishSpeech } from "@/lib/speech/academic-to-turkish-speech";
import { VOICE_TTS_FORMAT, type RealtimeVoiceId } from "@/lib/tutor/realtime/config";
import type { DocumentSnippet, WebFinding } from "@/lib/tutor/realtime/voice-grounding";

/*
  Yazı tabanlı ses motorunun sunucu bağdaştırıcıları (4 Aralık 2026): cümle seslendirme, belge araması, web araması.

  Seslendirme: OPENAI_TTS_MODEL (gpt-4o-mini-tts), öğretmenin seçtiği ses (Kadın Hoca `marin`, Erkek Hoca `cedar`) ve
  hız (0.9 / 1 / 1.15) her isteğe birebir gider. Metin önce akademik seslendirme motorundan geçer (formül, simge,
  kısaltma Türkçe okunur). Bekleme cümlesi ("Bir bakayım.") ses + hız başına süreç belleğinde tutulur: her aramada
  yeniden üretilmez.

  Web araması: OpenAI Responses API'nin web arama aracı (depoda başka web/bilgi arama aracı yok). Model kısa, kaynaklı
  bir özet döner; ana öğretmen yalnız bunu görür.
*/

export const VOICE_TTS_TIMEOUT_MS = 15_000;
/** Web aramasını yapan hızlı model (ana öğretmen değil; yalnız kısa, kaynaklı özet yazar). */
export const VOICE_SEARCH_MODEL = process.env.OPENAI_VOICE_SEARCH_MODEL?.trim() || "gpt-4.1-mini";
/** [varsayım] Web arama çağrısının birim bedeli (OpenAI fiyat sayfası: bin çağrı 10-25 $); kokpit tahmini için. */
export const WEB_SEARCH_CALL_USD = 0.025;

export function ttsModel(): string {
  return env.OPENAI_TTS_MODEL;
}

/** Seslendirilecek metin: yazışma işaretleri atılır, simge ve kısaltmalar Türkçe okunur. */
export function speakableText(text: string): string {
  // Önce seslendirme motoru (TeX ve alt/üst simge okunur), sonra kalan işaretler atılır.
  return verbalizeAcademicTextForTurkishSpeech(text.replace(/\*\*|[`#]+/g, " "))
    .replace(/\$+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export async function synthesizeVoiceSentence(
  client: OpenAI,
  input: { text: string; voice: RealtimeVoiceId; speed: number; signal: AbortSignal },
): Promise<{ audio: Buffer; chars: number }> {
  const spoken = speakableText(input.text);
  if (!spoken) throw new Error("tts_empty");
  const response = await client.audio.speech.create(
    {
      model: ttsModel(),
      voice: input.voice,
      input: spoken,
      instructions: TUTOR_SPEECH_STYLE,
      response_format: VOICE_TTS_FORMAT,
      speed: input.speed,
    },
    { signal: input.signal, timeout: VOICE_TTS_TIMEOUT_MS, maxRetries: 0 },
  );
  return { audio: Buffer.from(await response.arrayBuffer()), chars: spoken.length };
}

const fillerMemo = new Map<string, Promise<string | null>>();

/** Bekleme cümlesinin sesi (base64), ses + hız başına bir kez üretilir. Üretilemezse null (metin yine görünmez). */
export function fillerAudio(
  client: OpenAI,
  input: { text: string; voice: RealtimeVoiceId; speed: number },
): Promise<string | null> {
  const key = `${ttsModel()}|${input.voice}|${input.speed}|${input.text}`;
  let memo = fillerMemo.get(key);
  if (!memo) {
    memo = synthesizeVoiceSentence(client, { ...input, signal: AbortSignal.timeout(VOICE_TTS_TIMEOUT_MS) })
      .then((result) => result.audio.toString("base64"))
      .catch(() => {
        fillerMemo.delete(key);
        return null;
      });
    fillerMemo.set(key, memo);
  }
  return memo;
}

/** Öğrencinin kendi belgelerinde arama (mevcut RAG; sahiplik `match_document_chunks`'ta öğrenci kimliğiyle). */
export async function searchVoiceDocuments(
  service: SupabaseClient,
  userId: string,
  query: string,
): Promise<DocumentSnippet[]> {
  const matches = await searchDocumentChunks(service, userId, query, 4, { minSimilarity: 0.3 });
  return matches.map((match) => ({ documentName: match.documentName, pageNumber: match.pageNumber, content: match.content }));
}

export const WEB_SEARCH_INSTRUCTION =
  "Türkçe yaz. Aşağıdaki soruyu ya da terimi web'de doğrula. En çok dört kısa cümleyle yalnız güvenilir kaynaklarda " +
  "doğrulanmış bilgiyi yaz ve kaynak sitelerin adlarını parantez içinde ver. Terim gerçekten yoksa ya da " +
  "doğrulanamıyorsa yalnız 'doğrulanamadı' yaz ve en çok iki gerçek yakın terimi öner. Tahmin etme.";

export async function searchVoiceWeb(
  client: OpenAI,
  input: { query: string; signal: AbortSignal; onUsage?: (usage: { model: string; tokensIn: number; tokensOut: number }) => void },
): Promise<WebFinding | null> {
  const response = await client.responses.create(
    {
      model: VOICE_SEARCH_MODEL,
      tools: [{ type: "web_search", search_context_size: "low" }],
      input: `${WEB_SEARCH_INSTRUCTION}\n\nSoru: ${input.query}`,
      max_output_tokens: 400,
    },
    { signal: input.signal, maxRetries: 0 },
  );
  input.onUsage?.({
    model: VOICE_SEARCH_MODEL,
    tokensIn: response.usage?.input_tokens ?? 0,
    tokensOut: response.usage?.output_tokens ?? 0,
  });
  const text = String(response.output_text ?? "").trim();
  return text ? { text } : null;
}
