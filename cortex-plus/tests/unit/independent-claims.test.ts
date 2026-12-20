import { describe, expect, it } from "vitest";
import { explainEvidence } from "@/lib/learning/response-evidence";

describe("Bir yanıttaki bağımsız değişimler", () => {
  const points = ["Basınç artar", "Hacim azalır"];
  it.each([
    "Basınç yükseliyor ve hacim düşüyor.",
    "Hacimde azalma olur. Basınç yükselir.",
    "Hacim azalır, basınçta artış görülür.",
  ])("ölçütleri tam cümleler halinde eşler · %s", text => {
    expect(explainEvidence(text, points)).toEqual({ kind: "correct", matched: [true, true] });
  });

  it("yalnızca öğrencinin söylediği kısmı doğrular", () => {
    expect(explainEvidence("Hacim düşer.", points)).toEqual({ kind: "clarify", matched: [false, true] });
    expect(explainEvidence("Hacim düşer, basınç yükselir ve kütle aynı kalır.", [...points, "Kütle değişmez"]))
      .toEqual({ kind: "correct", matched: [true, true, true] });
  });

  it.each([
    "Hacim yükselir, basınç düşer.", "Basınç yükselir, basınç artar.",
    "Hacim düşer çünkü basınç yükselir.", "Hacim düşer, basınç yükselir ama bazen azalır.",
    "Hacim düşer, basınç yükselmez.", "Galiba hacim düşer ve basınç yükselir.",
    "Hacim düşer, basınç yükselir mi?", "Hacim düşer, yükselir.",
    "Hacim düşer, basınç 5 kPa yükselir.", "Hacim düşer, sadece gaz basıncı artar.",
  ])("yön kaybı, tekrar, ek iddia veya tereddüt başarı sayılmaz · %s", text => {
    expect(explainEvidence(text, points).kind).toBe("clarify");
  });

  it("değişimi niceliğe göre yorumlar ve aynı ölçütü iki kez onaylamaz", () => {
    expect(explainEvidence("Süre kısalır ve gün sayısı çoğalır.", ["Süre azalır", "Gün sayısı artar"]).kind).toBe("correct");
    expect(explainEvidence("İrtifa alçalıyor ve mesafe uzuyor.", ["İrtifa azalır", "Mesafe artar"]).kind).toBe("correct");
    expect(explainEvidence("Süre alçalır ve hacim düşer.", ["Süre azalır", "Hacim azalır"]).kind).toBe("clarify");
    expect(explainEvidence("Basınç yükselir ve basınç yükselir.", ["Basınç artar", "Basınç yükselir"]).kind).toBe("clarify");
  });

  it("kayıtlı sayıyı, birimi ve koşulu düşürmez", () => {
    for (const point of ["Basınç 5 kPa artar", "Sıcaklık artarsa basınç artar", "Dış basınç artar"]) {
      expect(explainEvidence("Hacim düşer, basınç yükselir.", [point, points[1]]).kind).toBe("clarify");
    }
  });
});
