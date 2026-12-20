import { describe, expect, it } from "vitest";
import { CHAT_NATURAL_VOICE, tutorSystemPrompt } from "@/lib/ai/teacher-tutor";
import { readTeacherDialogue } from "@/lib/teacher/dialogue-turn";
import { TUTOR_CONDUCT, tutorReply } from "@/lib/teacher/tutor-behavior";
import { buildVoiceInstructions, buildVoiceMessages } from "@/lib/tutor/realtime-instructions";

const history = [{ role: "assistant" as const, content: "Küçük kaptaki suyu büyük kaba döktük. Miktar değişti mi?" }];

describe("Öğrencinin isteğini yazılı ve sesli derste aynı anlama", () => {
  it.each([
    ["Hocam, bir saniye bekle.", "pause"],
    ["En son nerede kaldık?", "resume"],
    ["Anladım, teşekkürler.", "ack"],
    ["Teşekkürler, başka bir örnek ver.", "simpler"],
    ["Hocam hiç bilmiyorum.", "simpler"],
    ["Nereden başlayacağımı bilmiyorum.", "simpler"],
    ["Soru sormadan yoğunluğu öğretir misin?", "explain"],
    ["Basıncı açıklar mısın?", "explain"],
    ["Cevabı söylemeden yönlendir.", "hint"],
    ["Yok, ben hacmi sordum, bunu kastetmedim.", "repair"],
    ["Cevabımı değiştiriyorum, miktar aynı.", "correction"],
    ["Başka bir konuya geçelim, test istemiyorum.", "topic"],
  ])("%s", (message, expected) => {
    const chat = readTeacherDialogue(message, history);
    expect(chat?.cue).toBe(expected);
    expect(chat?.instruction).toContain("puan verme");
    const voice = buildVoiceMessages({
      instructions: "Ders", seedHistory: [], userText: message,
      history: history.map(({ role, content }) => ({ role, text: content })),
    });
    const spoken = readTeacherDialogue(message, history, "voice");
    expect(spoken?.cue).toBe(expected);
    expect(voice[0].content).toContain(spoken?.instruction);
    if (expected === "explain" && message === "Basıncı açıklar mısın?") {
      // Öğrenci anlatım istedi. Sesli derste örneğin ardından yol göster,
      // yazılı yanıtta ek soru sormama tercihine dokunma.
      expect(chat?.instruction).toContain("Yeni soru ekleme");
      expect(voice[0].content).toContain("bir sonraki adımı öner");
      expect(voice[0].content).not.toContain("Yeni soru ekleme");
    } else {
      expect(spoken?.instruction).toBe(chat?.instruction);
    }
    expect(voice.at(-1)).toEqual({ role: "user", content: message });
  });

  it("görsel veya ders sorusu varsa ilk turda öğrenciden aynı soruyu istemez", () => {
    for (const text of ["Nereden başlamalıyım?", "Hocam, yardım eder misin?", "Takıldım."]) {
      expect(readTeacherDialogue(text, [])?.cue).toBe("missing");
      expect(readTeacherDialogue(text, [], "text", true)?.cue).toBe("simpler");
    }
  });

  it("fotoğrafla gelen yardım talebini anlar, belirsiz seste duyduğunu önce doğrulatır", () => {
    const imageDataUrl = "data:image/png;base64,AA==";
    const userText = "Nereden başlamalıyım?";
    const input = { instructions: "Ders", seedHistory: [], history: [], userText, imageDataUrl };
    const messages = buildVoiceMessages(input);
    expect(messages[0].content).toContain(readTeacherDialogue(userText, [], "voice", true)?.instruction);
    expect(messages.at(-1)?.content).toEqual([
      { type: "text", text: userText }, { type: "image_url", image_url: { url: imageDataUrl } },
    ]);
    expect(buildVoiceMessages({ ...input, uncertain: ["Nereden"] })[0].content).toBe("Ders");
  });

  it("önceki yardım yetmeyince yöntem değiştirir ve soru sormama tercihini korur", () => {
    const context = [...history, { role: "user", content: "Soru sormadan anlat." },
      ...history, { role: "user", content: "Yapamadım." }, ...history];
    const turn = readTeacherDialogue("Hâlâ anlamadım.", context);
    expect(turn?.cue).toBe("retry");
    expect(turn?.instruction).toContain("takip sorusu ekleme");
    expect(readTeacherDialogue("Şimdi beni test et.", context)).toBeNull();
  });

  it("öğretmeni düzeltirken istenen ipucunda cevabı saklar", () => {
    const turn = readTeacherDialogue("Yanlış anladın. Sadece ipucu.", history);
    expect(turn?.cue).toBe("hint");
    expect(turn?.instruction).toContain("Reddettiği yorumu bırak");
    expect(turn?.instruction).toContain("Sonucu ve şıkkı söyleme");
  });

  it("kavram, tahmin, cevap ve açık çözüm isteğini başka bir komuta dönüştürmez", () => {
    for (const text of ["Zamir.", "Metindeki ipucu başlıktı.", "Tahtada iki kitap var.", "Bilmiyorum ama bence 3.",
      "Çözümü açıklar mısın?", "Bir saniye kaç milisaniye?", "Soru sorma tekniği nedir?", "İpucu istemiyorum, çözümü göster.", "Yeni konu istemiyorum."]) {
      expect(readTeacherDialogue(text, history), text).toBeNull();
    }
  });

  it("tek başına hakareti ve tekrarlanan anlamsız sözü gerçek sorudan ayırır", () => {
    const reply = (text: string, previous?: string) => tutorReply({ character: "bilge", text, previous });
    expect(reply("Sen salak mısın?")?.reply).toContain("Takıldığın");
    expect(reply("asdasd", "bla bla")?.reply).toContain("merak");
    expect(reply("asdasd")).toBeNull();
    expect(reply("Sen salak mısın? Suyu neden tarttık?")).toBeNull();
    expect(reply("Bana aptal diyorlar.")).toBeNull();
    expect(reply("“Sen kimsin?” cümlesindeki özne ne?")).toBeNull();
    expect(reply("QWERTY", "bla bla")).toBeNull();
    expect(reply("Sen kimsin? Hacim nedir?")?.remaining).toBe("Hacim nedir?");
  });

  it("anlatım, eksik cevap ve konu dışı isteğe ortak rehberlik sağlar", () => {
    for (const prompt of [CHAT_NATURAL_VOICE, buildVoiceInstructions({ prep: null, moderationV2: true }),
      tutorSystemPrompt({ mode: "general", passages: [] })]) {
      expect(prompt).toContain("Açıklama isteğini yeni bir teste çevirme");
      expect(prompt).toContain("Öğrenci soru istemiyorsa dur");
      expect(prompt).toContain("çözümü vermeden derse dönmeyi öner");
    }
    expect(TUTOR_CONDUCT).toContain("varsa asıl soruyu yanıtla");
    expect(TUTOR_CONDUCT).toContain("Öğrenci isterse farklı bir örnekle");
  });
});

it("ders etiketi, duraklatma, ipucu ve geçiş isteğini gölgelemez", () => {
  expect(readTeacherDialogue("[Matematik] Dur.", [])?.cue).toBe("pause");
  expect(readTeacherDialogue("[Dil ve Anlatım] Bir ipucu.", [])?.cue).toBe("hint");
  expect(readTeacherDialogue("[Fizik] Bu soruyu geç.", [])?.cue).toBe("skip");
  expect(readTeacherDialogue("[Biyoloji] 12", [])).toBeNull();
  expect(readTeacherDialogue("[0, 1] aralığında dur.", [])).toBeNull();
});
