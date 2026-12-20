import { describe, expect, it } from "vitest";
import { CaptureCore, type CapturedSegment } from "@/lib/tutor/realtime/voice-capture";
import { EnergyVad } from "@/lib/tutor/realtime/voice-vad";

function peak(pcm: Uint8Array) {
  const bytes = new DataView(pcm.buffer, pcm.byteOffset, pcm.byteLength);
  let top = 0;
  for (let i = 0; i < pcm.byteLength; i += 2) top = Math.max(top, Math.abs(bytes.getInt16(i, true)));
  return top;
}

function microphone(rate = 48_000) {
  const starts: number[] = [];
  const turns: CapturedSegment[] = [];
  const live: number[] = [];
  const core = new CaptureCore(rate, {
    onSpeechStart: t => starts.push(t),
    onSegment: segment => turns.push(segment),
    onSpeechAudio: pcm => live.push(peak(pcm)),
  });
  // Gerçek tarayıcı bağdaştırıcısının paket boyutu. Kısık bir sesin
  // genliği, 170 Hz temel frekansın üzerinde hece boyunca değişir.
  function play(levels: number[], seconds: number) {
    const data = new Float32Array(2048);
    for (let i = 0; i < seconds * rate; i += data.length) {
      for (let j = 0; j < data.length; j++) {
        const phase = (i + j) / rate;
        data[j] = levels[Math.floor(phase / 0.045) % levels.length]! * Math.sin(2 * Math.PI * 170 * phase);
      }
      clock += data.length;
      core.process(data.slice(), clock * 1000 / rate);
    }
  }
  let clock = 0;
  return { core, play, starts, turns, live };
}

describe("Bilge mikrofonu", () => {
  it.each([16_000, 44_100, 48_000])("%i Hz: kısık, kısa yanıtın başı ve sonu tek kayıtta", rate => {
    const mic = microphone(rate);
    mic.play([0], 0.6);
    mic.play([0.0008], 0.08);
    mic.play([0.0021, 0.0032, 0.0026, 0.0035], 0.26);
    mic.play([0.0008], 0.08);
    mic.play([0], 1.4);
    expect(mic.starts).toHaveLength(1);
    expect(mic.turns).toHaveLength(1);
    expect(Math.max(...mic.live)).toBeGreaterThan(800);
    const wav = mic.turns[0]!.wav;
    // İlk ve son zayıf ses eşiğin altındadır. Baş ve son payı ile
    // en az 420 ms aralığa yayılan dalga kayıtta kalmalıdır.
    const samples = new Int16Array(wav.buffer, wav.byteOffset + 44);
    const audible = (x: number) => Math.abs(x) > 100;
    expect(samples.findLastIndex(audible) - samples.findIndex(audible)).toBeGreaterThanOrEqual(0.42 * 16_000);
  });

  it("canlı ses, baştaki kısık heceyi güçlendirir, yüksek heceyi kırpmaz ve arada kazancı yükseltmez", () => {
    const mic = microphone();
    mic.play([0], 0.4);
    mic.play([0.01, 0.02], 0.32);
    expect(mic.live[0]).toBeGreaterThan(4_000);
    mic.play([0.8], 0.18);
    expect(mic.live.at(-1)).toBeCloseTo(0.8 * 32768, -1);
    mic.play([0.01], 0.18);
    expect(mic.live.at(-1)).toBeLessThan(350);
    mic.play([0], 1.4);
    mic.play([0.01, 0.02], 0.32);
    expect(mic.live.at(-1)).toBeGreaterThan(2_500);
  });

  it("sabit zayıf uğultu, kapalı mikrofon ve öğretmenin sızan sesi akışı başlatmaz", () => {
    const mic = microphone();
    mic.play([0], 1);
    mic.play([0.002, 0.0021, 0.0019], 1);
    mic.core.setMuted(true);
    mic.play([0.05, 0.1], 0.5);
    mic.core.setMuted(false);
    mic.core.setEcho(true);
    mic.play([0.01, 0.014, 0.009], 1);
    expect(mic.starts).toHaveLength(0);
    expect(mic.live).toHaveLength(0);
  });

  it("kısık yanıtın ardından başlayan dalgalı oda sesi kaydı açık tutmaz", () => {
    const mic = microphone();
    mic.play([0], 0.5);
    mic.play([0.002, 0.0037], 0.4);
    mic.play([0.0016, 0.0028], 2.2);
    expect(mic.starts).toHaveLength(1);
    expect(mic.turns).toHaveLength(1);
    expect(mic.core.speaking).toBe(false);
  });

  it("araya giren iki hece arasındaki boşluğu ses saymadan yeterli süreyi bekler", () => {
    const vad = new EnergyVad();
    let now = 0;
    const send = (level: number) => vad.frame(level, 42, (now += 42), { echo: true });
    for (const level of [0.055, 0.04, 0.06, 0.05, 0.009, 0.01, 0.04]) expect(send(level)).toBeNull();
    expect(send(0.06)).toEqual({ type: "start", at: 0 });
  });

  it("hoparlör kapanınca kısa yankıyı öğrencinin ilk hecesi saymaz", () => {
    const vad = new EnergyVad();
    for (const [i, level] of [0.02, 0.025, 0.022, 0.027].entries()) {
      expect(vad.frame(level, 40, (i + 1) * 40, { echo: true })).toBeNull();
    }
    expect(vad.frame(0.014, 40, 200)).toBeNull();
    expect(vad.active).toBe(false);
  });
});
