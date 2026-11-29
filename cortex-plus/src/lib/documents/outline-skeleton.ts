/**
 * Belge iskeleti ve başlık düzeyinde kapsam (Paket I, 30 Ekim 2026) — ders bağımsız, modelsiz.
 *
 * Canlı stres testinde konu haritası belgenin kendi başlıklarını yuttu: muhasebe notunda "Mizan",
 * "Tekdüzen Hesap Planı", "Azalan Bakiyeler Yöntemi" ayrı konu olmadı; veri yapıları notunda aynı
 * belgelerden bir kurulumda 14, ötekinde 22 konu çıktı, "Kuyruk" yığınla birleşti, "Hash" hiç yoktu.
 * Harita tek model çağrısından geliyordu ve kod yalnız sayfa düzeyine bakıyordu: güçlü modelin
 * haritasında sayfa kapsamı hiç ölçülmüyordu (`MIN_MINI_COVERAGE` yalnız artık kullanılmayan
 * ucuz modelin yolundaydı), içindekiler yalnız istemde bir ipucuydu.
 *
 * Burada kod belgenin iskeletini çıkarır: içindekiler satırları, numaralı/Markdown/kalın/büyük harf
 * başlıklar, slayt başlıkları ve her başlığın sayfa aralığı. Kapsam başlık düzeyinde ölçülür: iskelette
 * kendi öğretimi (tanım, kural, formül, örnek; `carriesOwnTeaching`) olan bir başlık haritada ayrı konu,
 * bir konunun ya da ünitenin adı ya da kodun kaydettiği bir birleştirme (`sourceTitles`) değilse
 * "yutulmuş" sayılır. Kod konu bölmez, başlık uydurmaz: yutulan başlıklar için modelden yalnız o
 * bölümlere bakan bir onarım (`outline-oneshot.ts`, "patch") ister ve dönen konuları haritaya ekler.
 *
 * Belge "finalde yok", "kapsam dışı" diyorsa (`exclusionPhrases`) o başlık yutulmuş sayılmaz.
 *
 * Kullanılan parçalar: başlık satırı `headingOfLine` (ders omurgası), gövde ölçüsü `sectionBodyDetails` +
 * `carriesOwnTeaching` (geniş konu kapısı), içindekiler `extractTocEntries`, glif çözümü
 * `decodeGlyphIdText`, kapsam dışı `exclusionPhrases` + `matchExclusion`.
 */

import { decodeGlyphIdText } from "@/lib/documents/glyph-id-text";
import {
  extractTocEntries,
  isPracticeHeadingText,
  isPracticePage,
  isQuestionOrOptionLine,
  type OutlineUnitDraft,
} from "@/lib/documents/outline-clean";
import {
  SWALLOWED_BODY_MIN,
  carriesOwnTeaching,
  foldHeadingKey,
  isTocPage,
  sectionBodyDetails,
  type HeadingBody,
} from "@/lib/documents/outline-oversize";
import { foldTr } from "@/lib/documents/page-analysis";
import {
  continuationBase,
  isCalloutLabel,
  isJunkTopicTitle,
  isRunningHeader,
  isSatelliteSection,
  normalizeTopicTitle,
} from "@/lib/documents/topic-title";
import { exclusionPhrases, isNonContentSection, matchExclusion } from "@/lib/learning/cross-material-topics";
import { headingOfLine } from "@/lib/learning/lesson-backbone";

export type SkeletonSource = "numbered" | "markdown" | "bold" | "caps" | "slide" | "toc";

export type SkeletonPage = { pageNumber: number; text: string; headings?: string[] };
export type SkeletonFile = { fileName?: string; fileIndex?: number; pages: SkeletonPage[] };

export type SkeletonHeading = {
  /** Temiz başlık (numarasız). */
  title: string;
  /** Belgedeki satır ("3.2 Mizan"). */
  label: string;
  /** Katlanmış, numarasız anahtar. */
  key: string;
  fileIndex: number;
  /** Başlığın ilk göründüğü sayfa. */
  page: number;
  /** Bölümün sayfaları: başlık + gövde (sonraki başlığa kadar). */
  pages: number[];
  /** 1 bölüm, 2 alt bölüm … (numara, Markdown düzeyi ya da içindekiler satırı). */
  depth: number;
  number: string | null;
  sources: SkeletonSource[];
  bodyChars: number;
  /** Kendi öğretimi var (gövde + tanım/kural/formül/örnek işareti ya da tam sayfa). */
  teaching: boolean;
  /** Altında daha derin başlık var: kapsamı alt başlıkları üzerinden ölçülür. */
  parent: boolean;
  /** Dosyanın kendi adı (kapak satırı, ilk slayt): bölüm değil, ölçülmez. */
  documentTitle: boolean;
  /**
   * Belgenin en üst numaralama düzeyinde ardışık numaralı (1., 2., 3. …) kardeş bölümlerden biri
   * (`markNumberedSiblings`): gövdesi kısa olsa da ayrı bölümdür.
   */
  numberedSibling?: boolean;
  /** Numaralı madde bölümü ("2. <konu> … cümlesi."): satırın kendi metninin uzunluğu; başlık satırında yok. */
  itemChars?: number;
};

export type DocumentSkeleton = { headings: SkeletonHeading[] };

/** Bir haritada en çok bu kadar yutulan başlık için onarım istenir (onarım istemi kısa kalsın). */
export const MAX_PATCH_HEADINGS = 12;
/** Neredeyse her sayfada duran numarasız satır sayfa başlığıdır (koşan başlık). */
const RUNNING_SHARE = 0.5;
const RUNNING_MIN_PAGES = 3;
const SLIDE_TITLE_MAX = 80;
/** Bölümün sonraki sayfaya taşması: o sayfada en az bu kadar gövde metni (devam satırı, sayfa kenarı sayılmaz). */
const SECTION_PAGE_MIN_CHARS = 80;

/**
 * Numaralı kardeş bölümler (6 Kasım 2026, canlı telefon denetiminde bulundu). Özet notta "1. …", "2. …", "3. …",
 * "4. …" diye açıkça numaralanmış bölümlerin gövdesi 100-300 karakterdi; `carriesOwnTeaching` 450 karakter istediği
 * için iskelet onları ölçmedi, ilk istemde listelemedi, yutulmuş da saymadı ve harita dört bölümü iki konuda eritti.
 * Ölçü ders bağımsız ve yalnız numaralamaya bakar: dosyanın en üst numaralama düzeyinde, aynı önekle ardışık
 * artan (n, n+1, n+2 …) en az `NUMBERED_SIBLING_MIN_RUN` başlığın her biri, kendi gövdesi en az
 * `NUMBERED_SIBLING_BODY_MIN` karakterse ayrı bölümdür.
 *
 * Liste adımı ayrılır: gövdesi olmayan madde ("1. Konumu belirle" + tek kısa satır) sayılmaz; belgenin bölüm
 * numaralaması ilerlemişken yeniden 1'den başlayan dizi (bir bölümün içindeki numaralı adımlar) sayılmaz.
 */
export const NUMBERED_SIBLING_MIN_RUN = 3;
export const NUMBERED_SIBLING_BODY_MIN = 80;
/** Numaralı madde bölümünde metnin kendisi de bölümdür: satır + altındaki satırlar en az bu kadar. */
export const NUMBERED_ITEM_MIN = 30;

function lastNumberPart(number: string): number {
  return Number(number.split(".").pop());
}

function numberPrefix(number: string): string {
  return number.split(".").slice(0, -1).join(".");
}

/** Dosyanın başlıklarında (belge sırasıyla) numaralı kardeş bölümleri işaretler. */
export function markNumberedSiblings(fileHeadings: SkeletonHeading[]): void {
  const numbered = fileHeadings.filter(
    (heading): heading is SkeletonHeading & { number: string } =>
      Boolean(heading.number) && heading.sources.includes("numbered") && !heading.documentTitle,
  );
  if (numbered.length < NUMBERED_SIBLING_MIN_RUN) return;
  const top = Math.min(...numbered.map((heading) => heading.depth));
  const level = numbered.filter((heading) => heading.depth === top);
  // Ardışık diziler: aynı önek, son parça bir artıyor.
  const runs: (typeof level)[] = [];
  for (const heading of level) {
    const run = runs[runs.length - 1];
    const prev = run?.[run.length - 1];
    if (
      run &&
      prev &&
      numberPrefix(prev.number) === numberPrefix(heading.number) &&
      lastNumberPart(heading.number) === lastNumberPart(prev.number) + 1
    ) {
      run.push(heading);
    } else {
      runs.push([heading]);
    }
  }
  const withBody = (heading: SkeletonHeading) =>
    heading.itemChars != null
      ? heading.itemChars + heading.bodyChars >= NUMBERED_ITEM_MIN
      : heading.bodyChars >= NUMBERED_SIBLING_BODY_MIN;
  // Gövdeli bir dizinin ulaştığı en büyük numara; yeniden başlayan dizi bunu aşmadıkça liste adımıdır.
  let reached = -Infinity;
  for (const run of runs) {
    const first = lastNumberPart(run[0]!.number);
    const restart = first <= reached;
    const sections = run.filter(withBody);
    if (!restart && sections.length >= NUMBERED_SIBLING_MIN_RUN) {
      for (const heading of sections) heading.numberedSibling = true;
    }
    if (sections.length) reached = Math.max(reached, lastNumberPart(run[run.length - 1]!.number));
  }
}

const NUMBER_PREFIX = /^\s*(\d{1,2}(?:\.\d{1,2}){0,3})\.?\s+(?=\p{Lu})/u;
const MARKDOWN_PREFIX = /^(#{1,4})\s+/;
const BOLD_LINE = /^\*\*[^*]+\*\*:?$/;
/** Ön ve arka madde: belgenin yapısı, konu değil (ders terimi değil). */
const FRONT_BACK_MATTER =
  /^(onsoz|sunus|giris|kaynakca|kaynaklar|dizin|sozluk|ekler?|cevap anahtari|cozumler|icindekiler|ozet|sonuc|degerlendirme|preface|introduction|references|bibliography|index|appendix|glossary|summary|conclusion|contents)$/;

function lineKey(line: string): string {
  return line.trim();
}

function slideDeck(file: SkeletonFile): boolean {
  if (/\.(pptx?|odp|key)$/i.test(file.fileName ?? "")) return true;
  const pages = file.pages.filter((page) => (page.text ?? "").trim());
  if (pages.length < 5) return false;
  const sizes = pages.map((page) => page.text.trim().length).sort((a, b) => a - b);
  const median = sizes[Math.floor(sizes.length / 2)] ?? 0;
  if (median > 700) return false;
  const titled = pages.filter((page) => plainTitle(firstLine(page.text)) !== null).length;
  return titled / pages.length >= 0.7;
}

function firstLine(text: string): string {
  return (text ?? "").split(/\n+/).map((line) => line.trim()).find(Boolean) ?? "";
}

/** Slayt başlığı: kısa, cümle sonu yok, kutu etiketi ya da koşan başlık değil. */
function plainTitle(line: string): string | null {
  const text = line.trim().replace(/\s+/g, " ");
  if (!text || text.length > SLIDE_TITLE_MAX || text.startsWith("|")) return null;
  if (/[.!?;,:]$/.test(text) || /[=<>≤≥]/.test(text)) return null;
  const title = normalizeTopicTitle(text.replace(MARKDOWN_PREFIX, "").replace(/\*\*/g, ""));
  const words = title.split(/\s+/).filter(Boolean);
  if (!words.length || words.length > 9) return null;
  if (title.replace(/[^\p{L}]/gu, "").length < 3) return null;
  if (!/^\p{Lu}|^\d/u.test(title)) return null;
  if (isRunningHeader(text) || isCalloutLabel(title) || isSatelliteSection(title)) return null;
  return title;
}

type LineHeading = {
  title: string;
  label: string;
  key: string;
  depth: number;
  number: string | null;
  source: SkeletonSource;
  /** Numaralı madde satırı (`numberedItemSections`): satırın kendi metninin uzunluğu. */
  itemChars?: number;
};

/** Satır başında numaralı madde: "3. Büyük harfle başlayan metin" ya da "3) …". */
const ITEM_LINE = /^(\d{1,2})[.)]\s+(?=[\p{Lu}\d])/u;
/** Madde başlığı: satırın ilk cümleciği, en çok bu kadar kelime (yalnız istem ve eşleştirme için; konu adını model yazar). */
const ITEM_TITLE_WORDS = 5;
const ITEM_LABEL_MAX = 90;
/** İlk maddeden önce en çok bu kadar metin (ya da belgenin %10'u): belgenin adı ve kısa bir giriş. */
const ITEM_LEAD_MAX_CHARS = 400;

/**
 * Numaralı madde bölümleri (6 Kasım 2026, canlı telefon denetiminde bulundu). Özet notun bölümleri ayrı başlık satırı
 * değil, "2. <konu> … cümlesi." diye numaralı maddelerdi; başlık bulucu cümleyi başlık saymadığı için iskelet onları hiç
 * görmedi. Maddeler belgenin TEK bölümleme yapısıysa (dosyada en çok bir başlık var, o da ilk maddeden önce: belgenin
 * adı) ve 1'den ya da n'den ardışık en az `NUMBERED_SIBLING_MIN_RUN` madde varsa her madde bir bölüm başlığıdır.
 * Başlıklı belgedeki numaralı madde listesi (bir bölümün içindeki adımlar ya da olgular) bu yoldan geçmez.
 */
function numberedItemSections(
  body: SkeletonPage[],
  order: readonly { page: number; line: number; heading: LineHeading }[],
  running: ReadonlySet<string>,
): { page: number; index: number; line: string; heading: LineHeading }[] {
  const structural = order.filter((row) => !running.has(row.heading.key));
  if (structural.some((row) => row.heading.number) || structural.length > 1) return [];
  const items: { page: number; index: number; line: string; number: number; rest: string }[] = [];
  for (const page of body) {
    if (isPracticePage(page.text)) continue;
    const lines = page.text.split(/\n+/).map((line) => line.trim()).filter(Boolean);
    lines.forEach((line, index) => {
      const match = ITEM_LINE.exec(line);
      if (!match) return;
      const rest = line.slice(match[0].length).trim();
      if (!rest || ITEM_LABEL.test(rest)) return;
      items.push({ page: page.pageNumber, index, line, number: Number(match[1]), rest });
    });
  }
  // İlk ardışık dizi; tek başlık (belgenin adı) varsa ilk maddeden önce durmalı.
  const run: typeof items = [];
  for (const item of items) {
    const prev = run[run.length - 1];
    if (!prev || item.number === prev.number + 1) run.push(item);
    else if (run.length >= NUMBERED_SIBLING_MIN_RUN) break;
    else run.splice(0, run.length, item);
  }
  if (run.length < NUMBERED_SIBLING_MIN_RUN) return [];
  const lead = structural[0];
  const first = run[0]!;
  if (lead && (lead.page > first.page || (lead.page === first.page && lead.line > first.index))) return [];
  // Maddeler belgeyi baştan bölümler: ilk maddeden önceki metin (belgenin adı, kısa giriş) kısa olmalı. Başlıksız
  // uzun bir belgenin ortasındaki numaralı liste bölüm değildir.
  let before = 0;
  let total = 0;
  for (const page of body) {
    page.text.split(/\n+/).forEach((raw, index) => {
      const length = raw.trim().length;
      total += length;
      if (page.pageNumber < first.page || (page.pageNumber === first.page && index < first.index)) before += length;
    });
  }
  if (before > Math.max(ITEM_LEAD_MAX_CHARS, total * 0.1)) return [];
  return run.map((item) => {
    const clause = item.rest.split(/[;:,(]|\.(?:\s|$)/u)[0]!.trim() || item.rest;
    const title = clause.split(/\s+/).slice(0, ITEM_TITLE_WORDS).join(" ");
    const label = `${item.number}. ${item.rest}`;
    return {
      page: item.page,
      index: item.index,
      line: item.line,
      heading: {
        title,
        label: label.length > ITEM_LABEL_MAX ? `${label.slice(0, ITEM_LABEL_MAX - 1).trimEnd()}…` : label,
        key: foldHeadingKey(`${item.number} ${item.rest}`),
        depth: 1,
        number: String(item.number),
        source: "numbered" as const,
        itemChars: item.rest.length,
      },
    };
  });
}

/** Numaralı öğe etiketi ("Soru 5", "Şekil 2", "Örnek 3"): belgenin biçimi, bölüm değil. */
const ITEM_LABEL =
  /^(?:soru|örnek|ornek|alıştırma|alistirma|test|etkinlik|uygulama|problem|şekil|sekil|tablo|resim|grafik|ek|example|exercise|question|figure|table)\s*\d+\b/iu;

function classifyLine(raw: string, slideTitle: boolean): LineHeading | null {
  // Devam sayfasının başlığı ("Hücre Zarı (devam 2)") aynı başlıktır: anahtar ana başlığınki (31 Ekim 2026).
  const spaced = raw.trim().replace(/\s+/g, " ");
  const text = continuationBase(spaced) ?? spaced;
  if (!text || text.length > 90) return null;
  const bare = text.replace(MARKDOWN_PREFIX, "").replace(/\*\*/g, "").replace(NUMBER_PREFIX, "").trim();
  if (ITEM_LABEL.test(bare) || isJunkTopicTitle(normalizeTopicTitle(bare))) return null;
  const markdown = MARKDOWN_PREFIX.exec(text);
  const numbered = NUMBER_PREFIX.exec(text.replace(MARKDOWN_PREFIX, ""));
  const title = headingOfLine(text, { allowShort: true });
  const label = text.replace(MARKDOWN_PREFIX, "").replace(/\*\*/g, "").replace(/:\s*$/, "").trim();
  if (title) {
    const source: SkeletonSource = markdown ? "markdown" : numbered ? "numbered" : BOLD_LINE.test(text) ? "bold" : "caps";
    const depth = markdown ? markdown[1]!.length : numbered ? numbered[1]!.split(".").length : 1;
    return { title, label, key: foldHeadingKey(label), depth, number: numbered?.[1] ?? null, source };
  }
  if (slideTitle) {
    const plain = plainTitle(text);
    if (plain) return { title: plain, label, key: foldHeadingKey(label), depth: 1, number: null, source: "slide" };
  }
  return null;
}

/**
 * Belgenin iskeleti: her dosyanın başlıkları belge sırasıyla, bölüm sayfaları ve gövde ölçüsüyle.
 * İçindekiler satırı gövdede bir başlıkla eşleşirse ("toc" kaynağı) başlık güçlenir; eşleşmeyen satır
 * iskelete girmez (sayfasını kod uydurmaz).
 */
const ROMAN_VALUE: Record<string, number> = { i: 1, v: 5, x: 10 };

function romanToNumber(text: string): number | null {
  const chars = text.toLowerCase().replace(/ı/g, "i").split("");
  if (!chars.length || chars.some((char) => !(char in ROMAN_VALUE))) return null;
  let total = 0;
  chars.forEach((char, index) => {
    const value = ROMAN_VALUE[char]!;
    const next = ROMAN_VALUE[chars[index + 1] ?? ""] ?? 0;
    total += value < next ? -value : value;
  });
  return total > 0 && total < 40 ? total : null;
}

/** "Bölüm 2: Hücre", "ÜNİTE III – Kalıtım", "Chapter 4. Cells" (ad ayraçtan sonra). Biçim sözcükleri, ders terimi değil. */
/** Türkçe küçük harfe çevrilmiş satırda aranır ("ÜNİTE" büyük İ yüzünden `i` bayrağıyla eşleşmiyor); ad özgün satırdan. */
const SECTION_WORD_LINE =
  /^(?:bölüm|bolum|ünite|unite|kısım|kisim|konu|chapter|section|unit|part)\s+(\d{1,2}|[ıivx]{1,4})\s*[:.)\-–—]\s*(?=\S.{1,110}$)/u;
/** "1.Hücre zarı" (numaradan sonra boşluk yok, ardından büyük harf). */
const TIGHT_NUMBER_LINE = /^(\d{1,2})\.(\p{Lu}\p{Ll}.{0,110})$/u;

/**
 * Bölüm başlığı satırlarını iskeletin okuduğu numaralı biçime çevirir (29 Kasım 2026, P0): "Bölüm 2: Hücre" ve
 * "1.Hücre" başlık sayılmıyordu; 5 bölümlü ders notu tek konuya iniyordu. Yalnız satırın tamamı bir başlıksa; adın ilk
 * harfi büyütülür. Gövde metnine dokunulmaz.
 */
export function normalizeSectionHeadings(text: string): string {
  return text
    .split("\n")
    .map((raw) => {
      const line = raw.trim();
      const lower = line.toLocaleLowerCase("tr");
      const word = lower.length === line.length ? SECTION_WORD_LINE.exec(lower) : null;
      if (word) {
        const number = /^\d+$/.test(word[1]!) ? Number(word[1]) : romanToNumber(word[1]!);
        const rest = line.slice(word[0].length).trim();
        const name = rest.replace(/:\s*$/u, "").trim();
        // Noktayla biten satır başlık değil cümledir ("Bölüm 2: … burada biter.").
        if (number && name && !/[.?!]$/u.test(rest)) {
          return `${number}. ${name.charAt(0).toLocaleUpperCase("tr")}${name.slice(1)}`;
        }
      }
      const tight = TIGHT_NUMBER_LINE.exec(line);
      if (tight && !/[.?!]$/u.test(tight[2]!)) return `${tight[1]}. ${tight[2]}`;
      return raw;
    })
    .join("\n");
}

export function buildDocumentSkeleton(files: SkeletonFile[]): DocumentSkeleton {
  const headings: SkeletonHeading[] = [];
  files.forEach((file, position) => {
    const fileIndex = file.fileIndex ?? position;
    const pages = [...file.pages]
      .map((page) => ({ ...page, text: normalizeSectionHeadings(decodeGlyphIdText(page.text ?? "")) }))
      .sort((a, b) => a.pageNumber - b.pageNumber);
    const body = pages.filter((page) => !isTocPage(page) && (page.text ?? "").trim());
    if (!body.length) return;
    const slides = slideDeck({ ...file, pages: body });

    // 1) Satır satır aday başlıklar.
    const accepted = new Map<number, Map<string, LineHeading>>();
    const order: { page: number; line: number; heading: LineHeading }[] = [];
    const pagesOfKey = new Map<string, Set<number>>();
    for (const page of body) {
      const lines = page.text.split(/\n+/).map((line) => line.trim()).filter(Boolean);
      // Soru sayfası (15 Kasım 2026, Burhan): sayfa eskiden tümüyle atlanıyordu; "3. <Bölüm>" başlığı altında numaralı
      // sorular duran sayfada bölüm başlığı da kayboluyordu. Şimdi ilk soru kökünden ya da şıktan ÖNCEKİ açık bölüm
      // başlığı (numaralı ya da Markdown) korunur. Soruların kendisi, alıştırma bölümünün adı ("Çıkmış Sorular",
      // "Test 3"), kalın/büyük harf satır ve cümle başlık sayılmaz.
      const practice = isPracticePage(page.text);
      const lead = practice ? lines.findIndex((line) => isQuestionOrOptionLine(line)) : lines.length;
      lines.forEach((line, index) => {
        if (practice && (lead < 0 || index >= lead)) return;
        const heading = classifyLine(line, !practice && slides && index === 0);
        if (!heading || !heading.key) return;
        if (
          practice &&
          (!(heading.source === "numbered" || heading.source === "markdown") ||
            /[.?!]$/.test(heading.label) ||
            isPracticeHeadingText(heading.label))
        ) {
          return;
        }
        const onPage = accepted.get(page.pageNumber) ?? new Map<string, LineHeading>();
        onPage.set(lineKey(line), heading);
        accepted.set(page.pageNumber, onPage);
        order.push({ page: page.pageNumber, line: index, heading });
        const seen = pagesOfKey.get(heading.key) ?? new Set<number>();
        seen.add(page.pageNumber);
        pagesOfKey.set(heading.key, seen);
      });
    }
    // 2) Koşan başlık (numarasız, sayfaların yarısında): ne başlık ne sınır.
    const runningMin = Math.max(RUNNING_MIN_PAGES, Math.ceil(body.length * RUNNING_SHARE));
    const running = new Set(
      [...pagesOfKey].filter(([, set]) => set.size >= runningMin).map(([key]) => key),
    );
    for (const [pageNumber, onPage] of accepted) {
      for (const [line, heading] of onPage) {
        if (running.has(heading.key) && heading.source !== "numbered") onPage.delete(line);
      }
      if (!onPage.size) accepted.delete(pageNumber);
    }
    // 2b) Numaralı madde bölümleri: başlık satırı yerine "1. … cümle." diye numaralı maddelerle bölümlenmiş not.
    for (const item of numberedItemSections(body, order, running)) {
      const onPage = accepted.get(item.page) ?? new Map<string, LineHeading>();
      onPage.set(lineKey(item.line), item.heading);
      accepted.set(item.page, onPage);
      order.push({ page: item.page, line: item.index, heading: item.heading });
    }
    // 3) İçindekiler satırları gövdedeki başlıkla eşlenir; eşleşmeyen satır gövdede aranır.
    const tocKeys = new Map<string, { depth: number; number: string | null }>();
    for (const entry of extractTocEntries(pages)) {
      const key = foldHeadingKey(entry.title);
      if (key) tocKeys.set(key, { depth: entry.depth, number: entry.number });
    }
    const known = new Set(order.filter((row) => !running.has(row.heading.key)).map((row) => row.heading.key));
    for (const [key, entry] of tocKeys) {
      if (known.has(key) || running.has(key)) continue;
      for (const page of body) {
        const lines = page.text.split(/\n+/).map((item) => item.trim()).filter(Boolean);
        const lineIndex = lines.findIndex((item) => item.length <= 90 && foldHeadingKey(item) === key);
        const line = lineIndex >= 0 ? lines[lineIndex] : undefined;
        if (!line) continue;
        const heading: LineHeading = {
          title: normalizeTopicTitle(line.replace(MARKDOWN_PREFIX, "").replace(/\*\*/g, "")),
          label: line,
          key,
          depth: entry.depth,
          number: entry.number,
          source: "toc",
        };
        const onPage = accepted.get(page.pageNumber) ?? new Map<string, LineHeading>();
        onPage.set(lineKey(line), heading);
        accepted.set(page.pageNumber, onPage);
        order.push({ page: page.pageNumber, line: lineIndex, heading });
        known.add(key);
        break;
      }
    }

    // 4) Gövde: sonraki iskelet başlığına kadar (geniş konu kapısıyla aynı ölçü). Koşan başlık ve sayfa
    //    numarası satırı gövde değildir; bölümü sonraki sayfaya taşımasın.
    const furniture = (line: string) =>
      isRunningHeader(line) || (running.has(foldHeadingKey(line)) && !NUMBER_PREFIX.test(line));
    const bodyText = body.map((page) => ({
      ...page,
      text: page.text
        .split(/\n+/)
        .filter((line) => !furniture(line.trim()))
        .join("\n"),
    }));
    const bodies: Map<string, HeadingBody> = sectionBodyDetails(
      bodyText,
      (line, page) => {
        const heading = accepted.get(page.pageNumber)?.get(lineKey(line));
        return heading ? heading.key : null;
      },
      SECTION_PAGE_MIN_CHARS,
    );

    // 5) Belge sırası, anahtar başına bir başlık.
    const sorted = order
      .filter((row) => !(running.has(row.heading.key) && row.heading.source !== "numbered"))
      .sort((a, b) => a.page - b.page || a.line - b.line);
    const seenKeys = new Set<string>();
    const fileHeadings: SkeletonHeading[] = [];
    for (const { page, heading } of sorted) {
      if (seenKeys.has(heading.key)) continue;
      seenKeys.add(heading.key);
      const detail = bodies.get(heading.key);
      const toc = tocKeys.get(heading.key);
      const sources: SkeletonSource[] = [heading.source];
      if (toc && heading.source !== "toc") sources.push("toc");
      fileHeadings.push({
        title: heading.title,
        label: heading.label,
        key: heading.key,
        fileIndex,
        page,
        pages: detail?.pages.length ? detail.pages : [page],
        depth: toc?.number && !heading.number ? toc.depth : heading.depth,
        number: heading.number ?? toc?.number ?? null,
        sources,
        bodyChars: detail?.body.length ?? 0,
        teaching: carriesOwnTeaching(detail),
        parent: false,
        documentTitle: false,
        ...(heading.itemChars != null ? { itemChars: heading.itemChars } : {}),
      });
    }
    // Dosyanın ilk numarasız satırı, belge numaralıysa ya da dosyanın adıysa belgenin kendi adıdır.
    const lead = fileHeadings[0];
    const baseName = foldHeadingKey((file.fileName ?? "").replace(/\.[a-z0-9]{1,5}$/i, "").replace(/[_-]+/g, " "));
    if (
      lead &&
      !lead.number &&
      !lead.sources.includes("toc") &&
      (fileHeadings.some((heading) => heading.number) || (baseName && baseName === lead.key))
    ) {
      lead.documentTitle = true;
    }
    // Altında daha derin başlık olan başlık (3. → 3.1): kapsamı alt başlıklarından ölçülür.
    fileHeadings.forEach((heading, index) => {
      for (const next of fileHeadings.slice(index + 1)) {
        if (next.depth <= heading.depth) break;
        heading.parent = true;
        break;
      }
    });
    markNumberedSiblings(fileHeadings);
    headings.push(...fileHeadings);
  });
  return { headings };
}

const MATCH_STOP = new Set([
  "ve", "ile", "veya", "icin", "bir", "bu", "su", "olan", "gibi", "the", "and", "of", "to", "in", "for", "with",
  "giris", "temel", "genel", "bolum", "unite", "konu", "konular", "kisim",
]);

function matchWords(text: string): string[] {
  return foldTr(normalizeTopicTitle(text))
    .split(/[^a-z0-9]+/)
    .filter((word) => word.length >= 3 && !MATCH_STOP.has(word));
}

/** Türkçe ek almış aynı sözcük: "ağaçlar" ~ "ağacı", "bakiye" ~ "bakiyeler"; "seçmeli" ≁ "seçimli". */
export function sameWordStem(a: string, b: string): boolean {
  if (a === b) return true;
  const min = Math.min(a.length, b.length);
  if (min < 4) return false;
  let prefix = 0;
  while (prefix < min && a[prefix] === b[prefix]) prefix += 1;
  return prefix >= Math.max(4, min - 2);
}

/** Başlık bir konunun ya da ünitenin adında temsil ediliyor mu (kelimelerin %60'ı ve en ayırt edici kelime). */
export function headingNamedIn(heading: string, titles: Iterable<string>): boolean {
  const words = matchWords(heading);
  if (!words.length) return true;
  const distinctive = [...words].sort((a, b) => b.length - a.length)[0]!;
  for (const title of titles) {
    const own = matchWords(title);
    if (!own.length) continue;
    const hits = words.filter((word) => own.some((item) => sameWordStem(word, item))).length;
    if (hits / words.length >= 0.6 && own.some((item) => sameWordStem(distinctive, item))) return true;
  }
  return false;
}

/**
 * Başlık ile konu adının ortak kelime payı (0–1, iki yönün büyüğü). Aynı sayfadaki iki konudan hangisinin bölümün
 * sahibi olduğuna karar verir (29 Kasım 2026, P0): "Osmanlı Kuruluş Dönemi" başlığı "Osmanlı Yükselme Dönemi"ne de %60
 * uyuyor diye kuruluş konusu kopya sayılıp düşüyordu; şimdi başlığa daha iyi uyan konu sahibidir.
 */
export function headingMatchScore(heading: string, topicTitle: string): number {
  const a = matchWords(heading);
  const b = matchWords(topicTitle);
  if (!a.length || !b.length) return 0;
  const share = (from: string[], to: string[]) => from.filter((word) => to.some((item) => sameWordStem(word, item))).length / from.length;
  return Math.max(share(a, b), share(b, a));
}

/**
 * Konu adı bu bölümü anıyor mu. Başlık satırında `headingNamedIn`; numaralı madde bölümünde ("2. <konu> … cümlesi.")
 * başlık bir cümledir, o yüzden konu adı maddenin öznesini (ilk ayırt edici kelimesini) taşıyorsa anmış sayılır.
 */
export function topicNamesHeading(heading: { title: string; itemChars?: number; item?: boolean }, topicTitle: string): boolean {
  if (heading.itemChars == null && !heading.item) return headingNamedIn(heading.title, [topicTitle]);
  const subject = matchWords(heading.title)[0];
  if (!subject) return false;
  return matchWords(topicTitle).some((word) => sameWordStem(subject, word));
}

/**
 * Bölüm bu konunun mu: başlık satırında iki yönlü ad eşleşmesi (konu adı başlıkta ya da başlık konu adında); numaralı
 * madde bölümünde yalnız özne (`topicNamesHeading`). Madde başlığı bir cümledir: cümlede geçen sıradan bir kelime
 * ("… asitliğine göre …") başka bir konunun adını taşıyor diye madde o konunun sayılmaz.
 */
export function headingBelongsTo(heading: { title: string; itemChars?: number }, topicTitle: string): boolean {
  if (heading.itemChars != null) return topicNamesHeading(heading, topicTitle);
  return headingNamedIn(topicTitle, [heading.title]) || headingNamedIn(heading.title, [topicTitle]);
}

export type SkeletonGap = {
  heading: string;
  label: string;
  fileIndex: number;
  pageStart: number;
  pageEnd: number;
  /** Başlığın sayfası haritada hangi konunun içinde (yoksa hiçbir konuya bağlanmamış). */
  inTopic: string | null;
  /** Numaralı madde bölümü (başlığı bir cümle; `topicNamesHeading`). */
  item?: boolean;
};

export type SkeletonCoverage = {
  /** Başlık düzeyinde ölçülebilen (kendi öğretimi olan, kapsam içi) başlıklar. */
  measured: number;
  represented: number;
  gaps: SkeletonGap[];
  /** Belge "kapsam dışı" dediği için sayılmayan başlıklar. */
  excludedHeadings: string[];
  /** Haritada duran ama belgenin kapsam dışı dediği konular (haritada kalır; hazırlık listesine girmez). */
  excludedTopics: { title: string; phrase: string }[];
};

type MapTopic = OutlineUnitDraft["topics"][number];

function topicPages(topic: MapTopic): number[] {
  return [...new Set(topic.pageNumbers)].sort((a, b) => a - b);
}

/** Kapsam dışı ifadesiyle aynı konu ("drop"). */
export function excludedBy(title: string, phrases: readonly string[]): string | null {
  return phrases.find((phrase) => matchExclusion(phrase, title) === "drop") ?? null;
}

/** Bütün dosyaların metnindeki kapsam dışı ifadeleri. */
export function skeletonExclusions(files: SkeletonFile[]): string[] {
  const text = files
    .flatMap((file) => file.pages.map((page) => decodeGlyphIdText(page.text ?? "")))
    .join("\n");
  return exclusionPhrases(text);
}

/**
 * Kapsamı ölçülen başlıklar: kendi öğretimi olan, kapsam içi, alt başlığı olmayan bölümler. Ön/arka madde, özet/tekrar
 * ve belgenin kapsam dışı dediği başlık (`excluded`) sayılmaz.
 */
export function measuredSkeletonHeadings(
  skeleton: DocumentSkeleton,
  exclusions: readonly string[] = [],
): { measured: SkeletonHeading[]; excluded: string[] } {
  const excluded: string[] = [];
  const measured: SkeletonHeading[] = [];
  for (const heading of skeleton.headings) {
    const substantive =
      heading.teaching ||
      Boolean(heading.numberedSibling) ||
      (heading.sources.includes("toc") && heading.bodyChars >= SWALLOWED_BODY_MIN);
    if (!substantive || heading.parent || heading.documentTitle) continue;
    const folded = foldTr(heading.title).replace(/[^a-z0-9 ]+/g, " ").trim();
    if (FRONT_BACK_MATTER.test(folded) || isNonContentSection(heading.title) || isSatelliteSection(heading.title)) continue;
    if (excludedBy(heading.title, exclusions)) {
      excluded.push(heading.title);
      continue;
    }
    measured.push(heading);
  }
  return { measured, excluded };
}

/** İlk istemde en çok bu kadar başlık listelenir (istem kısa kalsın). */
export const SKELETON_PROMPT_MAX_HEADINGS = 70;

/**
 * İlk harita isteminde belgenin kendi başlıkları (31 Ekim 2026). Kapsam haritadan SONRA ölçülüyordu; yutulan her başlık
 * ikinci bir model çağrısı ("patch") açıyordu: 30 fotoğraflık notta harita 22 konuda tek hata vermedi ama 11 başlık
 * yutuldu, öğrenci ikinci çağrıyı da bekledi. Liste baştan verilince model aynı çağrıda kapsar; ölçü değişmedi.
 * Konu sınırı (`maxTopics`) başlık sayısından azsa model komşu başlıkları birleştirir ve ikisini de konu adında geçirir
 * (`headingNamedIn` ikisini de temsil edilmiş sayar).
 */
export function skeletonPromptBlock(
  skeleton: DocumentSkeleton,
  options: { exclusions?: readonly string[]; maxTopics: number },
): string {
  const { measured } = measuredSkeletonHeadings(skeleton, options.exclusions ?? []);
  if (measured.length < 2) return "";
  const lines = measured.slice(0, SKELETON_PROMPT_MAX_HEADINGS).map((heading) => {
    const start = Math.min(...heading.pages);
    const end = Math.max(...heading.pages);
    return `- ${heading.label} [d${heading.fileIndex + 1} s.${start === end ? start : `${start}-${end}`}]`;
  });
  const fits = measured.length <= options.maxTopics;
  // Aynı sayfada birden çok bölüm (yapıştırılan uzun metin, kısa not): "sayfa aralıkları ayrıktır" kuralı burada
  // bölümleri tek konuya itiyordu (29 Kasım 2026, P0). Bu durumda konular aynı sayfayı paylaşır.
  const sharedPage = measured.some((heading, index) =>
    measured.some(
      (other, otherIndex) =>
        otherIndex !== index && other.fileIndex === heading.fileIndex && other.pages.some((page) => heading.pages.includes(page)),
    ),
  );
  const shared = sharedPage
    ? " Aynı sayfadaki farklı bölüm başlıkları da ayrı konudur: bu konuların sayfa aralığı aynı sayfayı paylaşabilir (ayrık sayfa kuralının tek istisnası)."
    : "";
  const rule = fits
    ? `Her biri ayrı bir konu olsun (kendi sayfa aralığıyla); bir başlığı başka konunun içinde eritme.${shared}`
    : `Başlık sayısı konu sınırından (${options.maxTopics}) fazla: aynı ünitedeki komşu başlıkları tek konuda birleştir. Konu adı kısa ve doğal olsun (en çok 8 kelime, noktalı virgül yok, başlıkları uç uca ekleme) ama birleştirdiğin başlıkların ana kelimelerini taşısın.`;
  return `\n\nBELGENİN KENDİ BAŞLIKLARI (kod belgeden çıkardı; kendi öğretimi olan bölümler, belge sırasıyla):\n${lines.join("\n")}\n${rule} Sayfa aralıklarını bu listeyle ve [d? s.N] işaretleriyle doğrula. Listede olmayan başlık da konu olabilir.`;
}

/**
 * Başlık düzeyinde kapsam. Bir iskelet başlığı şu üç durumda temsil edilir:
 *   1. haritada ayrı konu: aynı dosyada sayfaları bu bölümde başlayan ve çoğu bu bölümde olan bir konu
 *      (model başlığı başka adla yazmış olabilir);
 *   2. bir konunun ya da ünitenin adı (`headingNamedIn`);
 *   3. kayıtlı birleştirme: bir konunun `sourceTitles` listesinde.
 * Kendi öğretimi olmayan başlık (etiket, kısa liste), ön/arka madde, özet/tekrar bölümü ve alt başlıkları
 * olan üst başlık ölçülmez; belgenin kapsam dışı dediği başlık sayılmaz.
 */
export function skeletonCoverage(
  skeleton: DocumentSkeleton,
  units: OutlineUnitDraft[],
  options: { exclusions?: readonly string[]; singleFile?: boolean } = {},
): SkeletonCoverage {
  const exclusions = options.exclusions ?? [];
  const topics = units.flatMap((unit) => unit.topics.map((topic) => ({ unit: unit.title, topic })));
  const names = [
    ...units.map((unit) => unit.title),
    ...topics.flatMap(({ topic }) => [topic.title, ...(topic.sourceTitles ?? [])]),
  ];
  const fileOf = (topic: MapTopic) => (options.singleFile ? 0 : (topic.fileIndex ?? 0));

  const excludedTopics: SkeletonCoverage["excludedTopics"] = [];
  for (const { topic } of topics) {
    const phrase = excludedBy(topic.title, exclusions);
    if (phrase) excludedTopics.push({ title: topic.title, phrase });
  }

  const { measured: measuredHeadings, excluded: excludedHeadings } = measuredSkeletonHeadings(skeleton, exclusions);

  // Numaralı kardeş bölümler (6 Kasım 2026) her biri ayrı konudur: adı birden çok kardeşi anan konu ya da ünite
  // ("A, B ve C") bir birleştirmedir, hiçbirini tek başına temsil etmez. Kodun kaydettiği birleştirme (`sourceTitles`'ta
  // konunun kendi adı dışındaki adlar, ör. dosyalar arası birleşme) eskisi gibi sayılır.
  const siblingMerge = (title: string, fileIndex: number | null) =>
    measuredHeadings.filter(
      (heading) =>
        heading.numberedSibling &&
        (fileIndex == null || (options.singleFile ? 0 : heading.fileIndex) === fileIndex) &&
        topicNamesHeading(heading, title),
    ).length >= 2;
  const recordedMerges = topics.flatMap(({ topic }) =>
    (topic.sourceTitles ?? []).filter((title) => foldHeadingKey(title) !== foldHeadingKey(topic.title)),
  );
  const siblingNames = (fileIndex: number) => [
    ...units.map((unit) => unit.title).filter((title) => !siblingMerge(title, null)),
    ...topics
      .filter(({ topic }) => fileOf(topic) === fileIndex && !siblingMerge(topic.title, fileIndex))
      .map(({ topic }) => topic.title),
    ...recordedMerges,
  ];

  // 1. Ayrı konu: konunun ilk sayfası bölümün içinde ve sayfalarının yarısı bu bölümde. Her konu bir
  //    bölümün yerini tutar (adı uyan bölüm, yoksa o sayfada başlayan ilk bölüm).
  const owned = new Set<SkeletonHeading>();
  for (const { topic } of topics) {
    const pages = topicPages(topic);
    if (!pages.length) continue;
    const first = pages[0]!;
    if (siblingMerge(topic.title, fileOf(topic))) continue;
    // Konunun adını taşıyan kendi başlığı iskelette varsa (ölçülmese de, gövdesi kısa olduğu için) konu O başlığın
    // yerini tutar; aynı sayfadaki başka bir bölümü konumla sahiplenmez (6 Kasım 2026, canlı: iki bölümlü sayfada
    // haritadaki konu kısa kendi bölümüyle değil sonraki numaralı bölümle eşlendi, o bölüm hiç konu olmadı).
    // `headingNamedIn(x, [])` yalnız x'te eşlenecek kelime yoksa true döner: kelimesiz başlık ya da ad eşleşme sayılmaz.
    const ownHeading = headingNamedIn(topic.title, []) ? undefined : skeleton.headings.find(
      (heading) =>
        !heading.documentTitle &&
        // Üst başlık (altında 1.1, 1.2 …) ölçülmez; o konu ilk alt bölümünü temsil eder (eski kural aynen).
        !heading.parent &&
        !headingNamedIn(heading.title, []) &&
        (options.singleFile ? 0 : heading.fileIndex) === fileOf(topic) &&
        heading.pages.some((page) => pages.includes(page)) &&
        headingBelongsTo(heading, topic.title),
    );
    if (ownHeading) {
      if (measuredHeadings.includes(ownHeading)) owned.add(ownHeading);
      continue;
    }
    // Konumla sahiplenme numaralı kardeşte ancak konunun sayfalarında tek kardeş varsa: aynı sayfayı paylaşan
    // kardeşlerden birini başka adlı bir konu konumla "temsil" edemez (6 Kasım 2026).
    const siblingsHere = measuredHeadings.filter(
      (heading) =>
        heading.numberedSibling &&
        (options.singleFile ? 0 : heading.fileIndex) === fileOf(topic) &&
        heading.pages.some((page) => pages.includes(page)),
    ).length;
    const candidates = measuredHeadings.filter((heading) => {
      if ((options.singleFile ? 0 : heading.fileIndex) !== fileOf(topic)) return false;
      if (heading.numberedSibling && siblingsHere > 1) return false;
      if (!heading.pages.includes(first)) return false;
      const own = new Set(heading.pages);
      return pages.filter((page) => own.has(page)).length * 2 >= pages.length;
    });
    const pick =
      candidates.find((heading) => !owned.has(heading) && headingNamedIn(heading.title, [topic.title])) ??
      candidates.find((heading) => !owned.has(heading) && heading.page === first) ??
      candidates.find((heading) => !owned.has(heading));
    if (pick) owned.add(pick);
  }

  const gaps: SkeletonGap[] = [];
  let represented = 0;
  for (const heading of measuredHeadings) {
    const fileIndex = options.singleFile ? 0 : heading.fileIndex;
    // 2. Konunun ya da ünitenin adı; 3. kayıtlı birleştirme (`sourceTitles`, `names` içinde).
    const named = heading.numberedSibling
      ? siblingNames(fileIndex).some((title) => topicNamesHeading(heading, title))
      : headingNamedIn(heading.title, names);
    if (owned.has(heading) || named) {
      represented += 1;
      continue;
    }
    const host = topics.find(({ topic }) => fileOf(topic) === fileIndex && topic.pageNumbers.includes(heading.page));
    gaps.push({
      heading: heading.title,
      label: heading.label,
      fileIndex: heading.fileIndex,
      pageStart: Math.min(...heading.pages),
      pageEnd: Math.max(...heading.pages),
      inTopic: host?.topic.title ?? null,
      ...(heading.itemChars != null ? { item: true } : {}),
    });
  }
  return {
    measured: measuredHeadings.length,
    represented,
    gaps: gaps.slice(0, MAX_PATCH_HEADINGS),
    excludedHeadings,
    excludedTopics,
  };
}

/** Onarım istemine giden satırlar: yalnız yutulan bölümler, nerede kaldıklarıyla. */
export function skeletonRepairLines(gaps: readonly SkeletonGap[]): string {
  return gaps
    .map((gap) => {
      const where = gap.inTopic
        ? `şu an "${gap.inTopic}" konusunun içinde kalmış`
        : "hiçbir konuya bağlanmamış";
      return `- "${gap.label}" (d${gap.fileIndex + 1} s.${gap.pageStart}-${gap.pageEnd}): ${where}.`;
    })
    .join("\n");
}

type Position = [number, number, number];

function positionOf(topic: MapTopic): Position {
  const pages = topic.pageNumbers.length ? topic.pageNumbers : [Number.MAX_SAFE_INTEGER];
  return [topic.fileIndex ?? 0, Math.min(...pages), Math.max(...pages)];
}

function comparePosition(a: Position, b: Position): number {
  return a[0] - b[0] || a[1] - b[1] || a[2] - b[2];
}

/**
 * Önkoşula saygılı, belge sırasıyla kararlı sıra (Kahn): sırası gelen düğümler arasından belgede en önce
 * duran alınır; önkoşulu henüz yazılmamış düğüm bekler. Döngüde belgede en önce duran seçilir.
 */
function stableOrder<T>(items: T[], position: (item: T) => Position, dependsOn: (item: T, other: T) => boolean): T[] {
  const remaining = items.map((item, index) => ({ item, index, position: position(item) }));
  const out: T[] = [];
  const done = new Set<number>();
  while (remaining.length) {
    const ready = remaining.filter(
      (row) => !remaining.some((other) => other !== row && !done.has(other.index) && dependsOn(row.item, other.item)),
    );
    const pool = ready.length ? ready : remaining;
    pool.sort((a, b) => comparePosition(a.position, b.position) || a.index - b.index);
    const next = pool[0]!;
    out.push(next.item);
    done.add(next.index);
    remaining.splice(remaining.indexOf(next), 1);
  }
  return out;
}

/**
 * Aynı dosyanın öğeleri kendi yerlerinde belge sırasına girer; dosyalar arası dizilişi (hangi sırada hangi
 * dosyanın öğesi geldiği) haritanın kendisi verir. Tek dosyalı kursta bu düz belge sırasıdır.
 */
function orderWithinFiles<T>(
  items: T[],
  fileOf: (item: T) => number,
  position: (item: T) => Position,
  dependsOn: (item: T, other: T) => boolean,
): T[] {
  const slots = new Map<number, number[]>();
  items.forEach((item, index) => {
    const file = fileOf(item);
    slots.set(file, [...(slots.get(file) ?? []), index]);
  });
  const out = [...items];
  for (const indexes of slots.values()) {
    const sorted = stableOrder(indexes.map((index) => items[index]!), position, dependsOn);
    indexes.forEach((slot, i) => {
      out[slot] = sorted[i]!;
    });
  }
  return out;
}

/**
 * Kurs sırası koddan (Paket I): bir dosyanın konuları ve üniteleri belgedeki yerlerine göre (ilk sayfa),
 * önkoşul önce. Model aynı belgeye her kurulumda başka sıra verebiliyordu; aynı harita her seferinde aynı
 * sırayla yazılır. Çok dosyalı kursta dosyalar arası diziliş haritanınkidir (ders notu ile slaytın aynı
 * bölümü yan yana kalır); her dosyanın kendi konuları kendi aralarında belge sırasına girer.
 */
export function orderOutlineByPosition(units: OutlineUnitDraft[]): OutlineUnitDraft[] {
  const fold = (title: string) => title.trim().toLocaleLowerCase("tr");
  const requires = (topic: MapTopic, other: MapTopic) =>
    (topic.prerequisiteTitles ?? []).some((title) => fold(title) === fold(other.title));
  const ordered = units.map((unit) => ({
    ...unit,
    topics: orderWithinFiles(unit.topics, (topic) => topic.fileIndex ?? 0, positionOf, requires),
  }));
  const unitPosition = (unit: OutlineUnitDraft): Position =>
    unit.topics.map(positionOf).sort(comparePosition)[0] ?? [Number.MAX_SAFE_INTEGER, 0, 0];
  const unitRequires = (unit: OutlineUnitDraft, other: OutlineUnitDraft) =>
    unit !== other && unit.topics.some((topic) => other.topics.some((item) => requires(topic, item)));
  return orderWithinFiles(ordered, (unit) => unitPosition(unit)[0], unitPosition, unitRequires);
}

/**
 * Onarımın yazdığı konuları haritaya ekler; haritanın geri kalanına dokunmaz. Aynı adlı konu eklenmez.
 * Konu, onarımın verdiği ünite adı haritada varsa oraya; yoksa yuttuğu konunun ünitesine; o da yoksa
 * belgede önünde duran konunun ünitesine; hiçbiri yoksa yeni üniteye girer. Sayfa çakışmasını kayıt
 * (`exclusivePageRanges`) çözer: bölüm başlığından sonraki sayfalar o bölümündür.
 */
export function mergeOutlinePatch(
  units: OutlineUnitDraft[],
  patch: OutlineUnitDraft[],
  gaps: readonly SkeletonGap[],
  maxTopics: number,
): { units: OutlineUnitDraft[]; added: string[]; removed: string[] } {
  const next = units.map((unit) => ({ ...unit, topics: [...unit.topics] }));
  const keys = new Set(next.flatMap((unit) => unit.topics.map((topic) => foldHeadingKey(topic.title))));
  let total = next.reduce((sum, unit) => sum + unit.topics.length, 0);
  const added: string[] = [];
  const unitOfTopic = (title: string) => next.find((unit) => unit.topics.some((topic) => topic.title === title));
  for (const patchUnit of patch) {
    for (const topic of patchUnit.topics) {
      if (total >= maxTopics) break;
      const key = foldHeadingKey(topic.title);
      if (!key || keys.has(key)) continue;
      const position = positionOf(topic);
      const gap = gaps.find(
        (item) =>
          item.fileIndex === (topic.fileIndex ?? 0) &&
          topic.pageNumbers.some((page) => page >= item.pageStart && page <= item.pageEnd),
      );
      const before = next
        .flatMap((unit) => unit.topics.map((item) => ({ unit, position: positionOf(item) })))
        .filter((row) => row.position[0] === position[0] && comparePosition(row.position, position) <= 0)
        .sort((a, b) => comparePosition(b.position, a.position))[0]?.unit;
      let target =
        next.find((unit) => foldHeadingKey(unit.title) === foldHeadingKey(patchUnit.title)) ??
        (gap?.inTopic ? unitOfTopic(gap.inTopic) : undefined) ??
        before;
      if (!target) {
        target = {
          title: patchUnit.title,
          examWeight: patchUnit.examWeight,
          ...(patchUnit.stage ? { stage: patchUnit.stage } : {}),
          topics: [],
        };
        next.push(target);
      }
      const at = target.topics.filter((item) => comparePosition(positionOf(item), position) <= 0).length;
      target.topics.splice(at, 0, { ...topic, origin: topic.origin ?? "document" });
      keys.add(key);
      total += 1;
      added.push(topic.title);
    }
  }
  // Şemsiye konu (6 Kasım 2026): birden çok yutulan bölümü tek adda toplayan eski konu ("A, B ve C"), onarım o
  // bölümlerin HER BİRİNİ ayrı konu olarak yazdıysa haritadan çıkar; yazılmayan bölüm kaldıysa kalır (içerik kaybolmasın).
  const removed: string[] = [];
  if (added.length) {
    const fresh = new Set(added);
    const addedTitles = next.flatMap((unit) => unit.topics).filter((topic) => fresh.has(topic.title)).map((topic) => topic.title);
    for (const unit of next) {
      unit.topics = unit.topics.filter((topic) => {
        if (fresh.has(topic.title)) return true;
        const asHeading = (gap: SkeletonGap) => ({ title: gap.heading, item: gap.item });
        const named = gaps.filter((gap) => topicNamesHeading(asHeading(gap), topic.title));
        if (named.length < 2) return true;
        if (!named.every((gap) => addedTitles.some((title) => topicNamesHeading(asHeading(gap), title)))) return true;
        removed.push(topic.title);
        return false;
      });
    }
  }
  return { units: next.filter((unit) => unit.topics.length), added, removed };
}
