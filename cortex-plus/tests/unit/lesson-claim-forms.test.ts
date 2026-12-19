import { describe, expect, it } from "vitest";
import { explainEvidence, needsClarification } from "@/lib/learning/response-evidence";

describe("Açık anlatımda özne, birim ve yön", () => {
  it.each([
    [["Özne Selin’dir.", "Nesne kitaptır."], "Kitap nesne, Selin ise özne.", "Selin nesne, kitap ise özne."],
    [["Süre yarıya düşer.", "Hız iki katına çıkar."], "Hız ikiye katlanır ve süre yarısı olur.", "Hız ikiye katlanır ve süre çeyreği olur."],
    [["Uzunluk 15 metredir", "Süre 3 saniyedir"], "Süre üç saniye ve uzunluk 15 m", "Süre üç dakika ve uzunluk 15 m"],
    [["Yol on kilometredir", "Miktar 4 mililitredir"], "Yol 10 km ve miktar 4 mL", "Yol 10 km ve miktar 4 ML"],
    [["Maliyet üç katına çıkar", "Gelir yarıya iner"], "Gelir yarısına iner, maliyet üç misli olur", "Gelir yarısına iner, maliyet üç kat artar"],
    [["Hacim artar", "Basınç artar"], "Hacim artıyor, basınç da yükselir", "Hacim düşüyor, basınç da yükselir"],
    [["Yazar İpek’tir", "Yönetmen Cem’dir"], "İpek yazar, Cem yönetmen", "Cem yazar, İpek yönetmen"],
    [["Hareket 6 saniyedir", "Mesafe 2 kilometredir"], "Mesafe 2 km, hareket 6 s", "Mesafe 2 km, hareket -6 s"],
  ] as [string[], string, string][])("iki bilgiyi birlikte denetler · %s", (keys, right, wrong) => {
    expect(explainEvidence(right, keys).kind).toBe("correct");
    for (const text of [wrong, right + " ama emin değilim", right + " veya " + wrong, right + ". " + wrong]) {
      expect(explainEvidence(text, keys).kind).not.toBe("correct");
    }
  });
  it("anahtarın koşul, birim ve büyüklüğünü değiştirmez", () => {
    for (const [key, guess] of [
      ["Yol eksi beş metredir", "Yol 5 m"], ["Kütle 10 gramdır", "Kütle 10 kg"],
      ["Sıcaklık 10 derecedir", "Sıcaklık 10 K"], ["Ücret dört katına çıkar", "Ücret dörtte bire düşer"],
      ["Sadece yazın talep artar", "Talep artıyor"], ["Toplam maliyet yarıya iner", "Maliyet yarısı kalır"],
      ["Kuvvet 12 N", "Kuvvet 12 n"], ["Yol 2 kilometredir", "Yol 2 km değil"],
    ]) expect(explainEvidence(guess, [key]).kind).not.toBe("correct");
  });
  it("tereddüt ve yardımı ölçüme almaz", () => {
    for (const text of ["Nereden başlayayım", "Yapamadım", "Yardımcı olur musun", "Cevabı verme"]) {
      expect(needsClarification(text)).toBe(true);
    }
  });
});

it("eş zamanlı iki değişimde özneler ayrı ayrı doğrulanır", () => {
  const points = ["Hız artar", "Süre azalır"];
  expect(explainEvidence("Süre düşerken hız yükselir", points).kind).toBe("correct");
  for (const text of ["Süre düşerken", "Hız düşerken süre yükselir", "Süre düşerken hız yükselmez", "Süre düşerken zaman artar"]) {
    expect(explainEvidence(text, points).kind).not.toBe("correct");
  }
});

it("kayıtlı yanıt iki ölçüte kopyalandığında aynı açıklamayla tam puan alınamaz", () => {
  const points = ["Cam ışığı geçirir", "Bakır elektrik iletir"];
  const first = "Işık camdan geçer";
  for (const text of [first, ...points]) {
    const alternatives = [[text], [text + "."]];
    expect(explainEvidence(text + ". " + text, points, "", "", { alternatives }).kind).not.toBe("correct");
    expect(explainEvidence(points.join(". "), points, "", "", { alternatives }).kind).toBe("correct");
  }
});
