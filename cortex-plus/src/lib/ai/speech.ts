import "server-only";
import { createHash } from "node:crypto";
import { openaiClient } from "@/lib/ai/openai-client";
import { env } from "@/lib/env";
import { mp3DurationMs } from "@/lib/audio/mp3-duration";
import type { SpeakerId } from "@/lib/learning/podcast-script";
import { MAX_SPEECH_LINE_CHARS } from "@/lib/learning/podcast-audio-contract";
import { teacherCharacter, TUTOR_SPEECH_STYLE, type TeacherCharacterId } from "@/lib/teacher/characters";

export { TUTOR_SPEECH_STYLE };

/**
 * Sunucu tarafı ses: podcast için seslendirme, sözlü sınav için çözümleme.
 *
 * Seslendirme cümle başına yapılıyor. Sebebi senkron: her cümlenin süresi
 * kendi dosyasından ölçülüyor, böylece transkript vurgusu tahmine değil
 * gerçek süreye dayanıyor.
 */

const VOICE: Record<SpeakerId, string> = {
  ada: "nova",
  kerem: "onyx",
};

const SPEAKER_STYLE: Record<SpeakerId, string> = {
  ada: "Sıcak, meraklı ve anlaşılır bir öğretmen tonu. Doğal hızda konuş. Ses yüksekliğini sabit tut.",
  kerem: "Sakin, açıklayıcı ve arkadaşça bir ton. Doğal hızda konuş. Ses yüksekliğini sabit tut.",
};

/**
 * Seslendirme üslubu. Varsayılan (yok) podcast ve sözlü sınavın sesidir; "tutor" öğretmen sohbetinin sesidir (öğretmen
 * v3, 21 Kasım 2026): canlı sesli öğretmenle aynı ses ("marin"), sıcak bir özel ders hocası tonu ve tıbbi, bilimsel,
 * yabancı terimlerin doğal okunuşu. Metin buraya gelmeden akademik seslendirme motorundan geçmiştir.
 */
/**
 * Öğretmen karakterleri (10 Aralık 2026, PR-3): "tutor" varsayılan karakterdir (Bilge: `marin`, `TUTOR_SPEECH_STYLE`;
 * önbellek anahtarı eskisiyle birebir). Öbür karakterler kendi üslubunu taşır ("tutor:aras", "tutor:duru"): sesleri ve
 * tonları `characters.ts`'ten; anahtar üslubu içerdiği için önbellek karışmaz.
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

/**
 * Önbellek anahtarı. Modeli ve sesi de içeriyor: model değişirse eski ses
 * sessizce servis edilmesin, yeniden üretilsin.
 */
export function audioHash(text: string, speaker: SpeakerId, style?: SpeechStyle): string {
  // Üslupsuz anahtar eskisiyle birebir aynı (önbellekteki podcast sesleri geçerli kalır); üslup anahtara girer.
  const head = style ? `${env.OPENAI_TTS_MODEL}|${voiceFor(speaker, style)}|${style}` : `${env.OPENAI_TTS_MODEL}|${voiceFor(speaker)}`;
  return createHash("sha256")
    .update(`${head}|${text.trim()}`)
    .digest("hex");
}

/** `chars` = API'ye gonderilen karakter sayisi; TTS faturasi bununla olculuyor. */
export type SynthResult = { audio: Buffer; durationMs: number; chars: number };

/**
 * Satır başına üst sınır (28 Ekim 2026, Paket A). SDK varsayılanı 10 dakika ve 2 yeniden deneme: takılan tek satır
 * bütün podcast'in sesini 7 dakikada zaman aşımına düşürdü. Yeniden denemeyi biz yapıyoruz (`audio-cache.ts`, 3 deneme).
 */
export const TTS_LINE_TIMEOUT_MS = 30_000;

export async function synthesizeLine(
  text: string,
  speaker: SpeakerId,
  style?: SpeechStyle,
): Promise<SynthResult | null> {
  if (!env.OPENAI_API_KEY) return null;
  const clean = text.trim();
  if (!clean || clean.length > MAX_SPEECH_LINE_CHARS) return null;

  const input = clean;

  try {
    const openai = openaiClient({ apiKey: env.OPENAI_API_KEY, timeout: TTS_LINE_TIMEOUT_MS, maxRetries: 0 });
    const response = await openai.audio.speech.create({
      model: env.OPENAI_TTS_MODEL,
      voice: voiceFor(speaker, style),
      input,
      instructions: style ? styleCharacter(style).speechInstructions : SPEAKER_STYLE[speaker],
      response_format: "mp3",
    }, { signal: AbortSignal.timeout(TTS_LINE_TIMEOUT_MS) });

    const audio = Buffer.from(await response.arrayBuffer());
    const durationMs = mp3DurationMs(audio);
    // Süre ölçülemediyse bu parçayı önbelleğe almıyoruz: sıfır süreli bir
    // satır zaman çizelgesini kaydırır ve vurgu sesin gerisinde kalır.
    if (!durationMs) return null;
    return { audio, durationMs, chars: input.length };
  } catch {
    return null;
  }
}

/** Çözümleme süre sınırı: rota 60 sn yaşıyor; SDK varsayılanı (10 dk, 2 yeniden deneme) isteği askıda bırakıyordu. */
export const TRANSCRIBE_TIMEOUT_MS = 45_000;

export async function transcribeAudio(file: File): Promise<string | null> {
  if (!env.OPENAI_API_KEY) return null;
  try {
    const openai = openaiClient({ apiKey: env.OPENAI_API_KEY, timeout: TRANSCRIBE_TIMEOUT_MS, maxRetries: 1 });
    const result = await openai.audio.transcriptions.create({
      model: env.OPENAI_STT_MODEL,
      file,
      language: "tr",
    });
    const text = (result as { text?: string }).text?.trim() ?? "";
    return text || null;
  } catch {
    return null;
  }
}
