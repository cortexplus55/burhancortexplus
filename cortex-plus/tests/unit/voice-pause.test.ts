// @vitest-environment node
import { expect, it } from "vitest";
import { checkSpokenClaim } from "@/lib/tutor/realtime/spoken-precision";
import { runVoiceTurn, type VoiceTurnDeps } from "@/lib/tutor/realtime/voice-turn";
import type { VoiceTurnEvent } from "@/lib/tutor/realtime/config";

async function turn(text: string, options: {
  prior?: string[]; photo?: boolean; uncertain?: string[]; blocked?: string; abort?: boolean; reply?: string;
} = {}) {
  const calls: string[] = [];
  const events: VoiceTurnEvent[] = [];
  const messages: unknown[] = [];
  const controller = new AbortController();
  const deps: VoiceTurnDeps = {
    now: () => 0, usage() {}, log() {}, ttsModel: "test",
    stt: async () => ({ text, uncertain: options.uncertain ?? [], seconds: 2, model: "test", fallback: false }),
    screen: async message => {
      calls.push("screen " + message);
      if (options.abort) controller.abort();
      return options.blocked ?? null;
    },
    llm: async input => {
      calls.push("llm");
      messages.push(...input.messages);
      for (const text of (options.reply ?? "Derse dönelim.").match(/.{1,7}/gs) ?? []) input.onEvent({ type: "text", text });
    },
    searchWeb: async () => { calls.push("web"); return null; },
    searchDocuments: async () => { calls.push("docs"); return []; },
    filler: async () => null,
    tts: async input => {
      calls.push("tts " + input.text);
      input.onChunk?.(Buffer.from([0, 1]));
      return { audio: Buffer.from([0, 1]), chars: input.text.length };
    },
  };
  await runVoiceTurn({
    kind: "speech", audioParts: [new File(["test"], "speech.wav")], priorText: options.prior ?? [],
    imageDataUrl: options.photo ? "data:image/png;base64,AA==" : null,
    voice: "marin", speed: 1, stream: true, instructions: "Ders", greeting: "", seedHistory: [],
    history: [{ role: "assistant", text: "Sarkaç hangi sürede döner?" }],
  }, deps, event => events.push(event), controller.signal);
  return { calls, events, messages: JSON.stringify(messages) };
}

it.each(["Bir saniye bekler misiniz hocam?", "Biraz ara verebilir miyiz?", "Hocam, bi saniye durur musun?"])(
  "kesin dinlenme isteğini denetimden geçirir, bir kez onaylar, model ya da arama çalıştırmaz · %s",
  async text => {
    const { calls, events } = await turn(text);
    expect(calls).toEqual(["screen " + text, "tts Tamam, bekliyorum."]);
    expect(events.map(e => e.t)).toEqual(["stt", "sentence", "audio_chunk", "audio", "timing", "done"]);
    expect(events.at(-1)).toEqual({ t: "done", text: "Tamam, bekliyorum." });
  },
);

it("duraklama onayı denetimi ve iptali atlayamaz", async () => {
  const blocked = await turn("Biraz bekle.", { blocked: "Güvenli yanıt." });
  expect(blocked.calls).toEqual(["screen Biraz bekle.", "tts Güvenli yanıt."]);
  expect((await turn("Biraz bekle.", { abort: true })).calls).toEqual(["screen Biraz bekle."]);
});

it("fotoğrafı, ek soruyu, belirsiz sesi ve süre cevabını yutmaz", async () => {
  const pause = "Bir saniye bekler misiniz hocam?";
  const image = await turn(pause, { photo: true });
  expect(image.messages).toContain("data:image/png;base64,AA==");
  expect((await turn(pause, { uncertain: ["bekler"] })).messages).toContain("belirsiz");
  for (const response of ["Bir saniye.", "Bir dakika hocam.", "Hocam bir saniye."]) {
    expect((await turn(response)).messages).toContain(response);
  }
  expect((await turn("Bekle, bu neden böyle?")).messages).toContain("bu neden böyle");
  expect((await turn(pause, { prior: ["Farkı göster."] })).messages).toContain("Farkı göster.");
});

it("hatalı tanımı, devamındaki örneği ve kartı ses veya son kayıt olmadan eler", async () => {
  const reply = "Yoğunluk, bir şeyin içinde ne kadar “ağırlık” olduğunun ölçüsüdür; ikinci yanlış örnek.\n[[tahta|concept|Örnek|Kütle ve ağırlık aynıdır.]]";
  const { calls, events } = await turn("Yoğunluğu daha sade anlat.", { reply });
  expect(calls.filter(s => s.startsWith("tts "))).toEqual([
    "tts Yoğunluk, birim hacimdeki kütledir.",
    "tts Eşit hacimli iki cisimden kütlesi daha fazla olan daha yoğundur.",
  ]);
  expect(events.filter(e => e.t === "card")).toHaveLength(0);
  expect(JSON.stringify(events)).not.toContain("ağırlık");
  expect(events.at(-1)).toEqual({ t: "done", text: calls.filter(c => c.startsWith("tts ")).map(c => c.slice(4)).join(" ") });
});

it("sürat eşitliğini ve sayıları korur, yanlış eş anlamı ve kartı kaldırır", async () => {
  const reply = "Ortalama sürat (hız) = toplam yol ÷ süre = 45 metre ÷ 9 saniye = 5 metre/saniye.\n[[tahta|concept|Hız|Yanlış tanım]]";
  const { events } = await turn("Yolu süreye bölünce ne bulurum?", { reply });
  expect(events.at(-1)).toEqual({ t: "done", text: "Ortalama sürat = toplam yol ÷ süre = 45 metre ÷ 9 saniye = 5 metre/saniye. Bu hesap ortalama sürati verir. Ortalama hız için yer değiştirmeyi bilmeliyiz." });
  expect(events.filter(e => e.t === "card")).toHaveLength(0);
});

it("belirsizlik, alıntı ve ipucunda yeni bir çözüm dayatmaz", async () => {
  const reply = "Yoğunluk, birim hacimdeki ağırlıktır.";
  expect((await turn("Cümleyi aynen oku.", { reply })).events.at(-1)).toEqual({ t: "done", text: reply });
  expect((await turn("Sadece ipucu ver.", { reply })).events.at(-1)).toEqual({
    t: "done", text: "Önce verilen büyüklüklerin birimlerini karşılaştır.",
  });
  expect((await turn("Fotozentezi anlat. Soru sorma.", { reply: "Fotozentez, bitkilerde gerçekleşir." })).events.at(-1))
    .toEqual({ t: "done", text: "Fotosentez, bitkilerde gerçekleşir." });
  expect(checkSpokenClaim("Fotozentez, bitkilerde gerçekleşir.").text).toBe("Fotosentez, bitkilerde gerçekleşir.");
  expect(checkSpokenClaim("Hız ve sürat aynı şeydir.").stop).toBe(true);
  for (const phrase of ["Hız ve sürat aynı şey midir?", "Yoğunluk birim hacimdeki ağırlık değildir.",
    "‘Hız ve sürat aynı şeydir.’ iddiası yanlış.", "Yoğunluk, birim hacimdeki kütledir.", "Fotozentez nasıl yazılır?"]) {
    expect(checkSpokenClaim(phrase).text).toBe(phrase);
  }
});
