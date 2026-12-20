// Aynı cümle 16 kHz WAV, 24 kHz PCM veya çözülmüş 48 kHz Opus olarak gelebilir.
// 20 ms ölçüm penceresi ağ paketlerinden bağımsızdır. Bir sonraki paketi bekletmez.
const FRAME_SECONDS = 0.020;
const MIN_SPEECH_RMS = 0.005;
const QUIET_RMS = 0.105; // En güçlü 20 ms bile yaklaşık −20 dBFS altındaysa.
const MAX_GAIN = 10 ** (10 / 20); // +10 dB
const HEADROOM = 0.8;

/** Her cümle kendi seviyesini ölçer. Ham örnekler ve mikrofon verisi değişmez. */
export class VoiceOutputLevel {
  private readonly frame: number;
  private readonly rise: number;
  private readonly fall: number;
  private energy = 0;
  private count = 0;
  private speechFrames = 0;
  private strongest = 0;
  private peak = 0;
  private target = 1;
  private gain = 1;

  constructor(sampleRate: number) {
    this.frame = Math.round(sampleRate * FRAME_SECONDS);
    this.rise = 1 - Math.exp(-1 / (sampleRate * 0.06));
    this.fall = 1 - Math.exp(-1 / (sampleRate * 0.01));
  }

  write(pcm: Int16Array, output: Float32Array): void {
    for (let i = 0; i < pcm.length; i++) {
      const sample = pcm[i]! / 32768;
      this.peak = Math.max(this.peak, Math.abs(sample));
      this.energy += sample * sample;
      if (++this.count === this.frame) {
        const rms = Math.sqrt(this.energy / this.frame);
        this.count = 0;
        this.energy = 0;
        // Bir ünsüz ya da duraklama tek başına yükseltmeyi tetiklemesin.
        // Cümle içindeki en güçlü heceyi unutma, sessiz aralarda ses şişmesin.
        this.strongest = Math.max(this.strongest, rms);
        if (rms >= MIN_SPEECH_RMS) this.speechFrames++;
        if (this.speechFrames >= 4) {
          // Her 1 dB eksiğe 1,5 dB destek. Yalnızca belirgin kısık seste tavana ulaşır.
          this.target = Math.max(1, Math.min(MAX_GAIN, (QUIET_RMS / this.strongest) ** 1.5));
        }
      }
      this.gain += (this.target - this.gain) * (this.target > this.gain ? this.rise : this.fall);
      // Birden yükselen sesi ilk örnekte koru. Zaten yüksek gelen sese dokunma.
      if (this.gain > 1 && this.gain * this.peak > HEADROOM) {
        this.gain = Math.max(1, HEADROOM / this.peak);
      }
      output[i] = sample * this.gain;
    }
  }
}
