import type { LessonV3 } from "@/lib/learning/lesson-v3";
import type { SourceDocRef } from "@/lib/learning/source-preview";

/**
 * Yalnız test fikstürü (29 Kasım 2026, Özel Ders Hocası Yükseltmesi): yeni ritimle yazılmış örnek ders. Elle yazıldı
 * (model çağrısı yok): sezgisel çapa ("Şöyle düşün:"), tahtada çözümlü örnek (her adımın "neden"i), hocanın fısıldadığı
 * sınav tuzağı, yanlış şıkta koçluk. Ürün koduna girmez; birim ve uçtan uca testler okur.
 */
export const TUTOR_SAMPLE_LESSON = {
  format: 3,
  title: "Katı Basıncı",
  overview: "Aynı ağırlık bir yerde iz bırakır, başka yerde bırakmaz. Farkı yaratan şey temas alanıdır.",
  objective: "Kuvvet ve temas alanından basıncı hesaplayıp alan değişince basıncın nasıl değiştiğini söyleyebilmek.",
  screens: [
    {
      heading: "Basınç neye bağlı?",
      concept: "Basıncın tanımı",
      lead: "Aynı kuvvet, farklı alan.",
      blocks: [
        {
          type: "check",
          check: {
            type: "trueFalse",
            prompt: "Aynı tuğla hangi yüzü üstüne konursa konsun zemine aynı basıncı yapar.",
            options: ["Doğru", "Yanlış"],
            answerIndex: 1,
            explanation:
              "Bu fikre kapılman çok doğal, tuğlanın ağırlığı değişmiyor. Ama basınç kuvvetin yayıldığı alana da bakar; dar yüzü üstüne konunca aynı ağırlık daha küçük alana biner.",
            corrected: "Tuğla en dar yüzü üstündeyken zemine en büyük basıncı yapar.",
          },
        },
        {
          type: "text",
          text: "**Basınç**, birim alana düşen dik kuvvettir. Ağırlık aynı kalsa bile temas alanı küçüldükçe basınç büyür; alan büyüdükçe küçülür.",
        },
      ],
    },
    {
      heading: "Basıncı hesapla",
      concept: "Basınç formülü",
      lead: "Kuvveti alana böl.",
      blocks: [
        {
          type: "text",
          text: "Şöyle düşün: Karda botla yürürken ayağın gömülür; aynı ağırlıkla kar ayakkabısı giyince gömülmezsin. Ağırlığın aynı, ama yayıldığı alan büyüdü. Basınç tam olarak bunu ölçer: kuvvetin ne kadar alana yayıldığını.",
        },
        {
          type: "formula",
          formula: {
            title: "Basınç",
            expression: "$P = \\dfrac{F}{A}$",
            symbols: [
              { symbol: "P", meaning: "basınç (Pa)" },
              { symbol: "F", meaning: "yüzeye dik kuvvet (N)" },
              { symbol: "A", meaning: "temas alanı (m²)" },
            ],
          },
        },
        {
          type: "example",
          example: {
            prompt: "Ağırlığı 600 N olan bir öğrenci, toplam tabanı 0,03 m² olan ayakkabılarla duruyor. Zemine yaptığı basınç kaç Pa'dır?",
            givens: ["F = 600 N", "A = 0,03 m²"],
            unknown: "Zemine yapılan basınç (P)",
            steps: ["P = F / A yazıyoruz.", "P = 600 / 0,03", "P = 20 000 Pa"],
            reasons: [
              "Basınç kuvvetin alana bölünmesiyle bulunur; iki değer de elimizde.",
              "Değerleri SI biriminde yerleştiriyoruz: N bölü m² doğrudan Pa verir.",
              "Bölmeyi yapıyoruz; alan küçük olduğu için sonuç büyük çıkıyor.",
            ],
            result: "20 000 Pa",
            solution: "P = F / A = 600 / 0,03 = 20 000 Pa",
          },
        },
        {
          type: "exam_trap_card",
          trap: {
            title: "Kuvvet aynı, basınç farklı",
            wrong: "Ağırlık değişmediyse basınç da değişmez.",
            right: "Ağırlık aynıyken temas alanı küçülürse basınç artar.",
            tell: "Kökte alan değişiyorsa sen kuvvete değil alana bak.",
          },
        },
        {
          type: "check",
          check: {
            type: "mcq",
            prompt: "Ağırlığı aynı kalan bir cismin zemine temas alanı yarıya inerse zemine yaptığı basınç nasıl değişir?",
            options: ["İki katına çıkar", "Yarıya iner", "Değişmez", "Dört katına çıkar", "Sıfır olur"],
            answerIndex: 0,
            explanation: "P = F / A: F sabitken A yarıya inince P iki katına çıkar.",
            optionWhy: [
              "Kuvvet aynı, alan yarıya indi; bölmenin sonucu iki katına çıkar.",
              "Bu şıkka gitmen çok anlaşılır, alanla basıncı aynı yönde düşündün; ama alan paydada, küçülünce basınç büyür.",
              "Ağırlık değişmediği için basıncın da sabit kalacağını düşünmek doğal; ama basınç ağırlığı alana böler ve alan değişti.",
              "Kareyle ilişki kurmak cazip gelir; ama alan bir kez yarıya iniyor, basınç da bir kez iki katına çıkıyor.",
              "Cisim hâlâ zemine değiyor; temas sürdükçe basınç sıfır olmaz.",
            ],
          },
        },
      ],
    },
  ],
  commonMistake: {
    claim: "Ağırlık aynıysa basıncın da aynı kalacağını düşünmek.",
    correction: "Basınç ağırlığı temas alanına böler; alan küçülürse basınç artar.",
  },
  summary: ["Basınç birim alana düşen dik kuvvettir: P = F / A.", "Kuvvet sabitken alan küçülürse basınç artar."],
} as unknown as LessonV3;

/** Konunun kaynakları: PDF, slayt ve el yazısı defter fotoğrafı (karma yükleme). Kimlikler yer tutucu. */
export const TUTOR_SAMPLE_SOURCES: SourceDocRef[] = [
  { id: "11111111-1111-4111-8111-111111111111", name: "Ders notu.pdf", pages: "s.3–4", pageList: [3, 4] },
  { id: "22222222-2222-4222-8222-222222222222", name: "Basınç slaytları.pptx", pages: "s.2", pageList: [2] },
  { id: "33333333-3333-4333-8333-333333333333", name: "Defter fotoğrafı.jpg", pages: "s.1", pageList: [1] },
];
