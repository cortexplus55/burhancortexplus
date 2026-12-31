import { describe, expect, it } from "vitest";
import { buildVoiceMessages, type VoiceHistoryTurn } from "@/lib/tutor/realtime-instructions";

const invitation = { role: "assistant", text: "Suyu düşün. Buzla sıvı suyu karşılaştıralım mı?" } as const;

function messages(userText: string, history: VoiceHistoryTurn[] = [], options = {}) {
  return buildVoiceMessages({ instructions: "Ders", seedHistory: [], history, userText, ...options });
}

describe("Sesli derste örnekten yeni adıma", () => {
  it.each(["Peki, şimdi bana eylemsizlik ne demek onu söyle.", "İvme nedir?", "Bana yasama organını anlat.",
    "Bana buharlaşma ile kaynama arasındaki farkı anlat.", "Yoğunluğu açıklar mısın?"])("%s", (request) => {
    const turns = messages(request, [invitation]);
    expect(turns.at(-3)).toEqual({ role: "assistant", content: invitation.text });
    const step = turns.at(-2)!;
    expect(step.role).toBe("system");
    expect(step.content).toContain("davet sorusu");
    expect(step.content).toContain("olayla göster");
    expect(step.content).not.toContain(request);
    expect(turns.at(-1)).toEqual({ role: "user", content: request });
  });

  it.each(["Devam et.", "Evet, göster.", "Olur.", "Tamam, anlat.", "Hadi devam edelim."])("teklifi uygular — %s", (request) => {
    const turns = messages(request, [invitation]);
    expect(turns.at(-2)?.content).toContain("iki tarafın da adını");
    expect(turns.at(-2)?.content).toContain("yeniden soru sorma");
    expect(turns[0]?.content).not.toContain("Son duraklama");
  });

  it("her eveti kabul, her devamı teklif saymaz", () => {
    const quiz = [{ ...invitation, text: "Sıcaklık arttı mı?" }];
    expect(messages("Evet.", quiz).at(-2)?.role).toBe("assistant");
    expect(messages("Devam et.", quiz)[0]?.content).toContain("Son duraklama");
    const offer = [{ ...invitation, text: "İstersen bu iki grafiği karşılaştırabiliriz." }];
    expect(messages("Evet.", offer).at(-2)?.content).toContain("iki tarafın da adını");
    expect(messages("Bu kadar mı?", [invitation]).at(-2)?.content).toContain("Yeni bir örnek");
  });

  it.each(["Kısaca yoğunluğu anlat.", "Sadece basıncı açıkla.", "Basıncı tek cümlede anlat.", "Bir ipucu.",
    "Basıncı anlat ama soru sorma.", "Bana soru sormadan ivmeyi anlat.", "Teşekkürler.", "Altı çarpı iki kaç?",
    "Bir işlemle göster.", "Bu konuyu ayrıntılı anlat.", "Bunu daha basit anlat."])("kapanış eklemez — %s", (request) => {
    expect(messages(request, [invitation]).at(-2)?.role).toBe("assistant");
  });

  it("soru istememe tercihini, belirsiz dökümü, fotoğrafı ve kaynağı önceliklendirir", () => {
    const prior = [{ role: "user", text: "Soru sorma." }, invitation] as VoiceHistoryTurn[];
    const turns = messages("İvme nedir?", prior);
    expect(turns[0]?.content).toContain("takip sorusu ekleme");
    expect(turns.at(-2)?.role).toBe("assistant");
    for (const options of [{ uncertain: ["hız"] }, { imageDataUrl: "data:image/png;base64,AA==" }, { grounding: "KAYNAK" }]) {
      for (const request of ["Hızı anlat.", "Evet."]) {
        const result = messages(request, [invitation], options);
        expect(result.at(-2)?.content).toBe("grounding" in options ? "KAYNAK" : invitation.text);
      }
    }
  });
});

it("4.7 • aynı konuyu gerekçesi onaylanan öğrenciye tekrar sormaz, tahmini kavrama saymaz", () => {
  const history: VoiceHistoryTurn[] = [
    { role: "assistant", text: "Sabit hacimde kütle artarsa yoğunluk ne olur?" },
    { role: "user", text: "Yoğunluk artar çünkü aynı hacimde daha fazla kütle var." },
    { role: "assistant", text: "Doğru, hacim sabitken kütleyle birlikte artar." },
  ];
  const ask = (rows: VoiceHistoryTurn[]) => messages("Yoğunluğu anlat.", rows).at(-2)?.content;
  expect(ask(history)).toContain("yeniden soru sorma");
  for (const text of ["Devam et.", "Anladım.", "Galiba yoğunluk artar çünkü kütle artıyor.", "Artar."]) {
    expect(ask([history[0], { role: "user", text }, history[2]])).toContain("tek kısa davet sorusu");
  }
  expect(ask([history[0], history[1], {role:"assistant", text:"Doğru değil."}])).toContain("tek kısa davet sorusu");
  expect(messages("Mitozu anlat.", history).at(-2)?.content).toContain("tek kısa davet sorusu");
});
