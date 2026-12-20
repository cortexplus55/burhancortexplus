import { expect, it } from "vitest";
import { CaptureCore, type CapturedSegment } from "@/lib/tutor/realtime/voice-capture";

function capture() {
  let time = 0;
  const starts: number[] = [];
  const turns: CapturedSegment[] = [];
  const core = new CaptureCore(16_000, {
    onSpeechStart: (at) => starts.push(at),
    onSegment: (segment) => turns.push(segment),
  });
  const feed = (frame: Float32Array) => {
    time += frame.length / 16;
    core.process(frame, time);
  };
  const tones = (levels: number[], count: number) => {
    for (let i = 0; i < count; i++) {
      const volume = levels[i % levels.length]!;
      feed(Float32Array.from({ length: 320 }, (_, n) => volume * Math.sin((2 * Math.PI * n) / 80)));
    }
  };
  return { core, starts, turns, feed, tones, time: () => time };
}

function peak(turn: CapturedSegment) {
  const view = new DataView(turn.wav.buffer, turn.wav.byteOffset, turn.wav.byteLength);
  let top = 0;
  for (let n = 44; n < view.byteLength; n += 2) top = Math.max(top, Math.abs(view.getInt16(n, true)));
  return top;
}

it("kısık heceler arasındaki kısa düşüşü aşar, başı ve sonu tek parça gönderir", () => {
  const c = capture();
  c.tones([0.0004], 30);
  c.tones([0.006, 0.009, 0.002, 0.011], 100);
  c.tones([0], 38);
  expect(c.turns).toHaveLength(0);
  c.tones([0.008, 0.012, 0.005], 20);
  c.tones([0], 49);
  expect(c.starts).toEqual([600]);
  expect(c.turns).toHaveLength(1);
  expect(c.turns[0]!.durationMs).toBeGreaterThan(3000);
  expect(peak(c.turns[0]!)).toBeGreaterThan(2000);
  expect(peak(c.turns[0]!)).toBeLessThan(4000);
});

it("net sözden sonra düşük, değişken oda sesinde 600 ms içinde gönderir, kısa duraksamayı bölmez", () => {
  const c = capture();
  c.tones([0.045, 0.07], 40);
  c.tones([0.001, 0.002], 25);
  expect(c.turns).toHaveLength(0);
  c.tones([0.03, 0.05], 15);
  const end = c.time();
  c.tones([0.001, 0.002], 30);
  expect(c.turns).toHaveLength(1);
  expect(c.turns[0]!.endedAt).toBe(end);
  expect(c.starts).toHaveLength(1);
});

it("sabit uğultu ve tek tık konuşma başlatmaz, uğultudaki sesi alır ve zamanında sonlandırır", () => {
  const c = capture();
  const click = new Float32Array(2048);
  click.fill(0.3, 0, 480);
  c.feed(click);
  c.tones([0], 20);
  c.tones([0.03, 0.031, 0.029], 100);
  expect(c.starts).toHaveLength(0);
  c.tones([0.08, 0.12], 30);
  c.tones([0.03, 0.031, 0.029], 90);
  expect(c.starts).toHaveLength(1);
  expect(c.turns).toHaveLength(1);
  expect(c.core.speaking).toBe(false);
  expect(peak(c.turns[0]!)).toBeLessThanOrEqual(14_000);
});

it("öğretmenden sızan sabit zayıf ses ile araya giren öğrenciyi ayırır", () => {
  const c = capture();
  c.core.setEcho(true);
  c.tones([0.03], 50);
  expect(c.starts).toHaveLength(0);
  c.tones([0.042, 0.025, 0.036, 0.01], 20);
  expect(c.starts).toHaveLength(1);
  c.core.setEcho(false);
  c.tones([0.009, 0.014], 40);
  c.tones([0], 70);
  expect(c.turns).toHaveLength(1);
  expect(c.turns[0]!.durationMs).toBeGreaterThan(1100);
});

it("sessizde kare saati güncellenir, eski ses bas-konuşa karışmaz", () => {
  const c = capture();
  expect(c.core.lastFrameAt).toBeNull();
  c.tones([0.5], 10);
  c.core.setMuted(true);
  c.tones([0.5], 10);
  expect(c.core.lastFrameAt).toBe(c.time());
  expect(c.core.inputLevel).toBe(0);
  c.core.setMode("ptt");
  c.core.setMuted(false);
  c.tones([0.5], 10);
  c.core.pressStart(c.time());
  c.tones([0.01], 25);
  c.core.pressEnd(c.time());
  c.tones([0], 10);
  expect(c.turns).toHaveLength(1);
  expect(c.turns[0]!.source).toBe("ptt");
  expect(peak(c.turns[0]!)).toBeLessThan(3000);
});
