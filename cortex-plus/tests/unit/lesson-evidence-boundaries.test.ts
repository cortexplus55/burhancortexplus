import { describe, expect, it } from "vitest";
import { gradeAgainstExpected } from "@/lib/learning/check-question";
import { gradeLessonSectionCheck, gradeNumericalAnswer, gradeSectionCheck, lessonCheckResults, scoreLessonFromAnswers } from "@/lib/learning/lesson-play";
import type { SectionCheck } from "@/lib/learning/teaching-standards";

const paired: SectionCheck = {
  type: "explain", prompt: "Talep ve maliyet nasıl değişir?",
  expectedPoints: ["Talep artar", "Maliyet azalır"], explanation: "Kaynakta kayıtlı iki ayrı gözlem.",
};
const lesson = { sections: [{ check: paired }] };

describe("Taslak ve ölçülen yanıt", () => {
  it("öğrencinin son metnini okur, tekrarları veya eski bir kararı eksik noktaya eklemez", () => {
    for (const text of ["Talep artar", "Talep artar", "Maliyet azalır"]) {
      const grade = gradeSectionCheck(paired, { text });
      expect(grade.clarification).toBe("partial");
      expect(JSON.stringify(grade)).not.toMatch(/expectedPoints|pointMatches|açıklama|artar|azalır/);
      const answers = { lessonAnswers: { 0: { text } }, __lessonMeaningV1: { 0: true } };
      expect(scoreLessonFromAnswers(lesson, answers)).toEqual({ score: 0, total: 0, retried: 0 });
      expect(lessonCheckResults(lesson, answers)).toEqual([]);
    }
    const completed = { lessonAnswers: { 0: { text: "Talep artar. Maliyet azalır." } } };
    expect(scoreLessonFromAnswers(lesson, completed)).toEqual({ score: 1, total: 1, retried: 0 });
    const changed = { lessonAnswers: { 0: { text: "Talep artar. Maliyet azalır ama maliyet artar." } } };
    expect(scoreLessonFromAnswers(lesson, changed).score).toBe(0);
  });

  it("eksik, kesirli veya geçersiz seçimle doğru şıkkı ve tekrar sorusunu açmaz", () => {
    const check: SectionCheck = { type: "mcq", prompt: "Hangi kavram bir zaman birimidir?",
      options: ["Dakika", "Metre"], answerIndex: 0, explanation: "Dakika bir zaman birimidir." };
    const quiz = { sections: [{ heading: "Birimler", body: "Zaman ve uzunluk.", check }] };
    for (const pick of [undefined, -1, 0.5, 2]) {
      const result = gradeLessonSectionCheck(quiz, 0, { pick }, "primary", "tr");
      expect(result?.unmeasured).toBe(true);
      expect(JSON.stringify(result)).not.toMatch(/answerIndex|explanation|retryCheck|Dakika/);
      expect(scoreLessonFromAnswers(quiz, { lessonAnswers: { 0: { pick } } }).total).toBe(0);
    }
    expect(gradeSectionCheck(check, { pick: 1 }).correct).toBe(false);
    expect(gradeSectionCheck(check, { pick: 0 }).correct).toBe(true);
    expect(gradeSectionCheck({ ...check, type: "trueFalse", options: undefined }, { pick: 0 }).correct).toBe(true);
  });
});

describe("Sayı ve birimin birlikte doğrulanması", () => {
  it.each([["10 MW", "10 mW"], ["7 ms", "7 m s"], ["3", "3 cm"]])(
    "%s için %s aynı sonuç değildir", (expected, text) => {
      expect(gradeNumericalAnswer(text, expected).correct).toBe(false);
      const check: SectionCheck = { type: "numerical", prompt: "Ölçümün sonucu nedir?", answer: expected,
        explanation: "Ölçüleri aynı birimle karşılaştır." };
      expect(gradeSectionCheck(check, { text }).unmeasured).toBe(true);
    });

  it("eksik birimi puanlamaz, simgeyi değiştirmeden bölüm çizgisinin etrafındaki boşluğu kabul eder", () => {
    const check: SectionCheck = { type: "numerical", prompt: "Koşucunun hızı nedir?", answer: "6 m/s",
      explanation: "Otuz metreyi beş saniyeye böl." };
    const missing = gradeSectionCheck(check, { text: "6" });
    expect(missing.clarification).toBe("partial");
    expect(JSON.stringify(missing)).not.toMatch(/m\/s|explanation|answer"/);
    expect(gradeSectionCheck(check, { text: "6 m / s" }).correct).toBe(true);
    expect(gradeSectionCheck(check, { text: "6 ms" }).unmeasured).toBe(true);
    const watts = { ...check, prompt: "Güç kaç MW olarak ölçüldü?", answer: "6" };
    expect(gradeSectionCheck(watts, { text: "6 mW" }).unmeasured).toBe(true);
    expect(gradeSectionCheck(watts, { text: "6 MW" }).correct).toBe(true);
    const speed = { ...check, prompt: "Hız kaç m/s olur?", answer: "6" };
    expect(gradeSectionCheck(speed, { text: "6 m" }).unmeasured).toBe(true);
    const count = { ...check, prompt: "Rafta kaç kitap var?", answer: "6" };
    expect(gradeSectionCheck(count, { text: "6 Kitap" }).correct).toBe(true);
  });

  it.each([["9007199254740992", "9007199254740993"], ["1", "1.0000000000000001"]])(
    "sohbet ve ders %s sonucuna yuvarlanan farklı sayıyı kabul etmez", (answer, text) => {
      expect(gradeAgainstExpected(text, { kind: "arithmetic", answer })).toBe("yanlis");
      expect(gradeNumericalAnswer(text, answer).correct).toBe(false);
    });

  it("ondalık ayıracı, baştaki artı işareti ve anlam taşımayan sıfırlar sonucu değiştirmez", () => {
    expect(gradeAgainstExpected("2,50", { kind: "arithmetic", answer: "+02.5" })).toBe("dogru");
    expect(gradeNumericalAnswer("2,50", "+02.5").correct).toBe(true);
  });
});
