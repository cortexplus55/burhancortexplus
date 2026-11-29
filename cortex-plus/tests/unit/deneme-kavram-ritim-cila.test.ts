import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { indexedSymbols, sameExamConcept } from "@/lib/learning/exam-concept";
import { selectDeliverable, semanticDuplicate, type DeliveryItem, type DeliverySlot } from "@/lib/learning/deliverable";
import { mockTopicScopeLine, scopeTopicBlock } from "@/lib/learning/mock-exam/create";
import { applyRhythmCompletion, rhythmCompletionUserPrompt, rhythmNeeds, validAnchor } from "@/lib/learning/tutor-rhythm-completion";
import { dedupeFormulaCards } from "@/lib/learning/cram-sheet";
import { endsAsQuestion, withQuestionMark } from "@/lib/learning/question-mark";
import { assembleFocusedPractice } from "@/lib/learning/focused-practice";
import type { LessonBlock, LessonV3 } from "@/lib/learning/lesson-v3";

/*
  29 Kasım 2026, 5 konulu canlı testin P1 maddeleri (ders bağımsız; örnekler farklı alanlardan):
  3) Yazılı denemede 5 konudan 2'şer soru planlandı; 2.–5. soru aynı sabiti soruyordu.
  4) Giriş derslerinde "Şöyle düşün:" 0/5, çözümlü örnekte "Neden?" 1/5 çıktı (kural istemde yumuşaktı).
  5) Sınav sabahı kâğıdında aynı formül hem birleşik hem tekil kartta; odaklı pratik köklerinde "?" yoktu.
*/

const item = (topicLabel: string, text: string, correct = "x"): DeliveryItem => ({
  topicLabel,
  type: "mcq",
  text,
  options: ["a", "b", "c", "d", correct],
  correctAnswers: [correct],
  sourceLabel: "s.1",
  oneConcept: true,
});

describe("yazılı deneme: aynı kavram/formül bir kez", () => {
  it("indisli sembol ve bağıntı kökten okunur; sözcük içindeki harf-rakam ve kimyasal formül sembol değildir", () => {
    expect([...indexedSymbols("Otonom değer X₀ artarsa denge ne olur?")]).toEqual(["x0"]);
    expect([...indexedSymbols("V_1 ve V2 hacimleri karşılaştırılırsa")]).toEqual(["v1", "v2"]);
    expect(indexedSymbols("H2O ve CO2 tepkimesinde").size).toBe(0);
    expect(indexedSymbols("Ünite 2 ve Soru 3").size).toBe(0);
    expect(sameExamConcept("C = C0 + cY ise C0 nedir?", "Bağımsız tüketim C0 0'a inerse ne olur?")).toBe(true);
    expect(sameExamConcept("F = m · a bağıntısında kütle iki katına çıkarsa?", "Aynı kuvvette F = m·a ise ivme?")).toBe(true);
    expect(sameExamConcept("Isı sığası nedir?", "Öz ısı hangi birimle ölçülür?")).toBe(false);
  });

  it("10 soruluk kâğıtta aynı sabiti soran ikinci, üçüncü, dördüncü soru kabul edilmez (yeri yeni kavramla dolar)", () => {
    const topics = ["Konu 1", "Konu 2", "Konu 3", "Konu 4", "Konu 5"];
    const slots: DeliverySlot[] = topics.flatMap((topicLabel) => [{ topicLabel, type: "mcq" }, { topicLabel, type: "mcq" }]);
    const drafts = [
      item("Konu 1", "Birinci kavramın tanımı hangisidir?"),
      item("Konu 1", "Otonom değer K0 artarsa sonuç ne olur?", "k1"),
      item("Konu 2", "K0 sıfır olursa eğrinin başlangıcı nerededir?", "k2"),
      item("Konu 2", "Y = K0 + bX doğrusunda K0 neyi gösterir?", "k3"),
      item("Konu 3", "K0 küçülürse denge değeri nasıl değişir?", "k4"),
      item("Konu 3", "Üçüncü konunun ikinci kavramı nedir?", "k5"),
      item("Konu 4", "Dördüncü konunun ilk kavramı hangisidir?", "k6"),
      item("Konu 4", "Dördüncü konunun ikinci kavramı hangisidir?", "k7"),
      item("Konu 5", "Beşinci konunun ilk kavramı hangisidir?", "k8"),
      item("Konu 5", "Beşinci konunun ikinci kavramı hangisidir?", "k9"),
    ];
    const verdict = selectDeliverable(slots, drafts, (draft) => draft);
    const symbolQuestions = verdict.delivered.filter((draft) => indexedSymbols(draft.text).has("k0"));
    expect(symbolQuestions).toHaveLength(1);
    // Yer kalmadı: eksik yerler dalgaya döner (yeni soru istenir).
    expect(verdict.deficits.length).toBe(3);
  });

  it("işaretsiz öğede (başka teslim yolları) davranış değişmez", () => {
    const left = { ...item("A", "K0 artarsa ne olur?"), oneConcept: undefined };
    const right = { ...item("B", "K0 sıfırsa ne olur?", "y"), oneConcept: undefined };
    expect(semanticDuplicate(left, right)).toBe(false);
  });

  it("konu başına üretim kâğıdın öbür konularını bilir; kaynak bloğu konunun bölümüne iner", () => {
    const topics = ["Isı ve sıcaklık", "Basınç", "Kaldırma kuvveti"];
    const line = mockTopicScopeLine("Basınç", topics);
    expect(line).toContain("«Isı ve sıcaklık»");
    expect(line).toContain("«Kaldırma kuvveti»");
    expect(line).toContain("yalnız «Basınç» konusunun");
    expect(line).toContain("aynı formül, aynı sabit ya da aynı tanım bu denemede bir kez sorulur");
    const block = [
      "1. Isı ve sıcaklık",
      "Birinci bölümün bilgisi: kendi tanımları ve kendi sabiti burada anlatılır, uzun bir paragraf olarak.",
      "2. Basınç",
      "İkinci bölümün bilgisi: bu konunun kendi kavramları, örnekleri ve sınavda sorulan noktaları ayrıntılı biçimde.",
      "Bu bölümde ikinci bir paragraf daha var; konunun kendi uygulaması ve sonuçları anlatılır.",
    ].join("\n");
    const scoped = scopeTopicBlock({ block }, "Basınç", topics);
    expect(scoped.block).toContain("İkinci bölümün bilgisi");
    expect(scoped.block).not.toContain("Birinci bölümün bilgisi");
  });
});

const lesson = (screens: LessonV3["screens"]): LessonV3 => ({ format: 3, title: "Ders", screens }) as LessonV3;
const example: LessonBlock = {
  type: "example",
  example: { prompt: "Verilenlerle sonucu bul.", solution: "Sonuç 12'dir.", steps: ["Verileri yaz: 3 ve 4", "Çarp: 3 × 4 = 12"] },
} as LessonBlock;

describe("özel ders ritmi tamamlaması", () => {
  const base = lesson([
    { heading: "Giriş", blocks: [{ type: "text", text: "Kavram bir dönüşümü anlatır." } as LessonBlock] },
    { heading: "Hesap", blocks: [{ type: "text", text: "Kural çarpımdır." } as LessonBlock, example] },
  ] as LessonV3["screens"]);

  it("eksikler tespit edilir; istem yalnız eksiği ister", () => {
    const needs = rhythmNeeds(base);
    expect(needs.anchor).toBe(true);
    expect(needs.examples).toEqual([{ screen: 1, block: 1, steps: ["Verileri yaz: 3 ve 4", "Çarp: 3 × 4 = 12"] }]);
    const prompt = rhythmCompletionUserPrompt(base, needs, { topicLabel: "Konu", source: "Kural: iki sayı çarpılır.", mode: "document" });
    expect(prompt).toContain("Şöyle düşün çapası");
    expect(prompt).toContain("screen 1, block 1");
    const complete = lesson([
      { heading: "Giriş", blocks: [{ type: "text", text: "Şöyle düşün: bir tarif gibi. Malzemeleri karıştırırsın, sonra pişirirsin." } as LessonBlock] },
    ] as LessonV3["screens"]);
    expect(rhythmNeeds(complete)).toEqual({ anchor: false, examples: [] });
  });

  it("çapa ve gerekçeler sıkı denetimden geçerse derse girer", () => {
    const needs = rhythmNeeds(base);
    const applied = applyRhythmCompletion(
      base,
      needs,
      {
        anchor: { screen: 0, text: "Şöyle düşün: bir makinenin girdisi ve çıktısı gibi. İçine bir şey koyarsın, başka bir şey alırsın." },
        reasons: [{ screen: 1, block: 1, reasons: ["Önce elindeki iki değeri görmek için.", "Kural çarpım olduğu için."] }],
      },
      "Kural: iki sayı çarpılır.",
    );
    expect(applied.anchor).toBe(true);
    expect(applied.reasoned).toBe(1);
    expect(applied.rejected).toBe(0);
    const first = applied.lesson.screens[0]!.blocks;
    expect(first[1]!.type === "text" && first[1]!.text.startsWith("Şöyle düşün:")).toBe(true);
    const ex = applied.lesson.screens[1]!.blocks[1]!;
    expect(ex.type === "example" && ex.example.reasons).toEqual(["Önce elindeki iki değeri görmek için.", "Kural çarpım olduğu için."]);
    expect(rhythmNeeds(applied.lesson)).toEqual({ anchor: false, examples: [] });
  });

  it("yeni sayı taşıyan, başlığı tutmayan çapa ve eksik gerekçe alınmaz; ders aynen kalır", () => {
    expect(validAnchor("Şöyle düşün: 99 kişilik bir sınıf gibi. Herkes yerine oturur.", "kaynakta yalnız 3 ve 4 var")).toBe(false);
    expect(validAnchor("Bir sınıf gibi düşün. Herkes yerine oturur.", "")).toBe(false);
    expect(validAnchor("Şöyle düşün: tek cümle.", "")).toBe(false);
    const needs = rhythmNeeds(base);
    const applied = applyRhythmCompletion(
      base,
      needs,
      { anchor: { screen: 0, text: "Şöyle düşün: 500 kilometre gibi. Yol uzar." }, reasons: [{ screen: 1, block: 1, reasons: ["Tek satır"] }] },
      "",
    );
    expect(applied.anchor).toBe(false);
    expect(applied.reasoned).toBe(0);
    expect(applied.rejected).toBe(2);
    expect(applied.lesson.screens).toEqual(base.screens);
  });
});

describe("sınav sabahı kâğıdı: aynı formül bir kez", () => {
  it("birleşik kart tekil kartı kapsar (iki sırada da); tekil kart düşer", () => {
    const single = { title: "Alan", text: "A = π · r²" };
    const combined = { title: "Daire", text: "A = π·r²; Ç = 2·π·r" };
    expect(dedupeFormulaCards([single, combined]).kept).toEqual([combined]);
    expect(dedupeFormulaCards([combined, single]).kept).toEqual([combined]);
    expect([...dedupeFormulaCards([single, combined]).dropped]).toEqual([single.text]);
  });

  it("iki konuda aynı başlıklı formül bir kez (daha çok bağıntılı kalır); genel başlık birleştirmez", () => {
    const first = { topic: "Konu 1", title: "Bileşik faiz", text: "P = P0 · (1 + i)" };
    const second = { topic: "Konu 3", title: "Bileşik Faiz", text: "Pn = P0 · (1 + i)^n; i = r / 100" };
    expect(dedupeFormulaCards([first, second]).kept).toEqual([second]);
    const a = { title: "Formül", text: "v = x / t" };
    const b = { title: "Formül", text: "a = Δv / Δt" };
    expect(dedupeFormulaCards([a, b]).kept).toEqual([a, b]);
  });
});

describe("odaklı pratik kökü soru işaretiyle biter", () => {
  it("soru sözcüğüyle biten köke '?' konur; bildiren cümleye dokunulmaz", () => {
    expect(withQuestionMark("Aşağıdakilerden hangisi doğrudur")).toBe("Aşağıdakilerden hangisi doğrudur?");
    expect(withQuestionMark("Bu durumda sonuç ne olur.")).toBe("Bu durumda sonuç ne olur?");
    expect(withQuestionMark("Kaç mol oluşur")).toBe("Kaç mol oluşur?");
    expect(withQuestionMark("Hangisi doğrudur?")).toBe("Hangisi doğrudur?");
    expect(withQuestionMark("Boşluğu tamamlayınız.")).toBe("Boşluğu tamamlayınız.");
    expect(withQuestionMark("I. öncül, II. öncül:")).toBe("I. öncül, II. öncül:");
    expect(endsAsQuestion("Hangi ifade geçerlidir")).toBe(true);
  });

  it("kayıttan kurulan odaklı pratik sorusu '?' ile gösterilir", () => {
    const question = {
      text: "Hücre bölünmesinde kromozom sayısının korunduğu bölünme hangisidir?",
      options: ["Mitoz", "Mayoz", "Tomurcuklanma", "Rejenerasyon"],
      correct: ["Mitoz"],
      multi: false,
      topic: "Hücre bölünmesi",
    };
    const assembled = assembleFocusedPractice({ weakTopics: ["Hücre bölünmesi"], missed: [question], lessonQuestions: [], limit: 5 });
    expect(assembled.questions.length).toBeGreaterThan(0);
    for (const q of assembled.questions) expect(q.text.trim().endsWith("?")).toBe(true);
  });
});
