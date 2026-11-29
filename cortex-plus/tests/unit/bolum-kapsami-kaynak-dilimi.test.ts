import { describe, expect, it } from "vitest";
import {
  consolidateFragmentedTopics,
  type ConsolidationDocument,
  type ConsolidationTopic,
} from "@/lib/learning/topic-consolidation";
import { explicitMainSections, leafSectionKeys } from "@/lib/learning/topic-sections";
import { narrowPagesToTopic, topicPageWindow } from "@/lib/learning/topic-section";
import { corePageRun } from "@/lib/learning/core-pages";
import { headingOfLine } from "@/lib/learning/lesson-backbone";
import { acceptCleanPage, keepsSectionHeadings, keepsTail } from "@/lib/documents/clean-text";
import { expandDocxPages } from "@/lib/documents/extract-office-text";
import { ONESHOT_STRONG_MAX_CHARS } from "@/lib/documents/outline-oneshot";

/*
  29 Kasım 2026 canlı denetim (madde 1, en kritik): bütün dosya türlerinde belgenin başı, ortası ve sonundaki bütün
  ana bölümler konu olur; her konunun dersi, testi, Doğru/Yanlış'ı ve kartı KENDİ kaynak diliminden yazılır.

  Kanıtlanan kök nedenler:
  - "Bölüm 6: <ad>" düz satırı ders başlık tanıyıcısında başlık değildi (`headingOfLine`); konu daraltması
    (`narrowPagesToTopic`) çalışmıyor, aynı sayfayı paylaşan notta son bölümün etkinliğine sayfanın tamamı (Bölüm 1'den
    başlayarak) gidiyordu. "## Bölüm 6" ya da "6. …" yazılınca daraltma doğru çalışıyordu.
  - Doğru/Yanlış ve kartlar hiç daraltmıyordu (yalnız ders, konu testi ve sözlü).
  - Konunun sayfa aralığı geniş gelince çekirdek pencere aralığın BAŞINDAN (ilk 6 sayfa) seçiliyordu.
  - Sayfa temizliği ham metnin %60'ını döndüren, sonu kesik çıktıyı kabul ediyordu (tek sayfalık uzun notta son bölümler).
  - Konu haritası girişinde 20-50 sayfayı kesen sınır yok: tavan 2,5 milyon karakter (bu dosya bunu da tutar).
  Örnekler yapay ve canlı notun dersinden farklı.
*/

const SECTIONS = [
  ["Arz ve Talep Dengesi", "Piyasada fiyat, alıcıların istediği miktar ile satıcıların sunduğu miktar eşitlendiğinde dengeye gelir."],
  ["Talep Esnekliği", "Fiyat yüzde bir değiştiğinde talep edilen miktarın yüzde kaç değiştiğini ölçer; birden büyükse talep esnektir."],
  ["Üretici ve Tüketici Artığı", "Tüketicinin ödemeye razı olduğu en yüksek fiyat ile ödediği fiyat arasındaki fark tüketici artığıdır."],
  ["Kısa Dönem Maliyetler", "Sabit maliyet üretim miktarından bağımsızdır; değişken maliyet üretim arttıkça artar ve toplamı verir."],
  ["Tam Rekabet Piyasası", "Çok sayıda alıcı ve satıcı vardır, ürün türdeştir ve hiçbir firma tek başına fiyatı belirleyemez."],
  ["Tekel ve Fiyat Ayrımcılığı", "Tek satıcı marjinal gelirin marjinal maliyete eşit olduğu noktada üretir ve fiyatı talep eğrisinden okur."],
] as const;
const TITLES = SECTIONS.map(([title]) => title);
const LAST = TITLES[5]!;

/** Bir bölümün gövde paragrafı (bölüme özgü sözcükle: hangi bölümün metni olduğu ayırt edilebilsin). */
const body = (i: number, n: number) =>
  `${SECTIONS[i]![1]} Bu paragraf bölüm ${i + 1} içindir ve ${n}. sayfadaki ayrıntıyı anlatır; örnek ve kural birlikte verilir.`;

function consolidate(documents: ConsolidationDocument[], topics: ConsolidationTopic[], umbrella = true) {
  const sections = leafSectionKeys(
    topics.map((t) => ({ title: t.title, documentId: t.documentId, pages: t.pages })),
    documents.map((d) => ({ documentId: d.documentId, pageTexts: d.pageTexts ?? {} })),
  );
  return consolidateFragmentedTopics({
    topics: topics.map((t, i) => ({ ...t, section: sections[i] ?? null })),
    units: umbrella ? [{ title: "Şemsiye ünite", topics: topics.map((_, i) => i) }] : [],
    documents,
  });
}

describe("30 sayfalık 6 bölümlü PDF", () => {
  // Her bölüm 5 sayfa: bölümün ilk sayfası "Bölüm N: <ad>" başlığıyla açılır.
  const pageTexts: Record<number, string> = {};
  for (let i = 0; i < 6; i += 1) {
    for (let k = 0; k < 5; k += 1) {
      const page = i * 5 + k + 1;
      pageTexts[page] = [k === 0 ? `Bölüm ${i + 1}: ${TITLES[i]}` : "", body(i, page), body(i, page)].filter(Boolean).join("\n");
    }
  }
  const pages = Object.keys(pageTexts).map(Number);
  const doc: ConsolidationDocument = {
    documentId: "pdf-1",
    kind: "pdf",
    usablePages: pages,
    pageChars: Object.fromEntries(pages.map((page) => [page, pageTexts[page]!.length])),
    pageTexts,
  };
  const topics: ConsolidationTopic[] = TITLES.map((title, i) => ({
    title,
    documentId: "pdf-1",
    fileName: "ders.pdf",
    nodeId: `n${i}`,
    pages: [1, 2, 3, 4, 5].map((k) => i * 5 + k),
  }));

  it("1. bölümden 6. bölüme altı ana bölüm bulunur ve altı ayrı konu çıkar (model hepsini tek üniteye koysa da)", () => {
    expect(explicitMainSections(pageTexts).map((heading) => heading.title)).toEqual(TITLES);
    const result = consolidate([doc], topics);
    expect(result.units.map((unit) => unit.title)).toEqual(TITLES);
  });

  it("konu haritası girişinde 20-50 sayfayı kesen sınır yok", () => {
    const corpus = pages.map((page) => pageTexts[page]).join("\n");
    expect(corpus.length * 20).toBeLessThan(ONESHOT_STRONG_MAX_CHARS);
  });

  it("Bölüm 6'nın kaynak dilimi yalnız Bölüm 6 metnini taşır: geniş aralıkta pencere kendi başlığından başlar", () => {
    // Konunun aralığı belgenin tamamı gelse de (birleşen ünite, geniş atıf) pencere 26. sayfadan açılır.
    const window = topicPageWindow(pages, pageTexts, LAST, 6, (list, max) => corePageRun(list, max));
    expect(window).toEqual([26, 27, 28, 29, 30]);
    // Eski seçim aralığın başından: Bölüm 1.
    expect(corePageRun(pages)).toEqual([1, 2, 3, 4, 5, 6]);
    const text = window.map((page) => pageTexts[page]).join("\n");
    expect(text).toContain("bölüm 6 içindir");
    for (let i = 1; i <= 5; i += 1) expect(text).not.toContain(`bölüm ${i} içindir`);
  });

  it("bölüm sınırı sayfanın ortasındaysa daraltma öbür bölümün metnini çıkarır", () => {
    const shared = [body(4, 25), `Bölüm 6: ${LAST}`, body(5, 25), body(5, 25)].join("\n");
    const narrowed = narrowPagesToTopic([{ page: 25, text: shared }], LAST, TITLES);
    expect(narrowed.narrowed).toBe(true);
    expect(narrowed.pages[0]!.text).toContain("bölüm 6 içindir");
    expect(narrowed.pages[0]!.text).not.toContain("bölüm 5 içindir");
  });
});

describe("yapıştırılan çok bölümlü not (tek sayfa): her konunun dersi kendi bölümünden", () => {
  const note = SECTIONS.map(([title], i) => [`Bölüm ${i + 1}: ${title}`, body(i, 1), body(i, 1)].join("\n")).join("\n\n");

  it("'Bölüm N: <ad>' düz satırı başlıktır", () => {
    expect(headingOfLine(`Bölüm 6: ${LAST}`)).toBe(LAST);
    expect(headingOfLine("ÜNİTE III – Tam Rekabet Piyasası")).toBe("Tam Rekabet Piyasası");
    // Cümle başlık değildir.
    expect(headingOfLine("Bölüm 2: talep bu durumda azalır ve fiyat düşer.")).toBeNull();
  });

  it("Bölüm 6'nın kaynağı Bölüm 1'e kaymaz: daraltma yalnız Bölüm 6'yı bırakır", () => {
    for (const [index, title] of TITLES.entries()) {
      const narrowed = narrowPagesToTopic([{ page: 1, text: note }], title, TITLES);
      expect(narrowed.narrowed).toBe(true);
      const text = narrowed.pages[0]!.text;
      expect(text).toContain(`bölüm ${index + 1} içindir`);
      for (let other = 1; other <= 6; other += 1) {
        if (other !== index + 1) expect(text).not.toContain(`bölüm ${other} içindir`);
      }
    }
  });

  it("sayfa temizliği sonu kesik çıktıyı kabul etmez (son bölümler kaybolmaz)", () => {
    const cut = note.split("\n\n").slice(0, 5).join("\n\n"); // %80'i: eski oran kuralını geçerdi
    expect(cut.length / note.length).toBeGreaterThan(0.6);
    expect(keepsTail(note, cut)).toBe(false);
    expect(keepsSectionHeadings(note, cut)).toBe(false);
    expect(acceptCleanPage(note, cut)).toBe(false);
    // Yalnız yazım düzelten tam çıktı kabul edilir.
    expect(acceptCleanPage(note, note.replace("Piyasada", "Piyasa da"))).toBe(true);
  });
});

describe("çok slaytlı sunu ve başlıklı Word", () => {
  it("sunu: bölüm başlığı yalnız başlık slaytında olsa da altı bölüm çıkar; son slaytın bölümü kaybolmaz", () => {
    // 6 bölüm × (1 başlık slaytı + 3 içerik slaytı) = 24 slayt. Başlık slaytı ders sayfası değildir (usablePages dışında).
    const pageTexts: Record<number, string> = {};
    const usable: number[] = [];
    let slide = 0;
    const topicPages: number[][] = [];
    for (let i = 0; i < 6; i += 1) {
      slide += 1;
      pageTexts[slide] = `Bölüm ${i + 1}: ${TITLES[i]}`;
      const own: number[] = [];
      for (let k = 0; k < 3; k += 1) {
        slide += 1;
        pageTexts[slide] = `${TITLES[i]} — ayrıntı ${k + 1}\n${body(i, slide)}`;
        usable.push(slide);
        own.push(slide);
      }
      topicPages.push(own);
    }
    const doc: ConsolidationDocument = {
      documentId: "pptx-1",
      kind: "office",
      usablePages: usable,
      pageChars: Object.fromEntries(usable.map((page) => [page, pageTexts[page]!.length])),
      pageTexts,
    };
    const topics: ConsolidationTopic[] = TITLES.map((title, i) => ({
      title,
      documentId: "pptx-1",
      fileName: "sunu.pptx",
      nodeId: `s${i}`,
      pages: topicPages[i]!,
    }));
    expect(explicitMainSections(pageTexts).map((heading) => heading.title)).toEqual(TITLES);
    const result = consolidate([doc], topics);
    expect(result.units.map((unit) => unit.title)).toEqual(TITLES);
    // Son bölümün slaytları son ünitede.
    expect(result.units[5]!.pages).toEqual(topicPages[5]);
  });

  it("Word: ~2.200 karakterlik sayfalara bölünen başlıklı belgede son bölüm kaybolmaz", () => {
    const docxText = SECTIONS.map(([title], i) =>
      [`Bölüm ${i + 1}: ${title}`, ...Array.from({ length: 8 }, (_, k) => body(i, k + 1))].join("\n"),
    ).join("\n");
    const pages = expandDocxPages([docxText], 12);
    expect(pages.join("\n")).toContain(`Bölüm 6: ${LAST}`);
    expect(pages.join("\n").length).toBeGreaterThanOrEqual(docxText.length - pages.length * 2);
    const pageTexts = Object.fromEntries(pages.map((text, index) => [index + 1, text]));
    expect(explicitMainSections(pageTexts).map((heading) => heading.title)).toEqual(TITLES);
    // Son bölümün başlığı son sayfalarda; pencere o sayfadan açılır.
    const all = pages.map((_, index) => index + 1);
    const window = topicPageWindow(all, pageTexts, LAST, 6, (list, max) => corePageRun(list, max));
    expect(window.map((page) => pageTexts[page]).join("\n")).toContain(`Bölüm 6: ${LAST}`);
  });
});

describe("her etkinlik konunun kendi diliminden", () => {
  it("Doğru/Yanlış ve kartların ortak kaynağı da pencere ve daraltmadan geçer; ders, test ve podcast pencereyi kullanır", async () => {
    const { readFileSync } = await import("node:fs");
    const read = (path: string) => readFileSync(path, "utf8");
    const pages = read("src/lib/learning/node/teacher-pages.ts");
    expect(pages).toMatch(/narrowPagesToTopic</);
    expect(pages).toMatch(/await topicCorePages\(input\.service, core\.documentId, core\.pages, input\.topicLabel\)/);
    for (const file of ["quiz.ts", "podcast.ts", "lesson.ts"]) {
      expect(read(`src/lib/learning/node/${file}`)).toMatch(/topicCorePages\(input\.service, core\.documentId, core\.pages, input\.topicLabel\)/);
    }
    expect(read("src/lib/learning/prep-topic-source.ts")).toMatch(/topicCorePages\(service, documentId, pageNumbers, input\.topicLabel\)/);
    // Sihirbaz bölüm tespitinde başlık slaytını da okur.
    expect(read("src/lib/learning/intake-outline.ts")).toMatch(/if \(text\.trim\(\)\) pageTexts\[page\] = text;\s+if \(!pageUsableForLesson\(row\)\) continue;/);
  });
});
