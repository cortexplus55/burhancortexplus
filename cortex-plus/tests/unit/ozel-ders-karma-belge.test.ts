import { describe, expect, it } from "vitest";
import {
  consolidateFragmentedTopics,
  DEFAULT_UNIT_STAGE,
  orderByPrerequisites,
  type ConsolidationDocument,
  type ConsolidationTopic,
  type ConsolidationUnit,
} from "@/lib/learning/topic-consolidation";
import { markedNoteLines, markedNotesBlock, markedNotesVerifyBlock, MARKED_NOTES_MAX } from "@/lib/learning/note-emphasis";
import { teacherUserPrompt, verifyPartUserPrompt, type TeacherLessonInput } from "@/lib/learning/teacher-lesson";
import type { LessonV3 } from "@/lib/learning/lesson-v3";

/*
  Özel Ders Hocası Yükseltmesi (29 Kasım 2026), madde 2: karma belge (PDF + .pptx + el yazısı fotoğraf). Aynı konu üç
  dosyada geçince tek zengin konu olur ve bütün kaynakları bağlanır; sıra yükleme sırası değil öğrenme sırasıdır
  (önce temel kavram, sonra mekanizma, sonra uygulama); son bölüm kaybolmaz. Örnekler farklı derslerden.
*/

const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i);

function topic(title: string, documentId: string, fileName: string, pages: number[], extra: Partial<ConsolidationTopic> = {}): ConsolidationTopic {
  return { title, documentId, fileName, nodeId: `${documentId}:${title}`, pages, ...extra };
}

function doc(documentId: string, kind: ConsolidationDocument["kind"], pages: number[]): ConsolidationDocument {
  return { documentId, kind, usablePages: pages, pageChars: Object.fromEntries(pages.map((page) => [page, 1_400])) };
}

/** Yükleme sırası: önce slayt (ileri uygulama başta), sonra PDF, en son el yazısı fotoğraflar. */
function mixedCourse() {
  const topics: ConsolidationTopic[] = [
    // Slaytlar (.pptx), ilk yüklenen: ilk slayt grubu ileri uygulama.
    topic("Osmotik basınç uygulamaları", "slides", "Hücre slaytları.pptx", range(1, 3)),
    topic("Hücre zarının yapısı", "slides", "Hücre slaytları.pptx", range(4, 6)),
    topic("Pasif taşıma", "slides", "Hücre slaytları.pptx", range(7, 10)),
    // PDF (20 sayfa).
    topic("Hücre zarının yapısı", "notes", "Ders notu.pdf", range(1, 6)),
    topic("Pasif taşıma", "notes", "Ders notu.pdf", range(7, 12), { prerequisites: ["Hücre zarının yapısı"] }),
    topic("Aktif taşıma", "notes", "Ders notu.pdf", range(13, 16), { prerequisites: ["Pasif taşıma"] }),
    topic("Endositoz ve ekzositoz", "notes", "Ders notu.pdf", range(17, 20), { prerequisites: ["Aktif taşıma"] }),
    // El yazısı defter fotoğrafları (taranmış PDF seti).
    topic("Hücre zarının yapısı", "photos", "Ders Notu Fotoğrafları (3 Sayfa).pdf", [1]),
    topic("Osmotik basınç uygulamaları", "photos", "Ders Notu Fotoğrafları (3 Sayfa).pdf", [2, 3], {
      prerequisites: ["Pasif taşıma"],
    }),
  ];
  // Model üniteleri dosya dosya yazdı (birleştirmedi); basamaklar: 1 temel, 2 mekanizma, 3 uygulama, 4 ileri.
  const units: ConsolidationUnit[] = [
    { title: "Osmotik basınç uygulamaları", stage: 3, topics: [0] },
    { title: "Hücre zarının yapısı", stage: 1, topics: [1] },
    { title: "Pasif taşıma", stage: 2, topics: [2] },
    { title: "Hücre zarının yapısı", stage: 1, topics: [3] },
    { title: "Pasif taşıma", stage: 2, topics: [4] },
    { title: "Aktif taşıma", stage: 2, topics: [5] },
    { title: "Endositoz ve ekzositoz", stage: 4, topics: [6] },
    { title: "Hücre zarının yapısı", topics: [7] },
    { title: "Osmotik basınç uygulamaları", stage: 3, topics: [8] },
  ];
  const documents = [doc("slides", "office", range(1, 10)), doc("notes", "pdf", range(1, 20)), doc("photos", "photo", range(1, 3))];
  return { topics, units, documents };
}

describe("karma belge: aynı konu tek zengin konu", () => {
  const { topics, units, documents } = mixedCourse();
  const result = consolidateFragmentedTopics({ topics, units, documents });
  const titles = result.units.map((unit) => unit.title);

  it("aynı konu üç dosyada geçse de bir kez çıkar ve bütün kaynakları ona bağlanır", () => {
    expect(new Set(titles.map((title) => title.toLocaleLowerCase("tr"))).size).toBe(titles.length);
    const membrane = result.units.find((unit) => unit.title === "Hücre zarının yapısı")!;
    expect(membrane).toBeTruthy();
    expect(new Set(membrane.sourceRefs.map((ref) => ref.documentId))).toEqual(new Set(["slides", "notes", "photos"]));
    const osmosis = result.units.find((unit) => unit.title === "Osmotik basınç uygulamaları")!;
    expect(new Set(osmosis.sourceRefs.map((ref) => ref.documentId))).toEqual(new Set(["slides", "photos"]));
  });

  it("sıra yükleme sırası değil öğrenme sırası: temel kavram → mekanizma → uygulama → ileri", () => {
    expect(result.stageOrdered).toBe(true);
    const at = (title: string) => titles.indexOf(title);
    expect(at("Hücre zarının yapısı")).toBe(0);
    expect(at("Pasif taşıma")).toBeLessThan(at("Aktif taşıma"));
    expect(at("Pasif taşıma")).toBeLessThan(at("Osmotik basınç uygulamaları"));
    expect(at("Aktif taşıma")).toBeLessThan(at("Endositoz ve ekzositoz"));
    // İlk yüklenen dosyanın ilk konusu (ileri uygulama) başa geçmez.
    expect(at("Osmotik basınç uygulamaları")).toBeGreaterThan(0);
  });

  it("son bölüm ve hiçbir sayfa kaybolmaz", () => {
    expect(titles).toContain("Endositoz ve ekzositoz");
    const pagesIn = new Set(result.units.flatMap((unit) => unit.sourceRefs.flatMap((ref) => ref.pages.map((page) => `${ref.documentId}:${page}`))));
    for (const item of topics) for (const page of item.pages) expect(pagesIn.has(`${item.documentId}:${page}`)).toBe(true);
    const placed = result.units.flatMap((unit) => unit.topicIndexes).sort((a, b) => a - b);
    expect(placed).toEqual(topics.map((_, index) => index));
  });
});

describe("önkoşul sırası", () => {
  it("basamak yoksa da önkoşulu taşıyan ünite önce gelir; döngüde sıra kalır", () => {
    const units = [
      { title: "Türevin uygulamaları", items: [{ title: "Türevin uygulamaları" }] },
      { title: "Limit", items: [{ title: "Limit" }] },
      { title: "Türev", items: [{ title: "Türev" }] },
    ];
    const prereq: Record<string, string[]> = { "Türevin uygulamaları": ["Türev"], Türev: ["Limit"] };
    const ordered = orderByPrerequisites(units, (unit) => [{ title: unit.title, prerequisites: prereq[unit.title] ?? [] }]);
    expect(ordered.map((unit) => unit.title)).toEqual(["Limit", "Türev", "Türevin uygulamaları"]);

    const cycle = orderByPrerequisites(units, (unit) => [{ title: unit.title, prerequisites: unit.title === "Limit" ? ["Türev"] : unit.title === "Türev" ? ["Limit"] : [] }]);
    expect(cycle.map((unit) => unit.title).sort()).toEqual(units.map((unit) => unit.title).sort());
    expect(cycle).toHaveLength(3);
  });

  it("önkoşul yoksa ve tek belge ise sıra hiç değişmez; eksik basamak 2 sayılır", () => {
    expect(DEFAULT_UNIT_STAGE).toBe(2);
    const units = [{ title: "Hukukun kaynakları", items: [] }, { title: "Hak kavramı", items: [] }];
    expect(orderByPrerequisites(units, () => [])).toEqual(units);
  });
});

describe("notta işaretli yerler (yıldız, 'önemli', 'dikkat', 'sınavda çıkar')", () => {
  it("işaretli satırları çıkarır, işareti atar; düz yazıdaki kullanım sayılmaz", () => {
    const pages = [
      {
        text: [
          "Hücre zarı seçici geçirgendir.",
          "★ Osmozda su az yoğun ortamdan çok yoğun ortama geçer.",
          "Dikkat eksikliği bu konuda yoktur ama önemli bir rol oynayan protein kanallardır.",
          "Dikkat: Difüzyon enerji harcamaz, aktif taşıma ATP harcar.",
          "DİKKAT EKSİKLİĞİ VE HİPERAKTİVİTE BAŞLIĞI",
          "ÖNEMLİ!",
          "Plazmoliz hipertonik ortamda görülür.",
          "Bu kural sınavda çıkar: Hipotonik ortamda hayvan hücresi patlayabilir.",
          "Endositozda madde zarla sarılarak içeri alınır !!",
        ].join("\n"),
      },
    ];
    const lines = markedNoteLines(pages);
    expect(lines).toEqual([
      "Osmozda su az yoğun ortamdan çok yoğun ortama geçer.",
      "Difüzyon enerji harcamaz, aktif taşıma ATP harcar.",
      "Plazmoliz hipertonik ortamda görülür.",
      "Bu kural sınavda çıkar: Hipotonik ortamda hayvan hücresi patlayabilir.",
      "Endositozda madde zarla sarılarak içeri alınır",
    ]);
    expect(lines.join(" ")).not.toContain("Dikkat eksikliği");
  });

  it("tekrarsız ve tavanlı; başka bir derste de çalışır", () => {
    const text = Array.from({ length: 10 }, (_, i) => `Önemli: Kanun yolu ${i + 1}. maddeye göre işler ve süre bir haftadır.`);
    text.push("Önemli: Kanun yolu 1. maddeye göre işler ve süre bir haftadır.");
    expect(markedNoteLines([{ text: text.join("\n") }])).toHaveLength(MARKED_NOTES_MAX);
    expect(markedNoteLines([{ text: "Hiç işaret yok.\nDüz bir paragraf." }])).toEqual([]);
  });

  it("yazar ve denetçi aynı listeyi okur; belgesiz derste blok yok", () => {
    const pages = [{ page: 1, text: "★ Sıvı basıncı derinlikle artar.\nDüz satır." }];
    const input = {
      prepTitle: "Fizik vizesi",
      topicLabel: "Sıvı basıncı",
      pages,
      upcomingTopics: [],
      mode: "document",
    } as unknown as TeacherLessonInput;
    const writer = teacherUserPrompt(input);
    expect(writer).toContain(markedNotesBlock(["Sıvı basıncı derinlikle artar."]));
    expect(writer).toContain("exam_trap_card");
    const lesson = { format: 3, title: "Sıvı basıncı", screens: [{ heading: "x", blocks: [{ type: "text", text: "Sıvı basıncı." }] }] } as unknown as LessonV3;
    const verifier = verifyPartUserPrompt(lesson, { concept: "Sıvı basıncı", screens: [0], closing: true } as never, input);
    expect(verifier).toContain(markedNotesVerifyBlock(["Sıvı basıncı derinlikle artar."]));
    const topicMode = teacherUserPrompt({ ...input, mode: "topic" } as TeacherLessonInput);
    expect(topicMode).not.toContain("NOTUNDA İŞARETLİ YERLER");
  });
});
