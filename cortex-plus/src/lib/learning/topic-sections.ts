import { cleanOcrPageText, markdownHeadingsToBold } from "@/lib/documents/outline-clean";
import {
  buildDocumentSkeleton,
  headingBelongsTo,
  headingMatchScore,
  NUMBERED_SIBLING_MIN_RUN,
  type SkeletonHeading,
} from "@/lib/documents/outline-skeleton";

/**
 * Belgenin açık ana bölümleri (29 Kasım 2026, canlı denetim). Yapıştırılan ~2.300 karakterlik notta "Bölüm 1: …" …
 * "Bölüm 6: …" diye altı açık bölüm vardı; konu haritası altı konuyu tek ünitenin altına koydu (ünite adı bölüm
 * adlarının birleşimi) ve tek sayfalık belgenin bandı (1–3 ünite) sihirbazda tek satır bıraktı. Ana bölüm, iskeletin
 * dosyanın en üst numaralama düzeyinde işaretlediği ardışık numaralı kardeş bölümdür (`markNumberedSiblings`: en az
 * üç, her birinin kendi gövdesi var); "Bölüm/Ünite/Kısım N:" satırları iskelette numaralı başlığa çevrilir. Ders
 * bağımsız: yalnız belgenin kendi numaralamasına bakar, başlık uydurmaz. Saf modül.
 */

export type SectionLeaf = { title: string; documentId: string; pages: readonly number[] };

/** Belgenin sayfa metinleri (sayfa → metin); öğretilemeyen sayfa verilmez. */
export type SectionDocument = { documentId: string; pageTexts: Readonly<Record<number, string>> };

/** Dosyanın en üst düzeydeki numaralı kardeş bölümleri, belge sırasıyla. */
export function explicitMainSections(pageTexts: Readonly<Record<number, string>>): SkeletonHeading[] {
  const pages = Object.entries(pageTexts)
    .map(([page, text]) => ({ pageNumber: Number(page), text: cleanOcrPageText(markdownHeadingsToBold(text ?? "")) }))
    .filter((page) => Number.isFinite(page.pageNumber) && page.text.trim())
    .sort((a, b) => a.pageNumber - b.pageNumber);
  if (!pages.length) return [];
  const headings = buildDocumentSkeleton([{ pages }]).headings;
  const siblings = headings.filter((heading) => heading.numberedSibling && !heading.documentTitle);
  if (siblings.length) {
    const top = Math.min(...siblings.map((heading) => heading.depth));
    const main = siblings.filter((heading) => heading.depth === top);
    if (main.length >= NUMBERED_SIBLING_MIN_RUN) return main;
  }
  return titleSlideSections(headings, pages.map((page) => page.pageNumber));
}

/**
 * Sunu (29 Kasım 2026): "Bölüm N: <ad>" çoğu zaman yalnız başlık taşıyan slayttadır; iskelet o başlığı gövdesiz
 * sayıp kardeş bölüm saymıyor (gövde sonraki slaytların kendi başlıklarının altında). Ardışık artan numaralı başlıklar
 * (1, 2, 3 …; en az üç) bölümdür ve bir sonraki numaralı başlığa kadar olan bütün sayfaları kapsar; her bölümün
 * kendi sayfasından başka en az bir sayfası olmalı (yalnız başlıktan ibaret liste bölüm değildir).
 */
function titleSlideSections(headings: readonly SkeletonHeading[], allPages: readonly number[]): SkeletonHeading[] {
  const numbered = headings.filter(
    (heading) => !heading.documentTitle && heading.sources.includes("numbered") && /^\d{1,2}$/.test(heading.number ?? ""),
  );
  if (numbered.length < NUMBERED_SIBLING_MIN_RUN) return [];
  const top = Math.min(...numbered.map((heading) => heading.depth));
  const run = numbered.filter((heading) => heading.depth === top);
  const first = Number(run[0]!.number);
  if (!run.every((heading, index) => Number(heading.number) === first + index)) return [];
  const sorted = [...new Set(allPages)].sort((a, b) => a - b);
  const sections = run.map((heading, index) => {
    const start = Math.min(...heading.pages);
    const next = run[index + 1];
    const end = next ? Math.min(...next.pages) - 1 : (sorted[sorted.length - 1] ?? start);
    return { ...heading, pages: sorted.filter((page) => page >= start && page <= end) };
  });
  return sections.every((section) => section.pages.length >= 2) ? sections : [];
}

/**
 * Konuyu (yaprak) belgenin bir ana bölümüne bağlar: aynı sayfalardaki bölümlerden adına en iyi uyanı; ad uymuyorsa
 * konunun sayfaları yalnız bir bölümün içindeyse o bölüm. Bağlanamayan konu null (birleştirme bugünkü gibi davranır).
 * Anahtar `<belge>:<bölüm sırası>`.
 */
export function leafSectionKeys(leaves: readonly SectionLeaf[], documents: readonly SectionDocument[]): (string | null)[] {
  const sectionsByDoc = new Map(documents.map((doc) => [doc.documentId, explicitMainSections(doc.pageTexts)]));
  return leaves.map((leaf) => {
    const sections = sectionsByDoc.get(leaf.documentId) ?? [];
    if (!sections.length) return null;
    const own = new Set(leaf.pages);
    const overlapping = sections
      .map((heading, index) => ({ heading, index }))
      .filter(({ heading }) => !own.size || heading.pages.some((page) => own.has(page)));
    const named = overlapping
      .filter(({ heading }) => headingBelongsTo(heading, leaf.title))
      .sort((a, b) => headingMatchScore(b.heading.title, leaf.title) - headingMatchScore(a.heading.title, leaf.title));
    const pick = named[0] ?? (overlapping.length === 1 && own.size ? overlapping[0] : undefined);
    return pick ? `${leaf.documentId}:${pick.index}` : null;
  });
}
