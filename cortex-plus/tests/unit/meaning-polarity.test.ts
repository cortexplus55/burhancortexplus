import { describe, expect, it } from "vitest";
import { parseMeaning } from "@/lib/learning/answer-meaning";
import { explainEvidence } from "@/lib/learning/response-evidence";
import { provesPolarityPair } from "@/lib/learning/meaning-polarity";

const cases = [
  {
    question: "Bir oyuncak araba düz yolda sabit süratle gidiyor. Eşit sürelerde aldığı yollar ve bu sırada süratinin değeri hakkında ne söylenebilir?",
    source: "Sabit süratli hareket boyunca sürat aynıdır. Araba her saniye bir önceki saniyedeki kadar yol alır.",
    criteria: ["Eşit zaman aralıklarında eşit yollar alır.", "Süratinin değeri değişmez."],
    quotes: ["Her saniye aynı mesafeyi geçiyor", "sürat göstergesi aynı sayıda duruyor"],
    join: ", ",
    bad: [
      ["Her saniye daha uzun yol alıyor", "sürat göstergesi aynı sayıda duruyor"],
      ["Her saniye aynı mesafeyi geçiyor", "yakıt göstergesi aynı sayıda duruyor"],
      ["Her saniye aynı mesafeyi geçiyor", "sürat göstergesi artıyor"],
    ],
  }, {
    question: "Bir dikdörtgenin kısa kenarı sabitken uzun kenarı iki katına çıkarsa alan ve çevre nasıl değişir?",
    source: "İki uzun kenarın toplamı iki katına çıkarken iki kısa kenarın toplamı aynıdır.",
    criteria: ["Alan iki katına çıkar.", "Çevre artar ama iki katına çıkmaz."],
    quotes: ["Alan eskisinin iki misli olur", "Çevre de büyür ama eski çevrenin iki katından az kalır"],
    join: ". ",
    bad: [
      ["Alan eskisinin iki misli olur", "Çevre de büyür ama eski alanın iki katından az kalır"],
      ["Alan eskisinin iki misli olur", "Çevre de büyür ama eski çevrenin üç katından az kalır"],
      ["Alan eskisinin iki misli olur", "Çevre de büyür ama eski çevrenin iki katından fazla olur"],
      ["Alan eskisinin iki misli olur", "Çevre küçülür ama iki katına çıkmaz"],
      ["Alan eskisinin iki misli olur", "Çevre iki katından az kalır"],
    ],
  }, {
    question: "Kapalı bir teraryumda karanlık başlayınca yeşil bitkinin fotosentezi ve solunumu ne olur?",
    source: "Fotosentez ışık ister. Hücresel solunum karanlıkta da sürer.",
    criteria: ["Fotosentez durur", "Solunum devam eder"],
    quotes: ["Işık kesilince fotosentez yapamaz", "solunum yapmayı sürdürür"],
    join: " ama ",
    bad: [
      ["Işık kesilince fotosentez yapamaz", "solunum yapmayı da bırakır"],
      ["Işık kesilince solunum yapamaz", "solunum yapmayı sürdürür"],
      ["Su kesilince fotosentez yapamaz", "solunum yapmayı sürdürür"],
    ],
  },
];

describe("Biçimi değişen olumsuzluk ve özne bağı", () => {
  for (const { question, source, criteria, join, quotes, bad } of cases) {
    const joinText = (parts: string[]) => parts.join(join) + ".";
    const reader = (parts: string[], student = joinText(parts)) =>
      parseMeaning({ question, source, criteria, student }, {
        clean: true, items: parts.map((studentQuote, i) => ({
          relation: "same", studentQuote, referenceQuote: criteria[i],
        })),
      });
    it("aynı anlamı yerel kuralla ve ayrı kanıtlarla tanır · " + criteria[0], () => {
      const text = joinText(quotes);
      expect(reader(quotes)?.correct).toBe(true);
      expect(explainEvidence(text, criteria, question, source).kind).toBe("correct");
      expect(provesPolarityPair(text, [...criteria].reverse(), question, source)).toBe(true);
      for (const extra of [text + " Ama tam tersi.", quotes[0], quotes[1], joinText([quotes[0], quotes[0]])]) {
        expect(explainEvidence(extra, criteria, question, source).kind).not.toBe("correct");
      }
    });
    it("okuyucu onaylasa bile ters, eksik veya yanlış özneye bağlanmış sözü puanlamaz · " + criteria[0], () => {
      for (const parts of bad) {
        expect(reader(parts), joinText(parts)).toBeNull();
        expect(explainEvidence(joinText(parts), criteria, question, source).kind).not.toBe("correct");
      }
    });
  }
  it("ölçüleri ve değişim katsayılarını başka öznelerde de korur", () => {
    const points = ["Maliyet üç katına çıkar", "Gelir artar ama iki katına çıkmaz"];
    const text = "Gelir artar fakat eskisinin iki katından küçük olur. Maliyet eskisinin üç misli olur.";
    expect(provesPolarityPair(text, points, "", "")).toBe(true);
    expect(provesPolarityPair(text.replace("üç", "iki"), points, "", "")).toBe(false);
    expect(provesPolarityPair(text.replace("Gelir", "Maliyet"), points, "", "")).toBe(false);
  });
  it("durma koşulu hem soruya hem kaynağa bağlıdır", () => {
    const text = "Elektrik kesilince üretim yapılamaz ama bakım devam eder.";
    const source = "Üretim için elektrik gerekir.";
    const question = "Elektrik kesilince ne olur?";
    const points = ["Üretim durur", "Bakım devam eder"];
    expect(provesPolarityPair(text, points, question, source)).toBe(true);
    expect(provesPolarityPair(text, points, question, "Üretim için su gerekir.")).toBe(false);
    expect(provesPolarityPair(text, points, "Elektrik varken ne olur?", source)).toBe(false);
  });
});
