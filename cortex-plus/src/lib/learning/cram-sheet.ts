import type { LessonSourceMatch } from "./source-preview";
import type { LessonBlock, LessonV3 } from "@/lib/learning/lesson-v3";
import { hasFalseArithmetic } from "@/lib/learning/answer-key-consistency";
import { readSourceCorrectionWarning, repeatsSourceError, type SourceCorrectionWarning } from "@/lib/learning/source-correction";
import { foldTr, formulaCore, formulaRelationKeys, mathNormalize } from "@/lib/text/math-normalize";
import { unresolvedVisualReference } from "@/lib/learning/answer-consistency";
import { splitTurkishSentences, turkishSentenceEnds } from "@/lib/text/turkish-sentences";

/**
 * Sınav sabahı kâğıdı (31 Ekim 2026, Paket J3 #14, ürün sahibinin isteği): hazırlığın kayıtlı derslerinden,
 * öğretmen analizinin "Sınavda sorulur" maddelerinden ve öğrencinin en çok yanıldığı noktalardan tek sayfalık
 * son tekrar. **Model çağrısı yok**: her satır zaten kayıtlı ve denetlenmiş bir içeriğin kopyası; kod metin yazmaz,
 * yalnız seçer, tekrarı atar ve kırpar. Konular yolun sırasıyla; kâğıt yazdırılınca yaklaşık bir A4 sayfasına
 * sığsın diye sayı sınırlı (`CRAM_LIMITS`). Yükleyici `cram-sheet-load.ts`; bu dosya saf (istemci de okur).
 */

export const CRAM_SHEET_TITLE = "⚡ Sınav Sabahı 15 Dakikalık Son Tekrar & Formül Kağıdı";
/** Kısa ad: Plus kapısının cümlesi ve rozetin okunuşu (11 Kasım 2026: kâğıt ücretsiz hesapta açılmaz). */
export const CRAM_SHEET_NAME = "Sınav sabahı kâğıdı";
export const CRAM_PRINT_LABEL = "Yazdır / PDF olarak kaydet";
export const CRAM_EMPTY_TEXT =
  "Önce birkaç ders bitir: formüller, sınav tuzakları, hafıza çivileri ve en çok yanıldığın noktalar burada tek sayfada toplanır.";
export const CRAM_WEAK_HEADING = "🎯 En çok yanıldığın noktalar";

export function examPrepCramSheetHref(prepId: string): string {
  return `/deneme-sinavlari/${prepId}/sinav-sabahi`;
}

export type CramKind =
  | "formula"
  | "teacher"
  | "exam"
  | "trap"
  | "mnemonic"
  | "hook"
  | "remember"
  | "warn"
  | "definition"
  | "point"
  | "procedure";

/** Kâğıtta satırın önündeki küçük etiket. */
export const CRAM_KIND_LABEL: Record<CramKind, string> = {
  formula: "Formül",
  teacher: "Hoca uyarısı",
  exam: "Sınav ipucu",
  trap: "Sınav tuzağı",
  mnemonic: "Ezber kodu",
  hook: "Hafıza çivisi",
  remember: "Akılda tut",
  warn: "Dikkat",
  definition: "Tanım",
  point: "Sınavda sorulur",
  procedure: "Adımlar",
};

/** Konunun payı dolunca önce bunlar kalır: formül ve sınav ipucu, sonra tuzak ve hafıza, en son adım listesi. */
const KIND_ORDER: readonly CramKind[] = [
  "formula",
  "teacher",
  "exam",
  "trap",
  "mnemonic",
  "hook",
  "remember",
  "warn",
  "definition",
  "point",
  "procedure",
];

/** Filtre çiplerinde "Sınav tuzakları" altında görünen türler (15 Kasım 2026). */
export const CRAM_TRAP_KINDS: ReadonlySet<CramKind> = new Set<CramKind>(["trap", "warn", "teacher"]);

export const CRAM_LIMITS = {
  /** Bütün konuların toplam satırı (iki sütunlu A4). */
  total: 36,
  perTopicMax: 6,
  perTopicMin: 2,
  weakSpots: 8,
  focusTopics: 3,
  /** Tam cümleyle biten satırın üst sınırı (15 Kasım 2026'dan beri satır cümle ortasında kesilmez). */
  text: 220,
  /** Tuzak satırı iki parçalıdır ("Sakın … · Doğrusu …"); ikisi birlikte kalır. */
  trap: 320,
  /** Formül özeti en çok bu kadar formül. */
  formulas: 18,
  /** Notun kendi kuralları ("Hoca uyarısı"). */
  teacherRules: 6,
  title: 70,
} as const;

export type CramItem = { kind: CramKind; title: string | null; text: string; source?: LessonSourceMatch };
/**
 * Bölüm rozeti: `low` = ölçülmüş ve %75'in altında ("Zayıf · %X"), `wrongs` = başarısı yeterli ama açık
 * yanlışı / yanılgısı var ("Dikkat · N açık yanlış"). Yüzde yalnız `low`da yazılır (6 Kasım 2026: %100 ölçülen
 * konu açık bir yanılgısı yüzünden "Zayıf · %100" diye çıkıyordu).
 */
export type CramWeakReason = "low" | "wrongs";
export type CramSection = {
  topic: string;
  /** Öğrencinin eklediği tahta notları baskıya yalnız açık seçimle girer. */
  source?: "board";
  percent: number | null;
  weak: boolean;
  reason: CramWeakReason | null;
  openWrongs: number;
  items: CramItem[];
};
export type CramWeakSpot = { text: string; topic: string | null };
export type CramFocusTopic = { label: string; percent: number | null; openWrongs?: number; reason?: CramWeakReason };

/** Bu yüzdenin altındaki ölçülmüş konu zayıftır (hedef puandan bağımsız sabit taban). */
export const CRAM_WEAK_BELOW = 75;

/** Konu gerçekten dikkat istiyor mu: ölçülmüş ve %75'in altında ya da açık yanlışı var. Değilse null. */
export function cramWeakReason(topic: { percent: number | null; openWrongs?: number | null }): CramWeakReason | null {
  if (topic.percent != null && topic.percent < CRAM_WEAK_BELOW) return "low";
  if ((topic.openWrongs ?? 0) > 0) return "wrongs";
  return null;
}

/** "Önce bunlara bak" satırındaki konunun notu: "%40" ya da "2 açık yanlış". */
export function cramFocusNote(topic: CramFocusTopic): string | null {
  if (topic.reason === "low" && topic.percent != null) return `%${topic.percent}`;
  if (topic.reason === "wrongs" && (topic.openWrongs ?? 0) > 0) return `${topic.openWrongs} açık yanlış`;
  return null;
}

/** Bölüm başlığındaki rozet; zayıf değilse null. */
export function cramSectionBadge(section: Pick<CramSection, "reason" | "percent" | "openWrongs">): string | null {
  if (section.reason === "low") return section.percent != null ? `Zayıf · %${section.percent}` : "Zayıf";
  if (section.reason === "wrongs") return `Dikkat · ${section.openWrongs} açık yanlış`;
  return null;
}

/** Formül özetinin satırı: hangi konudan geldiği yazılır. */
export type CramFormula = { topic: string; title: string | null; text: string; source?: LessonSourceMatch };

/** Kâğıdın kapsamı (29 Kasım 2026): planlı konulardan kaçının dersi ya da sınav maddesi kâğıda girdi. */
export type CramCoverage = { covered: number; total: number };

/** Kapsam satırı: "X / Y konudan derlendi · Diğer konuları işledikçe özetin otomatik genişler". */
export function cramCoverageLine(coverage: CramCoverage | null | undefined): string | null {
  if (!coverage || coverage.total <= 0) return null;
  const head = `${coverage.covered} / ${coverage.total} konudan derlendi`;
  return coverage.covered < coverage.total ? `${head} · Diğer konuları işledikçe özetin otomatik genişler` : head;
}

export type CramSheet = {
  sections: CramSection[];
  /** Planlı konu yoksa null. */
  coverage?: CramCoverage | null;
  weakSpots: CramWeakSpot[];
  focusTopics: CramFocusTopic[];
  /**
   * Hazırlığın bütün formülleri, kâğıdın başında toplu (15 Kasım 2026). 1 Aralık 2026'dan beri özette duran formül konu
   * bölümünde ikinci kez yoktur; bölümde yalnız özete sığmayan formül kalır.
   */
  formulas: CramFormula[];
  /** Notun kendi kuralları ("… alınız", "… kabul edilir"): kâğıdın başında "Hoca uyarısı" (15 Kasım 2026). */
  teacherRules: string[];
  itemCount: number;
  empty: boolean;
};

export type CramConcept = CramItem & { id: string; topic: string };
export type CramSourceResolver = (source: { file: string; page?: number }, item: CramItem, analysisDocumentId?: string) => LessonSourceMatch | undefined;

export type CramSheetInput = {
  resolveSource?: CramSourceResolver;
  /** Yolun sırasıyla konular; `key` derslerin ve maddelerin bağlandığı anahtar. */
  topics: readonly { key: string; label: string }[];
  /** Kayıtlı dersler (eskiden yeniye). `topicKey` yoksa ya da hiçbir konuya uymuyorsa dersin adıyla ayrı bölüm. */
  lessons: readonly { topicKey: string | null; lesson: LessonV3 }[];
  examPoints?: readonly { topicKey: string; points: readonly string[]; documentId?: string; pages?: number[] }[];
  /** Öncelik sırasıyla (en çok yanılınan önce). Metin kavramsal derstir (`missLesson`), soru kökü değil. */
  weakSpots?: readonly CramWeakSpot[];
  /** En zayıf konular (tek seçici `rankFinalStepTopics`). */
  focusTopics?: readonly CramFocusTopic[];
  /** Notun kendi kural satırları (`loadSourceRules`). */
  teacherRules?: readonly string[];
  /** "Tahtada anlat" notları (11 Aralık 2026): öğrencinin kâğıda eklediği tahtaların maddeleri. */
  boardNotes?: readonly { title: string; lines: readonly string[] }[];
};

/** Tahta notunun bölüm başlığının öneki. */
export const CRAM_BOARD_PREFIX = "Tahta notu · ";

export function isBoardNote(section: CramSection): boolean {
  // Önceden derlenen kâğıtlarda kaynak alanı yerine yalnız başlık öneki vardı.
  return section.source === "board" || section.topic.startsWith(CRAM_BOARD_PREFIX);
}

/** Öğretmen analizinin "Sınavda sorulur" maddesi kayıtta bu uzunlukta kesilir (`teacher-brain.ts` textList). */
export const EXAM_POINT_STORED_MAX = 220;

/** Cümle sonu: Türkçe cümle bölücüsünün sınırları ("II.", "116.", "Prof." gibi noktalarda bitmez). */
const SENTENCE_END = "sentence" as const;
const CLAUSE_END = /\s(?:·|;|–|—)\s|;\s/g;
const ENDS_WHOLE = /[.!?)\]»"”']$/u;
const CUT_MARK = /\s*(?:\.\.\.|…)$/u;

/**
 * `max` içindeki son sınır (`pattern`). Sonuç en az 25 karakter; `minRatio` verilirse sınırın o kadarı da (uzun metnin
 * ilk birkaç sözcüğü tek başına satır olmasın). Kayıtta kesilmiş metinde oran yok: tam cümle ne kadarsa o kalır.
 */
function lastBoundary(text: string, max: number, pattern: RegExp | typeof SENTENCE_END, keepMark: boolean, minRatio = 0.35): string | null {
  const window = text.slice(0, max);
  let end = -1;
  if (pattern === SENTENCE_END) {
    // Bölücünün gördüğü cümle sonları; pencerenin kendi sonu ancak ardından boşluk ya da metin sonu geliyorsa ve
    // bölücü orada da cümle bitiriyorsa ("II." ya da "Prof." ile biten pencere sınır sayılmaz).
    const trimmed = window.trimEnd();
    const ends = turkishSentenceEnds(trimmed);
    const rest = text.slice(trimmed.length);
    if ((!rest || /^\s/u.test(rest)) && turkishSentenceEnds(`${trimmed} X`).includes(trimmed.length)) ends.push(trimmed.length);
    end = ends.length ? Math.max(...ends) : -1;
  } else {
    for (const match of window.matchAll(pattern)) {
      end = keepMark ? match.index! + match[0].length : match.index!;
    }
  }
  if (end < 0) return null;
  const cut = window.slice(0, end).trim();
  return cut.length >= Math.max(25, Math.min(max, text.length) * minRatio) ? cut : null;
}

/**
 * Kâğıt satırı TAM biter (15 Kasım 2026, ürün sahibi: "her madde tam cümle olarak bitsin"). Canlıda satırlar kelime
 * ortasında kesiliyordu ("…daha büyük olduğ"): öğretmen analizinin maddesi kayıtta 220 karakterde kesilmiş, kâğıt da
 * 170'te "…" ile kesiyordu. Şimdi:
 * - kayıtta kesilmiş metin (sonu "…"/"..." ya da `storedMax` uzunluğunda ve cümle sonu yok) son tam cümlesine çekilir;
 *   tam cümle yoksa satır hiç basılmaz;
 * - sınırı aşan metin son cümle (yoksa son yan cümle: "·", ";") sınırında biter; o da yoksa satır basılmaz.
 * Kod cümle yazmaz, yalnız keser ya da atar.
 */
export function fitCramText(text: string, options: { max?: number; storedMax?: number } = {}): string | null {
  const max = options.max ?? CRAM_LIMITS.text;
  const value = clean(text);
  if (value.length < 2) return null;
  // Yanlış işlem taşıyan satır (kayıtlı eski içerik dahil) kâğıda basılmaz (19 Kasım 2026, Faz 1-A §3).
  if (hasFalseArithmetic(value)) return null;
  const cutInStore =
    CUT_MARK.test(value) || (options.storedMax != null && value.length >= options.storedMax - 4 && !ENDS_WHOLE.test(value));
  if (cutInStore) {
    const body = value.replace(CUT_MARK, "");
    return lastBoundary(body, Math.min(max, body.length), SENTENCE_END, true, 0);
  }
  if (value.length <= max) return value;
  return lastBoundary(value, max, SENTENCE_END, true) ?? lastBoundary(value, max, CLAUSE_END, false);
}

const FORMULA_SHAPE = /\$[^$]+\$|[\p{L}\p{N})\]²³]\s*(?:=|≈|∝)\s*[\p{L}\p{N}(√±\-−]/u;
const WARN_CUE = /(?<![\p{L}])(?:dikkat\p{L}*|karıştır\p{L}*|sanıl\p{L}*|unutma\p{L}*|tuzak\p{L}*|asla|yanılg\p{L}*|hata\p{L}*)(?![\p{L}])/iu;
const DEFINITION_CUE = /(?<![\p{L}])(?:denir|adı verilir|olarak tanımlanır|tanımlanır)(?![\p{L}])/iu;

/**
 * "Sınavda sorulur" maddesinin türü (15 Kasım 2026, ürün sahibi: 32 maddenin 29'u aynı etiketi taşıyordu). Kod metne
 * dokunmaz; yalnız biçiminden okur: eşitlik/formül → Formül, uyarı sözcüğü → Dikkat, tanım kalıbı → Tanım.
 */
export function classifyPoint(text: string): CramKind {
  if (FORMULA_SHAPE.test(text)) return "formula";
  if (WARN_CUE.test(text)) return "warn";
  if (DEFINITION_CUE.test(text)) return "definition";
  return "point";
}

/** Şekil, tablo ya da şıkka bağlı soru kökü: kâğıtta tek başına anlamsız (15 Kasım 2026). */
const BOUND_PATTERNS: RegExp[] = [
  /\?/u,
  /(?:\.\.\.|…|_{2,})/u,
  // Öncül numarası: "III numaralı", "I. ve II.", "II ve III"
  /(?<![\p{L}])(?:I{1,3}|IV|VI{0,3})(?:\s*numaral\p{L}*|\s*nolu|\s+(?:ve|ile)\s+(?:I{1,3}|IV|VI{0,3})(?![\p{L}.]))/u,
  // Harfle adlandırılmış noktalar: "K, L ve M noktaları", "X noktası"
  /(?<![\p{L}])\p{Lu}(?:\s*(?:,|ve)\s*\p{Lu})*\s+noktas?\p{L}*/u,
  // Soru dili ve şık/seçenek gönderimi
  /(?<![\p{L}])(?:hangisi\p{L}*|hangileri\p{L}*|kaçtır|kaçıncı\p{L}*|buna göre|doğru cevap|yanlış cevap|seçenek\p{L}*|şıkk?\p{L}*)(?![\p{L}])/iu,
  /(?<![\p{L}])[A-E]\)|(?<![\p{L}])[A-E]\s+şıkk\p{L}*/u,
];

export function questionBound(text: string): boolean {
  const value = clean(text);
  if (!value) return true;
  if (BOUND_PATTERNS.some((pattern) => pattern.test(value))) return true;
  return unresolvedVisualReference(value) != null;
}

function sentencesOf(text: string): string[] {
  return splitTurkishSentences(clean(text))
    .map((part) => part.trim())
    .filter(Boolean);
}

/**
 * Yanlıştan çıkan kavramsal ders (15 Kasım 2026, ürün sahibi: "test sorusu köklerini kural yapma"). Kâğıda soru kökü
 * basılmaz; sorunun açıklamasındaki ilk bağımsız cümle (şekle, öncül numarasına ya da şıkka bağlı olmayan, 25-220
 * karakter) basılır. Doğru/yanlışta yanlış önermenin doğru hâli zaten bir kuraldır. Kart (ön/arka) kavramdır. Hiçbiri
 * yoksa satır yok: kod yeni cümle yazmaz.
 */
export function missLesson(input: {
  mode?: unknown;
  prompt?: unknown;
  explanation?: unknown;
  corrected?: unknown;
  trueFalse?: unknown;
  front?: unknown;
  back?: unknown;
}): string | null {
  if (input.mode === "recall") {
    const front = clean(input.front);
    const back = clean(input.back);
    if (!front || !back) return null;
    if (back.length >= 25 && !questionBound(back)) return fitCramText(back);
    return questionBound(front) ? null : fitCramText(`${front} → ${back}`);
  }
  const corrected = clean(input.corrected);
  if (input.trueFalse === true && corrected && !questionBound(corrected)) return fitCramText(corrected);
  for (const sentence of sentencesOf(String(input.explanation ?? "")).slice(0, 4)) {
    if (sentence.length < 25 || sentence.length > CRAM_LIMITS.text) continue;
    if (!ENDS_WHOLE.test(sentence) || questionBound(sentence)) continue;
    return sentence;
  }
  return null;
}

/** WhatsApp metni (15 Kasım 2026): bağlantı hazırlığın davetidir; arkadaş aynı konu sırasıyla kendi kopyasını alır. */
export function cramShareText(title: string | null | undefined): string {
  const name = clean(title) || "Sınav hazırlığı";
  return `⚡ “${name}” sınavına Cortex Plus'la hazırlanıyorum; sınav sabahı kâğıdımı da oradan çıkardım. Aynı hazırlığa katıl, aynı konu sırasıyla birlikte çalışalım:`;
}

export const CRAM_SIGNATURE = "Cortex Plus · cortexplus.app";

/**
 * Formül satırının çizimi: dersteki formül bloğu TeX olarak saklanır ("A = B \cdot C"); `$…$` içinde değilse kâğıtta ham
 * görünüyordu (15 Kasım 2026, fikstürde görüldü). Yalnız TeX işareti taşıyan ifade sarılır; düz yazılı madde aynen.
 */
export function cramFormulaMarkup(text: string): string {
  if (text.includes("$")) return text;
  const [expression, ...rest] = text.split(" — ");
  if (!/\\[a-zA-Z]+|[\^_]\{/.test(expression ?? "")) return text;
  return [`$${expression}$`, ...rest].join(" — ");
}

const clean = (value: unknown): string => (typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "");

/**
 * Eski "…" ile kırpma sınırı. 15 Kasım 2026'dan beri kâğıt satırları `fitCramText` ile tam cümlede biter; bu iki
 * yardımcı yalnız başlık kırpmasında ve eski çağıranlarda.
 */
const LEGACY_CLIP = 170;

/** Tekrar anahtarı: vurgu ve matematik işaretleri, noktalama ve büyük harf yok sayılır. */
export function cramKey(text: string): string {
  return text
    .replace(/\*\*|==|\$/g, " ")
    .toLocaleLowerCase("tr")
    .replace(/[^\p{L}\p{N}=+\-*/^<>≤≥≠%]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Uzun metni kelime sınırında kırpar. Kırpılan yerde açık kalan `$…$` matematiği ve `**`/`==` vurgusu
 * yarım bırakılmaz (yarım işaret ekranda ham karakter olarak görünürdü).
 */
export function clipCramText(text: string, max: number = LEGACY_CLIP): string {
  const value = clean(text);
  if (value.length <= max) return value;
  let cut = value.slice(0, max);
  const space = cut.lastIndexOf(" ");
  if (space > max * 0.6) cut = cut.slice(0, space);
  if ((cut.match(/\$/g)?.length ?? 0) % 2 === 1) cut = cut.slice(0, cut.lastIndexOf("$"));
  for (const mark of ["**", "=="]) {
    if (cut.split(mark).length % 2 === 0) cut = cut.slice(0, cut.lastIndexOf(mark));
  }
  return `${cut.replace(/[\s,;:.–-]+$/u, "")}…`;
}

/**
 * Zayıf nokta satırını kırparken düzeltme kısmı korunur (31 Ekim 2026): uzun soru metni sınırı
 * doldurunca "→ Doğrusu: …" kesilip "→ Doğru" gibi yarım kalıyordu. Kırpılan soru tarafıdır.
 */
export function clipWeakSpotText(text: string, max: number = LEGACY_CLIP): string {
  const value = clean(text);
  if (value.length <= max) return value;
  // Düzeltmenin kendisi "a → b → c" zinciri olabilir; ayrım ilk "→ Doğrusu:" (yoksa ilk "→") noktasından yapılır.
  const marked = value.indexOf(" → Doğrusu: ");
  const at = marked > 0 ? marked : value.indexOf(" → ");
  if (at <= 0) return clipCramText(value, max);
  const correction = value.slice(at + 3);
  // Kısa düzeltme hep tam gösterilir; uzunsa ancak tam bir zincir halkasında / cümlede / kelimede biter.
  const tail = correction.length <= WEAK_SPOT_CORRECTION_MAX ? correction : clipAtBoundary(correction, WEAK_SPOT_CORRECTION_MAX);
  const head = clipCramText(value.slice(0, at), Math.max(40, max - tail.length - 3));
  return `${head} → ${tail}`;
}

/** Zayıf nokta düzeltmesinin tam gösterildiği üst sınır (karakter). */
export const WEAK_SPOT_CORRECTION_MAX = 120;

/** Metni sınırdan önceki son temiz noktada keser: zincir halkası ("→"), cümle, virgül, kelime; sona tek "…". */
function clipAtBoundary(text: string, max: number): string {
  const window = text.slice(0, max);
  for (const pattern of [/ → /g, /[.!?] /g, /[,;] /g, / /g]) {
    let last = -1;
    for (const match of window.matchAll(pattern)) last = match.index! + (pattern.source === " → " ? 0 : 1);
    if (last > max * 0.4) return `${window.slice(0, last).replace(/[\s,;:→–-]+$/u, "")} …`;
  }
  return clipCramText(text, max);
}

function item(kind: CramKind, title: unknown, text: unknown): CramItem | null {
  const body = clean(text);
  if (body.length < 2) return null;
  // Ders notunun başlığı çoğu zaman türün adıyla başlıyor ("Sınav ipucu: Terim A ile Terim B"); kâğıtta tür zaten
  // etiket olarak duruyor, başlık onu ikinci kez yazmasın (31 Ekim 2026 canlı deneme: "Sınav ipucu Sınav ipucu: …").
  const label = CRAM_KIND_LABEL[kind].toLocaleLowerCase("tr-TR");
  let head = clean(title);
  if (head.toLocaleLowerCase("tr-TR").startsWith(label)) head = head.slice(label.length).replace(/^[\s:·–-]+/u, "");
  return { kind, title: head ? clipCramText(head, CRAM_LIMITS.title) : null, text: body };
}

function blockItems(block: LessonBlock, fallbackTitle: string): CramItem[] {
  switch (block.type) {
    case "formula": {
      const symbols = block.formula.symbols?.length
        ? block.formula.symbols.map((entry) => `${entry.symbol}: ${entry.meaning}`).join("; ")
        : clean(block.formula.note);
      const row = item("formula", block.formula.title, block.formula.expression);
      return row ? [{ ...row, text: symbols ? `${row.text} — ${symbols}` : row.text }] : [];
    }
    case "procedure": {
      const steps = block.procedure.steps.map((step) => clean(step.label)).filter(Boolean);
      const row = steps.length >= 2 ? item("procedure", block.procedure.title ?? fallbackTitle, steps.join(" → ")) : null;
      return row ? [row] : [];
    }
    case "note": {
      const tone = block.note.tone;
      const kind: CramKind | null =
        tone === "exam" ? "exam" : tone === "remember" ? "remember" : tone === "mnemonic" ? "mnemonic" : tone === "warn" ? "warn" : null;
      // Genel bilgi, birim ve düz bilgi kutusu sabah kâğıdına girmez: kâğıt sınavın vurduğu yeri taşır.
      const row = kind ? item(kind, block.note.title, block.note.body) : null;
      return row ? [row] : [];
    }
    case "exam_trap_card": {
      const { title, wrong, right } = block.trap;
      const row = item("trap", title, cramTrapLine(wrong, right));
      return row ? [row] : [];
    }
    case "memory_hook_card": {
      const row = item("hook", block.hook.title, block.hook.body);
      return row ? [row] : [];
    }
    default:
      return [];
  }
}

/** Bir dersin kâğıda girebilecek satırları (ekran sırasıyla) ve dersin "sık yapılan hata"sı. */
export function collectLessonCram(lesson: LessonV3, resolveSource?: CramSourceResolver): CramItem[] {
  const rows: CramItem[] = [];
  for (const screen of lesson.screens) {
    const fallback = clean(screen.concept) || clean(screen.heading);
    for (const block of screen.blocks) {
      for (const row of blockItems(block, fallback)) {
        const source = screen.source && resolveSource?.(screen.source, row);
        rows.push(source ? { ...row, source } : row);
      }
    }
  }
  if (lesson.commonMistake) {
    // Tek ön ek (29 Kasım 2026): satırın etiketi zaten "Sınav tuzağı"; "Sık yapılan hata: Sakın: Öğrenci …" çift ön
    // ekti ve üçüncü şahıstı.
    const row = item("trap", null, cramTrapLine(lesson.commonMistake.claim, lesson.commonMistake.correction));
    if (row) rows.push(row);
  }
  return rows;
}

/** Üçüncü şahıs çerçevesi: "Öğrenci(ler) …", "Çoğu öğrenci …", "Öğrencilerin çoğu …". */
const LEARNER_FRAME =
  /^(?:(?:çoğu|bazı|birçok|pek çok)\s+öğrenci(?:ler)?|öğrenciler(?:in)?\s+(?:çoğu|bir kısmı|büyük kısmı)|öğrenci(?:ler)?)\s*,?\s+/iu;
/** İnanç fiili (üçüncü şahıs geniş zaman): "… olduğunu düşünür" → "… olduğunu sanma". */
const BELIEF_VERB = /^(.+?)\s+(?:düşünür|sanır|zanneder|varsayar|inanır|kabul eder)(?:ler)?$/iu;
/**
 * Sık hata fiilleri (üçüncü şahıs geniş zaman → ikinci şahıs olumsuz emir). Liste kapalıdır: ünlüyle biten kökün
 * ("atla-r") ve ünsüzle bitenin ("yaz-ar") ekini sözlüksüz ayırmak güvenli değil; listede olmayan fiil tırnak içinde
 * aynen kalır.
 */
const ERROR_VERBS: readonly [RegExp, string][] = [
  [/gözden kaçırır(?:lar)?$/iu, "gözden kaçırma"],
  [/göz ardı eder(?:ler)?$/iu, "göz ardı etme"],
  [/ihmal eder(?:ler)?$/iu, "ihmal etme"],
  [/karıştırır(?:lar)?$/iu, "karıştırma"],
  [/unutur(?:lar)?$/iu, "unutma"],
  [/atlar(?:lar)?$/iu, "atlama"],
  [/kullanır(?:lar)?$/iu, "kullanma"],
  [/yazar(?:lar)?$/iu, "yazma"],
  [/ekler(?:ler)?$/iu, "ekleme"],
  [/çıkarır(?:lar)?$/iu, "çıkarma"],
  [/hesaplar(?:lar)?$/iu, "hesaplama"],
  [/uygular(?:lar)?$/iu, "uygulama"],
];

/** Yalnız sıradan sözcüğün baş harfi küçülür; özel ad, kısaltma ve formül başı ("ATP", "pH", "x²") korunur. */
function lowerFirst(text: string): string {
  if (!/^\p{Lu}\p{Ll}/u.test(text)) return text;
  return `${text.charAt(0).toLocaleLowerCase("tr")}${text.slice(1)}`;
}

/**
 * Sınav tuzağı satırı (29 Kasım 2026): tek ön ek, ikinci şahıs öğrenci dili. "Sakın <yanlış inanç> sanma · Doğrusu: …";
 * yanlış bir eylemse ("Öğrenci A'yı B ile karıştırır") "Sakın A'yı B ile karıştırma". Kod bilgi yazmaz: yalnız çerçeveyi
 * (özne ve fiil kipi) değiştirir; tanınmayan biçim tırnak içinde aynen kalır.
 */
export function cramTrapLine(wrong: unknown, right: unknown): string {
  const correction = clean(right);
  const tail = correction ? ` · Doğrusu: ${correction}` : "";
  let belief = clean(wrong).replace(/[.!…]+$/u, "").replace(/^sakın\s*[:,]?\s*/iu, "").trim();
  const framed = LEARNER_FRAME.test(belief);
  belief = belief.replace(LEARNER_FRAME, "").trim();
  if (!belief) return correction ? `Doğrusu: ${correction}` : "";
  const thinks = BELIEF_VERB.exec(belief);
  if (thinks) return `Sakın ${lowerFirst(thinks[1]!)} sanma${tail}`;
  if (framed) {
    for (const [verb, imperative] of ERROR_VERBS) {
      if (verb.test(belief)) return `Sakın ${lowerFirst(belief.replace(verb, imperative))}${tail}`;
    }
  }
  return `Sakın «${belief}» sanma${tail}`;
}

function rankOf(kind: CramKind): number {
  const index = KIND_ORDER.indexOf(kind);
  return index < 0 ? KIND_ORDER.length : index;
}

type Bucket = { topic: string; key: string | null; candidates: CramItem[]; source?: "board" };

/**
 * Aynı satır iki kez yazılmaz: birebir anahtar ya da ilk 60 karakteri aynı. Formülde anahtar matematiksel
 * normalizasyondan (6 Kasım 2026): `×` / `·`, `ₖ` / `k` / `_k`, boşluk ve büyük harf aynı formülü iki kez
 * yazdırıyordu. Satır birden çok bağıntı taşıyorsa her biri ayrı anahtar; bütün bağıntıları zaten kâğıtta olan
 * formül satırı düşer, yeni bağıntı getiren kalır. 1 Aralık 2026'dan beri tek defter (`makeCramLedger`).
 */
/** Kök kümesi (4+ harfli sözcüklerin ilk 5 harfi): aynı bilginin başka sözcüklerle yazılışını yakalar. */
function stemSet(text: string): Set<string> {
  return new Set(
    cramKey(text.replace(/(?:Sakın|Doğrusu)\s*:?|\bsanma\b/gu, " "))
      .split(" ")
      .filter((word) => word.length >= 4)
      .map((word) => word.slice(0, 5)),
  );
}

/** Ortak kök / bütün kökler (Jaccard). Tek sözcükle ayrılan iki ayrı bilgi ("Birinci …" / "İkinci …") ayrı kalır. */
function overlap(a: Set<string>, b: Set<string>): number {
  let shared = 0;
  for (const word of a) if (b.has(word)) shared += 1;
  return shared / Math.max(1, a.size + b.size - shared);
}

/** İki satır aynı bilgiyi mi taşıyor (15 Kasım 2026: aynı tuzak başka sözcüklerle iki kez basılıyordu). */
const NEAR_SAME = 0.75;

/** Formül satırının bağıntı kısmı: " — " sonrası sembol açıklamasıdır. */
const formulaHead = (text: string): string => text.split(" — ")[0] ?? text;

/**
 * Bir formülü anlatan genel sözcükler (`foldTr` biçiminde ilk 5 harf; "… ile hesaplanır", "formülüyle bulunur",
 * "bağıntısı verilir"): satıra bağıntının ötesinde bilgi katmaz. Genel Türkçe; ders ya da konu sözcüğü yok.
 */
const FORMULA_PHRASE_STEMS = new Set([
  "hesap",
  "bulun",
  "formu",
  "bagin",
  "denkl",
  "ifade",
  "edili",
  "esitt",
  "goste",
  "yazil",
  "veril",
  "verir",
  "kulla",
  "kural",
  "temel",
  "genel",
  "elde",
]);

/**
 * Bağıntısı zaten kâğıtta olan satırda, bağıntının dışında kabul edilen yeni düz sözcük sayısı (büyüklüğün adı gibi:
 * "Basınç P = F / A ile hesaplanır"). Daha çoğu ayrı bir çıkarımdır ("… olduğundan kütle artınca ivme azalır"), satır kalır.
 * Sağ yanı yalnız sayı olan bağıntıda (koşul ya da değer: "Δ = 0 ise …") anlam cümlededir: payı yok.
 */
const FORMULA_PROSE_SLACK = 2;

/** Düz sözcüğün karşılaştırma kökü (ilk 4 harf: "basınç" = "basıncı", "alan" = "alana"). */
const proseStem = (word: string): string => word.slice(0, 4);

/** Satırın başlığı ve metnindeki sözcük kökleri: bu satırın bağıntısını taşıyan başka satırın sözcükleri bunlarla karşılanır. */
function contextStems(text: string): Set<string> {
  return new Set(
    foldTr(text)
      .split(/[^\p{L}]+/u)
      .filter((word) => word.length >= 3)
      .map(proseStem),
  );
}

/** Satırın sayıları: sayısı farklı satır ayrı bilgidir ("10 m'de 1 atm" ile "20 m'de 2 atm"). */
const digitsOf = (text: string): string => (text.match(/\d+/g) ?? []).join(",");

/** Tuzağın ya da yanlışın doğru hâli ("… · Doğrusu: X", "… → Doğrusu: X"): kendi başına bir bilgi birimidir. */
function correctionPart(text: string): string | null {
  const at = text.search(/Doğrusu\s*:/u);
  if (at < 0) return null;
  const part = text.slice(at).replace(/^Doğrusu\s*:\s*/u, "").trim();
  return part.length >= 8 ? part : null;
}

export type CramLedgerRow = { kind?: CramKind; title?: string | null; text: string };

/**
 * Kâğıdın tek tekrar defteri (1 Aralık 2026, ürün sahibi: "Formül Özeti, konu kartları ve 'En çok yanıldığın noktalar'
 * birbirinden bağımsız toplanıyor ve yalnız birebir aynı metni eliyor"). Saf ve ders bağımsız; derleyici bütün satırları
 * tek sırayla bundan geçirir: Hoca uyarıları → Formül Özeti → konu bölümleri → yanıldığın noktalar. İlk geçen kalır.
 * İki ölçü:
 *   1. Çekirdek formül (`formulaCore`): bağıntı boşluktan, noktalamadan, büyük harften, yazım biçiminden (LaTeX / düz,
 *      `×` / `·`, alt/üst simge) ve çevreleyen cümleden arındırılır. Satırın bütün bağıntıları kâğıtta varsa ve satır
 *      bağıntının ötesinde yeni bir çıkarım yazmıyorsa (yeni düz sözcükler, o bağıntıyı taşıyan satırların başlık ve
 *      metninde ya da genel formül dilinde karşılanıyor; en çok `FORMULA_PROSE_SLACK`) satır tekrardır.
 *   2. Aynı bilgi (kök kümesi, Jaccard ≥ 0,75, sayılar aynı): tuzağın "Doğrusu" kısmı ayrı bir birim sayılır; aynı doğruyu
 *      yazan "Akılda tut" ya da yanılgı satırı ikinci kez basılmaz.
 * Farklı formül (`P = F/A` / `P = h·d·g`) ya da sayısı farklı bilgi asla birleşmez. Kod metin yazmaz; yalnız eler.
 */
export function makeCramLedger() {
  const seen = new Set<string>();
  const prefixes = new Set<string>();
  const relationContext = new Map<string, Set<string>>();
  const units: { set: Set<string>; digits: string }[] = [];

  const exactKey = (row: CramLedgerRow): string => {
    if (row.kind !== "formula") return cramKey(row.text);
    const head = formulaHead(row.text);
    return `f:${mathNormalize(head) || cramKey(head)}`;
  };

  const formulaDuplicate = (row: CramLedgerRow): boolean => {
    const core = formulaCore(formulaHead(row.text));
    if (!core.relations.length || !core.relations.every((relation) => relationContext.has(relation.key))) return false;
    const context = new Set(core.relations.flatMap((relation) => [...relationContext.get(relation.key)!]));
    const extra = new Set(
      core.prose.filter((word) => !FORMULA_PHRASE_STEMS.has(word.slice(0, 5)) && !context.has(proseStem(word))).map(proseStem),
    );
    const slack = core.relations.every((relation) => relation.value) ? 0 : FORMULA_PROSE_SLACK;
    return extra.size <= slack;
  };

  const nearDuplicate = (text: string): boolean => {
    const set = stemSet(text);
    if (set.size < 4) return false;
    const digits = digitsOf(text);
    return units.some((have) => have.digits === digits && have.set.size >= 4 && overlap(set, have.set) >= NEAR_SAME);
  };

  /** Satır kâğıtta zaten var mı (kaydetmez). */
  const duplicate = (row: CramLedgerRow): boolean => {
    const base = cramKey(row.text);
    if (!base) return true;
    if (formulaDuplicate(row)) return true;
    const prefix = base.length >= 40 ? base.slice(0, 60) : null;
    if (seen.has(exactKey(row)) || (prefix && prefixes.has(prefix))) return true;
    return row.kind !== "formula" && nearDuplicate(row.text);
  };

  /** Satırı kâğıda yazılmış sayar. */
  const record = (row: CramLedgerRow): void => {
    const base = cramKey(row.text);
    if (!base) return;
    seen.add(exactKey(row));
    if (base.length >= 40) prefixes.add(base.slice(0, 60));
    const relations = formulaCore(formulaHead(row.text)).relations;
    if (relations.length) {
      const stems = contextStems(`${row.title ?? ""} ${row.text}`);
      for (const relation of relations) {
        const have = relationContext.get(relation.key) ?? new Set<string>();
        for (const stem of stems) have.add(stem);
        relationContext.set(relation.key, have);
      }
    }
    if (row.kind === "formula") return;
    units.push({ set: stemSet(row.text), digits: digitsOf(row.text) });
    const correction = correctionPart(row.text);
    if (correction) units.push({ set: stemSet(correction), digits: digitsOf(correction) });
  };

  return {
    duplicate,
    record,
    /** Kâğıtta yoksa kaydeder ve true döner; tekrarsa false. */
    admit(row: CramLedgerRow): boolean {
      if (duplicate(row)) return false;
      record(row);
      return true;
    },
  };
}

/** Genel başlık ("Formül", "Temel bağıntı") bir formülün adı değildir: başlıkla tekilleştirmede sayılmaz. */
const GENERIC_FORMULA_TITLE = /^(?:temel |ana |önemli )?(?:formül|formüller|formul|bağıntı|bağıntılar|denklem|denklemler|kural|kurallar|hesap|örnek|tanım)$/u;

function relationSet(text: string): Set<string> {
  return new Set(formulaRelationKeys(text.split(" — ")[0] ?? text));
}

function subsetOf(small: ReadonlySet<string>, large: ReadonlySet<string>): boolean {
  if (!small.size) return false;
  for (const key of small) if (!large.has(key)) return false;
  return true;
}

/** Bağıntı anahtarının sağ yanı ("p=f/a" → "f/a"). */
const rightSideOf = (key: string): string => key.split(/!=|<=|>=|=|<|>|~|∝/).slice(1).join("=");

/**
 * Aynı başlıklı iki kart aynı formülün iki sürümü mü: bir sağ yan öbürünü içeriyor ("P0·(1+i)" ⊂ "P0·(1+i)^n"). Adı aynı
 * ama formülü başka iki kart ("Basınç: P = F/A" / "Basınç: P = h·d·g") birleşmez (1 Aralık 2026).
 */
function sameFormulaFamily(left: ReadonlySet<string>, right: ReadonlySet<string>): boolean {
  for (const a of left) {
    for (const b of right) {
      if (a === b) return true;
      const [short, long] = [rightSideOf(a), rightSideOf(b)].sort((x, y) => x.length - y.length) as [string, string];
      if (short.length >= 3 && long.includes(short)) return true;
    }
  }
  return false;
}

/** Sembol açıklaması (" — v: hız") taşıyan kart taşımayandan zengindir. */
const hasLegend = (text: string): boolean => text.includes(" — ");

/**
 * Formül kartlarını tekilleştirir (29 Kasım 2026, canlı P1; saf, ders bağımsız). Canlı kâğıtta aynı formül hem birleşik
 * kartta hem tekil kartta, ya da iki ayrı konuda aynı başlıkla basılıyordu. Kurallar:
 *   - Bağıntıları başka bir kartın bağıntılarının alt kümesi olan kart düşer; birleşik (daha çok bağıntılı) kart kalır ve
 *     düşen kartın yerine (önceki sıraya) geçer. Bağıntıları aynı iki karttan sembol açıklaması olan kalır (1 Aralık 2026).
 *   - Başlığı aynı (yazımdan bağımsız) ve aynı formülün sürümü olan iki karttan daha çok bağıntı taşıyan kalır; eşitse
 *     sembol açıklaması olan, o da yoksa ilk gelen (`superseded`). Adı aynı ama formülü başka kartlar ayrı kalır.
 * Kod kartın metnini değiştirmez; yalnız hangisinin kalacağını seçer.
 */
export function dedupeFormulaCards<T extends { title?: string | null; text: string }>(
  cards: readonly T[],
): { kept: T[]; dropped: Set<string>; superseded: Set<string> } {
  const kept: { card: T; keys: Set<string>; title: string }[] = [];
  const dropped = new Set<string>();
  const superseded = new Set<string>();
  for (const card of cards) {
    const keys = relationSet(card.text);
    const rawTitle = cramKey(card.title ?? "");
    const title = GENERIC_FORMULA_TITLE.test(rawTitle) ? "" : rawTitle;
    const sameTitle = title ? kept.findIndex((row) => row.title === title && sameFormulaFamily(keys, row.keys)) : -1;
    if (sameTitle >= 0) {
      const have = kept[sameTitle]!;
      const richer = keys.size === have.keys.size && hasLegend(card.text) && !hasLegend(have.card.text);
      if (keys.size > have.keys.size || richer) {
        dropped.add(have.card.text);
        superseded.add(have.card.text);
        kept[sameTitle] = { card, keys, title };
      } else {
        dropped.add(card.text);
        superseded.add(card.text);
      }
      continue;
    }
    const twin = kept.findIndex((row) => subsetOf(keys, row.keys));
    if (twin >= 0) {
      const have = kept[twin]!;
      if (keys.size === have.keys.size && hasLegend(card.text) && !hasLegend(have.card.text)) {
        dropped.add(have.card.text);
        kept[twin] = { card, keys, title: have.title || title };
      } else dropped.add(card.text);
      continue;
    }
    const covered = kept.map((row, index) => (subsetOf(row.keys, keys) ? index : -1)).filter((index) => index >= 0);
    if (covered.length) {
      for (const index of covered) dropped.add(kept[index]!.card.text);
      const first = covered[0]!;
      kept[first] = { card, keys, title };
      for (const index of covered.slice(1).reverse()) kept.splice(index, 1);
      continue;
    }
    kept.push({ card, keys, title });
  }
  for (const row of kept) {
    dropped.delete(row.card.text);
    superseded.delete(row.card.text);
  }
  return { kept: kept.map((row) => row.card), dropped, superseded };
}

/** Türüne göre tam biten satır; sığmıyorsa null. */
function fitItem(row: CramItem, storedMax?: number): CramItem | null {
  const text = fitCramText(row.text, { max: row.kind === "trap" ? CRAM_LIMITS.trap : CRAM_LIMITS.text, storedMax });
  return text ? { ...row, text } : null;
}

/**
 * Kâğıdı kurar. Her konu önce adil payını alır (toplam ÷ konu, 2 ile 6 arası); kalan yer yolun sırasıyla
 * dolar. Bölümde satırlar türe göre (formül önce), türün içinde dersteki sırayla. Tekrar tek defterle ve tek sırayla
 * elenir (1 Aralık 2026): özette duran formül konu bölümünde, kâğıtta basılan bilgi yanılgı listesinde ikinci kez çıkmaz;
 * bütün süzgeçler, A4 görünümü ve baskı aynı veriyi okur.
 */
export function buildCramSheet(input: CramSheetInput): CramSheet {
  const buckets: Bucket[] = input.topics.map((topic) => ({ topic: clean(topic.label), key: topic.key, candidates: [] }));
  const byKey = new Map(buckets.map((bucket) => [bucket.key, bucket] as const));
  const extra = new Map<string, Bucket>();
  // Kaynak düzeltmesi (19 Kasım 2026, Faz 1-A §2.1): kâğıt kaynağın yanlışını basmaz, doğrusunu konunun başına koyar.
  const corrections: SourceCorrectionWarning[] = [];
  const correctionRows = new Set<CramItem>();
  const wrong = (text: string) => corrections.some((warning) => repeatsSourceError(text, warning));

  for (const { lesson } of input.lessons) {
    const warning = readSourceCorrectionWarning(lesson.sourceCorrectionWarning ?? null);
    if (warning) corrections.push(warning);
  }

  for (const { topicKey, lesson } of input.lessons) {
    let bucket = topicKey ? byKey.get(topicKey) : undefined;
    if (!bucket) {
      const name = clean(lesson.title) || "Diğer";
      bucket = extra.get(name.toLocaleLowerCase("tr"));
      if (!bucket) {
        bucket = { topic: name, key: null, candidates: [] };
        extra.set(name.toLocaleLowerCase("tr"), bucket);
      }
    }
    const warning = readSourceCorrectionWarning(lesson.sourceCorrectionWarning ?? null);
    if (warning) {
      const row = fitItem({ kind: "warn", title: "Kaynak düzeltmesi", text: warning.verifiedTruth });
      if (row) {
        correctionRows.add(row);
        bucket.candidates.push(row);
      }
    }
    for (const row of collectLessonCram(lesson, input.resolveSource)) {
      const fitted = fitItem(row);
      if (fitted && !wrong(`${fitted.title ?? ""} ${fitted.text}`)) bucket.candidates.push(fitted);
    }
  }
  for (const { topicKey, points, documentId, pages } of input.examPoints ?? []) {
    const bucket = byKey.get(topicKey);
    if (!bucket) continue;
    for (const point of points) {
      // Madde kayıtta 220 karakterde kesilmiş olabilir: son tam cümlesine çekilir, yoksa basılmaz.
      const row = item(classifyPoint(point), null, point);
      const fitted = row ? fitItem(row, EXAM_POINT_STORED_MAX) : null;
      if (!fitted || wrong(fitted.text)) continue;
      const refs = documentId && input.resolveSource
        ? [...new Set(pages)].map(page => input.resolveSource?.({ file: "", page }, fitted, documentId)).filter(Boolean)
        : [];
      bucket.candidates.push(refs.length === 1 ? { ...fitted, source: refs[0] } : fitted);
    }
  }

  // Tahta notları (11 Aralık 2026): her tahta kendi bölümünde, maddeleri "Akılda tut" satırı; aynı bilgi kâğıtta bir kez.
  const boards = new Map<string, Bucket>();
  for (const note of input.boardNotes ?? []) {
    const name = `${CRAM_BOARD_PREFIX}${clean(note.title) || "Tahta"}`;
    const key = name.toLocaleLowerCase("tr");
    let bucket = boards.get(key);
    if (!bucket) {
      bucket = { topic: name, key: null, candidates: [], source: "board" };
      boards.set(key, bucket);
    }
    for (const line of note.lines) {
      const row = item("remember", null, line);
      const fitted = row ? fitItem(row) : null;
      if (fitted && !wrong(fitted.text)) bucket.candidates.push(fitted);
    }
  }

  const ordered = [...buckets, ...extra.values(), ...boards.values()];
  for (const bucket of ordered) {
    bucket.candidates = bucket.candidates
      .map((row, index) => ({ row, index }))
      .sort(
        (a, b) =>
          Number(correctionRows.has(b.row)) - Number(correctionRows.has(a.row)) ||
          rankOf(a.row.kind) - rankOf(b.row.kind) ||
          a.index - b.index,
      )
      .map(({ row }) => row);
  }

  // Tek tekrar defteri, tek sıra (1 Aralık 2026): Hoca uyarıları → Formül Özeti → konu bölümleri → yanıldığın noktalar.
  // Bir formül ya da kural kâğıtta bir kez; ilk geçtiği yerde kalır (`makeCramLedger`).
  const ledger = makeCramLedger();

  // 1. Notun kendi kuralları: kâğıdın başında "Hoca uyarısı". Tam cümle değilse basılmaz.
  const teacherRules: string[] = [];
  for (const rule of input.teacherRules ?? []) {
    if (teacherRules.length >= CRAM_LIMITS.teacherRules) break;
    const text = fitCramText(rule);
    if (text && !wrong(text) && ledger.admit({ kind: "teacher", text })) teacherRules.push(text);
  }

  // 2. Formül özeti (15 Kasım 2026): bölüme sığmayanlar dahil hazırlığın bütün formülleri, yolun sırasıyla. Aynı formül bir
  // kez (29 Kasım 2026): birleşik kartın kapsadığı tekil kart ve aynı formülün aynı başlıklı iki sürümü tekilleşir.
  const formulaPool = ordered.flatMap((bucket) =>
    bucket.candidates
      .filter((row) => row.kind === "formula" && !ledger.duplicate(row))
      .map((row) => ({ bucket, row, topic: bucket.topic, title: row.title, text: row.text })),
  );
  const formulaDedup = dedupeFormulaCards(formulaPool);
  const summary = formulaDedup.kept.slice(0, CRAM_LIMITS.formulas);
  for (const card of summary) ledger.record(card.row);
  const formulas: CramFormula[] = summary.map(({ topic, title, text, row }) =>
    ({ topic, title, text, ...(row.source ? { source: row.source } : {}) }));
  const summaryBuckets = new Set(summary.map((card) => card.bucket));

  // 3. Konu bölümleri: özette duran formül ve aynı bağıntıyı başka cümleyle yazan satır konu kartında ikinci kez çıkmaz;
  // aynı formül iki konuda varsa yolun ilk konusunda kalır. Özette yeri aynı formülün tam sürümüne geçen kart da basılmaz.
  for (const bucket of ordered) {
    bucket.candidates = bucket.candidates.filter(
      (row) => !(row.kind === "formula" && formulaDedup.superseded.has(row.text)) && ledger.admit(row),
    );
  }

  const filled = ordered.filter((bucket) => bucket.candidates.length > 0);
  const share = Math.max(
    CRAM_LIMITS.perTopicMin,
    Math.min(CRAM_LIMITS.perTopicMax, Math.floor(CRAM_LIMITS.total / Math.max(1, filled.length))),
  );
  const taken = new Map<Bucket, number>();
  let budget: number = CRAM_LIMITS.total;
  for (const bucket of filled) {
    const count = Math.min(share, bucket.candidates.length, budget);
    taken.set(bucket, count);
    budget -= count;
  }
  for (const bucket of filled) {
    if (budget <= 0) break;
    const now = taken.get(bucket) ?? 0;
    const more = Math.min(CRAM_LIMITS.perTopicMax - now, bucket.candidates.length - now, budget);
    if (more > 0) {
      taken.set(bucket, now + more);
      budget -= more;
    }
  }

  // Yalnız gerçekten dikkat isteyen konu (6 Kasım 2026): ölçülmüş ve %75'in altında ya da açık yanlışı var.
  const focusTopics: CramFocusTopic[] = [];
  for (const topic of input.focusTopics ?? []) {
    if (focusTopics.length >= CRAM_LIMITS.focusTopics) break;
    const label = clean(topic.label);
    const percent = topic.percent ?? null;
    const openWrongs = Math.max(0, Math.floor(topic.openWrongs ?? 0));
    const reason = label ? cramWeakReason({ percent, openWrongs }) : null;
    if (reason) focusTopics.push({ label, percent, openWrongs, reason });
  }
  const focusByKey = new Map(focusTopics.map((topic) => [topic.label.toLocaleLowerCase("tr"), topic] as const));

  const sections: CramSection[] = filled
    .map((bucket) => {
      const focus = focusByKey.get(bucket.topic.toLocaleLowerCase("tr"));
      return {
        topic: bucket.topic,
        ...(bucket.source ? { source: bucket.source } : {}),
        percent: focus?.reason === "low" ? (focus.percent ?? null) : null,
        weak: Boolean(focus),
        reason: focus?.reason ?? null,
        openWrongs: focus?.openWrongs ?? 0,
        items: bucket.candidates.slice(0, taken.get(bucket) ?? 0),
      };
    })
    .filter((section) => section.items.length > 0);

  // 4. Yanıldığın noktalar: kavramsal ders (soru kökü değil). Şekle, öncüle ya da şıkka bağlı satır basılmaz. Kâğıtta
  // gerçekten basılan satırlarla (bölüme sığmayan aday değil) aynı bilgiyi yazan yanılgı ikinci kez çıkmaz.
  const paper = makeCramLedger();
  for (const text of teacherRules) paper.record({ kind: "teacher", text });
  for (const card of summary) paper.record(card.row);
  for (const section of sections) for (const row of section.items) paper.record(row);
  const weakSpots: CramWeakSpot[] = [];
  for (const spot of input.weakSpots ?? []) {
    if (weakSpots.length >= CRAM_LIMITS.weakSpots) break;
    const raw = clean(spot.text);
    if (raw.length < 4 || /(?:→|Doğrusu:)\s*$/u.test(raw) || questionBound(raw)) continue;
    const text = fitCramText(raw);
    if (!text || wrong(text) || !paper.admit({ text })) continue;
    weakSpots.push({ text, topic: clean(spot.topic) || null });
  }

  const itemCount = sections.reduce((sum, section) => sum + section.items.length, 0);
  // Kapsam: yolun planlı konularından kâğıda satırı girenler (ders adıyla açılan ek bölüm sayılmaz). Formülü yalnız özette
  // duran konu da kâğıttadır.
  const coverage: CramCoverage | null = buckets.length
    ? {
        covered: buckets.filter((bucket) => bucket.candidates.length > 0 || summaryBuckets.has(bucket)).length,
        total: buckets.length,
      }
    : null;
  return {
    sections,
    coverage,
    weakSpots,
    focusTopics,
    formulas,
    teacherRules,
    itemCount,
    empty: itemCount === 0 && formulas.length === 0 && weakSpots.length === 0 && teacherRules.length === 0,
  };
}

/** Kayıtlı tekrar öğesinin kâğıt satırı: soru → doğrusu. Doğru/yanlışta yanlış önermenin doğru hâli. */
export function reviewItemCramText(item: unknown): string | null {
  if (!item || typeof item !== "object") return null;
  const row = item as Record<string, unknown>;
  if (row.mode === "recall") {
    const front = clean(row.front);
    const back = clean(row.back);
    return front && back ? `${front} → ${back}` : null;
  }
  const prompt = clean(row.prompt);
  if (!prompt) return null;
  const correct = Array.isArray(row.correct) ? row.correct.map(clean).filter(Boolean) : [];
  if (row.trueFalse === true) {
    const corrected = clean(row.corrected);
    if (corrected) return `${prompt} → Doğrusu: ${corrected}`;
    const verdict = trueFalseCorrection(correct[0]);
    return verdict ? `${prompt} → Doğrusu: ${verdict}` : null;
  }
  return withCorrection(prompt, correct.join(", "));
}

/** Yanlış defteri satırı: soru → doğru cevap. */
export function mistakeCramText(question: unknown, answer: unknown): string | null {
  const prompt = clean(question);
  const correct = clean(answer);
  if (!prompt) return null;
  return withCorrection(prompt, correct);
}

const TRUE_LABELS = new Set(["doğru", "d", "true", "t", "evet", "yes", "dogru"]);
const FALSE_LABELS = new Set(["yanlış", "y", "false", "f", "hayır", "no", "yanlis", "hayir"]);

/**
 * Doğru/yanlış anahtarını okunur düzeltmeye çevirir (31 Ekim 2026). Anahtar yalnız "Doğru"/"Yanlış"
 * etiketiyse "→ Doğru" diye çıplak kalıyordu; artık ifadenin doğru mu yanlış mı olduğu cümleyle yazılır.
 */
export function trueFalseCorrection(label: unknown): string | null {
  const key = clean(label).toLocaleLowerCase("tr").replace(/[.!)\s]+$/u, "").replace(/^[(\s]+/u, "");
  if (TRUE_LABELS.has(key)) return "Bu ifade doğrudur.";
  if (FALSE_LABELS.has(key)) return "Bu ifade yanlıştır.";
  return null;
}

/** "soru → Doğrusu: X"; X boşsa satır hiç çıkmaz, D/Y etiketiyse cümleye çevrilir. */
function withCorrection(prompt: string, answer: string): string | null {
  const correct = trueFalseCorrection(answer) ?? clean(answer);
  if (!correct || /^[→:·\-\s]*$/u.test(correct)) return null;
  return `${prompt} → Doğrusu: ${correct}`;
}
