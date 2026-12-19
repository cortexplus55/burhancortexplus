import { describe, expect, it } from "vitest";
import { gradeSectionCheck, sealSectionCheck, scoreLessonFromAnswers } from "@/lib/learning/lesson-play";
import { sectionCheckSchema, teachingStandardConstraints } from "@/lib/learning/teaching-standards";

describe("Serbest anlatım ve ipucu", () => {
  const check = sectionCheckSchema.parse({
    type: "explain", prompt: "Bir eserin temposu bize ne anlatır?",
    expectedPoints: ["Tempo, eserin çalınma hızını belirtir."],
    acceptedPhrasings: [["Eseri ne hızda çalacağımızı gösterir.", "Parçanın hızı."]],
    explanation: "Aynı eseri daha hızlı çaldığında temposu yükselir.",
  });
  it("eşdeğer ifadeyi dersle saklar ve yalnız sunucuda kullanır", () => {
    expect(teachingStandardConstraints("lesson")).toContain("acceptedPhrasings");
    expect(sealSectionCheck(check)).toEqual({ type: "explain", prompt: check.prompt });
    const text = "Eseri ne hızda çalacağımızı gösterir";
    expect(gradeSectionCheck(check, { text }).correct).toBe(true);
    expect(gradeSectionCheck(check, { text: text + " ve sesin yüksekliğidir." }).correct).toBe(false);
    expect(scoreLessonFromAnswers({ sections: [{ check }] }, { lessonAnswers: { 0: { text } } })).toMatchObject({ total: 1, score: 1 });
    const untrusted = { text: "Gürültü", acceptedPhrasings: [["Gürültü"]] };
    expect(gradeSectionCheck(check, untrusted).correct).toBe(false);
    expect(sectionCheckSchema.parse({ ...check, acceptedPhrasings: 7 }).acceptedPhrasings).toBeUndefined();
    expect(gradeSectionCheck({ ...check, acceptedPhrasings: [["Gürültü"], []] }, untrusted).correct).toBe(false);
  });
  it("sayısal karşıtlığı alternatif anahtarda da reddeder", () => {
    const item = { ...check, expectedPoints: ["Toplam 32 adet"], acceptedPhrasings: [["Toplam 12 adet"]] };
    expect(gradeSectionCheck(item, { text: "Toplam 12 adet" }).correct).toBe(false);
  });
  it.each([
    ["Çap, yarıçapın iki katıdır.", "Yarıçap, çapın yarısı kadar.", "Yarıçap, çapın iki katıdır."],
    ["Gelir, giderin üç katıdır.", "Gider gelirin üçte biri.", "Gider gelirin yarısı."],
    ["Maliyet azalır.", "Maliyet azalıyor.", "Maliyet artıyor."],
    ["Aynı tür kutuplar birbirini iter.", "Aynı tür kutuplar birbirini itiyor.", "Aynı tür kutuplar birbirini çeker."],
    ["Kırmızı ve sarı karışınca turuncu oluşur.", "Sarı boyaya kırmızı katarsam turuncu elde ederim.", "Sarı boyaya kırmızı katarsam mor elde ederim."],
  ])("anlamı değiştiren ek, sonuç veya yön • %s", (expected, yes, no) => {
    const item = { ...check, prompt: "Bu bağlantıyı açıkla. Boya karışımında hangi tonu elde ederiz?", expectedPoints: [expected], acceptedPhrasings: undefined };
    expect(gradeSectionCheck(item, { text: yes }).correct).toBe(true);
    expect(gradeSectionCheck(item, { text: no }).correct).toBe(false);
  });
  it("ipucunu soru köküne göre değiştirir, anahtarı göstermez", () => {
    const help = (prompt: string) => gradeSectionCheck({ ...check, prompt }, { text: "Bilmiyorum" });
    expect(help("İkisi arasında nasıl bir ilişki var?").message).toContain("iki kavramı");
    expect(help("Bu neden gerçekleşti?").message).toContain("yol açtı");
    expect(help("Sıcaklık nasıl değişir?").message).toContain("hangi yönde");
    expect(help(check.prompt)).toEqual({ correct: false, unmeasured: true, message: expect.any(String) });
  });
});
