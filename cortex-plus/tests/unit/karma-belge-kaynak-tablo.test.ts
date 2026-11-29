import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { narrowPagesToTopic, scopeSupportText } from "@/lib/learning/topic-section";
import { SUPPORT_SOURCE_NOTE, sourceText, TEACHER_SYSTEM, VERIFY_SYSTEM } from "@/lib/learning/teacher-lesson";
import { TABLE_ALIGNMENT_RULE } from "@/lib/learning/teaching-rubric";
import { applyLessonSanity, lessonSanitySystem, lessonSanityUserPrompt, tableLine, validRowRealignment } from "@/lib/learning/lesson-sanity";
import type { LessonBlock, LessonScreen } from "@/lib/learning/lesson-v3";

/*
  29 Kasım 2026 canlı P0 (5 konulu hazırlık, 3 karma belge):
  (a) Tek sayfalık el yazısı özet notu birden çok bölümün satırını taşıyordu; ünite dersi ve yardımcı kaynak bu sayfayı
      BÜTÜN olarak bağlıyor, daraltma etiketli sayfaya hiç dokunmuyordu (`if (page.label) return page`): 1. bölümün
      eşleştirme satırları 3. ve 5. konunun giriş derslerine sızdı.
  (b) Karşılaştırma tablosunda bir satırın hücresi komşu sütuna kaydı, asıl sütun "—" kaldı.
  Örnekler yapay ve ders bağımsız (farklı alanlardan).
*/

describe("yardımcı sayfa konunun bölümüne iner", () => {
  // Hücre biyolojisi notu: üç bölüm aynı sayfada, başlıksız satırlar.
  const vocabulary = [
    { label: "Hücre zarı ve taşıma", subtopics: ["Difüzyon", "Osmoz ve turgor"] },
    { label: "Enerji metabolizması", subtopics: ["Glikoliz", "Oksidatif fosforilasyon ve ATP"] },
    { label: "Hücre bölünmesi", subtopics: ["Mitoz evreleri", "Mayoz ve krossing over"] },
  ];
  const labels = vocabulary.map((entry) => entry.label);
  const summary = [
    "Osmoz → su az yoğundan çok yoğuna geçer, turgor artar",
    "Difüzyon → enerji harcamaz",
    "Glikoliz → sitoplazmada, net 2 ATP",
    "Oksidatif fosforilasyon → mitokondri iç zarı, ATP sentaz",
    "Mitoz evreleri → profaz, metafaz, anafaz, telofaz",
    "Krossing over → mayozda profaz I'de",
  ].join("\n");

  it("başlıksız karma notta öbür konuların satırları çıkar, konunun kendi satırları kalır", () => {
    const own = [{ page: 4, text: "Hücre bölünmesinde kromozomlar eşlenir; mitoz iki özdeş hücre verir, mayoz dört hücre verir." }];
    const pages: { page: number; text: string; label?: string }[] = [...own, { page: 1, text: summary, label: "Ek kaynak · özet notu.jpg" }];
    const scoped = narrowPagesToTopic(pages, "Hücre bölünmesi", labels, { supportVocabulary: vocabulary });
    expect(scoped.narrowed).toBe(true);
    const support = scoped.pages.find((page) => page.label)!;
    expect(support.text).toContain("Mitoz evreleri");
    expect(support.text).toContain("Krossing over");
    expect(support.text).not.toMatch(/Osmoz|Glikoliz|Oksidatif|Difüzyon/);
    // Konunun kendi sayfası dokunulmaz.
    expect(scoped.pages[0]).toEqual(own[0]);
  });

  it("başlıklı notta öbür konunun başlığından sonraki kısım çıkar; sahiplik her sayfada sıfırlanır", () => {
    const text = [
      "Hücre zarı ve taşıma",
      "Zar seçici geçirgendir; su osmozla geçer.",
      "Hücre bölünmesi",
      "Mitozda kromozom sayısı korunur; mayozda yarıya iner.",
    ].join("\n");
    const result = scopeSupportText(text, { topic: "Hücre bölünmesi", others: ["Hücre zarı ve taşıma", "Enerji metabolizması"] });
    expect(result.changed).toBe(true);
    expect(result.text).toContain("kromozom sayısı korunur");
    expect(result.text).not.toContain("osmozla");
  });

  it("düz başlık satırlı notta başlığın sahipliği altındaki işaretsiz satırlara geçer", () => {
    const text = ["Hücre zarı ve taşıma", "Su osmozla geçer, turgor artar.", "Hücre bölünmesi", "Kardeş kromatitler kutuplara çekilir."].join("\n");
    const result = scopeSupportText(text, { topic: "Hücre bölünmesi", others: ["Hücre zarı ve taşıma", "Enerji metabolizması"] });
    expect(result.text).toContain("Kardeş kromatitler");
    expect(result.text).not.toContain("osmozla");
    expect(result.text).not.toContain("Hücre zarı");
  });

  it("konuya ait bir şey kalmayan yardımcı sayfa hiç gitmez; konuyla ilgili sayfa aynen kalır", () => {
    const foreign = "Glikoliz → sitoplazmada, net 2 ATP\nOksidatif fosforilasyon → ATP sentaz";
    const dropped = narrowPagesToTopic([{ page: 1, text: foreign, label: "Ek kaynak · not.jpg" }], "Hücre bölünmesi", labels, {
      supportVocabulary: vocabulary,
    });
    expect(dropped.pages).toEqual([]);
    const relevant = "Mitoz evreleri → profaz, metafaz, anafaz, telofaz\nMayozda krossing over çeşitlilik sağlar";
    const kept = narrowPagesToTopic([{ page: 2, text: relevant, label: "Ek kaynak · not.jpg" }], "Hücre bölünmesi", labels, {
      supportVocabulary: vocabulary,
    });
    expect(kept.narrowed).toBe(false);
    expect(kept.pages[0]!.text).toBe(relevant);
  });

  it("başka bir alanda da çalışır: hukuk notunda öbür konunun kurumu çıkar", () => {
    const law = [
      { label: "Yasama", subtopics: ["Kanun yapma süreci", "Meclis soruşturması"] },
      { label: "Yargı", subtopics: ["Anayasa Mahkemesi", "Hâkimler ve Savcılar Kurulu"] },
    ];
    const note = "Kanun teklifi → komisyon → genel kurul\nAnayasa Mahkemesi → iptal davası, itiraz yolu";
    const scoped = narrowPagesToTopic([{ page: 1, text: note, label: "Ek kaynak · özet.pdf" }], "Yargı", law.map((row) => row.label), {
      supportVocabulary: law,
    });
    expect(scoped.pages[0]!.text).toContain("Anayasa Mahkemesi");
    expect(scoped.pages[0]!.text).not.toContain("Kanun teklifi");
  });

  it("yazar ve denetçi aynı kaynak notunu okur: ek kaynağın başka bölümü bu derse taşınmaz", () => {
    expect(SUPPORT_SOURCE_NOTE).toContain("yalnız BU dersin konusuna ait satırları kullan");
    const text = sourceText([
      { page: 1, text: "Kendi sayfası." },
      { page: 2, text: "Ek satır.", label: "Ek kaynak · not.jpg" },
    ]);
    expect(text).toContain(SUPPORT_SOURCE_NOTE);
  });
});

describe("karşılaştırma tablosunun hizası", () => {
  const columns = ["Özellik", "Durum A", "Durum B"];

  it("satır yeniden sıralaması yalnız aynı satırın hücreleriyle ve sütun sayısı kadar", () => {
    const row = ["Eğri hareketi", "B'nin eğrisi kayar", "—"];
    expect(validRowRealignment(columns, row, ["Eğri hareketi", "—", "B'nin eğrisi kayar"])).toBe(true);
    // Yeni metin yazılamaz.
    expect(validRowRealignment(columns, row, ["Eğri hareketi", "A'nın eğrisi kayar", "B'nin eğrisi kayar"])).toBe(false);
    // Satır adı değişmez, hücre kaybolmaz, sütun sayısı tutar.
    expect(validRowRealignment(columns, row, ["Başka", "—", "B'nin eğrisi kayar"])).toBe(false);
    expect(validRowRealignment(columns, row, ["Eğri hareketi", "—", "—"])).toBe(false);
    expect(validRowRealignment(columns, row, ["Eğri hareketi", "B'nin eğrisi kayar"])).toBe(false);
    // Değişiklik yoksa yama sayılmaz.
    expect(validRowRealignment(columns, row, row)).toBe(false);
    // Eksik hücreli satır doldurulur.
    expect(validRowRealignment(columns, ["Etki", "Fiyat artar"], ["Etki", "—", "Fiyat artar"])).toBe(true);
  });

  it("hafif doğrulayıcı kayan hücreyi doğru sütuna taşır; geçersiz yama alınmaz", () => {
    const table: LessonBlock = {
      type: "table",
      table: { columns, rows: [["Neden", "Talepte değişim", "Maliyette değişim"], ["Eğri hareketi", "B'nin eğrisi kayar", "—"]] },
    } as LessonBlock;
    const screens: LessonScreen[] = [{ heading: "Karşılaştırma", blocks: [{ type: "text", text: "İki durum." } as LessonBlock, table] } as LessonScreen];
    const result = applyLessonSanity(screens, {
      tables: [
        { screen: 0, block: 1, row: 1, cells: ["Eğri hareketi", "—", "B'nin eğrisi kayar"], why: "hücre B sütununa ait" },
        { screen: 0, block: 1, row: 0, cells: ["Neden", "Uydurma", "Maliyette değişim"] },
      ],
    });
    expect(result.realigned).toBe(1);
    expect(result.rejected).toBe(1);
    const fixed = result.screens[0]!.blocks[1]!;
    expect(fixed.type === "table" && fixed.table.rows[1]).toEqual(["Eğri hareketi", "—", "B'nin eğrisi kayar"]);
    expect(fixed.type === "table" && fixed.table.rows[0]).toEqual(["Neden", "Talepte değişim", "Maliyette değişim"]);
  });

  it("doğrulayıcı tabloyu sütun adlarıyla görür; eksik hücreli satır işaretlidir", () => {
    const line = tableLine({ columns, rows: [["Etki", "Fiyat artar"]] } as never);
    expect(line).toContain("Durum A=Fiyat artar");
    expect(line).toContain("Durum B=(boş)");
    expect(line).toContain("[hücre eksik]");
    const prompt = lessonSanityUserPrompt({
      mode: "document",
      topicLabel: "Konu",
      source: "kaynak",
      screens: [{ heading: "H", blocks: [{ type: "table", table: { columns, rows: [["a", "b", "c"], ["d", "e", "f"]] } } as LessonBlock] } as LessonScreen],
    });
    expect(prompt).toContain("Özellik=a | Durum A=b | Durum B=c");
  });

  it("yazar, denetçi ve hafif doğrulayıcı aynı hiza kuralını okur", () => {
    expect(TEACHER_SYSTEM).toContain(TABLE_ALIGNMENT_RULE);
    expect(lessonSanitySystem("document")).toContain(TABLE_ALIGNMENT_RULE);
    expect(lessonSanitySystem("topic")).toContain("4) TABLO");
    // Ders denetçisi kuralı aynen okur ve ihlali 'high' sayar.
    expect(VERIFY_SYSTEM + TEACHER_SYSTEM).toContain(TABLE_ALIGNMENT_RULE);
  });
});
