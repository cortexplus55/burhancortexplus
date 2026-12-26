import { expect, it, vi } from "vitest";
import { VoiceConversation } from "@/lib/tutor/realtime/voice-conversation";
import { voiceCommand } from "@/lib/tutor/realtime/voice-command";
import { VoiceOutputLevel } from "@/lib/tutor/realtime/voice-level";
import { PcmStream, type PlaybackHandlers, type PlaybackSink, SentenceAudioQueue } from "@/lib/tutor/realtime/voice-playback";
import { liveSpeechSchema, parseVoiceTurnForm } from "@/lib/tutor/realtime/voice-turn-request";

it.each([16_000, 24_000, 48_000])("ilk ses güçlü olsa da %i Hz'de sonraki kısık bölüm toparlanır, yeni tepe kırpılmaz", rate => {
  const length = 2 * rate;
  const input = Int16Array.from({ length }, (_, i) => Math.round(Math.sin(i * 400 * Math.PI / rate) * (i < rate * 0.3 ? 28_000 : 1_500)));
  input[length - 2] = 32_767;
  input[length - 1] = -32_768;
  const samples = new Float32Array(length);
  const audio = new VoiceOutputLevel(rate);
  for (let i = 0; i < length; i += 317) audio.write(input.subarray(i, i + 317), samples.subarray(i, i + 317));
  expect(samples.subarray(0, rate * .3).every((x, i) => x === input[i]! / 32768)).toBe(true);
  const at = rate * 1.5 + rate / 800;
  expect(samples[at]! / (input[at]! / 32768)).toBeGreaterThan(2.8);
  expect(samples.at(-2)).toBe(32_767 / 32768);
  expect(samples.at(-1)).toBe(-1);
  expect(samples.every(x => x >= -1 && x < 1)).toBe(true);
});

it("açık komutla takip sorusunu ayırır", () => {
  expect(voiceCommand("Bilge, dur.")).toBe("pause");
  expect(voiceCommand("Kaldığın yerden devam et.")).toBe("resume");
  expect(voiceCommand("Biraz daha yavaş anlatır mısın?")).toBe("slow");
  expect(voiceCommand("Son cümleyi tekrar dinlet.")).toBe("repeat");
  for (const words of ["Dur, 3 neden taban?", "Devam etme, örnek ver.", "Yavaş kelimesi ne demek?", "Üslü sayıları tekrar anlat"]) {
    expect(voiceCommand(words)).toBeNull();
  }
});

function lesson() {
  const clips: { id: string; handlers: PlaybackHandlers; speed: number; stop: ReturnType<typeof vi.fn> }[] = [];
  const sink: PlaybackSink = {
    play(audio, speed, handlers) {
      const stop = vi.fn();
      clips.push({ id: new TextDecoder().decode(audio.data), speed, handlers, stop });
      handlers.onStart(2_000);
      return stop;
    },
    pause: vi.fn(), resume: vi.fn(),
  };
  const card = vi.fn(), transcript = vi.fn(), status = vi.fn(), speed = vi.fn();
  const test = { step: "", heard: "", uncertain: [] as string[], ignored: false, now: 0 };
  const bodies: FormData[] = [];
  const chat = new VoiceConversation({
    endpoint: "/test", sessionId: crypto.randomUUID(), now: () => test.now, speed: () => 1, sink, pointedStep: () => test.step,
    callbacks: { card, transcript, status, speed, wake() {}, notice() {}, fatal() {}, echo() {}, retrying() {}, researching() {} },
    fetch: async (_, options) => {
      const body = options!.body as FormData;
      bodies.push(body);
      return new Response([
        { t: "stt", text: test.heard, uncertain: test.uncertain, ...(test.ignored && { ignored: "noise" }) },
        { t: "sentence", index: 0, text: "İlk cümle burada başlar." },
        { t: "audio", index: 0, audio: btoa("bir"), mime: "audio/mpeg" },
        { t: "sentence", index: 1, text: "Son cümle burada." },
        { t: "audio", index: 1, audio: btoa("iki"), mime: "audio/mpeg" },
        { t: "card", card: { kind: "concept", title: "Üs", body: "Üç üzeri dört" } },
        { t: "done", text: "İlk cümle burada başlar. Son cümle burada." },
      ].map(e => JSON.stringify(e)).join("\n"));
    },
  });
  const speak = async (text: string) => {
    test.heard = text;
    chat.speechStart(test.now);
    chat.segment({ source: "ptt", wav: new Uint8Array(80), durationMs: 500, startedAt: test.now, endedAt: test.now + 500 });
    await new Promise(resolve => setTimeout(resolve, 0));
  };
  return { chat, clips, card, transcript, status, speed, sink, bodies, test, speak };
}

it("duraklatma esnasında altyazı, kart ve sıra sabit kalır, gürültü dersi başlatamaz", async () => {
  const { chat, clips, card, sink, test, speak, status } = lesson();
  await speak("Üslü sayıları anlat.");
  expect(clips).toHaveLength(1);
  test.now = 800;
  const first = chat.drain(test.now)[0]!.text;
  expect(chat.togglePause()).toBe(true);
  expect(chat.paused).toBe(true);
  expect(chat.busy).toBe(false);
  expect(sink.pause).toHaveBeenCalledTimes(1);
  test.now = 9_000;
  expect(chat.drain(test.now)).toEqual([]);
  test.ignored = true;
  await speak("");
  expect(chat.paused).toBe(true);
  expect(sink.resume).not.toHaveBeenCalled();
  test.ignored = false;
  await speak("Devam et.");
  expect(chat.paused).toBe(false);
  expect(status).toHaveBeenLastCalledWith("speaking");
  expect(sink.resume).toHaveBeenCalledOnce();
  expect(card).toHaveBeenCalledOnce();
  test.now = 9_800;
  expect(chat.drain(test.now)[0]!.text.startsWith(first)).toBe(true);
  expect(clips[0]!.stop).not.toHaveBeenCalled();
  chat.close();
});

it("dur, yavaş anlat ve tekrar komutları aynı sesi kullanır. Tekrar geç bitişleri sırayı değiştirmez", async () => {
  const { chat, clips, card, bodies, speed, speak, test } = lesson();
  await speak("Karekök nedir?");
  await speak("Dur.");
  expect(chat.paused).toBe(true);
  await speak("Biraz yavaş anlat.");
  expect(speed).toHaveBeenCalledWith(0.9);
  expect(clips[1]).toMatchObject({ id: "bir", speed: 0.9 });
  expect(clips[0]!.stop).toHaveBeenCalledOnce();
  clips[0]!.handlers.onEnd();
  expect(clips).toHaveLength(2);
  clips[1]!.handlers.onEnd();
  expect(clips[2]).toMatchObject({ id: "iki", speed: 0.9 });
  clips[2]!.handlers.onEnd();
  test.now = 8_000;
  chat.drain(test.now);
  const transcript = chat.transcriptForEnd();
  expect(transcript.turns).toHaveLength(2);
  expect(chat.replay()).toBe(true);
  expect(bodies).toHaveLength(3);
  expect(clips[3]!.id).toBe("iki");
  clips[3]!.handlers.onEnd();
  await speak("Son cümleyi tekrar dinlet");
  expect(clips[4]!.id).toBe("iki");
  expect(card).toHaveBeenCalledOnce();
  expect(chat.transcriptForEnd()).toEqual(transcript);
  chat.close();
  expect(clips[4]!.stop).toHaveBeenCalledOnce();
  expect(chat.replay()).toBe(false);
});

it("tekrar başladıktan sonra sesli soru eski akışı iptal eder. Belirsiz bir komut otomatik uygulanmaz", async () => {
  const { chat, clips, test, transcript, speak } = lesson();
  await speak("Başla");
  clips[0]!.handlers.onEnd();
  clips[1]!.handlers.onEnd();
  expect(chat.replay()).toBe(true);
  test.uncertain = ["Dur"];
  await speak("Dur");
  expect(clips[2]!.stop).toHaveBeenCalledOnce();
  expect(transcript).toHaveBeenLastCalledWith(expect.objectContaining({ role: "user", text: "Dur", uncertain: true }));
  expect(chat.paused).toBe(false);
  chat.close();
});

it("seçim dökümden ve sonraki sorudan ayrı kalır. Her iki ses yolunda da uzunluk sınırı var", async () => {
  const { chat, test, bodies, speak } = lesson();
  test.step = "İşaretli satır  " + "a".repeat(200);
  await speak("Burayı açıklar mısın?");
  expect(String(bodies[0]!.get("pointedStep"))).toHaveLength(160);
  test.step = "";
  await speak("Başka örnek");
  expect(bodies[1]!.has("pointedStep")).toBe(false);
  expect(String(bodies[1]!.get("history"))).not.toContain("İşaretli satır");
  expect(JSON.stringify(chat.transcriptForEnd())).not.toContain("İşaretli satır");
  expect(parseVoiceTurnForm(bodies[0]!).ok).toBe(true);
  bodies[0]!.set("pointedStep", "a".repeat(161));
  expect(parseVoiceTurnForm(bodies[0]!).ok).toBe(false);
  const data = { opus: false, sessionId: crypto.randomUUID(), history: [], speed: 1 };
  expect(liveSpeechSchema.safeParse({ ...data, pointedStep: "3 × 3" }).success).toBe(true);
  expect(liveSpeechSchema.safeParse({ ...data, pointedStep: "a".repeat(161) }).success).toBe(false);
  chat.close();
});

it("son öğretmen cümlesi akış sürerken geri sarılır, yeni paketler kaybolmaz ve bozuk ses tekrar çalınmaz", () => {
  const heard: number[] = [];
  const queue = new SentenceAudioQueue({
    play: () => () => {},
    playStream(stream) {
      const read = () => stream.take().forEach(chunk => heard.push(...chunk));
      stream.listen(read);
      read();
      return () => stream.listen(null);
    },
  }, { onStart() {}, onEnd() {}, onSkip() {}, onIdle() {} });
  const stream = new PcmStream(48_000);
  queue.pushStream(0, "a#0", stream);
  expect(queue.replay()).toBe(false);
  stream.push(Int16Array.of(1, 2));
  expect(queue.replay()).toBe(true);
  stream.push(Int16Array.of(3));
  stream.end();
  expect(queue.replay()).toBe(true);
  expect(heard).toEqual([1, 2, 1, 2, 3, 1, 2, 3]);
  queue.clear();
  expect(queue.canReplay).toBe(false);
  const broken = new PcmStream();
  queue.pushStream(0, "b#0", broken);
  broken.push(Int16Array.of(4, 5));
  broken.end(true);
  expect(queue.replay()).toBe(false);
});

it("yanıt henüz hazırlanırken duraklatılırsa ses ve kart birlikte bekler, devam komutu soruyla birleşmez", async () => {
  const { chat, clips, card, speak, bodies } = lesson();
  const first = speak("Üslü sayılar.");
  expect(chat.togglePause()).toBe(true);
  await first;
  expect(chat.transcriptForEnd().cards).toEqual([]);
  expect(card).not.toHaveBeenCalled();
  expect(clips).toHaveLength(0);
  await speak("Devam.");
  expect(bodies[1]!.getAll("audio")).toHaveLength(1);
  expect(clips[0]?.id).toBe("bir");
  expect(chat.paused).toBe(false);
  expect(chat.transcriptForEnd().cards).toHaveLength(1);
  expect(card).toHaveBeenCalledOnce();
  chat.close();
});

it("yeni soru bekleyen kartı ve sesi düşürür, öğrenciye ulaşmamış adım kayda girmez", async () => {
  const { chat, clips, card, speak } = lesson();
  const first = speak("Üslü sayılar.");
  chat.togglePause();
  await first;
  await speak("Vazgeçtim, kök nedir?");
  expect(clips).toHaveLength(1);
  expect(chat.paused).toBe(false);
  expect(chat.transcriptForEnd().cards).toHaveLength(1);
  expect(card).toHaveBeenCalledOnce();
  chat.close();
});

it("aynı cümleyi ortasından tekrarlarken daha önce okunan sözcükler silinmez, sonraki satır erken açılmaz", async () => {
  const { chat, test, speak } = lesson();
  await speak("Karekök nedir?");
  test.now = 850;
  const start = chat.drain(test.now)[0]!.text;
  expect(start).toBeTruthy();
  chat.replay();
  test.now += 800;
  expect(chat.drain(test.now)).toEqual([]);
  chat.interruptNow();
  chat.drain(test.now);
  expect(chat.transcriptForEnd().turns.at(-1)?.text).toBe(start);
  chat.close();
});
