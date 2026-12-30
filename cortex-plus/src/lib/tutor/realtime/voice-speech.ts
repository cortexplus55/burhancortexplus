import "server-only";
import type OpenAI from "openai";
import type { SupabaseClient } from "@supabase/supabase-js";
import { LIVE_MODELS, liveModel } from "@/lib/ai/model-retirement";
import { speakText, speechModel, type SpeakInput } from "@/lib/ai/speech";
import { teacherCharacterByVoice } from "@/lib/teacher/characters";
import { searchDocumentChunksAcross } from "@/lib/rag/pipeline";
import { verbalizeAcademicTextForTurkishSpeech } from "@/lib/speech/academic-to-turkish-speech";
import { VOICE_TTS_FORMAT, type RealtimeVoiceId } from "@/lib/tutor/realtime/config";
import type { DocumentSnippet, WebFinding } from "@/lib/tutor/realtime/voice-grounding";

/*
  Yazı tabanlı ses motorunun sunucu bağdaştırıcıları (4 Aralık 2026): cümle seslendirme, belge araması, web araması.

  Seslendirme: `speech.ts` (10 Aralık 2026'dan beri Realtime modeli; bütün seslendirme oradan geçer), öğretmen
  karakterinin sesi ve tonu (Aras, Bilge, Duru) ve hız (0.9 / 1 / 1.15) her isteğe birebir gider. Metin önce akademik seslendirme motorundan geçer (formül, simge,
  kısaltma Türkçe okunur). Bekleme cümlesi ("Bir bakayım.") ses + hız başına süreç belleğinde tutulur: her aramada
  yeniden üretilmez.

  Web araması: OpenAI Responses API'nin web arama aracı (depoda başka web/bilgi arama aracı yok). Model kısa, kaynaklı
  bir özet döner; ana öğretmen yalnız bunu görür.
*/

export const VOICE_TTS_TIMEOUT_MS = 15_000;
/** Web aramasını yapan hızlı model (ana öğretmen değil; yalnız kısa, kaynaklı özet yazar). */
export const VOICE_SEARCH_MODEL = liveModel(process.env.OPENAI_VOICE_SEARCH_MODEL?.trim() || LIVE_MODELS.content);
/** [varsayım] Web arama çağrısının birim bedeli (OpenAI fiyat sayfası: bin çağrı 10-25 $); kokpit tahmini için. */
export const WEB_SEARCH_CALL_USD = 0.025;

export function ttsModel(): string {
  return speechModel();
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
  _client: OpenAI,
  input: { text: string; voice: RealtimeVoiceId; speed: number; signal: AbortSignal; onChunk?: (pcm24k: Buffer) => void },
  prepared?: SpeakInput["prepared"],
  onAttempt?: SpeakInput["onAttempt"],
): Promise<{ audio: Buffer; chars: number; mime: string; usage: { model: string; tokensIn: number; tokensOut: number }[] }> {
  const character = teacherCharacterByVoice(input.voice);
  if (character.voice !== input.voice) throw new Error("unknown_tutor_voice");
  const spoken = speakableText(input.text);
  if (!spoken) throw new Error("tts_empty");
  const result = await speakText({
    ...(prepared ? { prepared } : {}),
    text: spoken,
    onAttempt,
    voice: input.voice,
    // Öğretmen karakterinin tonu (10 Aralık 2026); `marin` (Bilge) bugünkü tonla birebir.
    instructions: character.speechInstructions,
    speed: input.speed,
    timeoutMs: VOICE_TTS_TIMEOUT_MS,
    signal: input.signal,
    ...(input.onChunk ? { onAudioChunk: input.onChunk } : {}),
  });
  return { audio: result.audio, chars: spoken.length, mime: result.format.mime ?? `audio/${VOICE_TTS_FORMAT}`, usage: result.usage };
}

const fillerMemo = new Map<string, Promise<string | null>>();

/** Bekleme cümlesinin sesi (base64), ses + hız başına bir kez üretilir. Üretilemezse null (metin yine görünmez). */
export function fillerAudio(
  client: OpenAI,
  input: { text: string; voice: RealtimeVoiceId; speed: number },
  onAttempt?: SpeakInput["onAttempt"],
): Promise<string | null> {
  const key = `${ttsModel()}|${input.voice}|${input.speed}|${input.text}`;
  let memo = fillerMemo.get(key);
  if (!memo) {
    memo = synthesizeVoiceSentence(client, { ...input, signal: AbortSignal.timeout(VOICE_TTS_TIMEOUT_MS) }, undefined, onAttempt)
      .then((result) => result.audio.toString("base64"))
      .catch(() => {
        fillerMemo.delete(key);
        return null;
      });
    fillerMemo.set(key, memo);
  }
  return memo;
}

/** Yalnız oturumdaki dosyalar. RPC her dosyanın sahipliğini ve silinme durumunu yeniden denetler. */
export async function searchVoiceDocuments(
  service: SupabaseClient,
  userId: string,
  query: string,
  documentIds: string[] = [],
  voice?: import("@/lib/rag/pipeline").EmbeddingUsage["context"],
): Promise<DocumentSnippet[]> {
  if (!documentIds.length) return [];
  const matches = await searchDocumentChunksAcross(service, userId, query, documentIds, {
    limit: 4, perDocument: 4, minSimilarity: 0.3, ...(voice ? { voice } : {}),
  });
  return matches.filter(match => documentIds.includes(match.documentId)).map(match => ({
    documentId: match.documentId,
    documentName: match.documentName.split(/[\\/]/).pop() || "Belge",
    pageNumber: match.pageNumber,
    content: match.content,
  }));
}

/*
  Canlı ölçüm (4 Aralık 2026): bir ders terimi ses tanımada iki sıradan kelimeye bozulunca arama, o kelimelerle eşleşen
  gerçek bir kişinin adını ve çalıştığı yeri buldu, öğretmen de bunu öğrenciye söyledi. Arama bu yüzden ders bağlamıyla
  sınırlı ve yaşayan kişilerin kişisel bilgisini yazmaz; bozuk duyulmuş kelime için benzer sesli ders terimi önerir.
*/
export const WEB_SEARCH_INSTRUCTION =
  "Türkçe yaz. Bir öğrencinin ders, sınav ya da genel kültür sorusunu doğruluyorsun: aşağıdaki soruyu ya da terimi " +
  "ders bağlamında web'de doğrula. En çok dört kısa cümleyle yalnız güvenilir kaynaklarda doğrulanmış bilgiyi yaz ve " +
  "kaynak sitelerin adlarını parantez içinde ver. Sorudaki kelimeler ses tanımada bozulmuş olabilir: benzer sesli bir " +
  "ders terimi varsa onu öner. Terim gerçekten yoksa ya da doğrulanamıyorsa yalnız 'doğrulanamadı' yaz ve en çok iki " +
  "gerçek yakın terimi öner. Tahmin etme. Kişi kaydı, rehber, firma, meslek odası ve sosyal medya sayfalarını kaynak " +
  "alma. Yaşayan bir kişinin adını, iletişim, adres, iş ya da kişisel bilgisini hiç yazma, adını anma bile " +
  "(tarihî ve bilimsel kişiler ders konusudur); soru böyle bir kişiyle eşleşiyorsa yalnız 'kişisel bilgi verilmez' yaz.";

export async function searchVoiceWeb(
  client: OpenAI,
  input: { query: string; signal: AbortSignal; onUsage?: (usage: { response?: string; request?: string; model: string; tokensIn: number; tokensOut: number;
    calls: number | null; outcome: "completed" | "cancelled" | "failed" | "unknown" }) => void },
): Promise<WebFinding | null> {
  const response = await client.responses.create(
    {
      model: VOICE_SEARCH_MODEL,
      // 10 Aralık 2026: gpt-4.1-mini kapanıyor; luna akıl yürüten model, arama süresi (4 sn) için düşük düzey.
      reasoning: { effort: "low" },
      tools: [{ type: "web_search", search_context_size: "low" }],
      input: `${WEB_SEARCH_INSTRUCTION}\n\nSoru: ${input.query}`,
      max_output_tokens: 400,
    },
    { signal: input.signal, maxRetries: 0 },
  );
  // Yanıt metni, ücretli arama aracı kullanıldığını göstermez.
  const tools = response.output?.filter(item => item.type === "web_search_call");
  const complete = response.status === "completed";
  const calls = tools?.every(item => item.id && item.status === "completed") && (complete || tools.length)
    ? new Set(tools.map(item => item.id)).size : null;
  input.onUsage?.({
    response: response.id, request: response._request_id ?? undefined, calls,
    outcome: complete ? "completed" : response.status === "failed" || response.status === "cancelled" ? response.status : "unknown",
    model: response.model || VOICE_SEARCH_MODEL,
    tokensIn: response.usage?.input_tokens ?? 0,
    tokensOut: response.usage?.output_tokens ?? 0,
  });
  const text = String(response.output_text ?? "").trim();
  return text ? { text } : null;
}
