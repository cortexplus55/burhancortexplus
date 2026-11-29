import { describe, expect, it } from "vitest";
import {
  consolidateFragmentedTopics,
  SECTION_UNIT_MIN,
  type ConsolidationDocument,
  type ConsolidationTopic,
} from "@/lib/learning/topic-consolidation";
import { explicitMainSections, leafSectionKeys } from "@/lib/learning/topic-sections";
import { normalizeSectionHeadings } from "@/lib/documents/outline-skeleton";

/*
  29 Kasım 2026 canlı denetim: "Bölüm 1:" … "Bölüm 6:" diye altı açık bölümü olan ~2.300 karakterlik yapıştırılan
  not sihirbazda tek konu oldu. Konu haritası altı konuyu tek ünitenin altına koydu (ünite adı bölüm adlarının
  birleşimi) ve tek sayfalık belgenin bandı (1–3 ünite) altı üniteyi tavana sıkıştırırdı. Örnekler yapay ve canlı
  notun dersinden farklı (bekçi `src-senaryo-sabitleri.test.ts` yalnız src'yi tarar; testte de ders bağımsız kalıyoruz).
*/

const SECTIONS = [
  ["Arz ve Talep Dengesi", "Piyasada fiyat, alıcıların istediği miktar ile satıcıların sunduğu miktar eşitlendiğinde dengeye gelir."],
  ["Talep Esnekliği", "Fiyat yüzde bir değiştiğinde talep edilen miktarın yüzde kaç değiştiğini ölçer; birden büyükse talep esnektir."],
  ["Üretici ve Tüketici Artığı", "Tüketicinin ödemeye razı olduğu en yüksek fiyat ile ödediği fiyat arasındaki fark tüketici artığıdır."],
  ["Kısa Dönem Maliyetler", "Sabit maliyet üretim miktarından bağımsızdır; değişken maliyet üretim arttıkça artar ve toplamı verir."],
  ["Tam Rekabet Piyasası", "Çok sayıda alıcı ve satıcı vardır, ürün türdeştir ve hiçbir firma tek başına fiyatı belirleyemez."],
  ["Tekel ve Fiyat Ayrımcılığı", "Tek satıcı marjinal gelirin marjinal maliyete eşit olduğu noktada üretir ve fiyatı talep eğrisinden okur."],
] as const;

/** Altı bölümlü, ~2.300 karakterlik yapıştırılan not (tek "sayfa"). Başlık biçimi değişebilir. */
function note(heading: (n: number, title: string) => string): string {
  const intro = "Mikro İktisat Ders Notu\nBu not dönem boyunca işlenen ana bölümleri kısaca özetler.\n";
  const body = SECTIONS.map(([title, line], i) =>
    [heading(i + 1, title), line, `${line} Bu bölümde verilen tanımlar sınavda sık sorulur ve örnekle birlikte çalışılmalıdır.`, ""].join("\n"),
  ).join("\n");
  return `${intro}\n${body}`;
}

const DOC = "doc-a";

function oneUnitSixTopics(text: string) {
  const topics: ConsolidationTopic[] = SECTIONS.map(([title], i) => ({
    title,
    documentId: DOC,
    fileName: "not.txt",
    nodeId: `node-${i}`,
    pages: [1],
  }));
  const documents: ConsolidationDocument[] = [
    { documentId: DOC, kind: "other", usablePages: [1], pageChars: { 1: text.length }, pageTexts: { 1: text } },
  ];
  const sections = leafSectionKeys(
    topics.map((t) => ({ title: t.title, documentId: t.documentId, pages: t.pages })),
    documents.map((d) => ({ documentId: d.documentId, pageTexts: d.pageTexts ?? {} })),
  );
  return consolidateFragmentedTopics({
    topics: topics.map((t, i) => ({ ...t, section: sections[i] ?? null })),
    // Modelin şemsiye ünitesi: altı bölüm tek ünitede, adı bölüm adlarının birleşimi.
    units: [{ title: "Arz, Talep, Esneklik ve Piyasa Yapıları", topics: [0, 1, 2, 3, 4, 5] }],
    documents,
  });
}

describe("açık ana bölümler ayrı ünite kalır", () => {
  const plain = note((n, title) => `Bölüm ${n}: ${title}`);

  it("not ~2.300 karakter ve tek sayfa", () => {
    expect(plain.length).toBeGreaterThan(1_900);
    expect(plain.length).toBeLessThan(2_700);
  });

  it("altı 'Bölüm N:' başlığı altı ana bölüm olarak bulunur", () => {
    const main = explicitMainSections({ 1: plain });
    expect(main.map((h) => h.title)).toEqual(SECTIONS.map(([title]) => title));
  });

  it("6 bölüm → sihirbazda 6 ayrı ünite (şemsiye ünite bölünür, tavan sıkıştırmaz)", () => {
    const result = oneUnitSixTopics(plain);
    expect(result.units).toHaveLength(6);
    expect(result.units.map((unit) => unit.title)).toEqual(SECTIONS.map(([title]) => title));
  });

  it("Markdown ve kalın başlıklı not da aynı sonucu verir", () => {
    for (const heading of [
      (n: number, t: string) => `## Bölüm ${n}: ${t}`,
      (n: number, t: string) => `**Bölüm ${n}: ${t}**`,
      (n: number, t: string) => `ÜNİTE ${n} – ${t}`,
    ]) {
      const result = oneUnitSixTopics(note(heading));
      expect(result.units).toHaveLength(6);
    }
  });

  it("kalın 'Bölüm N: X' satırı numaralı başlığa çevrilir", () => {
    expect(normalizeSectionHeadings("**Bölüm 2: Talep Esnekliği**")).toBe("2. Talep Esnekliği");
    expect(normalizeSectionHeadings("## Bölüm 3: Tam Rekabet")).toBe("3. Tam Rekabet");
    // Bölüm satırı değilse metne dokunulmaz.
    expect(normalizeSectionHeadings("**Önemli:** bu satır başlık değil")).toBe("**Önemli:** bu satır başlık değil");
  });

  it("ikiden az açık bölüm yoksa bugünkü davranış (bant ve birleştirme) aynen", () => {
    const text = "Kısa not\nTek bir konunun iki paragrafı var. Başlık numarası yok, bölüm de yok.\nİkinci paragraf.";
    expect(explicitMainSections({ 1: text })).toEqual([]);
    const topics: ConsolidationTopic[] = SECTIONS.map(([title], i) => ({
      title,
      documentId: DOC,
      fileName: "not.txt",
      nodeId: `node-${i}`,
      pages: [1],
    }));
    const result = consolidateFragmentedTopics({
      topics,
      units: [{ title: "Şemsiye", topics: [0, 1, 2, 3, 4, 5] }],
      documents: [{ documentId: DOC, kind: "other", usablePages: [1], pageChars: { 1: 2_300 } }],
    });
    expect(result.units).toHaveLength(1);
  });

  it(`bölüm sayısı ${SECTION_UNIT_MIN}'ün altındaysa bölüm kipi açılmaz`, () => {
    const two = [
      "Bölüm 1: Arz ve Talep Dengesi",
      SECTIONS[0][1].repeat(2),
      "",
      "Bölüm 2: Talep Esnekliği",
      SECTIONS[1][1].repeat(2),
    ].join("\n");
    expect(explicitMainSections({ 1: two })).toEqual([]);
  });

  it("hiçbir alt başlık kaybolmaz", () => {
    const result = oneUnitSixTopics(plain);
    const all = result.units.flatMap((unit) => [unit.title, ...unit.subtopics]);
    for (const [title] of SECTIONS) expect(all).toContain(title);
  });
});
