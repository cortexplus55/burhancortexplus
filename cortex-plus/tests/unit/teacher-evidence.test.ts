import { describe, expect, it } from "vitest";
import type { SectionCheck } from "@/lib/learning/teaching-standards";
import { gradeLessonSectionCheck, gradeSectionCheck, lessonCheckResults, scoreLessonFromAnswers } from "@/lib/learning/lesson-play";
import { gradeAgainstExpected } from "@/lib/learning/check-question";

function question(key: string): SectionCheck {
  return { type: "explain", prompt: "Bağlantıyı açıkla.", explanation: key + ".", expectedPoints: [key] };
}

const cases: string[][] =
[
 ["Fizik","Kuvvet ivmeyi değiştirir","Kuvvet ivmeyi değiştirir.","İvme kuvveti değiştirir."],
 ["Coğrafya","Yükselti arttıkça basınç azalır","Yükselti arttıkça basınç azalır.","Yükselti arttıkça basınç artar."],
 ["Biyoloji","Işık enerji sağlar","Bitki gereken enerjiyi ışıktan alır.","Su enerji sağlar."],
 ["Kimya","Asit proton verir","Asit proton verir.","Asit proton alır."],
 ["Tarih","Birinci el kaynak","Birinci el kaynak.","Birinci el kaynak değil."],
 ["Geometri","Karenin dört kenarı eşittir","Karenin dört kenarı eşit.","Karenin iki kenarı eşittir."],
 ["Bilgisayar","Kuyruk ilk gireni önce çıkarır","Kuyruk ilk gireni önce çıkarır.","Kuyruk son gireni önce çıkarır."],
 ["Türkçe","Özne işi yapar","Özne işi yapar.","Özne işi yapmaz."],
 ["İngilizce","The river feeds the lake","The river feeds the lake.","The lake feeds the river."],
 ["Ekonomi","Talep artar","Talep artar.","Talep artar ama azalır."],
 ["Mantık","P → Q","P → Q","Q → P"],
 ["Müzik","Ölçü üç vuruşludur","Ölçü üç vuruşlu.","Ölçü dört vuruşludur."],
 ["Edebiyat","Anlatıcı birinci kişidir","Anlatıcı birinci kişi.","Anlatıcı üçüncü kişidir."],
 ["Matematik","x = −7","x = -7","x = 7"],
 ["Astronomi","Dünya Güneş etrafında döner","Dünya Güneş etrafında döner.","Güneş Dünya etrafında döner."],
 ["İstatistik","Ortanca uç değerlere dayanıklıdır","Ortanca uç değerlere dayanıklı.","Ortanca uç değerlere dayanıklı değildir."]
];

describe("Derslerde ilk yanıt ve öğrenme kanıtı", () => {
  it.each(cases)("%s • özneyi, işareti, yüklemi ve yönü korur", (_topic, key, yes, no) => {
    const check = question(key);
    check.prompt = "Bu bağlantıyı açıkla. " + (_topic === "Biyoloji" ? "Bitki nereden alır?" : "");
    expect(gradeSectionCheck(check, { text: yes }).correct).toBe(true);
    expect(gradeSectionCheck(check, { text: no }).correct).toBe(false);
    const lesson = { sections: [{ check }] };
    expect(lessonCheckResults(lesson, { lessonAnswers: { 0: { text: no } } }).some(r => r.correct)).toBe(false);
    expect(scoreLessonFromAnswers(lesson, { lessonAnswers: { 0: { text: yes } } })).toEqual({ score: 1, total: 1, retried: 0 });
  });
  it.each(["Neden?", "Emin değilim", "İpucu verir misin?", "İkisini karıştırıyorum.", "Bilmiyorum", "Açıklar mısın"])(
    "ipuçlarını, notu ve gizli cevabı açmaz • %s", text => {
      const lesson = { sections: [{ heading: "Başlık", body: "Açıklama", check: question("Gizli cevap") }] };
      const answers = { lessonAnswers: { 0: { text } } };
      const result = gradeLessonSectionCheck(lesson, 0, { text }, "primary", "tr");
      expect(result).toEqual({ unmeasured: true, correct: false, message: expect.any(String) });
      expect(JSON.stringify(result)).not.toContain("Gizli");
      expect(scoreLessonFromAnswers(lesson, answers)).toEqual({ score: 0, total: 0, retried: 0 });
      expect(lessonCheckResults(lesson, answers)).toEqual([]);
    });
  it("tek bir tam ölçüt iki ölçüte yetmez ve yeni bir ölçüt tahmin edilmez", () => {
    const check = { ...question("Gözlem"), expectedPoints: ["Basınç artar", "Hacim azalır"] };
    expect(gradeSectionCheck(check, { text: "Hacim azalır ve basınç artar." }).correct).toBe(true);
    expect(gradeSectionCheck(check, { text: "Hacim azalır" }).unmeasured).toBe(true);
    expect(gradeSectionCheck(check, { text: "Basınç artar ve basınç artar" }).correct).toBe(false);
  });
  it("doğru sonuçla sunulan geçersiz gerekçeye ve eksik birime başarı yazmaz", () => {
    const check: SectionCheck = { type: "numerical", prompt: "4 kitaba 6 lira ödüyorum. 8 kitap kaç lira?", answer: "12", explanation: "Miktar iki katına çıkar." };
    expect(gradeSectionCheck(check, { text: "12 çünkü ikisini de ikiyle çarptım" }).correct).toBe(true);
    for (const text of ["12 çünkü tahmin ettim", "12 çünkü ikisini de üçle çarptım", "12 mi?", "12 g"]) {
      expect(gradeSectionCheck(check, { text }).unmeasured).toBe(true);
    }
    const unit = { ...check, answer: "12 TL" };
    expect(scoreLessonFromAnswers({ sections: [{ check: unit }] }, { lessonAnswers: {0: {text: "12"}} }).total).toBe(0);
    expect(gradeSectionCheck(unit, {text: "12 TL"}).correct).toBe(true);
    expect(gradeSectionCheck({ ...check, answer: "8³" }, { text: "512" }).correct).toBe(true);
  });
  it("sohbette ara soruyu, metindeki ilk sayıyı veya cevap parçasını doğru saymaz", () => {
    const expected = { kind: "arithmetic" as const, answer: "12" };
    expect(gradeAgainstExpected("1", expected)).toBe("yanlis");
    expect(gradeAgainstExpected("12 değil", expected)).toBe("belirsiz");
    expect(gradeAgainstExpected("12 neden olmuyor?", expected)).toBe("belirsiz");
    expect(gradeAgainstExpected("On iki", expected)).toBe("dogru");
    expect(gradeAgainstExpected("ipucu", { kind: "limiting", answer: "A" })).toBe("belirsiz");
  });
});

describe("Yön, sayısal kesinlik ve simge", () => {
  it.each([["1923","1915"], ["250","251"], ["1000 TL","1005 TL"], ["0.001 mol","0 mol"], ["0.002 A","−0.002 A"]])(
    "tam sonuç %s iken %s doğru kabul edilmez", (answer, text) => {
      expect(gradeSectionCheck({ type: "numerical", prompt: "Sonuç kaçtır?", answer, explanation: "Sayı ve birim" }, { text }).correct).toBe(false);
    });
  it.each([["%25", "Yüzde yirmi beş"], ["5 m","beş metre"], ["0,25", "sıfır virgül yirmi beş"], ["2⁻²","0,25"]])(
    "%s farklı biçimde ifade edilebilir", (answer, text) => {
      expect(gradeSectionCheck({ type: "numerical", prompt: "Sonuç kaçtır?", answer, explanation: "Sayı ve birim" }, { text }).correct).toBe(true);
    });
  it.each([["10 MW","10 mW"], ["1 M","1 m"], ["CO","Co"], ["X → Y","Y → X"]])("simgede %s ile %s ayrıdır", (key, text) => {
    expect(gradeSectionCheck(question(key), { text }).correct).toBe(false);
  });
  it.each([["H₂O","H2O"], ["A → B","B ← A"], ["x < y","y > x"], ["Ankara","Ankara’dır."]])(
    "eşdeğer ifade %s ile %s", (key, text) => {
      expect(gradeSectionCheck(question(key), { text }).correct).toBe(true);
    });
  it("iki bağımsız gözlem nedensellik kanıtlamaz", () => {
    const check = { ...question("Gözlemler"), expectedPoints: ["Güneş doğar", "Hava aydınlanır"] };
    expect(gradeSectionCheck(check, { text: "Güneş doğar çünkü hava aydınlanır." }).unmeasured).toBe(true);
  });
  it("sohbetin anahtarını başka bir yargıda geçirmek başarı sayılmaz", () => {
    const key = { kind: "limiting" as const, answer: "H2" };
    expect(gradeAgainstExpected("H₂.", key)).toBe("dogru");
    expect(gradeAgainstExpected("H2 değil.", key)).toBe("belirsiz");
    expect(gradeAgainstExpected("O2 sınırlayıcıdır, H2 artandır.", key)).toBe("belirsiz");
    expect(gradeAgainstExpected("Co", { ...key, answer: "CO" })).not.toBe("dogru");
  });
});
