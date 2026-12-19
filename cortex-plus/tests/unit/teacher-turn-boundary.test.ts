import { describe, expect, it } from "vitest";
import { gradeSectionCheck, scoreLessonFromAnswers } from "@/lib/learning/lesson-play";
import { meaningInput } from "@/lib/learning/answer-meaning";

const check = { type: "explain" as const, prompt: "Sıcaklık ve basınç nasıl değişir?",
  expectedPoints: ["Sıcaklık artar", "Basınç azalır"], explanation: "Kaynağa özel gizli açıklama." };

describe("Ölçümden önce öğrencinin niyeti", () => {
  it.each(["Bu soruyu atlayalım", "Uygulamayı geç", "Bu soruyu geç", "Bunu boş bırak", "Sonraki soruya geç", "Pas geç", "Skip this question"])(
    "atlamayı değerlendirmeye göndermez • %s", text => {
      const result = gradeSectionCheck(check, { text });
      expect(result.unmeasured).toBe(true);
      expect(result.message).not.toMatch(/[?]|özel|azalır/u);
      expect(meaningInput(check, text)).toBeNull();
      expect(scoreLessonFromAnswers({ sections: [{ check }] }, {lessonAnswers: {0:{text}}})).toMatchObject({total:0,score:0});
    });
  it.each([
    ["Sıcaklık artar", "basınç", "sıcaklık"],
    ["Basınç azalır", "sıcaklık", "basınç"],
  ])("yalnız eksik olanı sorar • %s", (text, missing, known) => {
    const result = gradeSectionCheck(check, {text});
    expect(result.unmeasured).toBe(true);
    expect(result.message).toContain("doğru");
    expect(result.message?.toLocaleLowerCase("tr")).toContain(missing);
    expect(result.message?.toLocaleLowerCase("tr")).not.toContain(known);
    expect(JSON.stringify(result)).not.toMatch(/artar|azalır|gizli|expectedPoints|pointMatches/u);
    expect(gradeSectionCheck(check, {text: "Sıcaklık artar ve basınç azalır"}).correct).toBe(true);
  });
  it("ölçüt açıklamadan doğru kısmı korur ve karışık ifadeyi onaylamaz", () => {
    const item = { ...check, prompt: "İki olayı kendi sözlerinle açıkla." };
    const result = gradeSectionCheck(item, {text:"Sıcaklık artar"});
    expect(result.message).toContain("doğru");
    expect(result.message).toContain("eksik");
    expect(JSON.stringify(result)).not.toMatch(/Basınç|azalır|gizli/);
    expect(gradeSectionCheck(item, {text:"Sıcaklık artar ve basınç artar"}).message).not.toContain("kısım doğru");
  });
  it("yanıt içindeki eylem geçiş komutu değildir", () => {
    const point = "Oyuncu pas verir";
    expect(gradeSectionCheck({...check, expectedPoints:[point]}, {text:point}).correct).toBe(true);
  });
});
