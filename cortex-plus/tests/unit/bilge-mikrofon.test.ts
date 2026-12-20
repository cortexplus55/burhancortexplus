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
  function syllable(rate: number, gain: number) {
    return Float32Array.from({ length: Math.round(rate * 0.04) }, (_, j) => {
      const angle = 2 * Math.PI * 150 * j / rate;
      return gain * (Math.cos(angle) + Math.cos(2 * angle) + Math.cos(3 * angle) + Math.cos(4 * angle));
    });
  }

  it.each([16_000, 44_100, 48_000])("%i Hz küçük genlik değişimini yakalar, sabit armonik sesi reddeder", rate => {
    const soft = microphone(rate);
    const hum = microphone(rate);
    for (let i = 0; i < 45; i++) {
      soft.core.process(syllable(rate, i >= 8 ? 0 : i % 2 ? 0.0011 : 0.001), (i + 1) * 40);
      hum.core.process(syllable(rate, i >= 8 ? 0 : 0.001), (i + 1) * 40);
    }
    expect(soft.starts).toEqual([0]);
    expect(soft.turns).toHaveLength(1);
    expect(hum.starts).toHaveLength(0);
    expect(hum.live).toHaveLength(0);
  });

  it("sözün iki ucundaki kısık heceyi akışta ve WAV'da tutar", () => {
    const rate = 16_000;
    const live: Uint8Array[] = [];
    const turns: CapturedSegment[] = [];
    const mic = new CaptureCore(rate, {
      onSpeechStart: () => undefined,
      onSpeechAudio: bytes => live.push(bytes),
      onSegment: part => turns.push(part),
    });
    // İlk 600 ms'deki hece tek başına kayıt başlatamaz. Son heceye kadar da kısa bir durak var.
    for (let i = 0; i < 72; i++) {
      const gain = i < 8 || (i >= 31 && i < 34) ? 0.00072 : i >= 15 && i < 22 ? (i % 2 ? 0.014 : 0.02) : 0;
      mic.process(syllable(rate, gain), (i + 1) * 40);
      if (i === 14) expect(live).toHaveLength(0);
    }
    expect(turns).toHaveLength(1);
    const audio = turns[0]!.wav.subarray(44);
    expect(peak(audio.subarray(0, 40 * 32))).toBeGreaterThan(0);
    expect(peak(audio.subarray(31 * 40 * 32, 34 * 40 * 32))).toBeGreaterThan(0);
    expect(peak(live[0]!.subarray(0, 40 * 48))).toBeGreaterThan(0);
  });

  it("45 saniyeyi aşan sözde ilk parçanın sonunu yeniden göndermez", () => {
    const rate = 16_000;
    const turns: CapturedSegment[] = [];
    let sent = 0;
    const mic = new CaptureCore(rate, {
      onSpeechStart: () => undefined,
      onSpeechAudio: bytes => { sent += bytes.byteLength; },
      onSegment: part => turns.push(part),
    });
    const frames = [syllable(rate, 0.016), syllable(rate, 0.025)];
    const duration = 46_000;
    for (let t = 0; t < duration; t += 40) mic.process(frames[(t / 40) % 2]!, t + 40);
    // 24 kHz akışta her örnek tam bir kez yer almalı.
    expect(sent / 48).toBe(duration);
    const silence = syllable(rate, 0);
    for (let t = duration; t < duration + 1800; t += 40) mic.process(silence, t + 40);
    expect(turns).toHaveLength(2);
    // 16 kHz dosyalarda yalnızca son sessizlik payı kalır.
    const recorded = turns.reduce((ms, part) => ms + (part.wav.byteLength - 44) / 32, 0);
    expect(recorded).toBeGreaterThanOrEqual(duration);
    expect(recorded).toBeLessThanOrEqual(duration + 340);
  });

  it("mikrofon kapanmadan önceki ve hoparlörden gelen zayıf sesi ön paya eklemez", () => {
    for (const mode of ["mute", "echo"]) {
      const mic = microphone(16_000);
      mic.core.setEcho(mode === "echo");
      for (let i = 0; i < 56; i++) {
        if (i === 7) {
          mic.core.setEcho(false);
          if (mode === "mute") {
            mic.core.setMuted(true);
            mic.core.setMuted(false);
          }
        }
        const gain = i < 7 ? 0.00072 : i >= 20 && i < 26 ? (i % 2 ? 0.016 : 0.022) : 0;
        mic.core.process(syllable(16_000, gain), (i + 1) * 40);
      }
      expect(mic.turns).toHaveLength(1);
      expect(peak(mic.turns[0]!.wav.subarray(44, 44 + 160 * 32))).toBe(0);
    }
  });

  it.each([16_000, 44_100, 48_000])("%i Hz açılışında ilk kısık heceyi yakalar, tıkırtıyı ve yankıyı reddeder", rate => {
    const mic = microphone(rate);
    const echo = microphone(rate);
    const click = microphone(rate);
    echo.core.setEcho(true);
    const length = Math.round(rate * 0.04);
    // Sessiz ön bölüm yok. Aynı temel frekanstaki harmoniklerle birlikte hece yükseliyor.
    for (let i = 0; i < 40; i++) {
      const gain = i < 7 ? [0.001, 0.0014, 0.0011][i % 3]! : 0;
      const frame = syllable(rate, gain);
      // 40 ms sınırını aşan bir tık ve sürekli arka plan tonu.
      const tap = Float32Array.from({ length }, (_, j) => {
        const t = i * 0.04 + j / rate;
        const transient = t >= 0.037 && t < 0.045 ? 0.005 * Math.sin(2 * Math.PI * 480 * t) : 0;
        return transient + 0.002 * Math.sin(2 * Math.PI * 120 * t);
      });
      mic.core.process(frame, (i + 1) * 40);
      echo.core.process(frame, (i + 1) * 40);
      click.core.process(tap, (i + 1) * 40);
    }
    expect(mic.starts).toEqual([0]);
    expect(mic.turns).toHaveLength(1);
    expect(mic.live.length).toBeGreaterThan(0);
    expect(echo.starts).toHaveLength(0);
    expect(click.starts).toHaveLength(0);
  });

  it.each([16_000, 44_100, 48_000])("%i Hz açılışında dalgalı hışırtı ve azalan uğultu söz sayılmaz", rate => {
    const hiss = microphone(rate);
    const fan = microphone(rate);
    const length = Math.round(0.042 * rate);
    let seed = 5;
    for (const [index, level] of [0.02, 0.03, 0.02, 0.035, 0.021, 0.032, 0.024, 0.02].entries()) {
      // Tekrarlanabilir geniş bantlı hışırtı. Tepeler yükselse de konuşma yok.
      const noise = Float32Array.from({ length }, () => {
        seed = (seed * 16807) % 2147483647;
        return level * (2 * seed / 2147483647 - 1);
      });
      hiss.core.process(noise, (index + 1) * 42);
    }
    // İlk kare kısmi, ardından sabit bir uğultu ve otomatik kazancın düşüşü.
    const levels = [0.0003, 0.024, 0.024, 0.024, 0.024, 0.024, 0.019, 0.015, 0.011, 0.009, 0.007, 0.004];
    for (const [index, level] of levels.entries()) {
      const frame = Float32Array.from({ length }, (_, j) => level * Math.sin(2 * Math.PI * 170 * j / rate));
      fan.core.process(frame, (index + 1) * 42);
    }
    for (const mic of [hiss, fan]) {
      expect(mic.starts).toHaveLength(0);
      expect(mic.live).toHaveLength(0);
    }
  });

  it("açılışta otomatik kazançla sönen fan sesi kayıt başlatmaz, ilk kısık sözü bekletmez", () => {
    const idle = microphone();
    // Chromium'un sanal mikrofonundan ölçülen fan ve klavye sesinin
    // ortalama / tepe düzeyleri. Ham ses yerine benzer bir dalga üret.
    const envelope = [[294, 2204], [972, 2227], [1099, 2173], [1027, 1998],
      [981, 1922], [880, 1725], [736, 1565], [615, 1329], [495, 1016], [355, 870]];
    for (const [i, [rms, top]] of envelope.entries()) {
      const frame = Float32Array.from({ length: 2048 }, (_, j) =>
        (rms! / 100_000) * Math.SQRT2 * Math.sin(2 * Math.PI * j / 128));
      frame[0] = top! / 100_000;
      idle.core.process(frame, (i + 1) * 2048 / 48);
    }
    expect(idle.starts).toHaveLength(0);
    expect(idle.live).toHaveLength(0);

    const early = microphone();
    early.play([0.0003, 0.0024, 0.0036, 0.0021], 0.17);
    expect(early.starts).toHaveLength(1);
    expect(early.starts[0]).toBeLessThan(45);
  });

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
