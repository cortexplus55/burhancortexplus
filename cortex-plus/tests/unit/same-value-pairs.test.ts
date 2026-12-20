import { describe, expect, it } from "vitest";
import { parseMeaning } from "@/lib/learning/answer-meaning";
import { explainEvidence } from "@/lib/learning/response-evidence";
import { provesPolarityPair } from "@/lib/learning/meaning-polarity";

const cases = [
  {
    question: "Birim zamanda sabit sayıda işlem yapan bir bilgisayarda iş yükü iki katına çıkıyor. Toplam çalışma süresi ve saniyede yapılan işlem sayısı nasıl değişir?",
    source: "Toplam süre iş sayısının sabit işlem hızına bölünmesiyle bulunur.",
    criteria: ["Toplam süre iki katına çıkar.", "Saniyedeki işlem sayısı değişmez."],
    parts: ["İşin bitmesi iki misli uzun sürer", "bilgisayar bir saniyede yine aynı sayıda işlem yapar"],
    join: " ama ",
    mutations: [
      ["İşin", "Molanın"], ["iki misli", "üç misli"], ["uzun", "kısa"], ["bilgisayar", "telefon"],
      ["saniyede", "dakikada"], ["bir saniyede", "iki saniyede"], ["işlem", "hata"], ["yapar", "yapmaz"],
    ],
  }, {
    question: "Bir üçgeni düzlemde yalnızca sağa öteledik. Kenar uzunlukları ve köşe noktalarının konumları ne oldu?",
    source: "Ötelemede bütün noktalar eşit uzaklıkta ve aynı yönde hareket eder. Şeklin boyutları korunur.",
    criteria: ["Kenar uzunlukları değişmez.", "Her köşe aynı miktarda sağa kayar."],
    parts: ["Üçgenin kenarları yine aynı uzunlukta", "Her bir köşe sağa eşit mesafe gidiyor"],
    join: ". ",
    mutations: [
      ["Üçgenin", "Dikdörtgenin"], ["kenarları", "yükseklikleri"], ["yine ", ""],
      ["uzunlukta", "uzunlukta değil"], ["köşe", "kenar"], ["Her bir", "Bir"], ["sağa", "sola"], ["eşit", "farklı"],
    ],
  }, {
    question: "Bir internet bağlantısında veri aktarım hızı iki katına çıkıyor. Aynı dosya indirilecek. Dosya boyutu ve indirme süresi nasıl değişir?",
    source: "İndirilen veri sabitken süre hızla ters orantılıdır.",
    criteria: ["Dosya boyutu değişmez", "İndirme süresi yarıya iner"],
    parts: ["Dosyanın büyüklüğü aynı kalır", "indirmek için öncekinden yarı kadar süre gerekir"],
    join: ", ",
    mutations: [
      ["Dosyanın", "Klasörün"], ["büyüklüğü", "uzantısı"], ["indirmek", "yüklemek"],
      ["kalır", "kalmaz"], ["yarı kadar", "iki kat"], ["yarı kadar", "üçte bir kadar"], ["süre", "veri"],
    ],
  }, {
    question: "Aynı sıvıya tamamen batırılan hacimleri eşit iki katı cisimden biri daha ağır. Kaldırma kuvvetleri ve cisimlerin kütleleri eşit midir?",
    source: "Yer değiştirilen sıvı aynı olduğundan kaldırma kuvveti eşit, ağırlıklar farklı olduğundan kütleler farklıdır.",
    criteria: ["Kaldırma kuvvetleri eşittir", "Kütleler farklıdır"],
    parts: ["İkisini de su aynı kuvvetle iter", "kütleleri aynı değil"],
    join: " ama ",
    mutations: [
      ["İkisini de", "Birini"], ["su", "hava"], ["iter", "çeker"], ["aynı kuvvetle", "farklı kuvvetle"],
      ["kütleleri", "hacimleri"], ["aynı değil", "de aynı"], ["aynı değil", "eşit"],
    ],
  },
];

describe("Değişmezlik ve farklılık için bağımsız kanıtlar", () => {
  for (const { question, source, criteria, parts, join, mutations } of cases) {
    const check = (quotes: string[], tail = "") => {
      const student = quotes.join(join) + "." + tail;
      const local = explainEvidence(student, criteria, question, source);
      const reader = parseMeaning({ student, question, criteria, source }, {
        clean: true, items: quotes.map((studentQuote, i) => ({
          relation: "same", studentQuote, referenceQuote: criteria[i],
        })),
      });
      return [local.kind === "correct", reader?.correct === true];
    };

    it("iki yargıyı bağımsız olarak doğrular · " + criteria[0], () => {
      expect(check(parts)).toEqual([true, true]);
      expect(provesPolarityPair(parts.join(join), [...criteria].reverse(), question, source)).toBe(true);
      expect(check(parts, " Aslında tam tersi.")).toEqual([false, false]);
    });

    it("okuyucu onaylasa da değiştirilen yargıyı kabul etmez · " + criteria[0], () => {
      for (const [from, to] of mutations) {
        const changed = parts.map(part => part.replace(from, to));
        expect(check(changed), changed.join(join)).toEqual([false, false]);
      }
    });
  }

  it("başka bir işlem ve katsayıda da birim süreyi ve özneyi korur", () => {
    const criteria = ["Dakikadaki baskı sayısı değişmez", "Toplam süre üç katına çıkar"];
    const prompt = "Sabit sayıda baskı yapan bir yazıcıda iş yükü üç katına çıktı. Ne olur?";
    const text = "Yazıcı bir dakikada yine aynı sayıda baskı yapıyor ve işin bitmesi üç misli uzun sürer.";
    expect(provesPolarityPair(text, criteria, prompt, "")).toBe(true);
    expect(provesPolarityPair(text, criteria, prompt.replace("yazıcıda", "makinede"), "")).toBe(false);
    expect(provesPolarityPair(text.replace("üç", "iki"), criteria, prompt, "")).toBe(false);
  });

  it("itme kuvvetini kaynak ve sorudaki ortama bağlar", () => {
    const { criteria, parts, join, source, question } = cases[3];
    const text = parts.join(join);
    expect(provesPolarityPair(text, criteria, question, source.replace("eşit,", "eşit değil,"))).toBe(false);
    expect(provesPolarityPair(text, criteria, question.replace("Aynı", "Farklı"), source)).toBe(false);
    expect(provesPolarityPair(text, criteria, question, "")).toBe(false);
  });
});
