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
export const VAD_MIN_RMS = 0.0012;
export const VAD_NOISE_FACTOR = 2.1;
/** Sessiz bir odada kısık ses için de ortamın en az üç katı sinyal iste. */
const QUIET_NOISE_FACTOR = 3;
const ROOM_FLOOR = 0.0032;
/** Öğretmenin sesinin sızdığı hoparlörlerde sessiz oda eşiğine kadar inmeyiz. */
const ECHO_FLOOR = 0.006;
const MAX_GAP_MS = 65;
const INTERRUPT_GAP_MS = 100;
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

/** Tepe genliği ve yaklaşık 1/16000 sn aralıklı örneklerin fark enerjisi. */
function frameShape(samples: Float32Array, durationMs: number) {
  const lag = Math.max(1, Math.round((samples.length * 1000) / (durationMs * WAV_SAMPLE_RATE)));
  let peak = 0;
  let changes = 0;
  for (let i = 0; i < samples.length; i++) {
    const value = samples[i]!;
    peak = Math.max(peak, Math.abs(value));
    if (i >= lag) changes += (value - samples[i - lag]!) ** 2;
  }
  return { peak, changes };
}

/** Yalnızca doğrulanmış sözün kenarında, düşük sesli heceyi korumak için. */
export function hasSpeechEdge(samples: Float32Array, rms: number, durationMs: number): boolean {
  if (rms < VAD_MIN_RMS / 2) return false;
  const { peak, changes } = frameShape(samples, durationMs);
  return peak > rms * 2.2 && peak < rms * 7 && changes < samples.length * (rms * 0.6) ** 2;
}

export class EnergyVad {
  private noise = ECHO_FLOOR / VAD_NOISE_FACTOR;
  private level = 0;
  private steadyMs = 0;
  private gapMs = 0;
  private onset = 0;
  private varied = false;
  private speaking = false;
  private voicedMs = 0;
  private loudCandidateMs = 0;
  private wasEcho = false;
  private previousPeak = 0;
  private calibrated = false;
  private silenceMs = 0;
  private lastVoiceAt = 0;
  private lastClearVoiceAt = 0;
  private strongMs = 0;
  private quietMs = 0;
  private quietFloor = 0;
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
    const room = this.noise * VAD_NOISE_FACTOR;
    if (echo) return Math.max(ECHO_FLOOR, room) * ECHO_FACTOR * this.echoGuard;
    // Yalnız taban gürültüsü yeterince düşükken eşiği indir.
    return Math.max(VAD_MIN_RMS, Math.min(ROOM_FLOOR, this.noise * QUIET_NOISE_FACTOR), room);
  }

  /** Öğretmen boşuna bekletildi: yankı eşiği bir basamak yükselir. */
  raiseEchoGuard(): number {
    this.echoGuard = Math.min(ECHO_GUARD_MAX, this.echoGuard * ECHO_GUARD_STEP);
    return this.echoGuard;
  }

  private clearCandidate(): void {
    this.voicedMs = 0;
    this.loudCandidateMs = 0;
    this.previousPeak = 0;
    this.gapMs = 0;
    this.varied = false;
  }

  reset(): void {
    this.speaking = false;
    this.clearCandidate();
    this.silenceMs = 0;
    this.steadyMs = 0;
    this.level = 0;
    this.calibrated = false;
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

  /**
   * Açılışta otomatik kazanç fan sesini kısarken enerji değişebilir. Bir
   * hece yükseliyorsa veya belirgin bir tepesi varsa beklemeden kabul et.
   * Hışırtı ve kısa tıklamalarda komşu örnekler konuşmaya göre daha
   * hızlı değişir. Aygıt hızından bağımsız olarak yaklaşık 1/16000 sn'lik
   * farkın enerjisini ölç. Ses örneği saklanmaz, ilk hece atlanmaz.
   */
  private measureOnset(samples: Float32Array, rms: number, durationMs: number, threshold: number): boolean {
    const { peak, changes } = frameShape(samples, durationMs);
    const smooth = changes < samples.length * (0.6 * rms) ** 2;
    // Sözün ilk karesinde güçlü tepe iste. Aday başladıktan sonra
    // hecenin zayıf devamında da aynı eşiği aramak ilk sözü silebilir.
    const tonal = changes < samples.length * (0.25 * rms) ** 2;
    const quiet = rms < threshold;
    const strongPeak = 2.5 * rms;
    const holdRatio = 0.9;
    if (quiet) {
      const tonalPeak = this.previousPeak ? strongPeak * holdRatio : strongPeak;
      if (changes > samples.length * (0.45 * rms) ** 2 || peak <= (tonal ? tonalPeak : 3 * rms)) return false;
      if (rmsOf(samples.subarray(0, samples.length / 8)) < 0.1 * rms) return false;
    }
    const distinctPeak = peak >= ECHO_FLOOR && peak > 2.75 * rms;
    // Tek tık ya da sönmekte olan dip sesi yetmez. Kısık hecenin
    // belirgin tepesi bir önceki değerin en az %90'ını korumalı.
    const changed = this.steadyMs <= durationMs || Math.abs(peak - this.previousPeak) > 0.05 * this.previousPeak;
    const sustained = quiet && tonal && changed && peak > strongPeak && peak >= this.previousPeak * holdRatio;
    if (smooth && this.previousPeak && (peak > this.previousPeak * 1.15 || distinctPeak || sustained)) this.varied = true;
    this.previousPeak = peak;
    return true;
  }

  /** Bir ses karesi: `rms` 0-1, `durationMs` karenin süresi, `now` karenin bittiği an. */
  frame(rms: number, durationMs: number, now: number, options: { echo?: boolean; samples?: Float32Array } = {}): VadEvent | null {
    const echo = Boolean(options.echo);
    // Hoparlörden kalan bir aday, öğretmen susunca düşük eşiği kullanamasın.
    if (!this.speaking && this.wasEcho !== echo) this.clearCandidate();
    this.wasEcho = echo;
    if (!this.steadyMs && !echo) this.noise = Math.min(this.noise, rms);
    const steady = this.measure(rms, durationMs);
    const threshold = this.threshold(echo);
    if (!this.speaking) {
      const opening = !this.calibrated && !echo && options.samples;
      const voiced = !steady && rms >= VAD_MIN_RMS && (opening
        ? this.measureOnset(opening, rms, durationMs, threshold)
        : rms >= threshold);
      if (voiced) {
        if (!this.voicedMs) this.onset = now - durationMs;
        if (!opening && this.voicedMs && this.steadyMs <= durationMs) this.varied = true;
        this.voicedMs += durationMs;
        if (echo && rms >= threshold * 2) this.loudCandidateMs += durationMs;
        this.gapMs = 0;
        const needed = echo ? ECHO_MIN_SPEECH_MS : (this.config.minSpeechMs ?? VAD_MIN_SPEECH_MS);
        if (this.voicedMs >= needed && (this.varied || rms >= 0.075)) {
          this.speaking = true;
          this.calibrated = true;
          this.strongMs = 0;
          this.quietMs = 0;
          this.quietFloor = 0;
          this.silenceMs = 0;
          this.lastClearVoiceAt = now;
          this.lastVoiceAt = now;
          this.clearCandidate();
          return { type: "start", at: this.onset };
        }
        return null;
      }
      this.gapMs += durationMs;
      // 48 kHz'de iki karelik (85 ms) hece arası, belirgin bir araya girişi
      // sıfırlamasın. Aranın kendisi gereken 220 ms sese dahil değildir.
      const strongInterruption = echo && this.varied && this.loudCandidateMs >= VAD_MIN_SPEECH_MS;
      if (steady || this.gapMs > (strongInterruption ? INTERRUPT_GAP_MS : MAX_GAP_MS)) this.clearCandidate();
      // Ani yükseliş yerine sessiz aralıklardan öğren. Gürültü azaldığında hızlıca yeniden duyarlı ol.
      if (!echo && !this.voicedMs) {
        // Yüksek başlayıp sönen fanın ilk sabit kısmı sessizlik değildir.
        if (!this.calibrated && steady && rms < threshold) {
          this.noise = Math.max(this.noise, rms);
          this.calibrated = true;
        }
        const weight = rms < this.noise ? 0.3 : steady ? 0.2 : 0.035;
        this.noise += (Math.min(rms, 0.03) - this.noise) * weight;
      }
      return null;
    }
    // Konuşma sırasında klima açılırsa hafif dalgalanan dip sesi kaydı
    // açık tutmasın. Dip tahmini yavaş yükselir, aralarda hemen düşer.
    this.quietFloor = Math.min(rms, this.quietFloor + (durationMs * ROOM_FLOOR) / VAD_SILENCE_MS);
    const floor = this.strongMs >= 400 ? ROOM_FLOOR : Math.min(ROOM_FLOOR, this.quietFloor * QUIET_NOISE_FACTOR);
    const hold = Math.max(floor, threshold);
    if (!steady && rms >= hold * VAD_HOLD_RATIO) {
      if (rms >= Math.max(0.012, threshold * 2)) this.strongMs += durationMs;
      this.quietMs = 0;
      this.silenceMs = 0;
      this.lastClearVoiceAt = now;
      this.lastVoiceAt = now;
      return null;
    }
    // Tam sessizlik beklenirken duyulan son zayıf heceyi kayda al.
    // Tek başına bu hece, normal sessizlik sınırını en fazla 300 ms uzatabilir.
    const softLimit = (this.config.silenceMs ?? VAD_SILENCE_MS) + 300;
    if (!steady && !echo && this.strongMs < 400 && rms >= VAD_MIN_RMS * VAD_HOLD_RATIO &&
        options.samples && now - this.lastClearVoiceAt < softLimit &&
        hasSpeechEdge(options.samples, rms, durationMs)) {
      this.silenceMs = 0;
      this.lastVoiceAt = now;
      return null;
    }
    this.silenceMs += durationMs;
    // Uzun cümle açıkça sessizlikle bittiyse daha erken teslim et. Kısa yanıtta ve gürültüde düşünme payını koru.
    const clearEnd = this.lastVoiceAt - this.onset > 1500 && this.level < ROOM_FLOOR && this.steadyMs >= STEADY_MS;
    // Net bir sözün ardından düşük oda sesi dalgalansa da bekleme. Kısık
    // heceler ve kısa yanıtlar için eski düşünme payı, yankıda eski eşik kalır.
    this.quietMs = rms < ROOM_FLOOR ? this.quietMs + durationMs : 0;
    const strongEnd = !echo && this.strongMs >= 400 && this.quietMs >= STEADY_MS;
    const endMs = strongEnd ? STRONG_END_MS : clearEnd ? CLEAR_END_MS : VAD_SILENCE_MS;
    if (this.silenceMs >= (this.config.silenceMs ?? endMs) ||
        (this.lastVoiceAt > this.lastClearVoiceAt && now - this.lastClearVoiceAt >= softLimit)) {
      this.speaking = false;
      if (!echo) this.noise = Math.max(this.noise, Math.min(ROOM_FLOOR, this.quietFloor));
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
