// @vitest-environment node
import { expect, it } from "vitest";
import { checkSpokenClaim } from "@/lib/tutor/realtime/spoken-precision";
import { runVoiceTurn, type VoiceTurnDeps } from "@/lib/tutor/realtime/voice-turn";
import type { VoiceTurnEvent } from "@/lib/tutor/realtime/config";

async function turn(text: string, options: {
  confirm?: boolean; prior?: string[]; photo?: boolean; uncertain?: string[]; blocked?: string; abort?: boolean; reply?: string;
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
      for (const text of (options.reply ?? "Derse dönelim.").match(/[\s\S]{1,7}/g) ?? []) input.onEvent({ type: "text", text });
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
    kind: "speech", supportsSpeechCheck: options.confirm, audioParts: [new File(["test"], "speech.wav")], priorText: options.prior ?? [],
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

it.each(["Şimdi bana bir soru sor.", "Beni bir yokla.", "Bana bir doğru yanlış sorusu sor.",
  "Yanlışı bulmam için cümle ver.", "Metni olduğu gibi okur musun?", "Bunu aynen tekrarla."])(
  "sınama veya alıntıdaki iddiayı öğrencinin yerine çözmez · %s", async text => {
    const reply = "Hız ve sürat aynı şeydir. Doğru mu yanlış mı?";
    const { calls, events } = await turn(text, { reply });
    expect(events.at(-1)).toEqual({ t: "done", text: reply });
    expect(calls.filter(c => c.startsWith("tts "))).toEqual(["tts Hız ve sürat aynı şeydir.", "tts Doğru mu yanlış mı?"]);
  },
);

it.each(["Evet, hız ve sürat aynı şeydir.", "Evet. Hız ve sürat aynı şeydir.",
  "Doğru! Hız ve sürat aynı şeydir.", "Evet. Doğru. Hız ve sürat aynı şeydir."])(
  "hatalı tanımdan önce yanlış onayı parçalı akıştan da çıkarır · %s", async reply => {
    const { calls, events } = await turn("Hız ve sürat aynı mıdır?", { reply });
    const corrected = checkSpokenClaim("Hız ve sürat aynı şeydir.").text;
    expect(calls.filter(c => c.startsWith("tts "))).toEqual(corrected.split(". ").map((s, i) => "tts " + s + (i ? "" : ".")));
    expect(events.at(-1)).toEqual({ t: "done", text: corrected });
    expect(events.filter(e => e.t === "audio_chunk")).toHaveLength(1);
  },
);

it("tek kalan ya da doğru anlatımı başlatan onayı tam bir kez okur", async () => {
  for (const reply of ["Evet.", "Doğru. Sürat yön içermez.", "Evet, sürat yön içermez."]) {
    const { calls, events } = await turn("Sürat yönsüz müdür?", { reply });
    expect(calls.filter(c => c.startsWith("tts ")).map(c => c.slice(4)).join(" ")).toBe(reply);
    expect(events.at(-1)).toEqual({ t: "done", text: reply });
  }
});

it("tahta önce gelse bile hatalı açıklamayı başlık, özet, kavram veya formüle taşımaz", async () => {
  for (const card of ["concept|Örnek|Hız ve sürat aynı şeydir.", "concept|Hız ve sürat aynı şeydir|Hareket",
    "summary|Özet|İlk satır;Yoğunluk birim hacimdeki ağırlıktır.",
    "formula|Hesap|Ortalama sürat (hız) = toplam yol ÷ süre"]) {
    const reply = "[[tahta|" + card + "]]\nSürat yön içermez.";
    const { events } = await turn("Tahtada anlat.", { reply });
    expect(events.filter(e => e.t === "card"), card).toHaveLength(0);
    expect(events.at(-1)).toEqual({ t: "done", text: "Sürat yön içermez." });
  }
  const valid = await turn("Tahtada anlat.", { reply: "[[tahta|concept|Konu|Sürat yön içermez.]]\nHareketi inceleyelim." });
  expect(valid.events.filter(e => e.t === "card")).toHaveLength(1);
});

it("aynı birimdeki büyüklükler için ipucunda yol ve yer değiştirmeyi karşılaştırır", async () => {
  const { calls } = await turn("Çözümü verme, sadece ipucu.", { reply: "Evet. Hız ve sürat aynı şeydir." });
  const tts = calls.filter(c => c.startsWith("tts "));
  expect(tts).toHaveLength(1);
  expect(tts[0]).toContain("yer değiştirmeyi");
  expect(tts[0]).not.toContain("birim");
});

it.each(["Sesim geliyor mu?", "Hocam, beni duyuyor musunuz?", "Mikrofonum çalışıyor mu?"])(
  "yalnız kesin olarak yazıya dökülen turu doğrular · %s", async text => {
    const heard = await turn(text);
    expect(heard.calls[0]).toBe("screen " + text);
    expect(heard.calls).not.toContain("llm");
    expect(heard.events.at(-1)).toEqual({ t: "done", text: "Bu mesajın yazıya döküldü. Doğru duyduğumu ekrandaki yazıdan kontrol edebilirsin." });
    expect((await turn(text, { uncertain: ["sesim"] })).calls).toContain("llm");
    expect((await turn(text, { prior: ["Önce soruyu anlat."] })).calls).toContain("llm");
    expect((await turn(text + " Bir de alanı açıkla.")).messages).toContain("alanı açıkla");
  },
);

it("belirsiz yanıtı değerlendirmeden önce sadece ilgili sözcüğü doğrulatır", async () => {
  const text = "Bence süre artar.";
  const { events, calls } = await turn(text, { confirm: true, uncertain: ["artar"] });
  expect(calls).toEqual(["screen " + text]);
  expect(events.map(e => e.t)).toEqual(["speech_check", "timing", "done"]);
  expect(events[0]).toMatchObject({ check: { before: "Bence süre ", fragment: "artar", after: "." } });
});
