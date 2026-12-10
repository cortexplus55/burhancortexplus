import { REALTIME_VAD_PREFIX_MS, REALTIME_VAD_SILENCE_MS } from "@/lib/tutor/realtime/config";

/*
  İstemcinin ses etkinliği algılayıcısı (4 Aralık 2026, yazı tabanlı ses motoru). Sunucu VAD'ı yok: OpenAI'nin
  `prefix_padding_ms` (450) ve `silence_duration_ms` (1100) ayarları burada uygulanır. Depoda VAD bağımlılığı olmadığı
  için ağır bir paket eklenmedi: kare başına enerji (RMS), uyarlanan gürültü tabanı ve gecikme payı.

    - Eşik = max(en düşük eşik, gürültü tabanı × çarpan). Öğretmen konuşurken (hoparlör sesi mikrofona sızabilir) eşik
      ECHO_FACTOR kat yükselir ve söz ECHO_MIN_SPEECH_MS sürmeden başlamış sayılmaz: öğretmenin kendi sesi "öğrenci
      konuştu" sanılmaz, gerçek söz yine yakalanır (yankı giderme açık mikrofonla birlikte).
    - Söz başlayınca öncesindeki 450 ms de kayda girer (ilk hece yutulmaz; `voice-capture.ts`).
    - Eşiğin altında 1100 ms kalınca söz biter; arada eşik %70'e iner (kelime aralarında söz kesilmesin).
  Saf: kare ve saat dışarıdan gelir.
*/

export const VAD_PREFIX_MS = REALTIME_VAD_PREFIX_MS;
export const VAD_SILENCE_MS = REALTIME_VAD_SILENCE_MS;
/** Söz başlamış sayılması için en kısa süre (tık ve kısa gürültü sayılmaz). */
export const VAD_MIN_SPEECH_MS = 120;
/** Öğretmen konuşurken söz ancak bu kadar sürerse başlar. */
export const ECHO_MIN_SPEECH_MS = 300;
export const ECHO_FACTOR = 2.5;
export const VAD_MIN_RMS = 0.015;
export const VAD_NOISE_FACTOR = 2.5;
/** Söz sürerken eşik bu orana iner (histerezis). */
export const VAD_HOLD_RATIO = 0.7;
/**
 * Yankı koruması (10 Aralık 2026): öğretmen boşuna bekletildiyse (dinleme bekçisi "yankı" ya da "gürültü" dedi) öğretmen
 * konuşurkenki eşik her seferinde ECHO_GUARD_STEP kat yükselir, en çok ECHO_GUARD_MAX kat. Cihazın hoparlörü mikrofona
 * ne kadar sızıyorsa eşik o kadar yükselir; görüşme boyunca kalır.
 */
export const ECHO_GUARD_STEP = 1.5;
export const ECHO_GUARD_MAX = 2.25;

export type VadEvent = { type: "start"; at: number } | { type: "end"; at: number; lastVoiceAt: number };

export class EnergyVad {
  private noise = VAD_MIN_RMS / VAD_NOISE_FACTOR;
  private speaking = false;
  private voicedMs = 0;
  private silenceMs = 0;
  private lastVoiceAt = 0;
  private echoGuard = 1;

  constructor(private readonly config: { silenceMs?: number; minSpeechMs?: number } = {}) {}

  get active(): boolean {
    return this.speaking;
  }

  /** Eşik (öğretmen konuşurken yükselir). */
  threshold(echo: boolean): number {
    return Math.max(VAD_MIN_RMS, this.noise * VAD_NOISE_FACTOR) * (echo ? ECHO_FACTOR * this.echoGuard : 1);
  }

  /** Öğretmen boşuna bekletildi: yankı eşiği bir basamak yükselir. */
  raiseEchoGuard(): number {
    this.echoGuard = Math.min(ECHO_GUARD_MAX, this.echoGuard * ECHO_GUARD_STEP);
    return this.echoGuard;
  }

  reset(): void {
    this.speaking = false;
    this.voicedMs = 0;
    this.silenceMs = 0;
  }

  /** Bir ses karesi: `rms` 0-1, `durationMs` karenin süresi, `now` karenin bittiği an. */
  frame(rms: number, durationMs: number, now: number, options: { echo?: boolean } = {}): VadEvent | null {
    const echo = Boolean(options.echo);
    const threshold = this.threshold(echo);
    if (!this.speaking) {
      if (rms >= threshold) {
        this.voicedMs += durationMs;
        const needed = echo ? ECHO_MIN_SPEECH_MS : (this.config.minSpeechMs ?? VAD_MIN_SPEECH_MS);
        if (this.voicedMs >= needed) {
          this.speaking = true;
          this.silenceMs = 0;
          this.lastVoiceAt = now;
          const at = now - this.voicedMs;
          this.voicedMs = 0;
          return { type: "start", at };
        }
        return null;
      }
      this.voicedMs = 0;
      // Gürültü tabanı yalnız sessizken ve yavaşça uyarlanır (konuşma tabanı yükseltmesin).
      if (!echo) this.noise = this.noise * 0.95 + Math.min(rms, VAD_MIN_RMS * 2) * 0.05;
      return null;
    }
    if (rms >= threshold * VAD_HOLD_RATIO) {
      this.silenceMs = 0;
      this.lastVoiceAt = now;
      return null;
    }
    this.silenceMs += durationMs;
    if (this.silenceMs >= (this.config.silenceMs ?? VAD_SILENCE_MS)) {
      this.speaking = false;
      this.silenceMs = 0;
      return { type: "end", at: now, lastVoiceAt: this.lastVoiceAt };
    }
    return null;
  }
}

/** Karenin enerjisi (RMS, 0-1). */
export function rmsOf(samples: Float32Array): number {
  if (!samples.length) return 0;
  let sum = 0;
  for (let index = 0; index < samples.length; index += 1) sum += samples[index]! * samples[index]!;
  return Math.sqrt(sum / samples.length);
}

export const WAV_SAMPLE_RATE = 16_000;

/** Kareleri 16 kHz, 16 bit, tek kanal WAV'a çevirir (doğrusal yeniden örnekleme). */
export function encodeWav(chunks: readonly Float32Array[], sampleRate: number, targetRate = WAV_SAMPLE_RATE): Uint8Array {
  let total = 0;
  for (const chunk of chunks) total += chunk.length;
  const ratio = sampleRate / targetRate;
  const length = Math.max(0, Math.floor(total / ratio));
  const out = new Uint8Array(44 + length * 2);
  const view = new DataView(out.buffer);
  const writeText = (offset: number, text: string) => {
    for (let index = 0; index < text.length; index += 1) view.setUint8(offset + index, text.charCodeAt(index));
  };
  writeText(0, "RIFF");
  view.setUint32(4, 36 + length * 2, true);
  writeText(8, "WAVE");
  writeText(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, targetRate, true);
  view.setUint32(28, targetRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeText(36, "data");
  view.setUint32(40, length * 2, true);
  // Kareler tek diziye düzleşir (doğrusal ara değer komşu örneği okur).
  const flat = new Float32Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    flat.set(chunk, offset);
    offset += chunk.length;
  }
  for (let index = 0; index < length; index += 1) {
    const position = index * ratio;
    const base = Math.floor(position);
    const frac = position - base;
    const value = (flat[base] ?? 0) * (1 - frac) + (flat[base + 1] ?? 0) * frac;
    const clamped = Math.max(-1, Math.min(1, value));
    view.setInt16(44 + index * 2, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true);
  }
  return out;
}
