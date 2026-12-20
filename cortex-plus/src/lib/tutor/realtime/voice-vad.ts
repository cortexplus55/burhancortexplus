import { REALTIME_VAD_PREFIX_MS, REALTIME_VAD_SILENCE_MS } from "@/lib/tutor/realtime/config";

/*
  Kareler arası değişimle desteklenen enerji algılayıcısı. Kısık bir hecenin kısa düşüşleri başlangıç
  sayacını sıfırlamaz. Aynı düzeyde kalan fan uğultusu ise konuşmanın başlamasına veya açık kalmasına
  yol açmamalı. Öğretmen konuşurken daha uzun ve güçlü bir sinyal gerekir. Ses örneği saklanmaz.
*/

export const VAD_PREFIX_MS = REALTIME_VAD_PREFIX_MS;
export const VAD_SILENCE_MS = REALTIME_VAD_SILENCE_MS;
/** Söz başlamış sayılması için en kısa süre (tık ve kısa gürültü sayılmaz). */
export const VAD_MIN_SPEECH_MS = 100;
/** Öğretmen konuşurken söz ancak bu kadar sürerse başlar. */
export const ECHO_MIN_SPEECH_MS = 220;
export const ECHO_FACTOR = 2.5;
export const VAD_MIN_RMS = 0.0032;
export const VAD_NOISE_FACTOR = 2.1;
/** Öğretmenin sesinin sızdığı hoparlörlerde sessiz oda eşiğine kadar inmeyiz. */
const ECHO_FLOOR = 0.006;
const MAX_GAP_MS = 65;
const STEADY_MS = 180;
const CLEAR_END_MS = 880;
const STRONG_END_MS = 600;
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
  private noise = ECHO_FLOOR / VAD_NOISE_FACTOR;
  private level = 0;
  private steadyMs = 0;
  private gapMs = 0;
  private onset = 0;
  private varied = false;
  private speaking = false;
  private voicedMs = 0;
  private silenceMs = 0;
  private lastVoiceAt = 0;
  private strongMs = 0;
  private quietMs = 0;
  private echoGuard = 1;

  constructor(private readonly config: { silenceMs?: number; minSpeechMs?: number } = {}) {}

  get active(): boolean {
    return this.speaking;
  }

  /** A pause can finish a transcription, never the student's turn. */
  get pauseMs(): number {
    return this.silenceMs;
  }

  /** Eşik (öğretmen konuşurken yükselir). */
  threshold(echo: boolean): number {
    return Math.max(echo ? ECHO_FLOOR : VAD_MIN_RMS, this.noise * VAD_NOISE_FACTOR) * (echo ? ECHO_FACTOR * this.echoGuard : 1);
  }

  /** Öğretmen boşuna bekletildi: yankı eşiği bir basamak yükselir. */
  raiseEchoGuard(): number {
    this.echoGuard = Math.min(ECHO_GUARD_MAX, this.echoGuard * ECHO_GUARD_STEP);
    return this.echoGuard;
  }

  private clearCandidate(): void {
    this.voicedMs = 0;
    this.gapMs = 0;
    this.varied = false;
  }

  reset(): void {
    this.speaking = false;
    this.clearCandidate();
    this.silenceMs = 0;
    this.steadyMs = 0;
    this.level = 0;
    this.noise = ECHO_FLOOR / VAD_NOISE_FACTOR;
  }

  /** Kesintisiz, sabit düzeyli sinyali ortam gürültüsü say. İlk hece için kalibrasyon bekleme. */
  private measure(rms: number, durationMs: number): boolean {
    if (!this.steadyMs || Math.abs(rms - this.level) > this.level * 0.12) {
      this.level = rms;
      this.steadyMs = durationMs;
    } else {
      this.level = this.level * 0.8 + rms * 0.2;
      this.steadyMs += durationMs;
    }
    return this.steadyMs >= STEADY_MS && this.level < 0.075;
  }

  /** Bir ses karesi: `rms` 0-1, `durationMs` karenin süresi, `now` karenin bittiği an. */
  frame(rms: number, durationMs: number, now: number, options: { echo?: boolean } = {}): VadEvent | null {
    const echo = Boolean(options.echo);
    const steady = this.measure(rms, durationMs);
    const threshold = this.threshold(echo);
    if (!this.speaking) {
      if (!steady && rms >= threshold) {
        if (!this.voicedMs) this.onset = now - durationMs;
        else if (this.steadyMs <= durationMs) this.varied = true;
        this.voicedMs += durationMs;
        this.gapMs = 0;
        const needed = echo ? ECHO_MIN_SPEECH_MS : (this.config.minSpeechMs ?? VAD_MIN_SPEECH_MS);
        if (this.voicedMs >= needed && (this.varied || rms >= 0.075)) {
          this.speaking = true;
          this.strongMs = 0;
          this.quietMs = 0;
          this.silenceMs = 0;
          this.lastVoiceAt = now;
          this.clearCandidate();
          return { type: "start", at: this.onset };
        }
        return null;
      }
      this.gapMs += durationMs;
      if (steady || this.gapMs > MAX_GAP_MS) this.clearCandidate();
      // Ani yükseliş yerine sessiz aralıklardan öğren. Gürültü azaldığında hızlıca yeniden duyarlı ol.
      if (!echo && !this.voicedMs) {
        const weight = rms < this.noise ? 0.3 : steady ? 0.2 : 0.035;
        this.noise += (Math.min(rms, 0.03) - this.noise) * weight;
      }
      return null;
    }
    if (!steady && rms >= threshold * VAD_HOLD_RATIO) {
      if (rms >= Math.max(0.012, threshold * 2)) this.strongMs += durationMs;
      this.quietMs = 0;
      this.silenceMs = 0;
      this.lastVoiceAt = now;
      return null;
    }
    this.silenceMs += durationMs;
    // Uzun cümle açıkça sessizlikle bittiyse daha erken teslim et. Kısa yanıtta ve gürültüde düşünme payını koru.
    const clearEnd = this.lastVoiceAt - this.onset > 1500 && this.level < VAD_MIN_RMS && this.steadyMs >= STEADY_MS;
    // Net bir sözün ardından düşük oda sesi dalgalansa da bekleme. Kısık
    // heceler ve kısa yanıtlar için eski düşünme payı, yankıda eski eşik kalır.
    this.quietMs = rms < VAD_MIN_RMS ? this.quietMs + durationMs : 0;
    const strongEnd = !echo && this.strongMs >= 400 && this.quietMs >= STEADY_MS;
    const endMs = strongEnd ? STRONG_END_MS : clearEnd ? CLEAR_END_MS : VAD_SILENCE_MS;
    if (this.silenceMs >= (this.config.silenceMs ?? endMs)) {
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
