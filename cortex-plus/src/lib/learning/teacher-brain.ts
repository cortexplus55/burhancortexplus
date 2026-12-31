/**
 * Öğretmen beyni — belge analizi, persona ve kaynağa bağlama.
 *
 * Üretim uçları bu dosyayı paylaşır. Analiz bir kez çıkarılır, saklanır
 * ve ders, sınav, podcast ve sohbete aynı özet gider. İkinci bir model
 * çağrısı yoktur: formül ve sayı denetimi metin karşılaştırır.
 */

import { z } from "zod";
import { foldTr } from "@/lib/documents/page-analysis";
import { FREE_PAGE_TOTAL } from "@/lib/billing/free-tier-copy";
import { refersToOptionOrder } from "@/lib/learning/option-reference";
import { FUNCTION_NOTATION_ISSUE, reversedFunctionNotation } from "@/lib/learning/function-notation";
import { explanationAnswerMismatch } from "@/lib/learning/answer-consistency";
import { numbersIn } from "@/lib/learning/result-values";

export const ANALYSIS_CHUNK_CHARS = 4800;
export const MAX_ANALYSIS_CHUNKS = 3;
export const MIN_ANALYSIS_CHARS = 80;
/**
 * Ücretsiz planda öğretmen analizinin okuduğu PDF sayfası: ücretsiz katmanın işlediği sayfa kadar
 * (`FREE_PAGE_TOTAL`, 5). 18 Ekim 2026'ya kadar eski fotoğraf tavanına (2) bağlıydı; çok bölümlü bir
 * belgede analiz 10 bölümden yalnız ilk ikisini gördü, kalan konuların "Sınavda sorulur"
 * maddeleri boş kaldı. Analiz artık öğrenciden kredi düşmüyor; sınırı işlenen sayfa koyar.
 */
export const FREE_PDF_PAGE_CAP = FREE_PAGE_TOTAL;

export type AnalysisPage = { pageNumber: number; text: string };
export type MaterialLanguage = "tr" | "en";
export type TeachingIntent = "quiz" | "lesson" | "none";

const pageNumbers = z.array(z.number().int().positive()).max(40);

export const teacherAnalysisSchema = z.object({
  version: z.literal(1),
  language: z.enum(["tr", "en"]),
  summary: z.string().min(8).max(600),
  objectives: z
    .array(
      z.object({
        statement: z.string().min(8).max(240),
        pageNumbers,
      }),
    )
    .min(1)
    .max(12),
  examFocus: z.object({
    questionTypes: z.array(z.string().min(2).max(80)).max(8),
    keyFormulas: z
      .array(
        z.object({
          expression: z.string().min(1).max(200),
          meaning: z.string().min(2).max(220),
          pageNumbers,
        }),
      )
      .max(12),
    keyDefinitions: z
      .array(
        z.object({
          term: z.string().min(1).max(80),
          definition: z.string().min(4).max(280),
          pageNumbers,
        }),
      )
      .max(16),
  }),
  misconceptions: z
    .array(
      z.object({
        mistake: z.string().min(4).max(240),
        correction: z.string().min(4).max(280),
        pageNumbers,
      }),
    )
    .max(12),
  topics: z
    .array(
      z.object({
        title: z.string().min(2).max(120),
        emphasis: z.enum(["core", "support", "skim"]),
        prerequisites: z.array(z.string().min(2).max(120)).max(6),
        pageNumbers,
        /**
         * "Sınavda sorulur" (18 Ekim 2026, ürün sahibinin kararı: "öğretmen olsan bu soruları
         * sorardım mantığıyla"): bu konudan soru çıkaracak kesin bilgiler — belgenin SINAV İPUCU /
         * AKILDA TUT / ALARM kutuları, tablolar, eşik ve yaşlar, sınıflamalar, ayırıcı ipuçları.
         * Eski kayıtlarda yok (boş).
         */
        examPoints: z.array(z.string().min(8).max(220)).max(6),
        strategy: z.object({
          examples: z.array(z.string().min(2).max(220)).max(4),
          analogies: z.array(z.string().min(2).max(220)).max(3),
          mnemonics: z.array(z.string().min(2).max(160)).max(3),
          workedExamplePlan: z.string().max(400),
          checkQuestions: z.array(z.string().min(4).max(220)).max(4),
        }),
      }),
    )
    .min(1)
    .max(16),
});

export type TeacherAnalysis = z.infer<typeof teacherAnalysisSchema>;

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function clip(value: unknown, max: number): string {
  return typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, max) : "";
}

function nums(value: unknown): number[] {
  if (!Array.isArray(value)) return [];
  const out: number[] = [];
  for (const item of value) {
    const n = typeof item === "number" ? item : Number(item);
    if (Number.isInteger(n) && n > 0 && !out.includes(n)) out.push(n);
    if (out.length >= 40) break;
  }
  return out;
}

function textList(value: unknown, maxItems: number, maxLen: number, minLen: number): string[] {
  if (!Array.isArray(value)) return [];
  const out: string[] = [];
  for (const item of value) {
    const text = clip(item, maxLen);
    if (text.length < minLen) continue;
    if (!out.some((have) => foldTr(have) === foldTr(text))) out.push(text);
    if (out.length >= maxItems) break;
  }
  return out;
}

function emphasisOf(value: unknown): "core" | "support" | "skim" {
  return value === "core" || value === "skim" || value === "support" ? value : "support";
}

function languageOf(value: unknown, fallback: MaterialLanguage): MaterialLanguage {
  return value === "en" || value === "tr" ? value : fallback;
}

/** Model çıktısını şemaya çeker. Uymayan taslak null — uydurma kayıt yok. */
export function parseTeacherAnalysis(
  raw: unknown,
  fallbackLanguage: MaterialLanguage = "tr",
): TeacherAnalysis | null {
  const row = asRecord(raw);
  if (!row) return null;
  const focus = asRecord(row.examFocus) ?? {};
  const topics = Array.isArray(row.topics) ? row.topics : [];
  const objectives = Array.isArray(row.objectives) ? row.objectives : [];

  const cleaned = {
    version: 1 as const,
    language: languageOf(row.language, fallbackLanguage),
    summary: clip(row.summary, 600),
    objectives: objectives
      .map((item) => {
        const rec = asRecord(item);
        if (!rec) return null;
        const statement = clip(rec.statement, 240);
        if (statement.length < 8) return null;
        return { statement, pageNumbers: nums(rec.pageNumbers) };
      })
      .filter((item): item is { statement: string; pageNumbers: number[] } => item !== null)
      .slice(0, 12),
    examFocus: {
      questionTypes: textList(focus.questionTypes, 8, 80, 2),
      keyFormulas: (Array.isArray(focus.keyFormulas) ? focus.keyFormulas : [])
        .map((item) => {
          const rec = asRecord(item);
          if (!rec) return null;
          const expression = clip(rec.expression, 200);
          const meaning = clip(rec.meaning, 220);
          if (expression.length < 1 || meaning.length < 2) return null;
          return { expression, meaning, pageNumbers: nums(rec.pageNumbers) };
        })
        .filter((item): item is NonNullable<typeof item> => item !== null)
        .slice(0, 12),
      keyDefinitions: (Array.isArray(focus.keyDefinitions) ? focus.keyDefinitions : [])
        .map((item) => {
          const rec = asRecord(item);
          if (!rec) return null;
          const term = clip(rec.term, 80);
          const definition = clip(rec.definition, 280);
          if (term.length < 1 || definition.length < 4) return null;
          return { term, definition, pageNumbers: nums(rec.pageNumbers) };
        })
        .filter((item): item is NonNullable<typeof item> => item !== null)
        .slice(0, 16),
    },
    misconceptions: (Array.isArray(row.misconceptions) ? row.misconceptions : [])
      .map((item) => {
        const rec = asRecord(item);
        if (!rec) return null;
        const mistake = clip(rec.mistake, 240);
        const correction = clip(rec.correction, 280);
        if (mistake.length < 4 || correction.length < 4) return null;
        return { mistake, correction, pageNumbers: nums(rec.pageNumbers) };
      })
      .filter((item): item is NonNullable<typeof item> => item !== null)
      .slice(0, 12),
    topics: topics
      .map((item) => {
        const rec = asRecord(item);
        if (!rec) return null;
        const title = clip(rec.title, 120);
        if (title.length < 2) return null;
        const strategy = asRecord(rec.strategy) ?? {};
        return {
          title,
          emphasis: emphasisOf(rec.emphasis),
          prerequisites: textList(rec.prerequisites, 6, 120, 2),
          pageNumbers: nums(rec.pageNumbers),
          examPoints: textList(rec.examPoints, 6, 220, 8),
          strategy: {
            examples: textList(strategy.examples, 4, 220, 2),
            analogies: textList(strategy.analogies, 3, 220, 2),
            mnemonics: textList(strategy.mnemonics, 3, 160, 2),
            workedExamplePlan: clip(strategy.workedExamplePlan, 400),
            checkQuestions: textList(strategy.checkQuestions, 4, 220, 4),
          },
        };
      })
      .filter((item): item is NonNullable<typeof item> => item !== null)
      .slice(0, 16),
  };

  const parsed = teacherAnalysisSchema.safeParse(cleaned);
  return parsed.success ? parsed.data : null;
}

function uniqueBy<T>(items: T[], key: (item: T) => string): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const item of items) {
    const id = foldTr(key(item));
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push(item);
  }
  return out;
}

const EMPHASIS_RANK = { skim: 0, support: 1, core: 2 } as const;

/** Parça analizlerini tek kayda indirir. İkinci model çağrısı yok. */
export function mergeTeacherAnalyses(parts: TeacherAnalysis[]): TeacherAnalysis | null {
  const usable = parts.filter((part) => part.topics.length && part.objectives.length);
  if (!usable.length) return null;
  if (usable.length === 1) return usable[0];

  const language: MaterialLanguage =
    usable.filter((part) => part.language === "en").length > usable.length / 2 ? "en" : "tr";

  let summary = usable[0].summary;
  for (const part of usable.slice(1)) {
    if (summary.includes(part.summary)) continue;
    const next = `${summary} ${part.summary}`.trim();
    if (next.length <= 600) summary = next;
  }

  const topics = new Map<string, TeacherAnalysis["topics"][number]>();
  for (const part of usable) {
    for (const topic of part.topics) {
      const key = foldTr(topic.title);
      const have = topics.get(key);
      if (!have) {
        topics.set(key, topic);
        continue;
      }
      const emphasis =
        EMPHASIS_RANK[topic.emphasis] > EMPHASIS_RANK[have.emphasis]
          ? topic.emphasis
          : have.emphasis;
      topics.set(key, {
        ...have,
        emphasis,
        prerequisites: textList(
          [...have.prerequisites, ...topic.prerequisites],
          6,
          120,
          2,
        ),
        pageNumbers: nums([...have.pageNumbers, ...topic.pageNumbers]),
        examPoints: textList([...have.examPoints, ...topic.examPoints], 6, 220, 8),
        strategy: {
          examples: textList([...have.strategy.examples, ...topic.strategy.examples], 4, 220, 2),
          analogies: textList(
            [...have.strategy.analogies, ...topic.strategy.analogies],
            3,
            220,
            2,
          ),
          mnemonics: textList(
            [...have.strategy.mnemonics, ...topic.strategy.mnemonics],
            3,
            160,
            2,
          ),
          workedExamplePlan:
            have.strategy.workedExamplePlan.length >= topic.strategy.workedExamplePlan.length
              ? have.strategy.workedExamplePlan
              : topic.strategy.workedExamplePlan,
          checkQuestions: textList(
            [...have.strategy.checkQuestions, ...topic.strategy.checkQuestions],
            4,
            220,
            4,
          ),
        },
      });
    }
  }

  return parseTeacherAnalysis(
    {
      language,
      summary,
      objectives: uniqueBy(
        usable.flatMap((part) => part.objectives),
        (item) => item.statement,
      ).slice(0, 12),
      examFocus: {
        questionTypes: textList(
          usable.flatMap((part) => part.examFocus.questionTypes),
          8,
          80,
          2,
        ),
        keyFormulas: uniqueBy(
          usable.flatMap((part) => part.examFocus.keyFormulas),
          (item) => item.expression,
        ).slice(0, 12),
        keyDefinitions: uniqueBy(
          usable.flatMap((part) => part.examFocus.keyDefinitions),
          (item) => item.term,
        ).slice(0, 16),
      },
      misconceptions: uniqueBy(
        usable.flatMap((part) => part.misconceptions),
        (item) => item.mistake,
      ).slice(0, 12),
      topics: [...topics.values()].slice(0, 16),
    },
    language,
  );
}

export function detectMaterialLanguage(text: string): MaterialLanguage {
  const sample = text.slice(0, 4000);
  const letters = sample.match(/\p{L}/gu) ?? [];
  if (letters.length < 40) return "tr";
  const trMarks = (sample.match(/[çğıöşüÇĞİÖŞÜ]/g) ?? []).length;
  const trWords = (foldTr(sample).match(/\b(ve|bir|bu|icin|olan|ile)\b/g) ?? []).length;
  if (trMarks >= 2 || trWords >= 4) return "tr";
  const enWords = (sample.match(/\b(the|and|of|to|with|for)\b/gi) ?? []).length;
  return enWords >= 4 ? "en" : "tr";
}

/**
 * Analize girecek sayfalar.
 *
 * Ücretsiz PDF tavanı 2 sayfadır. Word ve slayt bu tavana girmez; kota
 * onların işlemesinde yok. Tavanı bilmiyorsak depolanmış sayfalar durur.
 */
export function selectAnalysisPages(
  pages: AnalysisPage[],
  input: { mimeType?: string | null; tier?: "free" | "plus" | "sigma" | null },
): AnalysisPage[] {
  const usable = pages.filter((page) => page.text.trim().length > 0);
  const pdf = (input.mimeType ?? "").includes("pdf");
  if (pdf && input.tier === "free") return usable.slice(0, FREE_PDF_PAGE_CAP);
  return usable;
}

/** Uzun belgeyi en fazla üç parçaya böler. Her sayfa numarası bir parçada kalır. */
export function chunkPagesForAnalysis(pages: AnalysisPage[]): AnalysisPage[][] {
  const usable = pages
    .map((page) => ({
      pageNumber: page.pageNumber,
      text: page.text.replace(/\s+/g, " ").trim().slice(0, 1400),
    }))
    .filter((page) => page.text.length > 0);
  if (!usable.length) return [];
  const total = usable.reduce((sum, page) => sum + page.text.length, 0);
  if (total < MIN_ANALYSIS_CHARS && usable.length === 1 && usable[0].text.length < MIN_ANALYSIS_CHARS) {
    return [];
  }

  const chunks: AnalysisPage[][] = [];
  let current: AnalysisPage[] = [];
  let chars = 0;
  for (const page of usable) {
    if (current.length && chars + page.text.length > ANALYSIS_CHUNK_CHARS) {
      chunks.push(current);
      current = [];
      chars = 0;
    }
    current.push(page);
    chars += page.text.length;
  }
  if (current.length) chunks.push(current);
  if (chunks.length <= MAX_ANALYSIS_CHUNKS) return chunks;

  const head = chunks.slice(0, MAX_ANALYSIS_CHUNKS - 1);
  const tail = chunks.slice(MAX_ANALYSIS_CHUNKS - 1).flat();
  const per = Math.max(180, Math.floor(ANALYSIS_CHUNK_CHARS / tail.length));
  head.push(tail.map((page) => ({ ...page, text: page.text.slice(0, per) })));
  return head;
}

/**
 * Analiz + konu haritası aynı krediden pay alır.
 * Parçalar haritayı aç bırakacaksa analiz hiç başlamaz.
 */
export function analysisCreditOk(available: number, actionCost: number, chunks: number): boolean {
  if (chunks < 1 || actionCost < 1 || !Number.isFinite(available)) return false;
  return available >= actionCost * (chunks + 1);
}

export function teacherAnalysisPrompt(input: {
  fileName: string;
  pages: AnalysisPage[];
  language: MaterialLanguage;
  part: number;
  parts: number;
}): { schemaHint: string; userPrompt: string } {
  const langLine =
    input.language === "en"
      ? "Write every student-facing string in English."
      : "Öğrenciye görünen her metin Türkçe olsun.";
  const body = input.pages
    .map((page) => `--- Sayfa ${page.pageNumber}\n${page.text}`)
    .join("\n");
  return {
    schemaHint:
      'JSON: {"language":"tr"|"en","summary":string,"objectives":[{"statement":string,"pageNumbers":number[]}],' +
      '"examFocus":{"questionTypes":string[],"keyFormulas":[{"expression":string,"meaning":string,"pageNumbers":number[]}],' +
      '"keyDefinitions":[{"term":string,"definition":string,"pageNumbers":number[]}]},' +
      '"misconceptions":[{"mistake":string,"correction":string,"pageNumbers":number[]}],' +
      '"topics":[{"title":string,"emphasis":"core"|"support"|"skim","prerequisites":string[],"pageNumbers":number[],"examPoints":string[],' +
      '"strategy":{"examples":string[],"analogies":string[],"mnemonics":string[],"workedExamplePlan":string,"checkQuestions":string[]}}]}',
    userPrompt: `Belge: "${input.fileName}". Parça ${input.part}/${input.parts}.
Sen bu dersin profesörüsün ve sınavı sen hazırlayacaksın. Yalnızca aşağıdaki sayfalarda yazanlara dayan.
Kaynakta olmayan formül, sayı, tanım veya alıntı yazma. Belge birden çok bölüm/başlık içeriyorsa her ana bölüm ayrı konu olsun (başlığı belgedeki gibi); tek konulu kısa belgede tek konu yeter.
emphasis önceliktir, eleme değildir. "core" önemli (önce ve derin), "support" orta, "skim" daha az önemli (sonra ve kısa). "skim" konuyu listeden çıkarma.
Sınavda çıkabilecek her kavram, formül, tuzak ve örnek tipi bir konuda kalsın. Kenar notu, uyarı kutusu ve örnek adımı ayrı konu olmasın; en yakın konunun örneği ya da tuzağı olarak yaz.
examPoints (her konu için 3-6 madde): "Bu konudan sınavda ne sorardım?" diye düşün; öğrencinin soruyu çözmek için bilmesi gereken KESİN bilgileri yaz. Önce belgenin kendi işaretlediği yerler: "SINAV İPUCU", "TUS / SINAV İPUCU", "AKILDA TUT", "PRATİK NOKTA", "ALARM BULGULARI", "DİKKAT", "ÖNEMLİ" kutuları; sonra tablolar (neyi ayırt ettirdiği ve kilit satırları), eşik, yaş, sayı ve süreler, sınıflamalar, ayırıcı ipuçları ve "aksi kanıtlanana kadar" türü kurallar. Her madde tek cümle, kaynaktaki sayı ve terimle; kaynakta olmayanı yazma.
Benzetme ve ezber cümlesi ancak gerçek açıklamayı destekliyorsa; ezber (mnemonics) sıralı liste ya da sınıflamada, kaynaktaki öğelerin baş harfleri ya da kısa bir cümleyle.
${langLine}

${body}`,
  };
}

function sourceHasNumber(source: string, raw: string): boolean {
  const normalized = source.replace(/,/g, ".");
  const digits = raw.replace("%", "").replace(/\s/g, "").replace(",", ".");
  if (!digits) return false;
  const escaped = digits.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  // Tam sayı/ondalık jetonu. "10" → "10^3" veya "110" içinde sayılmaz;
  // "215" → "215.4" içinde (ondalık bütünü) sayılır.
  const asToken = new RegExp(
    `(?<![\\d.,])${escaped}(?:[.,]\\d+)?(?![\\d])(?!\\s*\\^\\s*\\d)`,
  );
  if (asToken.test(normalized)) return true;
  const rawCompact = raw.replace(/\s/g, "");
  if (rawCompact && rawCompact !== digits && normalized.includes(rawCompact.replace(",", "."))) {
    return true;
  }
  return false;
}

/** Kaynakta bu sayı, virgül ya da nokta yazımıyla duruyor mu? */
export function sourceContainsNumber(source: string, raw: string): boolean {
  return sourceHasNumber(source, raw);
}

/** Sayfa atıfları ([s.4]) nicelik değildir — taramadan çıkar. */
function stripPageMarkers(text: string): string {
  return text.replace(/\[s\.\d+\]/gi, " ");
}

/**
 * Üst simgeleri ASCII'ye çevir.
 * `10⁻²` → `10^-2` (caret): aksi halde `10-2` olur, bilimsel jeton parçalanır
 * ve küçük `2` sıradan tam sayı diye atlanır.
 */
function decodeSuperscripts(text: string): string {
  const map: Record<string, string> = {
    "⁰": "0",
    "¹": "1",
    "²": "2",
    "³": "3",
    "⁴": "4",
    "⁵": "5",
    "⁶": "6",
    "⁷": "7",
    "⁸": "8",
    "⁹": "9",
    "⁻": "-",
    "⁺": "+",
  };
  const decodeChunk = (chunk: string) =>
    [...chunk].map((ch) => map[ch] ?? "").join("");
  return text
    .replace(/10([⁰¹²³⁴⁵⁶⁷⁸⁹⁻⁺]+)/g, (_, chunk: string) => `10^${decodeChunk(chunk)}`)
    .replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹⁻⁺]+/g, (chunk) => decodeChunk(chunk));
}

/**
 * Bilimsel gösterim jetonu: 6,02×10^23 | 6.02 x 10^23 | 6,02.10²³ | 6,02e23 | 10^23 | 10⁻²
 * Mantissa varsa çarpım işareti zorunlu — aksi halde `110^-2` yanlış parçalanır.
 * Yalın `10^n` / `10⁻ⁿ` de jeton sayılır.
 */
const SCI_TOKEN_RE =
  /(?:([−-]?\d+(?:[.,]\d+)?)\s*[×x*·.]\s*)?10\s*(?:\^\s*([−-]?\d+)|[eE]([−+]?\d+)|([⁰¹²³⁴⁵⁶⁷⁸⁹⁻⁺]+))|([−-]?\d+(?:[.,]\d+)?)[eE]([−+]?\d+)/gi;

function parseSciToken(raw: string): number | null {
  const text = decodeSuperscripts(raw.replace(/\s/g, "").replace("−", "-"));
  const m = text.match(
    /^([−-]?\d+(?:[.,]\d+)?)(?:[×x*·.]10(?:\^([−-]?\d+)|[eE]([−+]?\d+))|[eE]([−+]?\d+))$/i,
  );
  if (!m) {
    const onlyExp = text.match(/^10(?:\^([−-]?\d+)|[eE]([−+]?\d+))$/i);
    if (onlyExp) {
      const exp = Number((onlyExp[1] ?? onlyExp[2]).replace("−", "-"));
      return Number.isFinite(exp) ? 10 ** exp : null;
    }
    return null;
  }
  const mantissa = Number(m[1].replace(",", "."));
  const exp = Number((m[2] ?? m[3] ?? m[4] ?? "0").replace("−", "-"));
  if (![mantissa, exp].every((n) => Number.isFinite(n))) return null;
  return mantissa * 10 ** exp;
}

function sciValuesClose(a: number, b: number): boolean {
  if (![a, b].every((n) => Number.isFinite(n))) return false;
  const scale = Math.max(Math.abs(a), Math.abs(b), 1e-300);
  return Math.abs(a - b) <= Math.max(scale * 0.01, 1e-9);
}

/** Kaynakta aynı bilimsel değer (biçim farkı serbest) duruyor mu? */
function sourceHasSciValue(source: string, raw: string): boolean {
  const want = parseSciToken(raw) ?? parseQty(raw);
  if (!Number.isFinite(want)) return false;
  const hay = decodeSuperscripts(stripPageMarkers(source));
  for (const match of hay.matchAll(SCI_TOKEN_RE)) {
    const got = parseSciToken(match[0]);
    if (got != null && sciValuesClose(want, got)) return true;
  }
  // Düz yazım: 6,02e23 kaynakta "6.02×10^23" olabilir — parseQty/sourceHasNumber yedeği
  if (sourceHasNumber(source, raw)) return true;
  return false;
}

function extractSciTokens(text: string): string[] {
  const out: string[] = [];
  for (const match of decodeSuperscripts(text).matchAll(SCI_TOKEN_RE)) {
    out.push(match[0].replace(/\s+/g, ""));
  }
  return out;
}

/** Kaynakta geçmeyen yüzde ve denklem katsayısı. Küçük sıra sayıları sayılmaz. */
export function unsupportedQuantities(generated: string, source: string): string[] {
  if (!source.trim() || !generated.trim()) return [];
  const issues: string[] = [];
  const haystack = stripPageMarkers(source);
  const needle = stripPageMarkers(generated);
  for (const match of needle.match(/%\s*\d+(?:[.,]\d+)?/g) ?? []) {
    if (!sourceHasNumber(haystack, match)) issues.push(match.replace(/\s/g, ""));
  }
  // Ondalık nokta cümle sınırı değildir: `1.337` iki parçaya bölününce
  // 337 eşitliğin dışında kalıyor ve uydurma sonuç derste duruyordu.
  for (const sentence of needle.split(/\n+|(?<!\d)\.(?!\d)/)) {
    if (!/=/.test(sentence)) continue;
    // Bilimsel gösterimi bütün olarak denetle — parçalayıp atma.
    const sciTokens = extractSciTokens(sentence);
    for (const token of sciTokens) {
      if (!sourceHasSciValue(haystack, token)) issues.push(token);
    }
    const withoutSci = decodeSuperscripts(sentence).replace(SCI_TOKEN_RE, " ");
    for (const num of withoutSci.match(/\d+(?:[.,]\d+)?/g) ?? []) {
      const asNumber = Number(num.replace(",", "."));
      if (!Number.isFinite(asNumber)) continue;
      // Küçük tam sayılar sıra/indeks olabilir; ondalık uydurma (1.337) tutulmaz.
      const isDecimal = /[.,]/.test(num);
      if (!isDecimal && asNumber < 3) continue;
      // Düz yazım (0,000018) kaynakta bilimsel (1,8×10^-5) olabilir.
      if (!sourceHasNumber(haystack, num) && !sourceHasSciValue(haystack, num)) {
        issues.push(num);
      }
    }
  }
  return [...new Set(issues)].slice(0, 6);
}

function parseQty(value: string): number {
  const trimmed = decodeSuperscripts(value.replace(/\s/g, "").replace("−", "-"));
  const sci = parseSciToken(trimmed);
  if (sci != null && Number.isFinite(sci)) return sci;
  // 2×10^3 / 2*10^3 / 2 x 10^3 / 2.10^3
  const sciMul = trimmed.match(
    /^([−-]?\d+(?:[.,]\d+)?)\s*[×x*·.]\s*10\s*(?:\^\s*([−-]?\d+)|[eE]([−+]?\d+))$/i,
  );
  if (sciMul) {
    return (
      Number(sciMul[1].replace(",", ".")) *
      10 ** Number((sciMul[2] ?? sciMul[3]).replace("−", "-"))
    );
  }
  const sciE = trimmed.match(/^([−-]?\d+(?:[.,]\d+)?)[eE]([−+]?\d+)$/);
  if (sciE) {
    return Number(sciE[1].replace(",", ".")) * 10 ** Number(sciE[2]);
  }
  return Number(trimmed.replace(",", "."));
}

function qtyTolerance(claimedText: string, expected: number): number {
  // Bilimsel / büyük sonuç: ~%1 göreli tolerans.
  if (/10\s*[\^eE]|[eE][−+]?\d|[×x*·.]\s*10|[⁰¹²³⁴⁵⁶⁷⁸⁹]/.test(claimedText) || Math.abs(expected) >= 1e3) {
    return Math.max(Math.abs(expected) * 0.01, 1e-9);
  }
  const decimals = claimedText.replace(/[×x*]\s*10\s*\^.*/i, "").split(/[.,]/)[1]?.length ?? 0;
  if (decimals > 0) return 0.5 * 10 ** -decimals;
  if (Math.abs(expected) >= 100) return 0.51;
  return 1e-6;
}

function applyOp(a: number, op: string, b: number): number | null {
  if (op === "+") return a + b;
  if (op === "-" || op === "−") return a - b;
  if (op === "×" || op === "x" || op === "*") return a * b;
  if (op === "÷" || op === "/") return b === 0 ? null : a / b;
  return null;
}

/** Operand kaynakta veya aynı pasajda daha önce doğrulanmış mı? */
function operandGrounded(
  raw: string,
  source: string,
  proven: Set<string>,
): boolean {
  const key = raw.replace(/\s/g, "").replace(",", ".");
  if (proven.has(key)) return true;
  const asNumber = parseQty(raw);
  if (Number.isFinite(asNumber)) {
    for (const item of proven) {
      const provenNum = parseQty(item);
      if (Number.isFinite(provenNum) && sciValuesClose(asNumber, provenNum)) return true;
    }
  }
  if (sourceHasNumber(source, raw)) return true;
  if (sourceHasSciValue(source, raw)) return true;
  // ×10^n biçimi: taban kaynakta ise üslü yazım da kabul (yalnızca kaynakta
  // aynı üslü biçim veya tam değer varsa — uydurma üs tutulmaz).
  const sci = raw.match(/^([−-]?\d+(?:[.,]\d+)?)\s*[×x*·.]\s*10\s*\^\s*([−-]?\d+)$/i);
  if (sci) {
    if (sourceHasSciValue(source, raw)) return true;
    // Taban+üs birlikte kaynakta geçiyorsa (ayrı ayrı değil) kabul.
    if (sourceHasNumber(source, sci[1]) && sourceHasNumber(source, `10^${sci[2]}`)) return true;
  }
  return false;
}

function proveResult(raw: string, proven: Set<string>) {
  const key = raw.replace(/\s/g, "").replace(",", ".");
  proven.add(key);
  const n = parseQty(raw);
  if (Number.isFinite(n)) {
    proven.add(String(n));
    // Bilimsel yazım anahtarı
    if (Math.abs(n) >= 1000 || /e/i.test(key) || /10/.test(key)) {
      proven.add(n.toExponential(6).replace(/e\+?/, "e"));
    }
  }
}

/** Sayı ile işlem arasında birim (mol, g/mol, m/s² …) olabilir. */
const UNIT_GAP = String.raw`(?:\s*[A-Za-zμµ°%²³⁰-⁹/·]+(?:/[A-Za-zμµ°0-9]+)?)?\s*`;
const NUM = String.raw`([−-]?\d+(?:[.,]\d+)?(?:\s*[×x*·.]\s*10\s*(?:\^\s*[−-]?\d+|[eE][−+]?\d+|[⁰¹²³⁴⁵⁶⁷⁸⁹⁻⁺]+)|[eE][−+]?\d+)?)`;
const OP = String.raw`([+\-−×x*÷/])`;

type VerifiedSpan = { start: number; end: number };

function spanCovers(spans: VerifiedSpan[], start: number, end: number): boolean {
  return spans.some((span) => start >= span.start && end <= span.end);
}

type QuantityEval = { ok: boolean; proven: Set<string> };

/**
 * Kaynakta yazmayan sonuç, işlem doğruysa ve girdiler kaynakta (veya
 * aynı pasajda / önceki cümlede doğrulanmış) duruyorsa uydurma değildir.
 */
function evaluateQuantityClaim(
  text: string,
  source: string,
  seedProven: Set<string> = new Set(),
): QuantityEval {
  if (!source.trim() || !text.trim()) return { ok: true, proven: new Set(seedProven) };
  const cleanText = stripPageMarkers(text);
  const cleanSource = stripPageMarkers(source);
  const hasEquation = /=/.test(cleanText);
  const proven = new Set(seedProven);
  if (!hasEquation) {
    return {
      ok: !unsupportedQuantities(cleanText, cleanSource).length,
      proven,
    };
  }
  text = cleanText;
  source = cleanSource;

  const verifiedSpans: VerifiedSpan[] = [];
  let verifiedClaim = false;

  const paren = new RegExp(
    String.raw`\(\s*${NUM}${UNIT_GAP}${OP}${UNIT_GAP}${NUM}\s*\)\s*${OP}${UNIT_GAP}${NUM}${UNIT_GAP}=\s*${NUM}`,
    "g",
  );
  for (const match of text.matchAll(paren)) {
    const a = parseQty(match[1]);
    const b = parseQty(match[3]);
    const c = parseQty(match[5]);
    const claimedText = match[6];
    const claimed = parseQty(claimedText);
    if (
      !operandGrounded(match[1], source, proven) ||
      !operandGrounded(match[3], source, proven)
    ) {
      return { ok: false, proven };
    }
    const mid = applyOp(a, match[2], b);
    if (mid == null) return { ok: false, proven };
    proveResult(String(mid).replace(".", ","), proven);
    proveResult(String(mid), proven);
    if (!operandGrounded(match[5], source, proven)) return { ok: false, proven };
    const expected = applyOp(mid, match[4], c);
    if (expected == null || ![a, b, c, claimed].every((n) => Number.isFinite(n))) {
      return { ok: false, proven };
    }
    if (Math.abs(expected - claimed) > qtyTolerance(claimedText, expected)) {
      return { ok: false, proven };
    }
    proveResult(claimedText, proven);
    verifiedClaim = true;
    if (typeof match.index === "number") {
      verifiedSpans.push({ start: match.index, end: match.index + match[0].length });
    }
  }

  const chain = new RegExp(
    String.raw`(?<![\d.,])${NUM}${UNIT_GAP}${OP}${UNIT_GAP}${NUM}${UNIT_GAP}${OP}${UNIT_GAP}${NUM}${UNIT_GAP}=\s*${NUM}(?![\d.,/])`,
    "g",
  );
  for (const match of text.matchAll(chain)) {
    const a = parseQty(match[1]);
    const b = parseQty(match[3]);
    const c = parseQty(match[5]);
    const claimedText = match[6];
    const claimed = parseQty(claimedText);
    if (
      !operandGrounded(match[1], source, proven) ||
      !operandGrounded(match[3], source, proven)
    ) {
      return { ok: false, proven };
    }
    const mid = applyOp(a, match[2], b);
    if (mid == null) return { ok: false, proven };
    proveResult(String(mid).replace(".", ","), proven);
    proveResult(String(mid), proven);
    if (!operandGrounded(match[5], source, proven)) return { ok: false, proven };
    const expected = applyOp(mid, match[4], c);
    if (expected == null || ![a, b, c, claimed].every((n) => Number.isFinite(n))) {
      return { ok: false, proven };
    }
    if (Math.abs(expected - claimed) > qtyTolerance(claimedText, expected)) {
      return { ok: false, proven };
    }
    proveResult(claimedText, proven);
    verifiedClaim = true;
    if (typeof match.index === "number") {
      verifiedSpans.push({ start: match.index, end: match.index + match[0].length });
    }
  }

  const eq = new RegExp(
    String.raw`(?<![\d.,])${NUM}${UNIT_GAP}${OP}${UNIT_GAP}${NUM}${UNIT_GAP}=\s*${NUM}(?![\d.,/])`,
    "g",
  );
  for (const match of text.matchAll(eq)) {
    const start = match.index ?? -1;
    const end = start + match[0].length;
    if (start >= 0 && spanCovers(verifiedSpans, start, end)) continue;
    if (start > 0 && /10\s*\^\s*$/i.test(text.slice(Math.max(0, start - 8), start))) {
      continue;
    }
    const aRaw = match[1];
    const bRaw = match[3];
    const claimedText = match[4];
    const a = parseQty(aRaw);
    const b = parseQty(bRaw);
    const claimed = parseQty(claimedText);
    const expected = applyOp(a, match[2], b);
    if (expected == null || ![a, b, claimed].every((n) => Number.isFinite(n))) {
      return { ok: false, proven };
    }
    if (Math.abs(expected - claimed) > qtyTolerance(claimedText, expected)) {
      return { ok: false, proven };
    }
    if (!operandGrounded(aRaw, source, proven) || !operandGrounded(bRaw, source, proven)) {
      return { ok: false, proven };
    }
    proveResult(claimedText, proven);
    verifiedClaim = true;
    if (start >= 0) verifiedSpans.push({ start, end });
  }

  // Ardışık eşitlik: a = b = c — değerler kaynaklı/kanıtlı VE sayısal eşit.
  const sequential = text.match(
    /([−-]?\d+(?:[.,]\d+)?(?:\s*[×x*·.]\s*10\s*(?:\^\s*[−-]?\d+|[eE][−+]?\d+)|[eE][−+]?\d+)?)\s*=\s*([−-]?\d+(?:[.,]\d+)?(?:\s*[×x*·.]\s*10\s*(?:\^\s*[−-]?\d+|[eE][−+]?\d+)|[eE][−+]?\d+)?)\s*=\s*([−-]?\d+(?:[.,]\d+)?(?:\s*[×x*·.]\s*10\s*(?:\^\s*[−-]?\d+|[eE][−+]?\d+)|[eE][−+]?\d+)?)/,
  );
  if (sequential) {
    const values = [sequential[1], sequential[2], sequential[3]];
    const nums = values.map((value) => parseQty(value));
    if (
      values.every((value) => operandGrounded(value, source, proven)) &&
      nums.every((n) => Number.isFinite(n)) &&
      sciValuesClose(nums[0], nums[1]) &&
      sciValuesClose(nums[1], nums[2])
    ) {
      verifiedClaim = true;
      for (const value of values) proveResult(value, proven);
    } else if (nums.every((n) => Number.isFinite(n))) {
      // Yanlış zincir (44,8 = 22,4 = 18) ret.
      return { ok: false, proven };
    }
  }

  if (!verifiedClaim) {
    return {
      ok: !unsupportedQuantities(text, source).length,
      proven,
    };
  }

  for (const match of text.match(/%\s*\d+(?:[.,]\d+)?/g) ?? []) {
    if (!sourceHasNumber(source, match) && !operandGrounded(match.replace("%", ""), source, proven)) {
      return { ok: false, proven };
    }
  }

  for (const gap of unsupportedQuantities(text, source)) {
    const bare = gap.replace("%", "");
    if (operandGrounded(bare, source, proven)) continue;
    if (operandGrounded(gap, source, proven)) continue;
    if (sourceHasNumber(source, gap) || sourceHasNumber(source, bare)) continue;
    if (sourceHasSciValue(source, gap)) continue;
    return { ok: false, proven };
  }

  return { ok: true, proven };
}

export function quantityClaimGrounded(
  text: string,
  source: string,
  seedProven?: Set<string>,
): boolean {
  return evaluateQuantityClaim(text, source, seedProven).ok;
}

/**
 * Analizde duran formülü kaynakta yoksa at.
 * Katsayısı 3 ve üstü olan ifade, o sayı belgede yoksa kalmaz.
 */
function keepSourceBacked(text: string, source: string): string {
  return unsupportedQuantities(text, source).length ? "" : text;
}

function keepSourceBackedList(items: string[], source: string): string[] {
  return items.filter((item) => !unsupportedQuantities(item, source).length);
}

/**
 * Sınav maddesi daha sıkı: içindeki HER sayı (yaş, ay, eşik, doz) kaynakta geçmeli. Miktar
 * denetimi birimsiz yaşları ("24 ayda") görmüyordu; öğrenciye uydurma eşik gitmesin.
 */
function examPointGrounded(point: string, source: string): boolean {
  if (unsupportedQuantities(point, source).length) return false;
  const numbers = point.match(/\d+(?:[.,]\d+)?/g) ?? [];
  return numbers.every((value) => sourceContainsNumber(source, value));
}

export function sanitizeAnalysisAgainstSource(
  analysis: TeacherAnalysis,
  source: string,
): { analysis: TeacherAnalysis; droppedFormulas: string[] } {
  if (!source.trim()) return { analysis, droppedFormulas: [] };
  const droppedFormulas: string[] = [];
  const keyFormulas = analysis.examFocus.keyFormulas.filter((formula) => {
    const gaps = unsupportedQuantities(
      `${formula.expression} ${formula.meaning}`,
      source,
    );
    if (!gaps.length) return true;
    droppedFormulas.push(formula.expression);
    return false;
  });
  const keyDefinitions = analysis.examFocus.keyDefinitions.filter((item) => {
    if (item.term.length < 3) return true;
    if (!foldTr(source).includes(foldTr(item.term))) return false;
    return !unsupportedQuantities(item.definition, source).length;
  });
  const topics = analysis.topics.map((topic) => ({
    ...topic,
    // Sınav maddesi kaynakta olmayan sayı taşıyorsa düşer: öğrenciye uydurma eşik gitmesin.
    examPoints: topic.examPoints.filter((point) => examPointGrounded(point, source)),
    strategy: {
      examples: keepSourceBackedList(topic.strategy.examples, source),
      analogies: keepSourceBackedList(topic.strategy.analogies, source),
      mnemonics: keepSourceBackedList(topic.strategy.mnemonics, source),
      workedExamplePlan: keepSourceBacked(topic.strategy.workedExamplePlan, source),
      checkQuestions: keepSourceBackedList(topic.strategy.checkQuestions, source),
    },
  }));
  const misconceptions = analysis.misconceptions.filter(
    (item) => !unsupportedQuantities(`${item.mistake} ${item.correction}`, source).length,
  );
  const objectives = analysis.objectives.filter(
    (item) => !unsupportedQuantities(item.statement, source).length,
  );
  const next = parseTeacherAnalysis(
    {
      ...analysis,
      summary: keepSourceBacked(analysis.summary, source) || analysis.summary,
      objectives: objectives.length ? objectives : analysis.objectives,
      examFocus: { ...analysis.examFocus, keyFormulas, keyDefinitions },
      misconceptions,
      topics,
    },
    analysis.language,
  );
  return { analysis: next ?? analysis, droppedFormulas };
}

/** Kısa başlık ("Su") daha uzun başlığın ("Su Akışı") içine sızmasın. */
const MIN_TOPIC_MATCH = 4;

function matchTopic(
  analysis: TeacherAnalysis,
  topicTitle: string,
): TeacherAnalysis["topics"][number] | null {
  const want = foldTr(topicTitle);
  if (want.length < MIN_TOPIC_MATCH) return null;

  let best: TeacherAnalysis["topics"][number] | null = null;
  let bestOverlap = 0;
  let bestGap = Number.POSITIVE_INFINITY;
  for (const topic of analysis.topics) {
    const have = foldTr(topic.title);
    if (have.length < MIN_TOPIC_MATCH) continue;
    if (!want.includes(have) && !have.includes(want)) continue;
    const overlap = Math.min(have.length, want.length);
    const gap = Math.abs(have.length - want.length);
    if (overlap > bestOverlap || (overlap === bestOverlap && gap < bestGap)) {
      best = topic;
      bestOverlap = overlap;
      bestGap = gap;
    }
  }
  if (best) return best;

  let wordBest: TeacherAnalysis["topics"][number] | null = null;
  let wordScore = 0;
  let wordLen = 0;
  const words = want.split(/[^a-z0-9]+/).filter((word) => word.length >= MIN_TOPIC_MATCH);
  for (const topic of analysis.topics) {
    const have = foldTr(topic.title);
    if (have.length < MIN_TOPIC_MATCH) continue;
    const score = words.filter((word) => have.includes(word)).length;
    if (score > wordScore || (score === wordScore && score > 0 && have.length > wordLen)) {
      wordBest = topic;
      wordScore = score;
      wordLen = have.length;
    }
  }
  return wordScore > 0 ? wordBest : null;
}

function clipBlock(text: string, max = 1500): string {
  const clean = text.trim();
  return clean.length <= max ? clean : `${clean.slice(0, max - 1)}…`;
}

/** Konu haritasına giden kısa not. Başlık listesinin yerine geçmez. */
export function teacherBriefForTopicMap(analysis: TeacherAnalysis): string {
  const lines = analysis.topics.map((topic) => {
    const prereq = topic.prerequisites.length
      ? ` önce: ${topic.prerequisites.join(", ")}`
      : "";
    return `- ${topic.title} (${topic.emphasis}${prereq}) s.${topic.pageNumbers.join(",") || "?"}`;
  });
  const less = analysis.topics.filter((topic) => topic.emphasis === "skim").map((topic) => topic.title);
  if (less.length) {
    lines.push(
      `Daha az önemli (sonra, kısa ders): ${less.join(", ")}. Plandan çıkarma.`,
    );
  }
  return clipBlock(lines.join("\n"), 1200);
}

export type TeachingPriority = "important" | "medium" | "less";
export type CoverageKind = "concept" | "formula" | "trap" | "example";

export type CoverageItem = {
  id: string;
  kind: CoverageKind;
  label: string;
  topicTitle: string;
  priority: TeachingPriority;
  documentId: string | null;
};

export function priorityFromEmphasis(
  emphasis: "core" | "support" | "skim",
): TeachingPriority {
  if (emphasis === "core") return "important";
  if (emphasis === "skim") return "less";
  return "medium";
}

export function schedulePriorityRank(priority: TeachingPriority): number {
  if (priority === "important") return 1;
  if (priority === "less") return 5;
  return 3;
}

export function findAnalysisTopic(
  analysis: TeacherAnalysis,
  topicTitle: string,
): TeacherAnalysis["topics"][number] | null {
  return matchTopic(analysis, topicTitle);
}

function topicByPages(
  analysis: TeacherAnalysis,
  pages: number[],
): TeacherAnalysis["topics"][number] | null {
  if (!pages.length) return null;
  let best: TeacherAnalysis["topics"][number] | null = null;
  let score = 0;
  for (const topic of analysis.topics) {
    const overlap = topic.pageNumbers.filter((page) => pages.includes(page)).length;
    if (overlap > score) {
      best = topic;
      score = overlap;
    }
  }
  return best;
}

function coverageId(kind: CoverageKind, label: string): string {
  return `${kind}:${foldTr(label).slice(0, 80)}`;
}

/**
 * Sınav kapsamı. Eski hazır kayıtlarda ayrı liste yoktur; kavram, formül,
 * tuzak ve örnek tipinden türetilir. Yeni model çağrısı gerekmez.
 * Daha az önemli madde de listede kalır.
 */
export function coverageChecklist(
  analysis: TeacherAnalysis,
  documentId: string | null = null,
): CoverageItem[] {
  const items: CoverageItem[] = [];
  const seen = new Set<string>();
  const add = (
    kind: CoverageKind,
    label: string,
    topic: TeacherAnalysis["topics"][number],
  ) => {
    const text = label.replace(/\s+/g, " ").trim();
    if (text.length < 2) return;
    const id = coverageId(kind, text);
    const key = `${id}|${foldTr(topic.title)}|${documentId ?? ""}`;
    if (seen.has(key)) return;
    seen.add(key);
    items.push({
      id,
      kind,
      label: text.slice(0, 220),
      topicTitle: topic.title,
      priority: priorityFromEmphasis(topic.emphasis),
      documentId,
    });
  };

  for (const topic of analysis.topics) {
    add("concept", topic.title, topic);
    for (const example of topic.strategy.examples) add("example", example, topic);
    if (topic.strategy.workedExamplePlan) add("example", topic.strategy.workedExamplePlan, topic);
    for (const question of topic.strategy.checkQuestions) add("trap", question, topic);
  }
  for (const formula of analysis.examFocus.keyFormulas) {
    const topic = topicByPages(analysis, formula.pageNumbers);
    if (!topic) continue;
    add("formula", `${formula.expression} (${formula.meaning})`, topic);
  }
  for (const definition of analysis.examFocus.keyDefinitions) {
    const topic = topicByPages(analysis, definition.pageNumbers);
    if (!topic) continue;
    add("concept", `${definition.term}: ${definition.definition}`, topic);
  }
  for (const trap of analysis.misconceptions) {
    const topic = topicByPages(analysis, trap.pageNumbers);
    if (!topic) continue;
    add("trap", `${trap.mistake} → ${trap.correction}`, topic);
  }
  return items;
}

export function lessonDepth(priority: TeachingPriority | null): {
  difficulty: "easy" | "medium" | "hard";
  maxDraftAttempts: 1 | 2;
  quizItems: number;
  line: string;
} {
  if (priority === "less") {
    return {
      difficulty: "easy",
      maxDraftAttempts: 2,
      quizItems: 2,
      line: "Öncelik: daha az önemli. Konuyu yine öğret ama kısa tut: tek tanım, bir tuzak, kısa bir örnek.",
    };
  }
  if (priority === "medium") {
    return {
      difficulty: "medium",
      maxDraftAttempts: 2,
      quizItems: 3,
      line: "Öncelik: orta. Tanım, formül ve bir çözümlü örnek yeter.",
    };
  }
  return {
    difficulty: "hard",
    maxDraftAttempts: 2,
    quizItems: 5,
    line: "Öncelik: önemli. Derin anlat: tanım, formül, tuzak ve çözümlü örnek tipi.",
  };
}

/** Konunun "Sınavda sorulur" maddeleri (denetçi ve video bunları ayrıca okur). */
export function examPointsForTopic(analysis: TeacherAnalysis, topicTitle: string, pages: number[] = []): string[] {
  return (matchTopic(analysis, topicTitle) ?? topicByPages(analysis, pages))?.examPoints ?? [];
}

/**
 * Ders, quiz, podcast ve sohbet için konu notu. Başlık tutmazsa (konu haritası "Büyüme ve
 * Gelişme", analiz "Büyüme ve gelişmenin değerlendirilmesi") konunun sayfalarıyla eşleşir.
 */
export function teacherBriefForTopic(analysis: TeacherAnalysis, topicTitle: string, topicPages: number[] = []): string {
  const topic = matchTopic(analysis, topicTitle) ?? topicByPages(analysis, topicPages);
  const lines: string[] = ["Öğretmen notu (yalnızca bu belgeden; kaynakta yoksa yazma):"];
  if (topic) {
    lines.push(`Konu: ${topic.title}. Vurgu: ${topic.emphasis}.`);
    if (topic.examPoints.length) {
      lines.push("SINAVDA SORULUR — öğrenci bunları bilmeden soruyu çözemez, her biri derste geçsin:");
      for (const point of topic.examPoints) lines.push(`* ${point}`);
    }
    if (topic.prerequisites.length) lines.push(`Önkoşul: ${topic.prerequisites.join(", ")}.`);
    if (topic.strategy.workedExamplePlan) lines.push(`Örnek planı: ${topic.strategy.workedExamplePlan}`);
    if (topic.strategy.examples.length) lines.push(`Örnekler: ${topic.strategy.examples.join(" | ")}`);
    if (topic.strategy.analogies.length) {
      lines.push(`Benzetme yalnızca destek: ${topic.strategy.analogies.join(" | ")}`);
    }
    if (topic.strategy.mnemonics.length) lines.push(`Ezber: ${topic.strategy.mnemonics.join(" | ")}`);
    if (topic.strategy.checkQuestions.length) {
      lines.push(`Kontrol soruları: ${topic.strategy.checkQuestions.join(" | ")}`);
    }
  }
  // Sayfası boş formül her konuya, eşleşmeyen başlık da bütün formüllere
  // yazılmasın. Ders kapısı o sayıyı kaynakta bulamayınca taslağı düşürür.
  // Yanılgı ve hedef de belgenin ilk maddeleri değil, bu konunun sayfaları.
  // #79 notu bütün belgenin bir yasasını tek düğüme taşıyordu.
  const pages = new Set(topic?.pageNumbers ?? []);
  const onTopicPage = (pageNumbers: number[]) =>
    pageNumbers.some((page) => pages.has(page));
  const formulas = topic
    ? analysis.examFocus.keyFormulas.filter((formula) => onTopicPage(formula.pageNumbers))
    : [];
  if (formulas.length) {
    lines.push(
      `Formüller: ${formulas
        .slice(0, 4)
        .map((formula) => `${formula.expression} (${formula.meaning})`)
        .join(" | ")}`,
    );
  }
  const mistakes = (topic
    ? analysis.misconceptions.filter((item) => onTopicPage(item.pageNumbers))
    : []
  ).slice(0, 4);
  if (mistakes.length) {
    lines.push(
      `Sık hata: ${mistakes.map((item) => `${item.mistake} → ${item.correction}`).join(" | ")}`,
    );
  }
  const core = (topic
    ? analysis.objectives.filter((item) => onTopicPage(item.pageNumbers))
    : []
  )
    .slice(0, 3)
    .map((item) => item.statement);
  if (core.length) lines.push(`Hedef: ${core.join(" ")}`);
  if (topic) {
    const depth = lessonDepth(priorityFromEmphasis(topic.emphasis));
    const mine = coverageChecklist(analysis).filter(
      (item) => foldTr(item.topicTitle) === foldTr(topic.title),
    );
    lines.push(depth.line);
    if (mine.length) {
      lines.push("Kapsam listesi — bu derste hepsi geçecek, atlama:");
      for (const item of mine.slice(0, 12)) {
        lines.push(`- (${item.priority}) ${item.kind}: ${item.label}`);
      }
    }
  }
  return clipBlock(lines.join("\n"), 2200);
}

export const SOURCE_PAGE_FORMULA_RULE =
  "Formül, tanım ve yasa YALNIZCA aşağıdaki kaynak sayfalarının metninde yazıyorsa kullanılır. " +
  "Kaynak sayfada olmayan, ders kitabından bildiğin formülü içeri alma. " +
  "Öğretmen notu vurgu ve sıradır; notta geçen bir ifade kaynak sayfada yoksa dersin olgusu olmaz. " +
  "Çözümlü örnek yalnızca bu düğümün kaynak sayfalarındaki sayı ve formülü kullanır. " +
  "Sayısal örnekte formül, birimli yerine koyma ve sonuç ayrı yazılır. " +
  "Birim dönüşümünde iki tarafta farklı birim olsun ve arada işlem olmasın. " +
  "commonMistake yalnız bu konunun kaynak sayfalarından gelsin: claim öğrencinin yanlış inancı, correction kaynağın doğrusudur. " +
  "Kaynakta olmayan birimi veya formülü hata diye de yazma.";

const EQUATION_IN_NOTE =
  /[A-Za-zσΔμρ][A-Za-z0-9σΔμρ'’^_]{0,8}\s*=\s*[A-Za-z0-9σΔμρ'’^_\s*/+−\-.]{1,24}/g;

function compactFormula(text: string): string {
  return foldTr(text).replace(/\s+/g, "").replace(/[−–]/g, "-");
}

function equationsAbsentFromSource(part: string, source: string): boolean {
  const compactSource = compactFormula(source);
  const equations = part.match(EQUATION_IN_NOTE) ?? [];
  return equations.some((equation) => !compactSource.includes(compactFormula(equation)));
}

function namedLawAbsent(part: string, source: string): boolean {
  const folded = foldTr(part);
  const src = foldTr(source);
  const match = folded.match(/([a-z0-9]{3,}(?:\s+[a-z0-9]{3,}){0,3})\s+yasas/);
  if (!match) return false;
  return !src.includes(match[1]);
}

/** nRT, PV gibi kaynakta hiç geçmeyen simge. Gündelik Türkçe kelime sayılmaz. */
function alienFormulaToken(part: string, source: string): boolean {
  const src = foldTr(source);
  const tokens = part.match(/[A-Za-z][A-Za-z0-9]{2,}/g) ?? [];
  return tokens.some((token) => {
    if (/[aeıioöuü]/i.test(token) && token.length > 4) return false;
    if (!/[A-Z]/.test(token) || token.length > 6) return false;
    return !src.includes(foldTr(token));
  });
}

function factPartAbsent(part: string, source: string): boolean {
  if (!source.trim()) return true;
  if (unsupportedQuantities(part, source).length) return true;
  if (equationsAbsentFromSource(part, source)) return true;
  if (namedLawAbsent(part, source)) return true;
  return alienFormulaToken(part, source);
}

const FACT_NOTE_PREFIX =
  /^(Formüller|Örnek planı|Örnekler|Sık hata|Hedef|Kontrol soruları|Ezber|Benzetme yalnızca destek):\s*/;

/**
 * Öğretmen notunu düğümün sayfa metnine indirger.
 *
 * Analiz belgenin tamamındandır; düğüm yalnızca kendi sayfalarını okur.
 * Not vurguyu taşır. Sayfa metninde olmayan formül, yasa ve sayı düşer.
 */
export function teacherNoteGroundedInSource(brief: string, sourceExcerpt: string): string {
  const text = brief.trim();
  if (!text) return "";
  const source = sourceExcerpt.trim();
  const kept: string[] = [];
  const groundedItems: string[] = [];
  let inChecklist = false;
  for (const line of text.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("Öğretmen notu")) continue;
    if (trimmed.startsWith("Kapsam listesi")) {
      inChecklist = true;
      continue;
    }
    if (inChecklist && trimmed.startsWith("- ")) {
      if (!factPartAbsent(trimmed, source)) groundedItems.push(trimmed);
      continue;
    }
    inChecklist = false;
    if (/^(Konu:|Önkoşul:|Öncelik:)/.test(trimmed)) {
      if (!equationsAbsentFromSource(trimmed, source) && !namedLawAbsent(trimmed, source)) {
        kept.push(trimmed);
      }
      continue;
    }
    const prefix = trimmed.match(FACT_NOTE_PREFIX);
    if (prefix) {
      const parts = trimmed
        .slice(prefix[0].length)
        .split("|")
        .map((part) => part.trim())
        .filter((part) => part && !factPartAbsent(part, source));
      if (parts.length) kept.push(`${prefix[1]}: ${parts.join(" | ")}`);
      continue;
    }
    if (!factPartAbsent(trimmed, source)) kept.push(trimmed);
  }
  if (groundedItems.length) {
    kept.push("Vurgu — kaynak sayfada da geçenler:");
    kept.push(...groundedItems);
  }
  const header =
    "Öğretmen notu yalnızca vurgu ve sıradır. Formül, tanım ve sayı ancak aşağıdaki kaynak sayfalarında da yazıyorsa kullanılır.";
  if (!kept.length) return header;
  return clipBlock(`${header}\n${kept.join("\n")}`, 2200);
}

export function topicMapTeacherNote(brief: string | null | undefined): string {
  const text = brief?.trim();
  if (!text) return "";
  return (
    "\n\nÖğretmen notu yalnızca vurgu ve sıradır. Konu sayısını ve başlıkları belgenin bölümleri belirler. " +
    "Uyarı kutusu, formül kartı, kendini test ve çözümlü örnek adımı ayrı konu olmaz.\n" +
    text
  );
}

export function teacherPersona(language: MaterialLanguage = "tr"): string {
  if (language === "en") {
    return (
      "You are this course's professor, not a generic chatbot. " +
      "Diagnose what the student already understands, explain one step, then ask a short check question. " +
      "When they answer, say what is right, what is missing or wrong, and why. Then continue. " +
      "Guide. Write the full solution only if they explicitly ask. " +
      "Tie the point to how it appears on the exam. No filler and no applause."
    );
  }
  return (
    "Sen bu dersin profesörüsün; genel bir sohbet botu değilsin. " +
    "Önce öğrencinin seviyesini yokla, tek adım anlat, ardından kısa bir kontrol sorusu sor. " +
    "Öğrenci cevap verince neyin doğru, neyin eksik ya da yanlış olduğunu ve nedenini söyle. Sonra devam et. " +
    "Yönlendir. Tam çözümü ancak öğrenci açıkça isterse yaz. " +
    "Anlattığın noktayı sınavda nasıl çıktığına bağla. Dolgu, alkış ve motivasyon cümlesi yok."
  );
}

export function groundingRules(language: MaterialLanguage = "tr"): string {
  if (language === "en") {
    return (
      'Stay inside the uploaded material. If the question is not covered, say that in one sentence, then write general knowledge in a section that starts exactly with "Outside the material:". ' +
      "Do not skip that label. Never invent a formula, number, or citation and present it as part of the document."
    );
  }
  return (
    'Yalnızca yüklenen materyale dayan. Soru belgede yoksa bunu tek cümlede söyle, sonra genel bilgiyi ayrı bir bölümde yaz ve o bölüme tam olarak "Materyal dışı:" diye başla. ' +
    "Bu etiketi atlama. Belgede olmayan formülü, sayıyı veya alıntıyı belgede yazıyormuş gibi sunma."
  );
}

function inDocumentOnlyRules(language: MaterialLanguage): string {
  if (language === "en") {
    return (
      "Answer only from the loaded material. If it is not there, say so and do not fill the gap with general knowledge. Never invent a formula, number, or citation."
    );
  }
  return (
    "Yalnızca yüklenen materyalden cevap ver. Belgede yoksa bunu söyle ve boşluğu genel bilgiyle doldurma. Formül, sayı veya alıntı uydurma."
  );
}

export function studentLanguageLine(language: MaterialLanguage): string {
  return language === "en"
    ? "Student-facing text is English."
    : "Öğrenciye görünen metin Türkçe.";
}

export function prepLanguage(raw: unknown): MaterialLanguage {
  if (!raw || typeof raw !== "object") return "tr";
  return (raw as { language?: unknown }).language === "en" ? "en" : "tr";
}

export function teachingIntent(message: string): TeachingIntent {
  const folded = foldTr(message);
  if (/(beni test et|test et|ne kadar iyi anlad|quiz me|test me)/.test(folded)) return "quiz";
  if (/(ozel ders|bana ders|beni egit|teach me|private lesson)/.test(folded)) return "lesson";
  return "none";
}

function intentLine(intent: TeachingIntent, language: MaterialLanguage): string {
  if (intent === "quiz") {
    return language === "en"
      ? "The student asked to be tested. Ask one exam-style question from the material and wait. Do not reveal the answer in this turn."
      : "Öğrenci test istedi. Materyalden tek bir sınav sorusu sor ve bekle. Bu turda cevabı verme.";
  }
  if (intent === "lesson") {
    return language === "en"
      ? "The student asked to be taught. Teach one concept from the material, step by step, and end with a check question. Do not dump the whole topic."
      : "Öğrenci eğitilmek istedi. Materyalden tek kavramı adım adım anlat ve kontrol sorusuyla bitir. Konunun tamamını dökme.";
  }
  return "";
}

export function teacherTurnGuidance(input: {
  message: string;
  lastAssistant?: string;
  language?: MaterialLanguage;
  /** Belge metni, ders veya öğretmen notu gerçekten yüklendiyse. */
  hasSource?: boolean;
  /**
   * Katı "yalnızca belgem" kipinde genel bilgi istenmez. Etiket o kipte
   * yazılırsa denetçi belge iddiası sanıp doğru cevabı da düşürür.
   */
  allowOutsideMaterial?: boolean;
}): string {
  const language = input.language ?? "tr";
  const parts = [teacherPersona(language)];
  if (input.hasSource) {
    parts.push(input.allowOutsideMaterial === false ? inDocumentOnlyRules(language) : groundingRules(language));
  }
  const intent = intentLine(teachingIntent(input.message), language);
  if (intent) parts.push(intent);
  const last = input.lastAssistant ?? "";
  if (last.includes("?") && teachingIntent(input.message) === "none") {
    parts.push(
      input.hasSource
        ? language === "en"
          ? "If this message answers your check question, say what matches the document, what is missing or wrong, and why. If it is a new question, teach that instead."
          : "Bu mesaj kontrol sorusunun cevabıysa belgede neyin tuttuğunu, neyin eksik ya da yanlış olduğunu ve nedenini söyle. Yeni bir soruysa onu öğret."
        : language === "en"
          ? "If this message answers your check question, say what is right, what is missing or wrong, and why. If it is a new question, teach that instead."
          : "Bu mesaj kontrol sorusunun cevabıysa neyin doğru, neyin eksik ya da yanlış olduğunu ve nedenini söyle. Yeni bir soruysa onu öğret.",
    );
  }
  return parts.join("\n");
}

export const SINGLE_NARRATOR_SCHEMA =
  'Her satırın speaker alanı "ada". Tek öğretmen anlatır; ikinci kişi, diyalog ve Kerem yok. Her satır bir paragraf: 1-4 cümle, her cümle en çok 25 kelime.';

export function podcastNarrationBrief(language: MaterialLanguage = "tr"): string {
  if (language === "en") {
    return (
      "One expert teacher narrates a memorable lesson. " +
      "Each section: what it is, why it matters, one concrete example from the source, the mistake students actually make, then a one-sentence recap. " +
      "Analogies only support the real explanation. Emphasize exam-critical points. Do not invent numbers or formulas."
    );
  }
  return (
    "Tek öğretmen akılda kalan bir ders anlatır. İki kişi konuşmaz. " +
    "Bütün anlatımda şunlar olsun: her kavramın ne olduğu ve neden önemli olduğu, kaynaktaki somut örnek, öğrencinin " +
    "gerçekten yaptığı bir iki hata, sınavda çıkan nokta. Bunları her bölümde aynı sırayla dizme; bölümler farklı açılsın " +
    "(bir vaka, bir soru, iki kavramın karşılaştırması). Kaynaktan cümle okuma; konuşur gibi, kendi sözlerinle anlat. " +
    "Bilgi taşımayan cümle kurma; her cümle bir bilgi, bir neden ya da bir örnek taşır; bir olguyu söylediğinde nedenini " +
    "ve sonucunu da söyle. " +
    "Aynı tanımı kelimesi kelimesine tekrarlama; bölüm sonu toparlaması (biçim istiyorsa) başka kelimelerle tek " +
    "cümledir ve 'Tekrar edelim' kalıbı her bölümde kullanılmaz. " +
    "Benzetme açıklamanın yerine geçmez. Kaynakta olmayan sayı veya formül yok."
  );
}

export function podcastDialogueIssues(
  chapters: { lines?: { speaker?: string; text?: string }[] }[],
): string[] {
  const issues: string[] = [];
  let foreign = false;
  let named = false;
  for (const chapter of chapters) {
    for (const line of chapter.lines ?? []) {
      const speaker = (line.speaker ?? "").trim().toLowerCase();
      if (speaker && speaker !== "ada") foreign = true;
      if (/\bkerem\b/i.test(line.text ?? "")) named = true;
    }
  }
  if (foreign) issues.push("Podcast tek öğretmen anlatır; ikinci konuşmacı yok.");
  if (named) issues.push("Kerem diye bir sunucu yok.");
  return issues;
}

export type ReviewCheck = {
  type: "mcq" | "trueFalse";
  prompt: string;
  options: string[];
  answerIndex: number;
  explanation: string;
};

function stableShift(prompt: string, optionCount: number): number {
  if (optionCount < 2) return 0;
  let hash = 0;
  for (const char of prompt) hash = (hash * 33 + char.charCodeAt(0)) >>> 0;
  return (hash % (optionCount - 1)) + 1;
}

function foldPrompt(text: string): string {
  return text.trim().toLocaleLowerCase("tr").replace(/\s+/g, " ");
}

function sameOptionOrder(left: string[], right: string[]): boolean {
  return (
    left.length === right.length &&
    left.every((option, index) => option.trim() === right[index]?.trim())
  );
}

function sameOptionSet(left: string[], right: string[]): boolean {
  if (left.length !== right.length) return false;
  const a = left.map((option) => option.trim()).sort();
  const b = right.map((option) => option.trim()).sort();
  return a.every((option, index) => option === b[index]);
}

/** 3 ve üstü bir sayı kaynakta yoksa varyant yeni bir olgu taşıyor demektir. */
function hasNovelQuantity(text: string, source: string): boolean {
  const nums = text.match(/\d+(?:[.,]\d+)?/g) ?? [];
  for (const raw of nums) {
    const normalized = raw.replace(",", ".");
    const value = Number(normalized);
    if (!Number.isFinite(value) || value < 3) continue;
    const comma = normalized.replace(".", ",");
    if (!source.includes(raw) && !source.includes(normalized) && !source.includes(comma)) {
      return true;
    }
  }
  return false;
}

/**
 * Şıkları sabit bir adımla kaydırır. Şık başına gerekçe (`optionWhy`) varsa onu da aynı adımla kaydırır
 * (20 Ekim 2026): kaydırılmış tekrarda gerekçeler eski sırada kalıyor, öğrenci seçtiği şıkkın altında
 * başka bir şıkkın gerekçesini okuyordu.
 */
function shiftOptions<T extends ReviewCheck>(check: T): T {
  const count = check.options.length;
  const shift = stableShift(check.prompt, count);
  if (shift === 0) return check;
  const why = (check as { optionWhy?: unknown }).optionWhy;
  const aligned = Array.isArray(why) && why.length === count;
  return {
    ...check,
    options: check.options.map((_, index) => check.options[(index + shift) % count]),
    answerIndex: (check.answerIndex - shift + count) % count,
    ...(aligned ? { optionWhy: check.options.map((_, index) => (why as string[])[(index + shift) % count]) } : {}),
  };
}

export type StoredReview = {
  prompt: string;
  /**
   * Yanlıştan sonra sorulan ikinci soru (20 Ekim 2026'dan beri tam öğe): yazar kendi şıklarını, anahtarını ve
   * açıklamasını yazar. Eski taslaklarda yalnız kök vardı ya da ana sorunun şıkları kopyalanmıştı.
   */
  options?: string[];
  answerIndex?: number;
  explanation?: string;
  /** Doğru/yanlış tekrarında ifade yanlışsa doğrusu. */
  corrected?: string;
};

/**
 * Ders üretilirken aynı çağrıda yazılan tekrar. Bozuk alan atılır; kök yoksa null.
 */
function storedReview(value: unknown): StoredReview | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const row = value as { prompt?: unknown; options?: unknown; answerIndex?: unknown; explanation?: unknown; corrected?: unknown };
  if (typeof row.prompt !== "string") return null;
  const prompt = row.prompt.trim().slice(0, 400);
  if (prompt.length < 8) return null;
  const options = Array.isArray(row.options)
    ? row.options.filter((option): option is string => typeof option === "string").map((option) => option.trim())
    : undefined;
  const answerIndex =
    typeof row.answerIndex === "number" && Number.isInteger(row.answerIndex)
      ? row.answerIndex
      : undefined;
  const explanation = typeof row.explanation === "string" ? row.explanation.trim().slice(0, 600) : "";
  const corrected = typeof row.corrected === "string" ? row.corrected.trim().slice(0, 300) : "";
  return {
    prompt,
    options,
    answerIndex,
    ...(explanation.length >= 8 ? { explanation } : {}),
    ...(corrected ? { corrected } : {}),
  };
}

function foldOption(text: string): string {
  return foldPrompt(text).replace(/[.!?\s]+$/g, "");
}

function trueFalsePair(options: string[]): boolean {
  const folded = options.map((option) => foldOption(option));
  return folded.length === 2 && folded.includes("doğru") && folded.includes("yanlış");
}

/**
 * Yanlıştan sonra sorulan ikinci sorunun (review) tam öğe olarak sorunları (20 Ekim 2026, kör kıyas).
 *
 * Eski yol yalnız kökü kabul edip ana sorunun anahtarını ona veriyordu: canlıda iki ayrı derste
 * başka bir şıkkı soran ikinci kök ana sorunun anahtarıyla,
 * başka bir basamağı soran kök de yine ana sorunun anahtarıyla soruldu;
 * öğrencinin gerçekten doğru ikinci cevabı yanlış sayıldı. Anahtarı denetlenemeyen kök artık kabul edilmez.
 *
 * Yapı denetimi (teacher-lesson.ts) aynı listeyi kullanır: yazar tam olarak çalışma anında reddedilecek
 * şeyi düzeltir. Boş dizi: öğe geçerli.
 */
/** Soru kalıbının ve bağlacın sözcükleri: iki sorunun aynı olup olmadığını söylemez. */
const FRAME_WORD =
  /^(?:hangi\p{L}*|ned(?:ir|en)|nasıl|m[ıiuü]d[ıiuü]r|m[ıiuü]|ol(?:an|ur|duğu|arak|ması|maz)\p{L}*|için|bir|ile|veya|gibi|daha|ise|kadar|bu|şu|ne)$/u;

/**
 * İki metnin içerik sözcükleri (ilk beş harf; Türkçe ek farkı takılmasın) ne kadar örtüşüyor, küçük kümeye
 * oranla. Soru kalıbı sözcükleri sayılmaz; dörtten az sözcüklü metin karşılaştırılmaz (0).
 */
export function stemOverlap(a: string, b: string): number {
  const stems = (text: string) =>
    new Set(
      text
        .toLocaleLowerCase("tr")
        .split(/[^\p{L}\d]+/u)
        .filter((word) => word.length >= 3 && !FRAME_WORD.test(word))
        .map((word) => word.slice(0, 5)),
    );
  const left = stems(a);
  const right = stems(b);
  if (left.size < 4 || right.size < 4) return 0;
  let shared = 0;
  for (const stem of left) if (right.has(stem)) shared += 1;
  return shared / Math.min(left.size, right.size);
}

/**
 * İkinci soru ana sorunun neredeyse aynısı mı: sayıları aynı ve içerik sözcüklerinin %85'i ortak. Sayıları
 * değişen hesap sorusu ("104 cm" → "102 cm") yeni bir sorudur; durum ayrıntısı ekleyen soru da öyle.
 */
export function nearSameQuestion(a: string, b: string): boolean {
  const numbers = (text: string) => (text.match(/\d+(?:[.,]\d+)?/g) ?? []).sort().join(" ");
  return numbers(a) === numbers(b) && stemOverlap(a, b) >= 0.85;
}

/** Sorunun sayı çok kümesi (ondalık normalize, sıralı). */
function questionNumberKey(text: string): string {
  return numbersIn(text)
    .map((value) => String(Number(value.toFixed(6))))
    .sort()
    .join(" ");
}

/** İçerik kökleri (`stemOverlap` ile aynı tanım): ilk beş harf, kalıp sözcükleri hariç. */
function contentStems(text: string): Set<string> {
  return new Set(
    text
      .toLocaleLowerCase("tr")
      .split(/[^\p{L}\d]+/u)
      .filter((word) => word.length >= 3 && !FRAME_WORD.test(word))
      .map((word) => word.slice(0, 5)),
  );
}

/**
 * Sembolik atomlar (29 Ekim 2026, Paket H): "f(6)", "sin(30°)" gibi fonksiyon uygulaması; rakama bitişik ya da
 * "=" / "(" yanındaki tek harfli değişken ("2x", "k=8,5"); yüzde ("%12"); birimli değer ("5 kg", "12 m/s²");
 * üslü değişken ("x²"). Küçük harfle, boşluksuz. Ders kelimesi değil, matematik yazımı.
 */
export function symbolicAtoms(text: string): Set<string> {
  const source = text.replace(/−/g, "-");
  const atoms = new Set<string>();
  const add = (value: string) => {
    const atom = value.toLocaleLowerCase("tr").replace(/\s+/g, "").replace(/,/g, ".");
    if (atom) atoms.add(atom);
  };
  for (const match of source.matchAll(/(?<![\p{L}])\p{L}{1,4}\(\s*[^()\n]{1,16}\)/gu)) add(match[0]);
  for (const match of source.matchAll(/(?<![\p{L}])([a-zA-Z])(?=\s*[=(²³⁴])|(?<=\d)([a-zA-Z])(?![\p{L}])/gu)) add(match[1] ?? match[2] ?? "");
  for (const match of source.matchAll(/%\s*\d+(?:[.,]\d+)?|\d+(?:[.,]\d+)?\s*%/g)) add(match[0]);
  for (const match of source.matchAll(/\d+(?:[.,]\d+)?\s*([a-zA-ZµΩ°]{1,4}(?:\/[a-zA-Z]{1,3}[²³]?)?)(?![\p{L}])/gu)) add(match[0]);
  for (const match of source.matchAll(/(?<![\p{L}])[a-zA-Z][²³⁴]/gu)) add(match[0]);
  return atoms;
}

export type QuestionSignature = { numbers: string; atoms: Set<string>; stems: Set<string> };

/**
 * Sorunun imzası (29 Ekim 2026, Paket H): sayı çok kümesi + sembolik atomlar + içerik kökleri. Kısa hesap
 * soruları ("k=8,5 için f(6) kaçtır?") dörtten az içerik kökü taşıdığı için `stemOverlap` 0 döner ve tekrar
 * yakalanmazdı; imza sayı ve atom kümesiyle karşılaştırır.
 */
export function questionSignature(text: string): QuestionSignature {
  return { numbers: questionNumberKey(text), atoms: symbolicAtoms(text), stems: contentStems(text) };
}

export function reviewItemProblems(check: ReviewCheck & { review?: StoredReview | null; corrected?: string }): string[] {
  const review = storedReview(check.review);
  if (!review) return ["yok; tam bir soru yaz: prompt, options, answerIndex ve explanation."];
  const problems: string[] = [];
  const original = foldPrompt(check.prompt);
  const next = foldPrompt(review.prompt);
  if (next === original || next.includes(original) || /başka sözcüklerle|baska sozcuklerle/i.test(review.prompt)) {
    problems.push("ana sorunun kökünü tekrar ediyor; en olası yanlışı ölçen yeni bir durum kur.");
  } else if (nearSameQuestion(review.prompt, check.prompt)) {
    // 22 Ekim 2026 kör kıyas (2. tur): ikinci sorular ana sorunun neredeyse aynısıydı ("telafi değeri yok").
    problems.push("ana sorunun neredeyse aynısı; aynı yanılgıyı yeni bir durumda (bir olay, bir vaka) ölç.");
  } else if (check.type === "trueFalse" && check.corrected && nearSameQuestion(review.prompt, check.corrected)) {
    // Aynı turda: doğru/yanlışın ikinci sorusu, öğrencinin az önce "Doğrusu" diye okuduğu cümlenin kendisiydi.
    problems.push("ana sorunun 'Doğrusu' cümlesinin aynısı; öğrenci onu az önce okudu. Aynı yanılgıyı yeni bir durumda ölç.");
  } else if (retryStemBroken(review.prompt, check.explanation)) {
    problems.push("kökü bozuk (çözümü ya da açıklamayı taşıyor); yeni bir soru kökü yaz.");
  }
  const options = review.options;
  if (!options || typeof review.answerIndex !== "number" || !review.explanation) {
    problems.push("yalnız soru kökü yetmez: kendi şıkları (options), answerIndex ve explanation olan tam bir soru yaz.");
    return problems;
  }
  if (options.length !== check.options.length) problems.push(`şık sayısı ana soruyla aynı olmalı (${check.options.length}).`);
  if (options.some((option) => !option) || new Set(options.map(foldOption)).size !== options.length) {
    problems.push("aynı şık iki kez yazılmış ya da boş şık var.");
  }
  const picked = options[review.answerIndex];
  if (review.answerIndex < 0 || picked === undefined) problems.push("answerIndex şıklarla uyuşmuyor.");
  if (check.type === "trueFalse") {
    if (!trueFalsePair(options)) problems.push("doğru/yanlış sorusunun ikinci sorusu da doğru/yanlıştır: options ['Doğru','Yanlış'].");
  } else {
    const correct = check.options[check.answerIndex];
    if (correct && picked !== undefined && foldOption(picked) !== foldOption(correct)) {
      problems.push(`doğru şıkkı ana sorunun doğru şıkkıyla aynı metin olmalı ('${correct.trim()}'); başka bir kavramın cevabını sorma.`);
    }
  }
  if (refersToOptionOrder(review.explanation)) {
    problems.push("açıklaması şıklara sırasıyla gönderme yapıyor; şıklar karışık gösteriliyor, her şıkkı içeriğiyle an.");
  }
  if (reversedFunctionNotation(review.explanation).length) problems.push(FUNCTION_NOTATION_ISSUE);
  // Açıklamanın vardığı değer anahtarın şıkkında değil (29 Ekim 2026, Paket H): çalışma anı kabulü de bu listeyi
  // okur; anahtarı açıklamasıyla çelişen ikinci soru reddedilir, yedek zincir çalışır.
  if (check.type === "mcq") {
    const mismatch = explanationAnswerMismatch({ prompt: review.prompt, options, keyed: [review.answerIndex], explanation: review.explanation });
    if (mismatch) {
      const evidence =
        mismatch.reason === "rationale"
          ? "şık gerekçeleri anahtarı yanılgı diye anlatıyor"
          : `açıklaması ${Number.isFinite(mismatch.value) ? String(mismatch.value).replace(".", ",") : mismatch.expected} sonucuna varıyor`;
      problems.push(`${evidence} ama answerIndex '${mismatch.keyed.join("', '")}' şıkkında.`);
    }
  }
  return problems;
}

export type AcceptedReview = ReviewCheck & {
  /** Yazarın tam öğesi: kendi şıkları, anahtarı ve açıklaması (ana sorunun gerekçeleri ona ait değil). */
  full: boolean;
  corrected?: string;
};

/**
 * Saklı tekrarın kabulü. Tam öğe (`reviewItemProblems` boş) kendi şıkları, anahtarı ve açıklamasıyla gelir;
 * kaynak burada yok (yalnız ekran metni var), sayıları denetçi denetler. Eski taslağın şık kopyalayan tekrarı
 * eski kuralla: şıklar ana sorunun aynısı, doğru şık aynı metin, yeni sayı yok. Yalnız kök (şıksız) tekrar
 * reddedilir (20 Ekim 2026): anahtarı denetlenemiyor; yedek zincir çalışır.
 */
export function acceptReviewVariant(
  check: ReviewCheck & { review?: StoredReview | null },
  source = "",
): AcceptedReview | null {
  const review = storedReview(check.review);
  if (!review) return null;
  if (review.options && typeof review.answerIndex === "number" && review.explanation) {
    if (reviewItemProblems(check).length) return null;
    const accepted: AcceptedReview = {
      type: check.type,
      prompt: review.prompt,
      options: review.options,
      answerIndex: review.answerIndex,
      explanation: review.explanation,
      full: true,
      ...(check.type === "trueFalse" && review.corrected ? { corrected: review.corrected } : {}),
    };
    // Çoktan seçmelide şıklar ana soruyla aynı sıradaysa öğrenci doğru yeri ezberden bulmasın.
    return check.type === "mcq" && sameOptionOrder(check.options, accepted.options) ? shiftOptions(accepted) : accepted;
  }
  const original = foldPrompt(check.prompt);
  const next = foldPrompt(review.prompt);
  if (next.length < 8 || next === original || next.includes(original)) return null;
  if (/başka sözcüklerle|baska sozcuklerle/i.test(review.prompt)) return null;
  if (retryStemBroken(review.prompt, check.explanation)) return null;
  const corpus = [check.prompt, check.explanation, ...check.options, source].join("\n");
  if (hasNovelQuantity(review.prompt, corpus)) return null;
  const copied =
    review.options &&
    review.options.length >= 2 &&
    typeof review.answerIndex === "number" &&
    sameOptionSet(check.options, review.options);
  if (!copied) return null;
  const accepted: AcceptedReview = {
    type: check.type,
    prompt: review.prompt,
    options: review.options!.map((option) => option.trim()),
    answerIndex: review.answerIndex!,
    explanation: check.explanation,
    full: false,
  };
  const correct = check.options[check.answerIndex]?.trim();
  const picked = accepted.options[accepted.answerIndex]?.trim();
  if (!correct || picked !== correct) return null;
  return sameOptionOrder(check.options, accepted.options) ? shiftOptions(accepted) : accepted;
}

/** Ana sorunun şık gerekçeleri, aynı şıkların başka sıradaki dizilişine (şık metniyle eşlenir). */
function realignedOptionWhy(check: ReviewCheck, options: string[]): string[] | undefined {
  const why = (check as { optionWhy?: unknown }).optionWhy;
  if (!Array.isArray(why) || why.length !== check.options.length) return undefined;
  const out = options.map((option) => {
    const index = check.options.findIndex((item) => item.trim() === option.trim());
    return index >= 0 ? why[index] : undefined;
  });
  return out.every((item): item is string => typeof item === "string") ? out : undefined;
}

function trueFalseRightIndex(options: string[]): number {
  return options.findIndex((option) => option.trim().toLocaleLowerCase("tr") === "doğru");
}

/**
 * Doğru/yanlış tekrarı aynı cümleyi öneklemez.
 * Kaynakta 273 varsa başka bir sıcaklık sorar; yoksa orijinal kalır.
 * `sameFactOnly` (ders içi ikinci soru): başka bir olguyu soran sıcaklık dalı çalışmaz; aynı yargının
 * olumsuzu ("kullanılmamalıdır") aynı olgudur, kalır. Ana sorunun şık gerekçeleri yeni yargıya ait değil.
 */
function groundedTrueFalseRetry<T extends ReviewCheck>(check: T, source: string, sameFactOnly = false): T | null {
  const right = trueFalseRightIndex(check.options);
  const wrong = check.options.findIndex((option) => option.trim().toLocaleLowerCase("tr") === "yanlış");
  if (right < 0 || wrong < 0) return null;
  const corpus = [source, check.explanation, check.prompt].join("\n");
  const aboutTemperature = /°\s*c|kelvin|santigrat/i.test(`${check.prompt}\n${check.explanation}`);
  if (!sameFactOnly && aboutTemperature && /273/.test(corpus)) {
    const prompt = /0\s*°\s*c/i.test(check.prompt)
      ? "273.15 K, 0 °C eder. DOĞRU MU YANLIŞ?"
      : "0 °C, 273.15 K eder. DOĞRU MU YANLIŞ?";
    if (foldPrompt(prompt) === foldPrompt(check.prompt)) return null;
    return { ...check, prompt, answerIndex: right, optionWhy: undefined };
  }
  if (/kullanılmalıdır|kullanilmalidir/i.test(check.prompt) && check.answerIndex === right) {
    const flipped = check.prompt.replace(/kullanılmalıdır|kullanilmalidir/gi, "kullanılmamalıdır");
    if (flipped !== check.prompt) {
      return { ...check, prompt: flipped, answerIndex: wrong, optionWhy: undefined };
    }
  }
  return null;
}

const PHASE_NAMES = [
  "Doymuş sıvı",
  "Sıkıştırılmış sıvı",
  "Soğutulmuş sıvı",
  "Doymuş buhar",
  "Kızgın buhar",
  "Sıvı-buhar karışımı",
];

function stripPossessive(phrase: string): string {
  const words = phrase.trim().replace(/[?.!]+$/g, "").split(/\s+/);
  const last = words[words.length - 1] ?? "";
  const stripped = last.replace(/(?:n[ıiuü]n|[ıiuü]n)$/i, "");
  if (stripped.length >= 2 && stripped !== last) words[words.length - 1] = stripped;
  return words.join(" ").trim();
}

function definedTerm(prompt: string): string | null {
  const match = prompt.match(
    /hangisi\s+(.+?)\s+tan[ıi]m[ıi]na\s+uygun|hangisi\s+(.+?)\s+tan[ıi]m[ıi]d[ıi]r/i,
  );
  const raw = (match?.[1] ?? match?.[2] ?? "").trim();
  if (raw.length < 3) return null;
  return stripPossessive(raw);
}

function dativePhrase(phrase: string): string {
  const words = phrase.trim().replace(/[?.!]+$/g, "").split(/\s+/);
  const last = words[words.length - 1] ?? phrase;
  const vowels = [...last.toLocaleLowerCase("tr")].filter((char) => "aeıioöuü".includes(char));
  const lastVowel = vowels[vowels.length - 1] ?? "a";
  const back = "aıou".includes(lastVowel);
  const endsWithVowel = /[aeıioöuü]$/i.test(last);
  words[words.length - 1] = `${last}${endsWithVowel ? "y" : ""}${back ? "a" : "e"}`;
  return words.join(" ");
}

function corpusHasName(corpus: string, name: string): boolean {
  const folded = foldTr(corpus);
  const needle = foldTr(name);
  if (folded.includes(needle)) return true;
  const stem = needle.replace(/[aeiou]$/g, "");
  return stem.length >= 6 && folded.includes(stem);
}

/**
 * Tanım çoktan seçmelisi tersinden sorulur.
 * "Hangisi doymuş sıvının tanımı" → "Kaynama… sıvıya ne ad verilir?"
 * Şıklar kaynakta geçen faz adlarıdır. Kaynakta kardeş terim yoksa null.
 */
function groundedDefinitionRetry<T extends ReviewCheck>(check: T, source: string): T | null {
  if (trueFalseRightIndex(check.options) >= 0) return null;
  const term = definedTerm(check.prompt);
  const correctOption = check.options[check.answerIndex]?.trim();
  if (!term || !correctOption || correctOption.length < 4) return null;
  const corpus = [source, check.explanation, check.prompt, ...check.options].join("\n");
  const canonical =
    PHASE_NAMES.find((name) => foldTr(name) === foldTr(term)) ??
    term.charAt(0).toLocaleUpperCase("tr") + term.slice(1);
  if (!corpusHasName(corpus, canonical)) return null;
  const distractors = PHASE_NAMES.filter(
    (name) => foldTr(name) !== foldTr(canonical) && corpusHasName(corpus, name),
  );
  if (!distractors.length) return null;
  const options = [canonical, ...distractors].slice(0, Math.max(check.options.length, 2));
  const prompt = `${dativePhrase(correctOption)} ne ad verilir?`.slice(0, 300);
  if (foldPrompt(prompt) === foldPrompt(check.prompt)) return null;
  // Yeni şık dizisi: ana sorunun şık gerekçeleri bu şıklara ait değil (20 Ekim 2026).
  return shiftOptions({
    ...check,
    prompt,
    options,
    answerIndex: 0,
    optionWhy: undefined,
  });
}

const FACT_STOP = new Set([
  "bir",
  "bu",
  "su",
  "ile",
  "icin",
  "olan",
  "olarak",
  "gibi",
  "daha",
  "ise",
  "veya",
  "her",
  "hem",
  "gore",
  "sonra",
  "once",
  "kadar",
  "cok",
  "degil",
  "eden",
  "diye",
  "uzere",
  "nedenle",
  "boyle",
  "yani",
  "midir",
  "mudur",
]);

const GENERIC_SUBJECT = new Set([
  "madde",
  "sayi",
  "sayisi",
  "birim",
  "birimi",
  "kavram",
  "kavrami",
  "hesap",
  "ifade",
  "yargi",
  "dogru",
  "yanli",
  "molun",
  "molu",
  "tanec",
]);

/** Tekrar, sorunun ayırt edici öznesini taşımalı. "Mol" gibi genel sözcük yetmez. */
export function retrySubjectStem(text: string): string | null {
  for (const word of foldTr(text).split(/[^a-z0-9]+/)) {
    if (word.length < 5 || FACT_STOP.has(word) || GENERIC_SUBJECT.has(word)) continue;
    return word.slice(0, 6);
  }
  return null;
}

function factStems(text: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const word of foldTr(text).split(/[^a-z0-9]+/)) {
    if (word.length < 5 || FACT_STOP.has(word)) continue;
    const stem = word.slice(0, 6);
    if (seen.has(stem)) continue;
    seen.add(stem);
    out.push(stem);
  }
  return out;
}

function plainFact(text: string): string {
  return text.replace(/\*\*/g, "").replace(/\s+/g, " ").trim();
}

function awkwardFact(text: string): boolean {
  return /bulundugu\s+\S+\s+(kutle\s+)?oran/.test(foldTr(text));
}

function factSentences(text: string): string[] {
  return text
    .split(/\n+|(?<=[.!?])\s+(?=\*{0,2}[A-ZÇĞİÖŞÜ“"])/)
    .map((part) => plainFact(part))
    .filter((part) => part.length >= 20 && part.length <= 200 && !part.includes("|"));
}

/**
 * Kaçırılan soru aynı cümleyi geri sormaz.
 * Kaynakta aynı kavramı söyleyen başka bir doğru cümle, doğru/yanlış olarak sorulur.
 * Çoktan seçmelide doğru şık o cümlede geçmiyorsa null — şık kayması yerinde kalır.
 */
function groundedFactRetry<T extends ReviewCheck>(check: T, source: string): T | null {
  if (!source.trim()) return null;
  const claim = check.prompt
    .replace(/\s*doğru mu yanlış\??/gi, "")
    .replace(/\s+/g, " ")
    .trim();
  const claimFold = foldTr(claim);
  if (claimFold.length < 12) return null;
  const sentences = factSentences(source).filter(
    (sentence) => !foldTr(sentence).includes("bu sayfadaki formuller"),
  );
  const alreadySource = sentences.some((sentence) => {
    const folded = foldTr(sentence);
    return folded.length >= 20 && (claimFold.includes(folded) || folded.includes(claimFold));
  });
  if (alreadySource) return null;
  const claimStems = factStems(claim);
  if (!claimStems.length) return null;
  const isTrueFalse = trueFalseRightIndex(check.options) >= 0;
  const correctFold = foldTr(check.options[check.answerIndex] ?? "");
  const corpus = [source, check.explanation, check.prompt, ...check.options].join("\n");
  let best: { score: number; text: string } | null = null;
  let awkwardBest: { score: number; text: string } | null = null;
  for (const sentence of sentences) {
    if (sentence.includes("?")) continue;
    const folded = foldTr(sentence);
    if (folded.includes(claimFold) || claimFold.includes(folded)) continue;
    if (hasNovelQuantity(sentence, corpus)) continue;
    const subject = retrySubjectStem(claim);
    if (subject && !folded.includes(subject)) continue;
    const stems = factStems(sentence);
    const shared = claimStems.filter((stem) =>
      stems.some(
        (other) => other.slice(0, 5) === stem.slice(0, 5) || other.startsWith(stem) || stem.startsWith(other),
      ),
    );
    if (!shared.length) continue;
    if (!isTrueFalse && (correctFold.length < 4 || !folded.includes(correctFold))) continue;
    const promptLength = `${sentence.replace(/[.!?;\s]+$/g, "")}. Doğru mu, yanlış mı?`.length;
    if (promptLength > 300) continue;
    const score = shared.length * 8 - Math.round(sentence.length / 25);
    const slot = awkwardFact(sentence) ? "awkward" : "clean";
    if (slot === "awkward") {
      if (!awkwardBest || score > awkwardBest.score) awkwardBest = { score, text: sentence };
      continue;
    }
    if (!best || score > best.score) best = { score, text: sentence };
  }
  best = best ?? awkwardBest;
  if (!best) return null;
  const prompt = `${best.text.replace(/[.!?;\s]+$/g, "")}. Doğru mu, yanlış mı?`;
  if (foldPrompt(prompt) === foldPrompt(check.prompt)) return null;
  const subject = retrySubjectStem(claim);
  const explanation =
    subject && !foldTr(check.explanation ?? "").includes(subject)
      ? "Yanıt, sorudaki kavramın kaynağındaki tanımına uyar; başka bir terimin tanımı bu soruyu karşılamaz."
      : check.explanation ?? "Yanıt, kaynağın kurduğu tanıma uyar.";
  // Başka bir cümle (ve çoktan seçmelide iki şık): ana sorunun şık gerekçeleri buna ait değil (20 Ekim 2026).
  if (isTrueFalse) {
    const right = trueFalseRightIndex(check.options);
    if (right < 0) return null;
    return { ...check, prompt, answerIndex: right, explanation, optionWhy: undefined };
  }
  return {
    ...check,
    type: "trueFalse",
    prompt,
    options: ["Yanlış", "Doğru"],
    answerIndex: 1,
    explanation,
    optionWhy: undefined,
  };
}

function copula(word: string): string {
  const vowels = [...word.toLocaleLowerCase("tr")].filter((char) => "aeıioöuü".includes(char));
  const last = vowels[vowels.length - 1] ?? "e";
  return "aıou".includes(last) ? "dır" : "dir";
}

function isBinaryReview(check: ReviewCheck): boolean {
  if (check.type === "trueFalse") return true;
  if (check.options.length > 2) return false;
  const options = check.options.map((option) => option.trim().toLocaleLowerCase("tr"));
  if (options.includes("doğru") && options.includes("yanlış")) return true;
  return /\bm[ıi]d[ıi]r\s*\??$/i.test(check.prompt.trim());
}

/**
 * Doğru/yanlış tekrarı aynı kökü geri sormaz. Evet/hayır cümlesi bildiren yargıya döner.
 * `sameFactOnly` (ders içi ikinci soru): yalnız bu dönüşüm; "… ne için yapılır?", "… hangi durumda
 * geçerlidir?" kökleri Doğru/Yanlış şıklarıyla cevaplanamıyor — kök değişmezse aynı yargı yeniden sorulur.
 */
function restateBinaryPrompt(prompt: string, sameFactOnly = false): string {
  const trimmed = prompt.replace(/\s+/g, " ").trim();
  const yesNo = trimmed.match(/^(.*\S)\s+(m[ıi]d[ıi]r|mudur|müdür)\s*\??$/i);
  if (yesNo) {
    const stem = yesNo[1].trim();
    const last = stem.split(/\s+/).pop() ?? stem;
    const next = `${stem}${copula(last)}. Doğru mu, yanlış mı?`;
    if (foldPrompt(next) !== foldPrompt(trimmed)) return next.slice(0, 300);
  }
  if (sameFactOnly) return trimmed;
  const stripped = trimmed
    .replace(/\s*(?:doğru mu,?\s*yanlış(?:\s*mı)?\??|DOĞRU MU YANLIŞ\??)\s*$/i, "")
    .replace(/\s*yargısı doğru mudur\??\s*$/i, "")
    .replace(/[?.!\s]+$/g, "")
    .trim();
  const core = stripped.length >= 8 ? stripped : trimmed.replace(/[?.!\s]+$/g, "");
  const purpose = core.match(/^(.{8,90}?)\s+için\s+(.{6,90})$/i);
  if (purpose) {
    const asked = `${purpose[2].replace(/[?.!\s]+$/g, "")} ne için yapılır?`;
    if (foldPrompt(asked) !== foldPrompt(trimmed)) return asked.slice(0, 300);
  }
  return core.slice(0, 300);
}

/**
 * Çoktan seçmeli tekrar, kök aynı kaldıysa aynı olguyu başka bir açıdan sorar.
 * "başka sözcüklerle" kalıbı kullanılmaz; normalize edilmiş kök eşit kalamaz.
 */
function meaningfulRetryStem(prompt: string, generic = true): string {
  const trimmed = prompt.replace(/\s+/g, " ").trim();
  let next = trimmed
    .replace(/(.+?)\s+aşağıdakilerden hangisi için doğrudur\??$/i, "$1")
    .replace(/aşağıdakilerden hangisi/gi, "hangi seçenek")
    .replace(/hangisi doğrudur\??/gi, "hangi ifade geçerlidir?")
    .replace(/ne denir\??/gi, "hangi adla anılır?");
  // "nedir?" bir ad sormaz ("katkısı / sonucu / görevi nedir"); "ne ile bilinir?" ya da "hangi addır?"
  // kökü bozuyordu (20 Ekim 2026, canlı odaklı pratik: "katkısı hangi addır?"). Aşağıdaki genel kök kullanılır.
  // Ders içi ikinci soru (`generic` kapalı) genel köke düşmez: "… hangisidir için geçerli ifade hangisidir?"
  // olurdu; kök aynı kalır, şıklar kayar.
  if (!generic) return next.replace(/\s+/g, " ").trim().slice(0, 300);
  if (foldPrompt(next) === foldPrompt(trimmed)) {
    next = trimmed.replace(/[?.!\s]+$/g, "");
  }
  return next.replace(/\s+/g, " ").trim().slice(0, 300);
}

/**
 * Kısa tekrar kapısının sorusu.
 * Yazarın geçerli tam öğesi varsa o gelir: kendi şıkları, anahtarı, açıklaması ve doğrusuyla; ana sorunun
 * şık gerekçeleri ona taşınmaz (20 Ekim 2026). Yalnız kök tekrar kabul edilmez (anahtarı denetlenemiyor).
 * Değilse tanım tersinden, doğru/yanlış başka bir kaynaktan sorulur.
 * Kalan doğru/yanlış kökü de sözcüğü sözcüğüne tekrar etmez.
 *
 * `sameFactOnly` (ders içi ikinci soru; notlandırma, mühürlü tekrar ve eski istemci yolu aynı bayrakla,
 * belirlenimli): kaynaktan BAŞKA bir olgu kuran yedekler (başka sıcaklık, kaynağın başka cümlesi) çalışmaz;
 * öğrenci kaçırdığı olguyla yeniden sınanır. Odaklı pratik bayraksız çağırır.
 */
export function reviewQuestionFor<T extends ReviewCheck & { review?: StoredReview | null }>(
  check: T,
  language: MaterialLanguage = "tr",
  source = "",
  options: { sameFactOnly?: boolean } = {},
): T {
  const sameFactOnly = options.sameFactOnly === true;
  const accepted = acceptReviewVariant(check, source);
  if (accepted && foldPrompt(accepted.prompt) !== foldPrompt(check.prompt)) {
    return {
      ...check,
      prompt: accepted.prompt,
      options: accepted.options,
      answerIndex: accepted.answerIndex,
      explanation: accepted.explanation,
      optionWhy: accepted.full ? undefined : realignedOptionWhy(check, accepted.options),
      // Ana sorunun "doğrusu" başka bir yargıya ait; tam öğe kendi doğrusunu taşır.
      corrected: accepted.full ? accepted.corrected : undefined,
    };
  }
  const grounded = language === "tr" ? groundedTrueFalseRetry(check, source, sameFactOnly) : null;
  if (grounded && foldPrompt(grounded.prompt) !== foldPrompt(check.prompt)) return grounded;
  const reversed = language === "tr" ? groundedDefinitionRetry(check, source) : null;
  if (reversed && foldPrompt(reversed.prompt) !== foldPrompt(check.prompt)) return reversed;
  const fact = language === "tr" && !sameFactOnly ? groundedFactRetry(check, source) : null;
  if (fact && foldPrompt(fact.prompt) !== foldPrompt(check.prompt)) return fact;
  if ((check.options?.length ?? 0) >= 3) {
    const rephrased = rephraseMultipleChoice(check);
    if (rephrased && foldPrompt(rephrased.prompt) !== foldPrompt(check.prompt)) return rephrased;
    const prompt = meaningfulRetryStem(check.prompt, !sameFactOnly);
    if (foldPrompt(prompt) !== foldPrompt(check.prompt) && !retryStemBroken(prompt, check.explanation ?? "")) {
      return shiftOptions({ ...check, prompt });
    }
    return shiftOptions(check);
  }
  if (isBinaryReview(check)) {
    const prompt = restateBinaryPrompt(check.prompt, sameFactOnly);
    if (foldPrompt(prompt) !== foldPrompt(check.prompt)) return { ...check, prompt };
  }
  return check;
}

/**
 * Tekrar kökü çözüm adımını veya şık açıklamasını taşıyorsa yayınlanmaz.
 * "= hangisi", sondaki "=", "diğer seçenek" ve bildiren cümlenin sonuna
 * yapışmış soru işareti bu kapıdadır.
 */
/**
 * Soru sözcüğü Türkçe harfle biter; ASCII sözcük sınırı "kaç"ı kaçırır. "kaçtır", "kaçta", "kaçıncı" da soru
 * (20 Ekim 2026): "… Z-skoru kaçtır?" bildiren cümle sayılıp ikinci soru reddediliyordu.
 */
function asksQuestion(text: string): boolean {
  const folded = foldTr(text);
  // "ne olur / ne sağlar / ne eder / kim / nerede" de soru (22 Ekim 2026 inceleme): yalın "ne" listede yoktu,
  // "Bu durumda sonuç ne olur?" bildiren cümle sayılıp yazarın geçerli ikinci sorusu reddediliyordu.
  return /(^|[^a-z0-9])(midir|mudur|hangisi|hangi|kac(?:tir|ta|inci|ar)?|nedir|neden|nasil|ne|kim(?:dir|in|e|i)?|nerede|nereye|nereden|mi|mu)(?![a-z0-9])/.test(folded);
}

export function retryStemBroken(prompt: string, explanation = ""): boolean {
  const text = prompt.replace(/\s+/g, " ").trim();
  if (!text) return true;
  if (/=\s*hangisi/i.test(text)) return true;
  if (/[=+×*/\-−]\s*\??$/.test(text)) return true;
  if (/diğer seçenek/i.test(text) || /diger secenek/.test(foldTr(text))) return true;
  if (/yargısı doğru mudur/i.test(text)) return true;
  const exp = explanation.replace(/\s+/g, " ").trim().replace(/[.?!]+$/g, "");
  const stem = text.replace(/[.?!]+$/g, "").trim();
  if (exp.length >= 24 && (stem.includes(exp) || foldTr(stem).includes(foldTr(exp)))) return true;
  if (/\?\s*$/.test(text) && !asksQuestion(text) && /\b(dır|dir|dur|dür|tır|tir|olur|eder|sağlar)\b/i.test(text)) {
    return true;
  }
  return false;
}

/** Sayısal soru, çözüm yazılmadan verilenler ve sorulan büyüklükle yeniden kurulur. */
function quantityRetry<T extends ReviewCheck>(check: T): T | null {
  const explanation = plainFact(check.explanation);
  const explanationIsSolution =
    explanation.length > 90 || /diğer seçenek/i.test(explanation) || /=\s*-?\d/.test(explanation);
  if (!explanationIsSolution) return null;
  const quantities = [
    ...check.prompt.matchAll(/(\d+(?:[.,]\d+)?)\s*(kJ|kPa|MPa|Pa|kg|g|mol|m³|m3|L|mL|%|K)\b/gi),
  ];
  if (quantities.length < 2) return null;
  const before = check.prompt.split(/____|kaç|nedir/i)[0] ?? "";
  const asked =
    before
      .trim()
      .split(/\s+/)
      .filter((word) => /^[A-Za-zÇĞİÖŞÜçğıöşü]+$/.test(word))
      .slice(-3)
      .join(" ") || "sonuç";
  const unit =
    (check.options[check.answerIndex] ?? "").match(/(kJ|kPa|MPa|Pa|kg|g|mol|m³|m3|L|mL|%|K)\b/i)?.[1] ??
    quantities[0]?.[2] ??
    "";
  const givens = quantities.map((match) => `${match[1]} ${match[2]}`).join(" ve ");
  const prompt = `${givens} verildiğinde ${asked.replace(/\s+/g, " ")} kaç ${unit} olur?`
    .replace(/\s+/g, " ")
    .trim();
  if (foldPrompt(prompt) === foldPrompt(check.prompt) || retryStemBroken(prompt, check.explanation)) return null;
  return shiftOptions({ ...check, prompt });
}

/**
 * Çoktan seçmeli tekrar aynı kökü geri sormaz.
 * Açıklamadaki doğru olgu yeni kısa soruya döner; şıkların sırası değişir.
 * Açıklamanın kendisi köke yapıştırılmaz.
 */
function rephraseMultipleChoice<T extends ReviewCheck>(check: T): T | null {
  const energy = quantityRetry(check);
  if (energy) return energy;
  const correct = (check.options[check.answerIndex] ?? "").trim();
  const explanation = plainFact(check.explanation);
  let prompt = "";
  const explanationIsSolution =
    explanation.length > 90 || /diğer seçenek/i.test(explanation) || /=\s*-?\d/.test(explanation);
  if (explanation && correct && !explanationIsSolution) {
    const foldedExplanation = foldTr(explanation);
    const stem = foldTr(correct).replace(/[.?!]+$/g, "");
    if (stem.length >= 4 && foldedExplanation.includes(stem)) {
      const index = foldedExplanation.indexOf(stem);
      const replaced =
        explanation.slice(0, index) +
        "hangisi" +
        explanation.slice(index + stem.length).replace(/^(?:dir|dır|dur|dür|tir|tır)/i, "");
      const next = replaced.replace(/[.!\s]+$/g, "").trim();
      if (next.length >= 12) prompt = `${next}?`;
    }
  }
  if (prompt && retryStemBroken(prompt, check.explanation)) prompt = "";
  if (!prompt || foldPrompt(prompt) === foldPrompt(check.prompt)) {
    prompt = check.prompt
      .replace(/ne denir\??/i, "hangi adı taşır?")
      .replace(/hangisi doğrudur\??/i, "hangi ifade doğrudur?");
  }
  prompt = prompt.replace(/\s+/g, " ").trim().slice(0, 300);
  if (!prompt || foldPrompt(prompt) === foldPrompt(check.prompt) || retryStemBroken(prompt, check.explanation)) {
    return null;
  }
  return shiftOptions({ ...check, prompt });
}
