import type { Page, Route } from "@playwright/test";

/*
  Canlı sesli öğretmen e2e'si için ortak sahte ses yolu (yazı tabanlı ses motoru, 4 Aralık 2026). WebRTC yok: mikrofon
  bir osilatörden gelir (sessiz başlar); `speak(page, ms)` tonu açıp kapatır, tarayıcıdaki gerçek VAD sözü yakalar ve
  söz gerçekten multipart olarak tur ucuna gider. Tur ucu NDJSON olaylarla ve geçerli bir WAV sesiyle karşılanır; ses
  tarayıcının gerçek ses öğesinde çalar. OpenAI'ye ve veritabanına istek yok.
*/

/** Explicit opt-in for the free-conversation scenarios. Other tests use the real default. */
export const handsFreePreference = () => {
  const key = "cp:sesli-ogretmen:ayarlar";
  if (!window.localStorage.getItem(key)) window.localStorage.setItem(key, JSON.stringify({
    pushToTalk: false, micMode: "hands-free",
  }));
};

export const fakeMicInit = () => {
  const w = window as unknown as {
    __voiceMic: { requests: number };
    __speak: (ms: number) => boolean;
  };
  let gain: GainNode | null = null;
  w.__voiceMic = { requests: 0 };
  Object.defineProperty(navigator, "mediaDevices", {
    configurable: true,
    value: {
      getUserMedia: async () => {
        w.__voiceMic.requests += 1;
        const context = new AudioContext();
        // Beklenmez: dokunuşsuz (kendiliğinden) başlayan akışta Chromium `resume()`u hiç çözmez ve gerçek
        // `getUserMedia` da bağlamı beklemez. Dokunuşla başlayan akışta bağlam hemen açılır.
        if (context.state === "suspended") void context.resume().catch(() => undefined);
        const oscillator = context.createOscillator();
        oscillator.frequency.value = 220;
        gain = context.createGain();
        gain.gain.value = 0;
        const destination = context.createMediaStreamDestination();
        oscillator.connect(gain);
        gain.connect(destination);
        oscillator.start();
        return destination.stream;
      },
    },
  });
  w.__speak = (ms: number) => {
    if (!gain) return false;
    gain.gain.value = 0.5;
    setTimeout(() => {
      if (gain) gain.gain.value = 0;
    }, ms);
    return true;
  };
};

/** Öğrenci `ms` kadar konuşur (mikrofona ton verilir). */
export async function speak(page: Page, ms = 700): Promise<boolean> {
  return page.evaluate((duration) => (window as unknown as { __speak: (x: number) => boolean }).__speak(duration), ms);
}

/** Sessiz, geçerli 16 bit mono WAV (8 kHz), base64. */
export function silentWavBase64(ms: number): string {
  const rate = 8_000;
  const samples = Math.max(1, Math.round((rate * ms) / 1000));
  const data = samples * 2;
  const buffer = Buffer.alloc(44 + data);
  buffer.write("RIFF", 0, "ascii");
  buffer.writeUInt32LE(36 + data, 4);
  buffer.write("WAVE", 8, "ascii");
  buffer.write("fmt ", 12, "ascii");
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20);
  buffer.writeUInt16LE(1, 22);
  buffer.writeUInt32LE(rate, 24);
  buffer.writeUInt32LE(rate * 2, 28);
  buffer.writeUInt16LE(2, 32);
  buffer.writeUInt16LE(16, 34);
  buffer.write("data", 36, "ascii");
  buffer.writeUInt32LE(data, 40);
  return buffer.toString("base64");
}

export type TurnInfo = { kind: string; speed: string; audioParts: number; image: boolean };

/** Multipart gövdeden tur alanları (ses baytları okunmaz). */
export function parseTurn(route: Route): TurnInfo {
  const body = route.request().postDataBuffer()?.toString("latin1") ?? "";
  const field = (name: string) => body.match(new RegExp(`name="${name}"\\r\\n\\r\\n([^\\r]*)`))?.[1] ?? "";
  return {
    kind: field("kind"),
    speed: field("speed"),
    audioParts: (body.match(/name="audio"/g) ?? []).length,
    image: /name="image"/.test(body),
  };
}

export type TurnScript = (turn: TurnInfo, index: number) => Record<string, unknown>[];

export function ndjson(events: Record<string, unknown>[]) {
  return {
    status: 200,
    contentType: "application/x-ndjson",
    body: events.map((event) => JSON.stringify(event)).join("\n") + "\n",
  };
}

/** Selam: tek cümle ve sesi. */
export function greetingEvents(text: string, ms = 600): Record<string, unknown>[] {
  return [
    { t: "sentence", index: 0, text },
    { t: "audio", index: 0, audio: silentWavBase64(ms), mime: "audio/wav" },
    { t: "done", text },
  ];
}

/** Cevap: öğrencinin yazıya dökülen sözü, öğretmenin cümlesi, isteğe bağlı tahta kartı ve ses. */
export function answerEvents(heard: string, answer: string, card?: Record<string, unknown>, ms = 600): Record<string, unknown>[] {
  return [
    { t: "stt", text: heard, uncertain: [], model: "gpt-4o-transcribe", fallback: false },
    { t: "status", status: "answering" },
    { t: "sentence", index: 0, text: answer },
    ...(card ? [{ t: "card", card }] : []),
    { t: "audio", index: 0, audio: silentWavBase64(ms), mime: "audio/wav" },
    { t: "done", text: answer },
  ];
}
