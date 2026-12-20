import { expect, it, vi } from "vitest";
import OpusScript from "opusscript";
import { prepareSpeechSocket, speakWithRealtime, wavFromPcm16, type RealtimeSocketLike } from "@/lib/ai/realtime-speech";
import { readTeacherDialogue } from "@/lib/teacher/dialogue-turn";
import { buildVoiceInstructions, buildVoiceMessages, VOICE_TEACHING } from "@/lib/tutor/realtime-instructions";
import { voiceDelivery } from "@/lib/tutor/realtime/voice-delivery";
import { parseVoiceTurnForm } from "@/lib/tutor/realtime/voice-turn-request";
import type { VoiceTurnEvent } from "@/lib/tutor/realtime/config";

function tone(rate = 24000) {
  const pcm = Buffer.alloc(rate * 2);
  for (let i = 0; i < rate; i++) pcm.writeInt16LE(Math.round(12000 * Math.sin(i * 2 * Math.PI * 440 / rate)), 2 * i);
  return pcm;
}

it("ilk cümle sonraki WAV'ın önünde gelir, ses kuyruğu kısa parçalarla ve kayıpsız sırayla kapanır", () => {
  const events: VoiceTurnEvent[] = [];
  const out = voiceDelivery(true, e => events.push(e));
  const audio = wavFromPcm16(tone(16000), 16000).toString("base64");
  const pcm = tone();
  out.send({ t: "audio", index: 1, audio, mime: "audio/wav" });
  expect(events).toHaveLength(0);
  out.send({ t: "sentence", index: 0, text: "Ses denemesi." });
  out.send({ t: "audio_chunk", index: 0, pcm: pcm.subarray(0, 1960).toString("base64") });
  expect(events[1]).toMatchObject({ t: "opus", index: 0 });
  expect(JSON.stringify(events[1]).length).toBeLessThan(600);
  out.send({ t: "audio_chunk", index: 0, pcm: pcm.subarray(1960).toString("base64") });
  out.send({ t: "audio", index: 0, streamed: true, mime: "audio/wav" });
  out.close();
  expect(events.filter(e => e.t === "audio").map(e => e.index)).toEqual([0, 1]);
  expect(JSON.stringify(events).length).toBeLessThan(17000);
  for (const index of [0, 1]) {
    const frames = events.flatMap(e => e.t === "opus" && e.index === index ? e.packets : []);
    expect(frames).toHaveLength(51);
    const decoder = new OpusScript(48000, 1, OpusScript.Application.AUDIO);
    try {
      const samples = Buffer.concat(frames.map(frame => decoder.decode(Buffer.from(frame, "base64"))));
      expect(samples.length).toBe(51 * 960 * 2);
      expect(samples.some(b => b !== 0)).toBe(true);
    } finally { decoder.delete(); }
  }
});

it("yalnız ilk paketin sessiz başını kısaltır, ünsüzün baş payı ve sonraki durak korunur", () => {
  const events: VoiceTurnEvent[] = [];
  const out = voiceDelivery(true, e => events.push(e));
  const data = Buffer.concat([Buffer.alloc(480 * 48), tone().subarray(0, 120 * 48)]);
  for (let i = 0; i < 2; i++) out.send({ t: "audio_chunk", index: 0, pcm: data.toString("base64") });
  out.send({ t: "audio", index: 0, streamed: true });
  out.close();
  const frames = events.flatMap(e => e.t === "opus" ? e.packets : []);
  // 80 + 120 ms baş, 600 ms ikinci parça ve 20 ms kodlayıcı sonu.
  expect(frames).toHaveLength(41);
});

it("eski oynatıcıda küçük PCM parçaları aynı sesi verir, başarısız ilk cümle diğerlerini kilitlemez", () => {
  const events: VoiceTurnEvent[] = [];
  const out = voiceDelivery(false, e => events.push(e));
  out.send({ t: "audio", index: 1, mime: "audio/wav", audio: "AAAA" });
  out.send({ t: "audio_chunk", index: 0, pcm: tone().toString("base64") });
  out.send({ t: "audio", index: 0, failed: true, streamed: true });
  out.close();
  const parts = events.flatMap(e => e.t === "audio_chunk" ? [Buffer.from(e.pcm, "base64")] : []);
  expect(parts[0]!.length).toBeLessThanOrEqual(1920);
  expect(Buffer.concat(parts).equals(tone())).toBe(true);
  expect(events.at(-1)).toMatchObject({ index: 1, audio: "AAAA" });
});

it("yalnız akış ve Opus desteği birlikte bildirilirse sıkıştırır", () => {
  const form = new FormData();
  form.set("kind", "greeting");
  form.set("sessionId", "12345678-1234-4123-8123-123456789abc");
  form.set("codec", "opus");
  const result = parseVoiceTurnForm(form);
  expect(result.ok && result.value.opus).toBeFalsy();
  form.set("stream", "1");
  expect(parseVoiceTurnForm(form)).toMatchObject({ ok: true, value: { opus: true } });
});

function socket(): RealtimeSocketLike {
  return { readyState: 1, send: vi.fn(), close: vi.fn(), onopen: null, onmessage: null, onerror: null, onclose: null };
}

it("hazırlık yalnız bağlantı kurar, tek cümle bir kez gönderilir ve soket paylaşılmaz", async () => {
  const s = socket();
  const prepared = prepareSpeechSocket("test", "test", new AbortController().signal, () => s)!;
  expect(s.send).not.toHaveBeenCalled();
  const p = speakWithRealtime({ model: "test", apiKey: "test", prepared, text: "Merhaba.", voice: "marin", timeoutMs: 1000,
    socketFactory: () => { throw Error("ikinci soket"); } });
  expect(s.send).toHaveBeenCalledTimes(3);
  expect(prepared.take("test")).toBeUndefined();
  s.onmessage!({ data: JSON.stringify({ type: "response.audio.delta", delta: tone().toString("base64") }) });
  s.onmessage!({ data: JSON.stringify({ type: "response.done", response: { status: "completed" } }) });
  expect((await p).pcm.equals(tone())).toBe(true);
  prepared.close();
  expect(s.close).toHaveBeenCalledTimes(1);
});

it("yarıda kalan isteğin boş bağlantısı kapanır", () => {
  const s = socket();
  const controller = new AbortController();
  const prepared = prepareSpeechSocket("test", "test", controller.signal, () => s)!;
  controller.abort();
  expect(s.close).toHaveBeenCalledTimes(1);
  expect(prepared.take("test")).toBeUndefined();
});

it("sesli derste örnek ve konuya bağlı devam önerisi var, soru istemeyen öğrenci ve kapanış korunur", () => {
  const instructions = buildVoiceInstructions({ prep: null, character: "bilge" });
  const first = buildVoiceMessages({ instructions, userText: "Yasama organını anlat.", history: [], seedHistory: [] });
  expect(first[0]!.content).toContain(VOICE_TEACHING);
  expect(first[0]!.content).toContain("tek somut örnek");
  expect(first[0]!.content).not.toContain("Yeni soru ekleme");
  expect(readTeacherDialogue("Yasama organını anlat.", [], "text")?.instruction).toContain("Yeni soru ekleme");
  expect(readTeacherDialogue("Bana anlat ama soru sorma.", [], "voice")?.instruction).toContain("takip sorusu ekleme");
  expect(readTeacherDialogue("Anladım, teşekkürler.", [], "voice")?.cue).toBe("ack");
});
