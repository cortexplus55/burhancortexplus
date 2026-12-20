import { describe, expect, it } from "vitest";
import { gradeSectionCheck, scoreLessonFromAnswers, sealSectionCheck } from "@/lib/learning/lesson-play";

// Öğrencinin tam yanıtı, anlık kontrol ve kayıttan yeniden hesaplama.
// Kayıtlı alternatif, haricî değerlendirici veya onay haritası kullanılmaz.
const lessons = [
  {
    check: {
      type: "explain" as const,
      prompt: "Bir oyuncak araba düz yolda sabit süratle gidiyor. Eşit sürelerde aldığı yollar ve bu sırada süratinin değeri hakkında ne söylenebilir?",
      expectedPoints: ["Eşit zaman aralıklarında eşit yollar alır.", "Süratinin değeri değişmez."],
      explanation: "Sabit süratli hareket boyunca sürat aynıdır. Araba her saniye bir önceki saniyedeki kadar yol alır.",
    },
    right: "Her saniye aynı mesafeyi geçiyor, sürat göstergesi aynı sayıda duruyor.",
    wrong: "Her saniye daha uzun yol alıyor ve sürati artıyor.",
    partial: "Sürat göstergesinde sayı hep aynı kalır.",
    swapped: "Her saniye aynı mesafeyi geçiyor, yakıt göstergesi aynı sayıda duruyor.",
  },
  {
    check: {
      type: "explain" as const,
      prompt: "Bir dikdörtgenin kısa kenarı sabitken uzun kenarı iki katına çıkarsa alan ve çevre nasıl değişir?",
      expectedPoints: ["Alan iki katına çıkar.", "Çevre artar ama iki katına çıkmaz."],
      explanation: "İki uzun kenarın toplamı iki katına çıkarken iki kısa kenarın toplamı aynıdır.",
    },
    right: "Alan eskisinin iki misli olur. Çevre de büyür ama eski çevrenin iki katından az kalır.",
    wrong: "Alan iki katına çıkar ve çevre de tam iki katına çıkar.",
    partial: "Alan ikiye katlanır.",
    swapped: "Alan eskisinin iki misli olur. Çevre de büyür ama eski alanın iki katından az kalır.",
  },
  {
    check: {
      type: "explain" as const,
      prompt: "Kapalı bir teraryumda karanlık başlayınca yeşil bitkinin fotosentezi ve solunumu ne olur?",
      expectedPoints: ["Fotosentez durur", "Solunum devam eder"],
      explanation: "Fotosentez ışık ister. Hücresel solunum karanlıkta da sürer.",
    },
    right: "Işık kesilince fotosentez yapamaz ama solunum yapmayı sürdürür.",
    wrong: "Işık kesilince fotosentez yapamaz, solunum yapmayı da bırakır.",
    partial: "Karanlıkta fotosentez yapamaz.",
    swapped: "Su kesilince fotosentez yapamaz ama solunum yapmayı sürdürür.",
  },
  {
    check: {
      type: "explain" as const,
      prompt: "Bir harita 1:100.000 ölçekli. Haritadaki 2 cm gerçekte kaç kilometredir ve gerçek 5 km haritada kaç santimetredir?",
      expectedPoints: ["2 cm gerçekte 2 km", "5 km haritada 5 cm"],
      explanation: "Bu ölçekte her santimetre bir kilometreyi temsil eder.",
    },
    right: "İlki iki kilometreye karşılık gelir, ikinci uzaklığı beş santim çizerim.",
    wrong: "İlki iki kilometreye karşılık gelir, ikinci uzaklığı beş metre çizerim.",
    partial: "İlk uzaklık iki kilometredir.",
    swapped: "İlki beş santime karşılık gelir, ikinci uzaklığı iki kilometre çizerim.",
  },
  {
    check: {
      type: "explain" as const,
      prompt: "İki grubun ortalama puanı ayrı ayrı 60. Birinci grupta 10, ikincide 30 kişi var. Birlikte kaç kişi olurlar ve birleşik ortalama nedir?",
      expectedPoints: ["Toplam 40 kişi", "Birleşik ortalama 60 puan"],
      explanation: "Toplam puan 2400’dür. 40 kişiye bölünce kişi başına 60 puan düşer.",
    },
    right: "Kırk kişilik bir grup olur ve ortalama yine altmış.",
    wrong: "Kırk kişilik bir grup olur ve ortalama yüz yirmi.",
    partial: "Toplam kırk kişi eder.",
    swapped: "Altmış kişilik bir grup olur ve ortalama yine kırk.",
  },
];

describe("Anlık değerlendirme ile ders bitiş puanı aynı kanıta dayanır", () => {
  for (const { check, right, wrong, partial, swapped } of lessons) {
    const score = (text: string) => scoreLessonFromAnswers({ sections: [{ check }] }, {
      lessonAnswers: { 0: { text } },
    });

    it("öğrencinin iki yargısı tek bölüm puanı getirir · " + check.expectedPoints[0], () => {
      expect(sealSectionCheck(check)).toEqual({ type: "explain", prompt: check.prompt });
      expect(gradeSectionCheck(check, { text: right })).toMatchObject({ correct: true, pointMatches: [true, true] });
      expect(score(right)).toEqual({ score: 1, total: 1, retried: 0 });
    });

    it("değişen özne, yön, koşul veya birim tam puan getirmez · " + check.expectedPoints[0], () => {
      for (const text of [wrong, swapped, right + " " + wrong, partial + " " + partial]) {
        const mark = gradeSectionCheck(check, { text });
        expect(mark.correct, text).toBe(false);
        expect(score(text), text).toEqual(mark.unmeasured
          ? { score: 0, total: 0, retried: 0 }
          : { score: 0, total: 1, retried: 1 });
      }
    });

    it("eksik cevap veya yardım isteği anahtarı açmaz ve paydaya girmez · " + check.expectedPoints[0], () => {
      for (const text of [partial, "İpucu verir misin?", "Bu soruyu geç.", "Galiba " + right]) {
        const mark = gradeSectionCheck(check, { text });
        expect(mark, text).toMatchObject({ correct: false, unmeasured: true });
        expect(mark.expectedPoints).toBe(undefined);
        expect(mark.explanation).toBe(undefined);
        expect(score(text)).toEqual({ score: 0, total: 0, retried: 0 });
      }
    });
  }

  it("kaydedilen beş yanıtı tekrar açınca ilk puan hesabını korur", () => {
    const lesson = { sections: lessons.map(({ check }) => ({ check })) };
    const lessonAnswers = Object.fromEntries(lessons.map(({ right }, i) => [i, { text: right }]));
    const restored = JSON.parse(JSON.stringify({ lessonAnswers }));
    expect(scoreLessonFromAnswers(lesson, restored)).toEqual({ score: 5, total: 5, retried: 0 });
    const edited = { ...lessonAnswers, 2: { text: lessons[2].partial }, 4: { text: "İpucu verir misin?" } };
    expect(scoreLessonFromAnswers(lesson, { lessonAnswers: edited })).toEqual({ score: 3, total: 3, retried: 0 });
    expect(scoreLessonFromAnswers(lesson, restored)).toEqual({ score: 5, total: 5, retried: 0 });
  });
});
