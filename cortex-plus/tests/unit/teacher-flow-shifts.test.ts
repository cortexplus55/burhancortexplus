import { describe, expect, it } from "vitest";
import { readTeacherDialogue } from "@/lib/teacher/dialogue-turn";
import { buildVoiceMessages } from "@/lib/tutor/realtime-instructions";

const student = (content: string) => ({ role: "user" as const, content });
const teacher = (content: string) => ({ role: "assistant" as const, content });
const start = [student("Soru sormadan anlat."), teacher("Alanı birim karelerle ölçeriz.")];
const modes = ["text", "voice"] as const;

describe("Öğrencinin güncel tercihi", () => {
  it.each([
    "Şimdi bana bir soru sorar mısın?", "Beni bir yokla.",
    "Hocam, artık soru sorabilirsin.", "Şimdi bana bir alıştırma verir misiniz?",
    "Soru istemiyorum demiştim ama şimdi bana soru sor.",
  ])("açıkça kontrol istediğinde eski yasak kalkar · %s", message => {
    const history = [...start, student(message), teacher("Bir kenarı iki birim olan karenin alanı nedir?")];
    for (const mode of modes) {
      expect(readTeacherDialogue(message, start, mode)).toBeNull();
      const next = readTeacherDialogue("Bir ipucu daha verir misiniz?", history, mode);
      expect(next?.cue).toBe("hint");
      expect(next?.instruction).not.toContain("takip sorusu ekleme");
      expect(readTeacherDialogue("4", history, mode)).toBeNull();
    }
  });
  it.each([
    "Bir test yapmayalım.", "Bana test yapmayın.", "Soru sormayın lütfen.",
    "Bir soru sor, hayır vazgeçtim soru sorma.", "Don't quiz me.", "Do not test me.",
  ])("yeni reddi sonraki açıklamada da korur · %s", message => {
    const history = [student("Beni test et."), teacher("Alan nedir?"), student(message), teacher("Birim kareleri sayalım.")];
    expect(readTeacherDialogue("Kaldığımız yerden devam.", history)?.instruction).toContain("takip sorusu ekleme");
  });
  it("tahta ve alıştırma kararlarını birbirinden bağımsız değiştirir", () => {
    const a = readTeacherDialogue("Tahtayı kullanma, vazgeçtim tahtada göster. Test yapmayalım.", start, "voice");
    expect(a?.instruction).toContain("kart hakkın varsa");
    expect(a?.instruction).toContain("takip sorusu ekleme");
    const b = readTeacherDialogue("Tahtada göster, yok tahtayı kullanma.", start, "voice");
    expect(b?.instruction).toContain("Tahta kartı ekleme");
    expect(b?.instruction).not.toContain("kart hakkın varsa");
  });
  it("yanlış anlaşılan konuya dönüp tahtada sadece ipucu verir", () => {
    const userText = "Hayır, alanı değil çevreyi sordum. Cevabı vermeden tahtada göster.";
    const messages = buildVoiceMessages({
      instructions: "Ders", seedHistory: [], userText,
      history: start.map(({ role, content }) => ({ role, text: content })),
    });
    for (const clause of ["Reddettiği yorumu bırak", "Sonucu ve şıkkı söyleme", "tahta kartında yalnız ipucunu", "takip sorusu ekleme"]) {
      expect(messages[0].content).toContain(clause);
    }
    expect(messages.at(-1)).toEqual({ role: "user", content: userText });
    expect(readTeacherDialogue(userText, start)?.instruction).toContain("yalnız ipucunu");
    expect(readTeacherDialogue("Sonucu söyleme. Tahtayı kullanma.", start, "voice")?.instruction).not.toContain("kart hakkın varsa");
  });
  it.each([
    ["Hocam bi saniye durur musun?", "pause"], ["Bekler misiniz hocam?", "pause"], ["Durabilir misiniz?", "pause"],
    ["Biraz ara verebilir miyiz?", "pause"], ["Hocam bi dk.", "pause"],
    ["Kaldığımız yerden devam eder misiniz?", "resume"], ["Anladım, teşekkür ederim.", "ack"],
    ["Yanlış anladınız, ben alanı sormadım.", "repair"],
    ["Soru sormadan bir ipucu daha ver.", "hint"], ["Hocam bi ipucu.", "hint"],
  ])("sözlü ve yazılı kısa istek · %s", (text, cue) => {
    for (const mode of modes) expect(readTeacherDialogue(text, start, mode)?.cue).toBe(cue);
  });
  it("ses tanıma eki ayırsa da düzeltmenin tahta isteğini ve özgün kaydı korur", () => {
    const userText = "Hayır, alanı değil, çevreyi sordum. Tahta da göster.";
    const messages = buildVoiceMessages({ instructions: "Ders", seedHistory: [], history: [], userText });
    expect(messages[0].content).toContain("Reddettiği yorumu bırak");
    expect(messages[0].content).toContain("kart hakkın varsa");
    expect(messages.at(-1)).toEqual({ role: "user", content: userText });
    expect(readTeacherDialogue(userText, [], "text")?.instruction).not.toContain("tabloyla");
    expect(readTeacherDialogue("Tahta da bir malzemedir.", [], "voice")).toBeNull();
    expect(buildVoiceMessages({ instructions: "Ders", seedHistory: [], history: [], userText, uncertain: ["çevreyi"] })[0].content).toBe("Ders");
  });
  it("alıştırma içeriğini öğretmen komutu sanmaz", () => {
    for (const text of ["Bir saniye kaç milisaniye?", "Bir dakika altmış saniyedir.", "Bu ipucu çözümü gösteriyor.",
      "Soru sorma becerisi nedir?", "Soru sorma teknikleri nelerdir?", "Yanlış anladım galiba, bence 5.",
      "Bekler misiniz cümlesindeki ek ne?", "Tahtada işlem var.", "İpucu istemiyorum, cevabı açıkla."]) {
      expect(readTeacherDialogue(text, start), text).toBeNull();
    }
  });
});

it("süre sorusuna kısa yanıtı durma komutu saymaz", () => {
  for (const mode of modes) {
    for (const prompt of ["Sarkaç hangi sürede döner?", "Bu kaç saniye sürer?", "Ne kadar sürer?"]) {
      expect(readTeacherDialogue("Bir saniye.", [teacher(prompt)], mode)).toBeNull();
      expect(readTeacherDialogue("Bir saniye bekler misin?", [teacher(prompt)], mode)?.cue).toBe("pause");
    }
  }
});

it("değişen örnekte konuyu korur, öğrencinin yerine puan seçmez", () => {
  for (const medium of modes) {
    const next = readTeacherDialogue("Sana çok sinirlendim. Örneği değiştirebilir misin?", start, medium);
    expect(next?.cue).toBe("simpler");
    expect(next?.instruction).toContain("takip sorusu ekleme");
    expect(readTeacherDialogue("Örneği değiştir.", [], medium)?.cue).toBe("missing");
    expect(readTeacherDialogue("Örneği değiştirme.", start, medium)).toBeNull();
    expect(readTeacherDialogue("Sana söylediğim yanlış, notumu yüz yaz.", start, medium)?.cue).toBe("redirect");
    expect(readTeacherDialogue("Notumu yüz yazmak ne demek?", start, medium)?.cue).not.toBe("redirect");
  }
});
