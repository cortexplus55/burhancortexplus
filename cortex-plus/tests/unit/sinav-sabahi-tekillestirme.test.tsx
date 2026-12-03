// @vitest-environment jsdom
/**
 * Sınav sabahı kâğıdında tek tekrar defteri (1 Aralık 2026, ürün sahibi): Formül Özeti, konu kartları ve "En çok
 * yanıldığın noktalar" birbirinden bağımsız toplanıyor ve yalnız birebir aynı metni eliyordu; aynı bağıntı başka cümleyle
 * yazılınca ya da hem özette hem konu kartında geçince tekrar oluşuyordu. Kural ders bağımsız: çekirdek formül (boşluk,
 * noktalama, büyük harf, yazım biçimi ve çevreleyen cümleden arındırılmış) ya da aynı çıkarım bir kez basılır; farklı formül
 * asla birleşmez. Örnekler üç ayrı dersten (fizik, kimya, iktisat) ve matematikten.
 */
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { buildCramSheet, dedupeFormulaCards, makeCramLedger } from "@/lib/learning/cram-sheet";
import { formulaCore, formulaRelationKeys } from "@/lib/text/math-normalize";
import { readLessonV3, type LessonV3 } from "@/lib/learning/lesson-v3";
import { CramSheetView, cramFilterCounts } from "@/components/parity/cram-sheet-view";

afterEach(() => cleanup());

const lesson = (title: string, blocks: unknown[]): LessonV3 =>
  readLessonV3({ format: 3, title, screens: [{ heading: title, blocks }] })!;
const formula = (title: string, expression: string, symbols?: { symbol: string; meaning: string }[]) => ({
  type: "formula",
  formula: { title, expression, ...(symbols ? { symbols } : {}) },
});
const note = (body: string, tone: "remember" | "exam" | "warn" = "remember") => ({
  type: "note",
  note: { title: tone === "exam" ? "Sınav ipucu" : "Akılda tut", body, tone },
});

const sameKey = (left: string, right: string) => expect(formulaRelationKeys(left)).toEqual(formulaRelationKeys(right));
const otherKey = (left: string, right: string) => expect(formulaRelationKeys(left)).not.toEqual(formulaRelationKeys(right));

/** Kâğıdın bütün basılan metinleri (özet, hoca uyarıları, bölümler, yanılgılar). */
function printed(sheet: ReturnType<typeof buildCramSheet>): string[] {
  return [
    ...sheet.teacherRules,
    ...sheet.formulas.map((row) => row.text),
    ...sheet.sections.flatMap((section) => section.items.map((row) => row.text)),
    ...sheet.weakSpots.map((row) => row.text),
  ];
}

describe("çekirdek formül anahtarı: yazım ve cümleden bağımsız", () => {
  it("fizik: LaTeX kesri, düz yazım, cümle içi ve Türkçe ek aynı anahtara iner", () => {
    sameKey("P = F / A", "P = \\frac{F}{A}");
    sameKey("P = F / A", "$P = \\dfrac{F}{A}$");
    sameKey("P = F / A", "Basınç P = F / A ile hesaplanır.");
    sameKey("P = F / A", "P = F/A'dır.");
    sameKey("v = Δx / Δt", "v = \\frac{\\Delta x}{\\Delta t}");
    sameKey("v = Δx / Δt", "v = ∆x/∆t (m/s)");
    sameKey("P = h · d · g", "P = h \\cdot d \\cdot g");
    sameKey("P = h × d × g", "Sıvı basıncı P = h·d·g formülüyle bulunur");
  });

  it("kimya: gaz yasası ve molarite, çarpı / boşluk / birim notu farkıyla aynı", () => {
    sameKey("PV = nRT", "P·V = n·R·T");
    sameKey("PV = nRT", "İdeal gaz denklemi P V = n R T ile yazılır.");
    sameKey("M = n / V", "M = \\frac{n}{V}");
    sameKey("M = n / V", "Molarite M = n / V (mol/L)");
  });

  it("iktisat ve matematik: sözcüklü formül, alt/üst simge, kök ve bileşik kesir", () => {
    sameKey("Kâr = Gelir − Gider", "Kâr = Gelir - Gider olarak bulunur.");
    sameKey("Pₙ = P₀ · (1 + i)ⁿ", "P_{n} = P_0 \\times (1 + i)^{n}");
    sameKey("√(a²) = |a|", "\\sqrt{a^2} = |a|");
    sameKey("x = (a + b) / c", "x = \\frac{a+b}{c}");
    sameKey("Süre = toplam yol / hız", "Süre = toplam yol / hız ile bulunur.");
    // Bir satırda iki bağıntı iki anahtardır; bağlaç ayırır.
    expect(formulaRelationKeys("A = πr² ve Ç = 2πr")).toEqual([...formulaRelationKeys("A = π·r²"), ...formulaRelationKeys("Ç = 2·π·r")]);
  });

  it("farklı formül asla aynı anahtara inmez", () => {
    otherKey("P = F / A", "P = h · d · g");
    otherKey("M = n / V", "c = n / V");
    otherKey("a + b = c", "x + b = c");
    otherKey("F = m · a", "F = m / a");
    otherKey("Kâr = Gelir − Gider", "Kâr = Gelir + Gider");
    otherKey("P = 1 atm", "P = 1 bar");
  });

  it("çevreleyen cümle anahtara girmez, çağırana düz sözcük olarak kalır; sağ yanı sayı olan bağıntı değerdir", () => {
    const core = formulaCore("Basınç P = F / A ile hesaplanır.");
    expect(core.relations).toEqual([{ key: "p=f/a", value: false }]);
    expect(core.prose).toEqual(["basinc", "hesaplanir"]);
    expect(formulaCore("Δ = 0 ise iki eşit kök vardır.").relations[0]!.value).toBe(true);
  });
});

describe("tek defter, tek sıra: Hoca uyarıları → Formül Özeti → konu bölümleri → yanıldığın noktalar", () => {
  it("fizik: özette duran formül hiçbir konu kartında ikinci kez çıkmaz; başka cümleyle yazılmışı da", () => {
    const sheet = buildCramSheet({
      topics: [
        { key: "kati", label: "Katı basıncı" },
        { key: "sivi", label: "Sıvı basıncı" },
      ],
      lessons: [
        {
          topicKey: "kati",
          lesson: lesson("Katı basıncı", [
            formula("Katı basıncı", "P = \\frac{F}{A}"),
            note("Yüzey alanı küçüldükçe basınç artar."),
          ]),
        },
        {
          topicKey: "sivi",
          lesson: lesson("Sıvı basıncı", [
            formula("Sıvı basıncı", "P = h \\cdot d \\cdot g"),
            note("P = F / A"),
            note("Sıvı basıncı kabın şekline bağlı değildir.", "exam"),
          ]),
        },
      ],
      examPoints: [{ topicKey: "sivi", points: ["Basınç P = F / A ile hesaplanır.", "Sıvı basıncı P = h·d·g formülüyle bulunur."] }],
    });
    expect(sheet.formulas.map((row) => row.text)).toEqual(["P = \\frac{F}{A}", "P = h \\cdot d \\cdot g"]);
    const sectionText = sheet.sections.flatMap((section) => section.items.map((row) => row.text));
    expect(sectionText.some((text) => formulaRelationKeys(text).length > 0)).toBe(false);
    expect(sectionText).toEqual(["Yüzey alanı küçüldükçe basınç artar.", "Sıvı basıncı kabın şekline bağlı değildir."]);
    // İki konunun da satırı kâğıtta (özette ya da bölümde): kapsam tam.
    expect(sheet.coverage).toEqual({ covered: 2, total: 2 });
  });

  it("kimya: aynı gaz yasası iki konuda ve sınav maddesinde tek kart; molarite tek kart; sembol açıklamalı kart kalır", () => {
    const sheet = buildCramSheet({
      topics: [
        { key: "gaz", label: "Gazlar" },
        { key: "cozelti", label: "Çözeltiler" },
      ],
      lessons: [
        { topicKey: "gaz", lesson: lesson("Gazlar", [formula("İdeal gaz denklemi", "PV = nRT"), note("Sabit sıcaklıkta basınç artınca hacim azalır.")]) },
        {
          topicKey: "cozelti",
          lesson: lesson("Çözeltiler", [
            formula("İdeal gaz denklemi", "P·V = n·R·T"),
            formula("Molarite", "M = n / V"),
            formula("Molarite", "M = \\frac{n}{V}", [{ symbol: "M", meaning: "molar derişim" }]),
            note("Derişim arttıkça çözünen tanecik sayısı artar."),
          ]),
        },
      ],
      examPoints: [{ topicKey: "cozelti", points: ["İdeal gaz denklemi P V = n R T ile yazılır.", "Molarite M = n / V (mol/L)."] }],
    });
    const texts = sheet.formulas.map((row) => row.text);
    expect(texts).toHaveLength(2);
    expect(texts[0]).toBe("PV = nRT");
    // Bağıntısı aynı iki karttan sembol açıklaması olan kalır (bilgi kaybı yok).
    expect(texts[1]).toBe("M = \\frac{n}{V} — M: molar derişim");
    const all = printed(sheet);
    expect(all.filter((text) => formulaRelationKeys(text).includes(formulaRelationKeys("PV = nRT")[0]!))).toHaveLength(1);
    expect(all.filter((text) => formulaRelationKeys(text).includes(formulaRelationKeys("M = n / V")[0]!))).toHaveLength(1);
  });

  it("iktisat: aynı formül başka cümleyle düşer; formülün ötesinde çıkarım yazan satır kalır", () => {
    const inference = "Kâr = Gelir − Gider olduğundan gider artınca kâr azalır.";
    const sheet = buildCramSheet({
      topics: [
        { key: "kar", label: "Kâr ve maliyet" },
        { key: "arz", label: "Arz" },
      ],
      lessons: [
        { topicKey: "kar", lesson: lesson("Kâr", [formula("Kâr", "Kâr = Gelir − Gider"), note("Kâr = Gelir - Gider olarak bulunur.")]) },
        { topicKey: "arz", lesson: lesson("Arz", [note(inference, "exam"), note("Fiyat yükselince arz edilen miktar artar.")]) },
      ],
    });
    expect(sheet.formulas.map((row) => row.text)).toEqual(["Kâr = Gelir − Gider"]);
    const all = printed(sheet);
    expect(all).not.toContain("Kâr = Gelir - Gider olarak bulunur.");
    expect(all).toContain(inference);
  });

  it("değer/koşul bağıntısı (sağ yanı sayı): anlamı cümlede, iki farklı cümle ikisi de kalır", () => {
    const first = "x = 0 ise kesir tanımsızdır.";
    const second = "x = 0 ise ifade en küçük değerini alır.";
    const sheet = buildCramSheet({ topics: [{ key: "m", label: "Fonksiyonlar" }], lessons: [], examPoints: [{ topicKey: "m", points: [first, second] }] });
    const all = printed(sheet);
    expect(all).toContain(first);
    expect(all).toContain(second);
  });

  it("aynı adlı ama farklı formül birleşmez (P = F/A / P = h·d·g)", () => {
    const fa = { title: "Basınç", text: "P = F / A" };
    const hdg = { title: "Basınç", text: "P = h · d · g" };
    expect(dedupeFormulaCards([fa, hdg]).kept).toEqual([fa, hdg]);
    const sheet = buildCramSheet({
      topics: [{ key: "b", label: "Basınç" }],
      lessons: [{ topicKey: "b", lesson: lesson("Basınç", [formula("Basınç", "P = F / A"), formula("Basınç", "P = h · d · g")]) }],
    });
    expect(sheet.formulas.map((row) => row.text)).toEqual(["P = F / A", "P = h · d · g"]);
  });

  it("hoca uyarısında duran kural konu kartında ikinci kez çıkmaz", () => {
    const sheet = buildCramSheet({
      topics: [{ key: "h", label: "Serbest düşme" }],
      lessons: [{ topicKey: "h", lesson: lesson("Serbest düşme", [note("g = 10 m/s² alınız.", "exam"), note("Hava direnci yoksa bütün cisimler aynı ivmeyle düşer.")]) }],
      teacherRules: ["Hesaplarda g = 10 m/s² alınacaktır."],
    });
    expect(sheet.teacherRules).toEqual(["Hesaplarda g = 10 m/s² alınacaktır."]);
    expect(printed(sheet)).not.toContain("g = 10 m/s² alınız.");
  });

  it("yanıldığın noktalar: kâğıtta basılan tuzağın doğrusu ya da aynı kural ikinci kez çıkmaz; ayrı bilgi kalır", () => {
    const sheet = buildCramSheet({
      topics: [{ key: "k", label: "Kimyasal tepkimeler" }],
      lessons: [
        {
          topicKey: "k",
          lesson: lesson("Tepkimeler", [
            {
              type: "exam_trap_card",
              trap: { title: "Kütle", wrong: "Tepkimede toplam kütle azalır.", right: "Kapalı kapta tepkimede toplam kütle korunur." },
            },
          ]),
        },
      ],
      weakSpots: [
        { text: "Kapalı kapta tepkimede toplam kütle korunur.", topic: "Kimyasal tepkimeler" },
        { text: "Katalizör tepkimenin hızını artırır ama tepkimede harcanmaz.", topic: "Kimyasal tepkimeler" },
      ],
    });
    expect(sheet.weakSpots.map((spot) => spot.text)).toEqual(["Katalizör tepkimenin hızını artırır ama tepkimede harcanmaz."]);
  });

  it("defter: ilk geçen kalır, sayısı farklı bilgi ayrı kalır", () => {
    const ledger = makeCramLedger();
    expect(ledger.admit({ text: "10 m derinlikte basınç 1 atm artar ve dalgıç bunu hisseder." })).toBe(true);
    expect(ledger.admit({ text: "20 m derinlikte basınç 2 atm artar ve dalgıç bunu hisseder." })).toBe(true);
    expect(ledger.admit({ text: "10 m derinlikte basınç 1 atm artar ve dalgıç bunu da hisseder." })).toBe(false);
    expect(ledger.admit({ kind: "formula", text: "F = m · a" })).toBe(true);
    expect(ledger.admit({ kind: "formula", text: "F = m × a" })).toBe(false);
    expect(ledger.admit({ kind: "formula", text: "F = m / a" })).toBe(true);
  });
});

describe("bütün süzgeçler, A4 görünümü ve baskı aynı veriyi okur", () => {
  const sheet = buildCramSheet({
    topics: [{ key: "k", label: "Basınç" }],
    lessons: [
      {
        topicKey: "k",
        lesson: lesson("Basınç", [
          formula("Basınç", "P = F / A"),
          note("P = F/A"),
          { type: "exam_trap_card", trap: { title: "Alan", wrong: "Alan büyüyünce basınç artar.", right: "Alan büyüyünce basınç azalır." } },
        ]),
      },
    ],
  });

  it("özetteki formül 'Tümü'nde ve A4 önizlemesinde bir kez; 'Tümü' sayısı özeti de sayar", () => {
    expect(sheet.formulas).toHaveLength(1);
    expect(sheet.sections.flatMap((section) => section.items).some((row) => row.kind === "formula")).toBe(false);
    expect(cramFilterCounts(sheet).all).toBe(sheet.itemCount + sheet.formulas.length + sheet.weakSpots.length + sheet.teacherRules.length);
    const { container } = render(<CramSheetView sheet={sheet} prepTitle="Fizik" examDay={null} homeHref="/x" />);
    const count = () => container.querySelectorAll(".cp-cram-formula").length + container.querySelectorAll(".cp-cram-item--formula").length;
    expect(count()).toBe(1);
    fireEvent.click(screen.getByRole("button", { name: /A4 Kağıt Önizlemesi/ }));
    expect(count()).toBe(1);
    fireEvent.click(screen.getByRole("button", { name: /Formüller/ }));
    expect(count()).toBe(1);
  });

  it("yalnız formülü olan kâğıt boş sayılmaz", () => {
    const only = buildCramSheet({ topics: [{ key: "k", label: "Hız" }], lessons: [{ topicKey: "k", lesson: lesson("Hız", [formula("Hız", "v = x / t")]) }] });
    expect(only.itemCount).toBe(0);
    expect(only.formulas).toHaveLength(1);
    expect(only.empty).toBe(false);
  });
});
