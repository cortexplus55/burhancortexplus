import { headingNamedIn } from "@/lib/documents/outline-skeleton";
import { foldTr } from "@/lib/text/math-normalize";
import { FIGURE_APPENDIX_LABEL } from "@/lib/learning/figure-pages";
import { headingOfLine } from "@/lib/learning/lesson-backbone";

/**
 * Konu yalıtımı (6 Kasım 2026, canlı sınav) — ders bağımsız, modelsiz.
 *
 * Belgeli hazırlıkta iki konu aynı sayfayı paylaşınca (sayfada iki numaralı bölüm) ders ve konu testi sayfanın
 * tamamından yazılıyordu: bir konunun dersi sonraki konunun bölümünü ayrı kavram yaptı; ders omurgası da o bölümün
 * başlığını "her alt başlık bir ekranda" diye yazara dayatıyordu. Podcast'te bu iş yalnız istem satırıyla
 * (`prepTopicScopeLine`) yapılıyordu.
 *
 * Burada kod sayfayı konunun bölümüne daraltır: sayfadaki başlık satırları (`headingOfLine`, ders omurgasıyla aynı
 * tanım) hazırlığın konu adlarıyla eşlenir; öbür bir konunun başlığından sonraki metin, bu konunun başlığına (ya da
 * hiçbir konunun olmayan bir başlığa, aşağıda) kadar o konunundur ve kaynaktan çıkar. Hiçbir konunun adını taşımayan
 * başlık bulunduğu bölümün sahibine kalır ("sayfada kalan her şey bu konunundur"). Sayfa sonundaki şekil eki
 * (`Şekilde işaretli değerler:`) yalnız kalan metin o şekle ("Şekil N") gönderme yapıyorsa kalır.
 *
 * Kod metin yazmaz, yalnız keser; daraltma metnin çoğunu götürecekse (ya da konunun kendi metni çok kısaysa)
 * sayfalar olduğu gibi kalır. Eşleme `headingNamedIn` (konu haritası kapsamıyla aynı ölçü): konunun adı başlıkta
 * temsil ediliyor mu.
 */

/** Daraltmadan sonra konunun kendi metni en az bu kadar olmalı; yoksa sayfalar değişmez. */
export const TOPIC_SECTION_MIN_CHARS = 120;

const fold = (text: string) => text.trim().toLocaleLowerCase("tr").replace(/\s+/g, " ");

/** Başlık satırı bu konunun adını taşıyor mu (konunun kelimelerinin çoğu ve en ayırt edici kelimesi başlıkta). */
export function headingNamesTopic(heading: string, topic: string): boolean {
  const title = topic.trim();
  if (!title || !heading.trim()) return false;
  return headingNamedIn(title, [heading.replace(/^\s*(?:\d{1,2}(?:\.\d{1,2})*\.?|[IVX]{1,4}[.)])\s+/u, "")]);
}

/** Hazırlığın öbür konuları (bu konunun adı ve boşlar çıkar, tekrar edenler bir kez). */
export function otherTopics(topic: string, siblings: readonly string[]): string[] {
  const own = fold(topic);
  return [...new Map(siblings.filter((other) => other.trim() && fold(other) !== own).map((other) => [fold(other), other.trim()])).values()];
}

/**
 * Yoldaki ve hazırlık sayfasındaki belgeli içerik: yalnız hazırlığın ÖBÜR konularının kısımları bölüm olmaz (30 Ekim
 * 2026, podcast; 6 Kasım 2026'dan beri ders ve konu testi de). Araçlar'da öğrenci konuyu kendisi yazdığı için dar kapsam
 * (`topicScopeLine`) doğru; hazırlıkta konu haritanın bir düğümü ve sayfasında kalan her şey onundur. Öbür konu yoksa
 * satır yok.
 */
export function prepTopicScopeLine(topic: string, siblings: readonly string[]): string {
  const title = topic.trim();
  const others = otherTopics(title, siblings).slice(0, 16);
  if (!title || !others.length) return "";
  return (
    `Öğrenci «${title}» konusunu çalışıyor. Hazırlıktaki şu konular ayrı adımlarda anlatılıyor: ` +
    `${others.map((other) => `«${other}»`).join(", ")}. KAYNAK sayfalarında onların kısımları da geçebilir: onları bölüm ` +
    "yapma, gerekirse bir cümleyle an. Sayfalarda kalan öbür bütün başlıklar bu konunun kapsamındadır; kaynağın bütün " +
    "noktalarını kapsama kuralı onlar için de geçerli."
  );
}

/**
 * Tek konulu sözlünün kapsam satırı (10 Kasım 2026). Sözlü, dersten farklı olarak sayfanın bütün noktalarını
 * kapsamak zorunda değildir; kural daha dardır: sorular yalnız seçilen konudan, hazırlığın öbür konularına geçilmez.
 * Öbür konu yoksa yalnız konunun adı söylenir.
 */
export function oralTopicScopeLine(topic: string, siblings: readonly string[]): string {
  const title = topic.trim();
  if (!title) return "";
  const others = otherTopics(title, siblings).slice(0, 16);
  return (
    `Öğrenci sözlü için YALNIZ «${title}» konusunu seçti. Bütün soruları, beklenen noktaları ve örnek cevapları yalnız bu ` +
    "konunun kapsamından yaz; kaynaktaki öbür ünite ya da alt başlıklara geçme." +
    (others.length
      ? ` Hazırlığın şu konuları bu sözlünün DIŞINDADIR, onlardan soru sorma: ${others.map((other) => `«${other}»`).join(", ")}.`
      : "")
  );
}

/** Ders omurgasından öbür konuların başlıkları çıkar (her alt başlık bir ekranda kuralı onları yazara dayatmasın). */
export function backboneWithoutSiblings(backbone: readonly string[], topic: string, siblings: readonly string[]): string[] {
  const others = otherTopics(topic, siblings);
  if (!others.length) return [...backbone];
  return backbone.filter((heading) => headingNamesTopic(heading, topic) || !others.some((other) => headingNamesTopic(heading, other)));
}

type Owner = "self" | "other";
type Page = { page: number; text: string; label?: string };

const FIGURE_NUMBER = /(?:şekil|sekil|figure|fig\.)\s*(\d{1,3})/giu;

function figureNumbers(text: string): Set<string> {
  return new Set([...text.matchAll(FIGURE_NUMBER)].map((match) => match[1]!));
}

/** Şekil eki: etiket satırından sayfa sonuna; "Şekil N:" satırları ayrı parça. */
function splitAppendix(text: string): { body: string; appendix: string[][] } {
  const lines = text.split("\n");
  const at = lines.findIndex((line) => line.trim() === FIGURE_APPENDIX_LABEL);
  if (at < 0) return { body: text, appendix: [] };
  const parts: string[][] = [];
  for (const line of lines.slice(at + 1)) {
    if (!parts.length || /^\s*(?:şekil|sekil|figure)\s*\d{1,3}\b/iu.test(line)) parts.push([line]);
    else parts[parts.length - 1]!.push(line);
  }
  return { body: lines.slice(0, at).join("\n"), appendix: parts };
}

/**
 * Konunun kendi bölümleri. Yardımcı (etiketli) sayfalara dokunulmaz. Sayfalarda öbür bir konunun başlığı yoksa ya da
 * daraltma konunun metnini {@link TOPIC_SECTION_MIN_CHARS} altına indirecekse sayfalar olduğu gibi döner.
 * `selfNames`: ünite dersinde ünitenin kendi alt konuları (20 Kasım 2026); onların başlığı da bu konunundur ve aynı adı
 * taşıyan öbür ad dışarıda sayılmaz. Verilmezse davranış eskisi gibi.
 */
export function narrowPagesToTopic<T extends Page>(
  pages: readonly T[],
  topic: string,
  siblings: readonly string[],
  options: {
    selfNames?: readonly string[];
    /** Hazırlığın konu sözlüğü (ad + alt başlıklar); yalnız yardımcı sayfaların daraltmasında (`prepTopicVocabulary`). */
    supportVocabulary?: readonly { label: string; subtopics: readonly string[] }[];
  } = {},
): { pages: T[]; narrowed: boolean; dropped: string[] } {
  const unchanged = { pages: [...pages], narrowed: false, dropped: [] as string[] };
  const selfNames = (options.selfNames ?? []).filter((name) => name.trim());
  const selfKeys = new Set(selfNames.map(fold));
  const others = otherTopics(topic, siblings).filter((other) => !selfKeys.has(fold(other)));
  if (!others.length || !topic.trim()) return unchanged;
  const ownKeys = new Set([fold(topic), ...selfKeys]);
  const otherVocabulary = (options.supportVocabulary ?? [])
    .filter((entry) => entry.label.trim() && !ownKeys.has(fold(entry.label)))
    .map((entry) => [entry.label, ...entry.subtopics.filter((name) => !ownKeys.has(fold(name)))]);
  const ownResult = narrowOwnPages(pages, topic, others, selfNames);
  // Etiketli (yardımcı) sayfalar da konunun bölümüne iner (29 Kasım 2026, canlı P0): tek sayfalık karma özet notu
  // birden çok bölümün satırını taşıyordu ve bütün hâliyle öbür konuların dersine giriyordu.
  const ownText = ownResult.pages.filter((page) => !page.label).map((page) => page.text).join("\n");
  const supportDropped: string[] = [];
  let supportChanged = false;
  const result = ownResult.pages.flatMap((page) => {
    if (!page.label) return [page];
    const scoped = scopeSupportText(page.text, { topic, selfNames, others, ownText, otherVocabulary });
    if (!scoped.changed) return [page];
    supportChanged = true;
    supportDropped.push(...scoped.dropped);
    return scoped.text ? [{ ...page, text: scoped.text }] : [];
  });
  if (!ownResult.narrowed && !supportChanged) return unchanged;
  return { pages: result, narrowed: true, dropped: [...ownResult.dropped, ...supportDropped] };
}

/** Konunun kendi (etiketsiz) sayfaları: başlık sahipliğiyle; yardımcı sayfalar olduğu gibi geçer. */
function narrowOwnPages<T extends Page>(
  pages: readonly T[],
  topic: string,
  others: readonly string[],
  selfNames: readonly string[],
): { pages: T[]; narrowed: boolean; dropped: string[] } {
  const unchanged = { pages: [...pages], narrowed: false, dropped: [] as string[] };
  const own = pages.filter((page) => !page.label);
  const classify = (line: string): Owner | "neutral" | null => {
    const heading = headingOfLine(line, { allowShort: true });
    if (!heading) return null;
    if (headingNamesTopic(heading, topic) || selfNames.some((name) => headingNamesTopic(heading, name))) return "self";
    return others.some((other) => headingNamesTopic(heading, other)) ? "other" : "neutral";
  };
  const lines = own.flatMap((page) => splitAppendix(page.text).body.split("\n"));
  const kinds = lines.map(classify);
  // Bölüm sayfanın ortasında başlıyorsa (29 Kasım 2026): sayfalardaki ilk başlık bu konunun kendi başlığıysa ondan
  // önceki metin önceki bölümün kuyruğudur; öbür konunun başlığı o sayfada görünmese de çıkar.
  const firstHeading = kinds.findIndex((kind) => kind !== null);
  const leadBeforeSelf =
    firstHeading > 0 && kinds[firstHeading] === "self" && lines.slice(0, firstHeading).some((line) => line.trim());
  if (!kinds.includes("other") && !leadBeforeSelf) return unchanged;
  // Konunun kendi başlığı hiç yoksa (harita konuya başlıktan başka bir ad vermiş), hiçbir konunun olmayan başlık
  // bu konunundur; varsa adsız başlık bulunduğu bölümün sahibine kalır (alt bölüm).
  const selfNamed = kinds.includes("self");
  let owner: Owner = leadBeforeSelf ? "other" : "self";
  const dropped: string[] = [];
  let keptChars = 0;
  let totalChars = 0;
  const narrowed = pages.map((page) => {
    if (page.label) return page;
    const { body, appendix } = splitAppendix(page.text);
    const kept: string[] = [];
    for (const line of body.split("\n")) {
      const kind = classify(line);
      if (kind === "self" || kind === "other") owner = kind;
      else if (kind === "neutral" && !selfNamed) owner = "self";
      if (kind === "other") dropped.push(headingOfLine(line, { allowShort: true }) ?? line.trim());
      totalChars += line.trim().length;
      if (owner === "self") {
        kept.push(line);
        keptChars += line.trim().length;
      }
    }
    const keptText = kept.join("\n").trim();
    const cited = figureNumbers(keptText);
    const figures = appendix.filter((part) => {
      const numbers = figureNumbers(part[0] ?? "");
      return !numbers.size || [...numbers].some((number) => cited.has(number));
    });
    const text = [keptText, figures.length ? [FIGURE_APPENDIX_LABEL, ...figures.flat()].join("\n") : ""]
      .filter(Boolean)
      .join("\n\n");
    return { ...page, text };
  });
  if (keptChars < TOPIC_SECTION_MIN_CHARS || keptChars === totalChars) return unchanged;
  return { pages: narrowed.filter((page) => page.label || page.text.trim()), narrowed: true, dropped };
}

/** Yardımcı sayfanın konuya kalan kısmı bundan kısaysa sayfa hiç gitmez (yalnız bir şey çıkarıldıysa). */
export const SUPPORT_SCOPE_MIN_CHARS = 40;

/** Kapsam ölçüsünde sayılmayan genel sözcükler (katlanmış, ilk 5 harf). */
const SCOPE_STOPWORDS = new Set([
  "ve", "ile", "veya", "icin", "gibi", "olan", "olara", "bir", "bu", "su", "daha", "cok", "her", "ise", "ama", "kadar",
  "sonra", "once", "konu", "konus", "bolum", "unite", "giris", "temel", "kavra", "nedir", "neden", "nasil", "ornek",
  "ozet", "notu", "not", "the", "and", "of",
]);

function scopeStems(text: string): Set<string> {
  return new Set(
    foldTr(text)
      .split(/[^a-z0-9]+/)
      .filter((word) => word.length >= 3 && !/^\d+$/.test(word))
      .map((word) => (word.length > 5 ? word.slice(0, 5) : word))
      .filter((stem) => !SCOPE_STOPWORDS.has(stem)),
  );
}

const LIST_LINE = /^\s*(?:[-–•·▪●*>]|\d{1,2}[.)]|[a-zA-ZçğıöşüÇĞİÖŞÜ][.)])\s+|→|->|=>|⇒/u;

/**
 * Yardımcı sayfanın bu konuya ait kısmı (29 Kasım 2026, canlı P0, ders bağımsız). Tek sayfalık karma not (el yazısı özet,
 * slayt, kısa Word notu) birden çok bölümün satırını taşıyabilir; sayfa bir konuya bütün olarak bağlanınca öbür bölümün
 * örneği bu konunun dersine sızıyordu. Kod metin yazmaz, yalnız keser:
 *   1. Sayfadaki başlık satırları konu adlarıyla eşlenir (`headingNamesTopic`): öbür konunun başlığından sonraki kısım çıkar,
 *      bu konunun başlığından sonraki kısım kalır. Sahiplik her sayfanın başında sıfırlanır (başka dosyanın sayfası).
 *   2. Hiçbir başlığa bağlanmayan kısım satır satır (liste satırı) ya da paragraf paragraf ölçülür: öbür bir konunun ADININ
 *      sözcükleri, bu konunun adı ve kendi sayfalarının sözcüklerinden ağır basıyorsa çıkar; belirsiz kısım kalır.
 * Hiçbir şey çıkmadıysa metin aynen döner; konuya kalan kısım çok kısaysa sayfa hiç gitmez.
 */
export function scopeSupportText(
  text: string,
  context: {
    topic: string;
    selfNames?: readonly string[];
    others: readonly string[];
    ownText?: string;
    /** Öbür konuların sözlüğü (konu başına ad + alt başlıklar); verilmezse yalnız öbür konuların adları. */
    otherVocabulary?: readonly (readonly string[])[];
  },
): { text: string; changed: boolean; dropped: string[] } {
  const same = { text, changed: false, dropped: [] as string[] };
  const others = context.others.filter((other) => other.trim());
  if (!others.length || !context.topic.trim() || !text.trim()) return same;
  const selfNames = [context.topic, ...(context.selfNames ?? [])].filter((name) => name.trim());
  const selfNameStems = new Set(selfNames.flatMap((name) => [...scopeStems(name)]));
  const ownStems = scopeStems(context.ownText ?? "");
  const vocabulary = [...others.map((name) => [name]), ...(context.otherVocabulary ?? [])];
  const otherStems = vocabulary.map((names) => [
    ...new Set(names.flatMap((name) => [...scopeStems(name)]).filter((stem) => !selfNameStems.has(stem))),
  ]);

  const { body, appendix } = splitAppendix(text);
  const lines = body.split("\n");
  type Segment = { owner: "self" | "other" | "open"; lines: string[] };
  const segments: Segment[] = [{ owner: "open", lines: [] }];
  const classify = (line: string): "self" | "other" | "neutral" | null => {
    const heading = headingOfLine(line, { allowShort: true });
    if (!heading) return null;
    if (selfNames.some((name) => headingNamesTopic(heading, name))) return "self";
    return others.some((other) => headingNamesTopic(heading, other)) ? "other" : "neutral";
  };
  const kinds = lines.map(classify);
  const selfNamed = kinds.includes("self");
  for (const [index, line] of lines.entries()) {
    const kind = kinds[index];
    const current = segments[segments.length - 1]!;
    if (kind === "self" || kind === "other") segments.push({ owner: kind, lines: [line] });
    // Adsız başlık: sayfada bu konunun başlığı varsa bulunduğu bölümün alt başlığıdır; yoksa ölçüyle karar verilir.
    else if (kind === "neutral") segments.push({ owner: selfNamed ? current.owner : "open", lines: [line] });
    else current.lines.push(line);
  }

  const dropped: string[] = [];
  /** Birimin sahibi: bu konu, öbür konu ya da işaretsiz (hiçbir adın sözcüğü yok). */
  const decide = (unit: string): "self" | "other" | "none" => {
    const stems = scopeStems(unit);
    let self = 0;
    for (const stem of stems) self += selfNameStems.has(stem) ? 3 : ownStems.has(stem) ? 1 : 0;
    const other = Math.max(0, ...otherStems.map((list) => 3 * list.filter((stem) => stems.has(stem)).length));
    if (other > 0 && other > self) return "other";
    return self > 0 ? "self" : "none";
  };
  /** Başlık gibi duran kısa satır (noktalamasız): sahipliği kendi işareti olmayan sonraki satırlara geçer. */
  const titleLike = (line: string) => {
    const text = line.trim();
    return text.length <= 60 && !/[.!?;:,]$/u.test(text) && !LIST_LINE.test(text);
  };
  const kept: string[] = [];
  for (const segment of segments) {
    if (segment.owner === "self") {
      kept.push(...segment.lines);
      continue;
    }
    if (segment.owner === "other") {
      const heading = segment.lines.find((line) => line.trim());
      if (heading) dropped.push(headingOfLine(heading, { allowShort: true }) ?? heading.trim().slice(0, 80));
      continue;
    }
    // Açık kısım: paragraflar; liste ya da kısa not satırları tek tek (el yazısı özet notu).
    let paragraph: string[] = [];
    let carried: "self" | "other" | null = null;
    const flush = () => {
      if (!paragraph.length) return;
      const lines = paragraph.filter((line) => line.trim());
      const shortLines = lines.filter((line) => line.trim().length <= 70).length;
      const listy = lines.length > 1 && (paragraph.some((line) => LIST_LINE.test(line)) || shortLines * 5 >= lines.length * 3);
      const units = listy ? paragraph.map((line) => [line]) : [paragraph];
      for (const unit of units) {
        const joined = unit.join("\n");
        if (!joined.trim()) {
          kept.push(...unit);
          continue;
        }
        const verdict = decide(joined);
        const owner = verdict === "none" ? carried : verdict;
        if (verdict !== "none" && unit.length === 1 && titleLike(joined)) carried = verdict;
        if (owner === "other") dropped.push(joined.trim().slice(0, 80));
        else kept.push(...unit);
      }
      paragraph = [];
    };
    for (const line of segment.lines) {
      if (!line.trim()) {
        flush();
        kept.push(line);
      } else paragraph.push(line);
    }
    flush();
  }
  if (!dropped.length) return same;
  const keptText = kept.join("\n").replace(/\n{3,}/g, "\n\n").trim();
  const cited = figureNumbers(keptText);
  const figures = appendix.filter((part) => {
    const numbers = figureNumbers(part[0] ?? "");
    return !numbers.size || [...numbers].some((number) => cited.has(number));
  });
  if (keptText.replace(/\s+/g, " ").length < SUPPORT_SCOPE_MIN_CHARS) return { text: "", changed: true, dropped };
  const scoped = [keptText, figures.length ? [FIGURE_APPENDIX_LABEL, ...figures.flat()].join("\n") : ""].filter(Boolean).join("\n\n");
  return { text: scoped, changed: true, dropped };
}

/**
 * Konunun sayfa penceresi (29 Kasım 2026, canlı denetim). Ders, test, Doğru/Yanlış ve kartlar konunun en çok 6
 * ardışık sayfasından yazılır (`corePageRun`). Konunun kaynak aralığı geniş geldiğinde (birleşen ünite, modelin geniş
 * atfı) pencere aralığın BAŞINDAN seçiliyordu: belgenin son bölümünün etkinliğine belgenin baştaki sayfaları
 * gidiyordu. Pencere artık konunun kendi başlığının geçtiği ilk sayfadan başlar; başlık bulunamazsa bugünkü seçim.
 * Kod metin yazmaz, yalnız sayfa seçer. Saf.
 */
export function topicPageWindow(
  pages: readonly number[],
  pageTexts: Readonly<Record<number, string>>,
  topic: string,
  max = 6,
  pick: (pages: number[], max: number) => number[] = (list, limit) => list.slice(0, limit),
): number[] {
  const sorted = [...new Set(pages.filter((page) => Number.isInteger(page) && page > 0))].sort((a, b) => a - b);
  if (sorted.length <= max || !topic.trim()) return pick(sorted, max);
  const start = sorted.find((page) =>
    (pageTexts[page] ?? "").split(/\n+/).some((line) => {
      const heading = headingOfLine(line);
      return heading ? headingNamesTopic(heading, topic) : false;
    }),
  );
  if (start == null) return pick(sorted, max);
  return sorted.filter((page) => page >= start).slice(0, max);
}
