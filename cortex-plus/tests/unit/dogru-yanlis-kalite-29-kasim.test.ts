import { describe, expect, it } from "vitest";
import {
  sameStatementFrame,
  tautologicalExplanation,
  TF_CORRECTION_PREFIX,
  trueFalseExplanation,
  wordOrderSwap,
} from "@/lib/learning/true-false-quality";
import {
  TRUE_FALSE_QUALITY_RULE,
  trueFalseFrameFull,
  trueFalseStructureIssues,
  trueFalseSystem,
  trueFalseVerifySystem,
  type TrueFalseItem,
} from "@/lib/learning/teacher-practice";

/*
  29 Kasım 2026 canlı denetim: Doğru/Yanlış'ta "✏️ Doğrusu: …" satırı iki kez basıldı; tablonun üç satırı üç kopya
  önerme oldu; iki sözcüğün yeri değiştirilip "Yanlış" denildi; açıklama önermeyi tekrar ediyordu. Örnekler yapay.
*/

const wrong = (over: Partial<TrueFalseItem>): TrueFalseItem => ({
  text: "Isı, cisimler arasında yalnız kütle farkı olduğunda akar.",
  correct: false,
  correctedStatement: "Isı, cisimler arasında sıcaklık farkı olduğunda akar",
  explanation: "Moleküllerin ortalama kinetik enerjisi farkı, enerjiyi yüksek sıcaklıktan düşük sıcaklığa taşır.",
  misconceptionTag: "ısı akış yönü",
  ...over,
});

const prefixCount = (text: string) => (text.match(/Doğrusu/giu) ?? []).length;

describe("'✏️ Doğrusu' tek kez", () => {
  const variants = [
    "✏️ Doğrusu: Isı, cisimler arasında sıcaklık farkı olduğunda akar. Kinetik enerji farkı bunu belirler.",
    "✏ Doğrusu: Isı, cisimler arasında sıcaklık farkı olduğunda akar. Kinetik enerji farkı bunu belirler.",
    "**Doğrusu:** Isı, cisimler arasında sıcaklık farkı olduğunda akar. Kinetik enerji farkı bunu belirler.",
    "Doğrusu şu: Isı, cisimler arasında sıcaklık farkı olduğunda akar. Kinetik enerji farkı bunu belirler.",
    "DOĞRUSU: Isı, cisimler arasında sıcaklık farkı olduğunda akar. Kinetik enerji farkı bunu belirler.",
    "Kinetik enerji farkı bunu belirler. ✏️ Doğrusu: Isı, cisimler arasında sıcaklık farkı olduğunda akar.",
  ];

  for (const explanation of variants) {
    it(`modelin girişi tanınır: ${explanation.slice(0, 24)}…`, () => {
      const out = trueFalseExplanation(wrong({ explanation }));
      expect(prefixCount(out)).toBe(1);
      expect(out.startsWith(TF_CORRECTION_PREFIX)).toBe(true);
      expect(out).toContain("Kinetik enerji farkı bunu belirler");
    });
  }

  it("idempotent: kaydedilmiş açıklama ekranda yeniden geçince değişmez", () => {
    const once = trueFalseExplanation(wrong({ explanation: variants[2]! }));
    expect(trueFalseExplanation(wrong({ explanation: once }))).toBe(once);
  });

  it("eski çift kayıt ekranda teklenir", () => {
    const stored =
      "✏️ Doğrusu: Isı, cisimler arasında sıcaklık farkı olduğunda akar. Doğrusu: Isı, cisimler arasında sıcaklık farkı olduğunda akar. Kinetik enerji farkı bunu belirler.";
    const out = trueFalseExplanation(wrong({ explanation: stored }));
    expect(prefixCount(out)).toBe(1);
    expect(out.match(/sıcaklık farkı olduğunda/gu)).toHaveLength(1);
  });

  it("girişsiz açıklamaya doğru hâl tek girişle eklenir; cümle ortasındaki 'doğrusu' sözüne dokunulmaz", () => {
    const out = trueFalseExplanation(wrong({ explanation: "Bu önermenin doğrusu: enerji farkıdır, yön oradan gelir." }));
    expect(out.startsWith(`${TF_CORRECTION_PREFIX} Isı, cisimler arasında sıcaklık farkı olduğunda akar.`)).toBe(true);
    expect(out).toContain("Bu önermenin doğrusu: enerji farkıdır");
  });

  it("doğru önermeye dokunulmaz", () => {
    const item = { ...wrong({}), correct: true, explanation: "Kinetik enerji farkı enerjiyi taşır." };
    expect(trueFalseExplanation(item)).toBe("Kinetik enerji farkı enerjiyi taşır.");
  });
});

describe("ucuz ters çevirme reddedilir", () => {
  it("aynı sözcükler, yalnız sıra değişmiş", () => {
    expect(
      wordOrderSwap(wrong({ text: "Isı, soğuk cisimden sıcak cisme akar.", correctedStatement: "Isı, sıcak cisimden soğuk cisme akar" })),
    ).toBe(true);
    expect(wordOrderSwap(wrong({ text: "Mitokondri, ATP'yi oluşturur.", correctedStatement: "ATP, mitokondriyi oluşturur" }))).toBe(true);
    expect(
      wordOrderSwap(wrong({ text: "Talep artınca fiyat düşer.", correctedStatement: "Fiyat artınca talep düşer" })),
    ).toBe(true);
  });

  it("kavramı değiştiren gerçek yanılgı reddedilmez", () => {
    expect(wordOrderSwap(wrong({}))).toBe(false);
    expect(
      wordOrderSwap(wrong({ text: "Kan basıncı arteriyollerde en yüksektir.", correctedStatement: "Kan basıncı aortta en yüksektir" })),
    ).toBe(false);
  });

  it("yapı denetimi ters çevirmeyi ve döngüsel açıklamayı yazara geri gönderir", () => {
    const swap = wrong({ text: "Mitokondri, ATP'yi oluşturur.", correctedStatement: "ATP, mitokondriyi oluşturur" });
    expect(trueFalseStructureIssues(swap).join(" ")).toMatch(/yalnız sıra değişmiş/);
    const loop = wrong({ explanation: "Isı, cisimler arasında sıcaklık farkı olduğunda akar." });
    expect(trueFalseStructureIssues(loop).join(" ")).toMatch(/neden\?/);
  });
});

describe("döngüsel açıklama", () => {
  it("önermeyi ya da doğru hâlini tekrar eden açıklama döngüseldir", () => {
    expect(tautologicalExplanation(wrong({ explanation: "✏️ Doğrusu: Isı, cisimler arasında sıcaklık farkı olduğunda akar." }))).toBe(true);
    expect(
      tautologicalExplanation({
        text: "Fotosentez kloroplastta gerçekleşir.",
        correct: true,
        explanation: "Fotosentez kloroplastta gerçekleşir, bu doğrudur.",
      }),
    ).toBe(true);
  });

  it("mekanizmayı veren açıklama geçer", () => {
    expect(tautologicalExplanation(wrong({}))).toBe(false);
  });
});

describe("kalıp tekrarı", () => {
  const rows = [
    "Sodyumun kandaki normal değeri 135 mEq/L'dir.",
    "Potasyumun kandaki normal değeri 3,5 mEq/L'dir.",
    "Kalsiyumun kandaki normal değeri 8,5 mg/dL'dir.",
  ];

  it("tablonun satırlarını aynı kalıpla soran önermeler aynı kalıptır", () => {
    expect(sameStatementFrame(rows[0]!, rows[1]!)).toBe(true);
    expect(sameStatementFrame(rows[0]!, "Böbrek, sodyumu süzer ve geri emer.")).toBe(false);
  });

  it(`setteki ${2} önerme bu kalıptaysa üçüncüsü kabul edilmez`, () => {
    const kept = rows.slice(0, 2).map((text) => ({ text }));
    expect(trueFalseFrameFull({ text: rows[2]! }, kept)).toBe(true);
    expect(trueFalseFrameFull({ text: rows[2]! }, kept.slice(0, 1))).toBe(false);
  });
});

describe("yazar ve denetçi aynı kuralı okur", () => {
  it("TRUE_FALSE_QUALITY_RULE iki istemde de aynen", () => {
    expect(trueFalseSystem("document")).toContain(TRUE_FALSE_QUALITY_RULE);
    expect(trueFalseVerifySystem("document")).toContain(TRUE_FALSE_QUALITY_RULE);
    for (const phrase of ["KALIP TEKRARI YOK", "DAĞILIM", "UCUZ TERS ÇEVİRME YOK", "AÇIKLAMA NEDEN SÖYLER"]) {
      expect(TRUE_FALSE_QUALITY_RULE).toContain(phrase);
    }
  });
});
