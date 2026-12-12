import { z } from "zod";
import { SOURCE_NUMBER_PRIORITY } from "@/lib/learning/teaching-rubric";
import { sourceRulesBlock } from "@/lib/learning/source-rules";

/**
 * Hazırlık Motoru Aşama 3 (12 Aralık 2026): Ders Omurgası ve Öğretim Hafızası, GÖLGE MODDA. Omurga hazırlık başına bir
 * kez kurulur ve kaydedilir; bu aşamada hiçbir üretici okumaz (Aşama 4 bağlar). Saf kurallar burada, okuma/yazma
 * `spine-run.ts` ve `teaching-memory.ts`'te. Bayrak `prep_spine_shadow` (varsayılan kapalı).
 *
 * Değişmez kurallar: omurga yeni ünite üretmez, birleştirmez, sırayı değiştirmez (kod doğrular); terim sahipliği kodla
 * çıkar (model yalnız boşta kalan terimi önerir); çapa örnek önce belgeden ve sayıları kaynakta geçmeli.
 */

export const PREP_SPINE_SHADOW_FLAG = "prep_spine_shadow";

export type LessonSpine = {
  version: 1;
  prepId: string;
  coreThesis: string;
  units: Array<{
    unitKey: string;
    goal: string;
    anchorExample?: { title: string; setup: string; source: "document" | "general" };
    bridgeIn?: string;
    bridgeOut?: string;
  }>;
  conceptOwnership: Array<{
    term: string;
    ownerUnitKey: string;
    pageRange?: [number, number];
    origin: "definition" | "model";
  }>;
  sourceRules: string[];
};

export type PrepTeachingMemory = {
  prepId: string;
  taughtConcepts: Array<{ term: string; unitKey: string; at: string }>;
  usedExamples: Array<{ title: string; unitKey: string }>;
  lastClosingLine?: { text: string; unitKey: string; at: string };
  boardAnchors: Array<{ unitKey: string; label: string }>;
};

/** Omurga girdisindeki ünite: mevcut ana ünite (yeni düğüm yok). Sayfa aralığı belgedeki ilk ve son sayfa. */
export type SpineUnitInput = {
  unitKey: string;
  title: string;
  subtopics: string[];
  pageRange: [number, number] | null;
  excerpts: string[];
};

export type SpineDefinition = { term: string; definition: string; pageNumbers: number[] };

export type SpineInput = {
  prepId: string;
  units: SpineUnitInput[];
  objectives: string[];
  keyDefinitions: SpineDefinition[];
  misconceptions: Array<{ mistake: string; correction: string }>;
  sourceRules: string[];
};

/** Her üniteden en çok 2 kısa alıntı (belgenin tamamı gönderilmez). */
export const SPINE_EXCERPTS_PER_UNIT = 2;
export const SPINE_EXCERPT_CHARS = 320;

export function shortExcerpt(text: string, max = SPINE_EXCERPT_CHARS): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max);
  const stop = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("; "));
  return (stop > max * 0.5 ? cut.slice(0, stop + 1) : cut).trim();
}

/**
 * Terim sahipliği (kod): her tanım, sayfa aralığı tanımın ilk sayfasını içeren İLK üniteye atanır (origin
 * "definition"). Sayfası hiçbir üniteye düşmeyen tanım boşta kalır (modelin önerisine açık).
 */
export function ownershipFromDefinitions(
  units: readonly SpineUnitInput[],
  definitions: readonly SpineDefinition[],
): { owned: LessonSpine["conceptOwnership"]; free: string[] } {
  const owned: LessonSpine["conceptOwnership"] = [];
  const free: string[] = [];
  const seen = new Set<string>();
  for (const definition of definitions) {
    const term = definition.term.trim();
    const key = term.toLocaleLowerCase("tr");
    if (!term || seen.has(key)) continue;
    seen.add(key);
    const page = definition.pageNumbers.length ? Math.min(...definition.pageNumbers) : null;
    const unit = page == null ? null : units.find((u) => u.pageRange && page >= u.pageRange[0] && page <= u.pageRange[1]);
    if (unit?.pageRange) owned.push({ term, ownerUnitKey: unit.unitKey, pageRange: unit.pageRange, origin: "definition" });
    else free.push(term);
  }
  return { owned, free };
}

export const SPINE_SYSTEM = [
  "Sen bir sınav hazırlığının ders omurgasını yazan öğretmensin. Ünite listesi SABİTTİR: yeni ünite ekleme, birleştirme,",
  "sıra değiştirme. Her ünite için girdideki unitKey'i AYNEN kullan.",
  "Yazacakların: (1) coreThesis: bütün hazırlığın tek cümlelik ana fikri; (2) her ünite için goal (öğrencinin bu ünitede",
  "kazanacağı tek cümle), bridgeIn (önceki üniteden gelen bağ, ilk ünitede yok), bridgeOut (sonraki üniteye açılan",
  "kapı, son ünitede yok), anchorExample (ünitenin çapa örneği: önce o ünitenin alıntılarındaki örneklerden seç ve",
  'source "document" yaz; alıntıda örnek yoksa genel bir örnek ve source "general"); (3) extraOwnership: yalnız',
  "BOŞTA KALAN terimler listesindeki terimleri bir üniteye bağla (başka terim yazma).",
  "Cümleler kısa, öğrenciye 'sen' diye; 'doküman', 'bölüm 1', 'model' gibi sözler kullanma.",
  SOURCE_NUMBER_PRIORITY,
  'Yalnız JSON döndür: {"coreThesis": string, "units": [{"unitKey": string, "goal": string, "bridgeIn"?: string,',
  '"bridgeOut"?: string, "anchorExample"?: {"title": string, "setup": string, "source": "document"|"general"}}],',
  '"extraOwnership"?: [{"term": string, "unitKey": string}]}',
].join("\n");

export function spineUserPrompt(input: SpineInput, freeTerms: readonly string[]): string {
  const units = input.units
    .map((unit, index) => {
      const pages = unit.pageRange ? ` (s. ${unit.pageRange[0]}–${unit.pageRange[1]})` : "";
      const subs = unit.subtopics.length ? `\n   Alt başlıklar: ${unit.subtopics.slice(0, 8).join("; ")}` : "";
      const quotes = unit.excerpts.map((excerpt) => `\n   Alıntı: «${excerpt}»`).join("");
      return `${index + 1}. unitKey=${unit.unitKey} · ${unit.title}${pages}${subs}${quotes}`;
    })
    .join("\n");
  const lines = [
    `ÜNİTELER (sırası sabit):\n${units}`,
    input.objectives.length ? `HEDEFLER:\n${input.objectives.slice(0, 10).map((o) => `- ${o}`).join("\n")}` : "",
    input.keyDefinitions.length
      ? `ANAHTAR TANIMLAR:\n${input.keyDefinitions.slice(0, 16).map((d) => `- ${d.term}: ${d.definition}`).join("\n")}`
      : "",
    input.misconceptions.length
      ? `YAYGIN YANILGILAR:\n${input.misconceptions.slice(0, 8).map((m) => `- ${m.mistake} → ${m.correction}`).join("\n")}`
      : "",
    freeTerms.length ? `BOŞTA KALAN TERİMLER: ${freeTerms.join("; ")}` : "BOŞTA KALAN TERİMLER: yok",
    sourceRulesBlock(input.sourceRules),
  ];
  return lines.filter(Boolean).join("\n\n");
}

const text = (max: number) => z.string().trim().min(2).max(max);

export const spineModelSchema = z.object({
  coreThesis: text(300),
  units: z
    .array(
      z.object({
        unitKey: z.string().min(1),
        goal: text(300),
        bridgeIn: text(300).optional(),
        bridgeOut: text(300).optional(),
        anchorExample: z
          .object({ title: text(120), setup: text(500), source: z.enum(["document", "general"]) })
          .optional(),
      }),
    )
    .min(1),
  extraOwnership: z.array(z.object({ term: text(80), unitKey: z.string().min(1) })).max(40).optional(),
});

export type SpineModelOutput = z.infer<typeof spineModelSchema>;

function numbersIn(value: string): string[] {
  return value.match(/\d+(?:[.,]\d+)?/g) ?? [];
}

/**
 * Model çıktısını doğrular ve omurgayı kurar. Ünite anahtarları girdiyle bire bir ve aynı sırada değilse null (yeniden
 * dene / başarısız). Belgeden diye işaretlenen çapa örneğin sayıları o ünitenin alıntılarında yoksa örnek "general"
 * sayılır; notun kuralındaki sayıyla çelişmesin diye kuralda geçen bir büyüklüğün farklı değeri yazılamaz denetimi
 * yazıda değil, istemde (`SOURCE_NUMBER_PRIORITY` + kurallar). Model yalnız boşta kalan terimi sahiplenebilir.
 */
export function buildSpine(input: SpineInput, raw: unknown): LessonSpine | null {
  const parsed = spineModelSchema.safeParse(raw);
  if (!parsed.success) return null;
  const output = parsed.data;
  const expected = input.units.map((unit) => unit.unitKey);
  const got = output.units.map((unit) => unit.unitKey);
  if (got.length !== expected.length || got.some((key, index) => key !== expected[index])) return null;
  const { owned, free } = ownershipFromDefinitions(input.units, input.keyDefinitions);
  const freeSet = new Set(free.map((term) => term.toLocaleLowerCase("tr")));
  const validKeys = new Set(expected);
  const taken = new Set(owned.map((item) => item.term.toLocaleLowerCase("tr")));
  const fromModel: LessonSpine["conceptOwnership"] = [];
  for (const item of output.extraOwnership ?? []) {
    const key = item.term.toLocaleLowerCase("tr");
    if (!freeSet.has(key) || taken.has(key) || !validKeys.has(item.unitKey)) continue;
    taken.add(key);
    const unit = input.units.find((u) => u.unitKey === item.unitKey);
    fromModel.push({ term: item.term, ownerUnitKey: item.unitKey, ...(unit?.pageRange ? { pageRange: unit.pageRange } : {}), origin: "model" });
  }
  const units = output.units.map((unit, index) => {
    const source = input.units[index];
    let anchor = unit.anchorExample;
    if (anchor?.source === "document") {
      const corpus = source.excerpts.join(" ");
      const grounded = numbersIn(`${anchor.title} ${anchor.setup}`).every((n) => corpus.includes(n));
      if (!grounded) anchor = { ...anchor, source: "general" };
    }
    return {
      unitKey: unit.unitKey,
      goal: unit.goal,
      ...(anchor ? { anchorExample: anchor } : {}),
      ...(index > 0 && unit.bridgeIn ? { bridgeIn: unit.bridgeIn } : {}),
      ...(index < output.units.length - 1 && unit.bridgeOut ? { bridgeOut: unit.bridgeOut } : {}),
    };
  });
  return {
    version: 1,
    prepId: input.prepId,
    coreThesis: output.coreThesis,
    units,
    conceptOwnership: [...owned, ...fromModel],
    sourceRules: [...input.sourceRules],
  };
}

/** Hafızada en çok tutulan kayıt sayıları (satır büyümesin). */
const MEMORY_MAX_CONCEPTS = 200;
const MEMORY_MAX_EXAMPLES = 60;

export function emptyTeachingMemory(prepId: string): PrepTeachingMemory {
  return { prepId, taughtConcepts: [], usedExamples: [], boardAnchors: [] };
}

/**
 * Bir istasyon bitince hafıza: o ünitenin SAHİP OLDUĞU terimlerden istasyonun metninde geçenler, kullanılan çapa örnek
 * ve dersin son cümlesi. Sahiplik listesinde olmayan terim yazılmaz; aynı terim ikinci kez eklenmez. Saf.
 */
export function applyStationToMemory(
  memory: PrepTeachingMemory,
  spine: LessonSpine,
  station: { unitKey: string; text: string; closingLine?: string | null; at: string },
): PrepTeachingMemory {
  const body = station.text.toLocaleLowerCase("tr");
  const known = new Set(memory.taughtConcepts.map((item) => item.term.toLocaleLowerCase("tr")));
  const added = spine.conceptOwnership
    .filter((item) => item.ownerUnitKey === station.unitKey)
    .filter((item) => {
      const key = item.term.toLocaleLowerCase("tr");
      return !known.has(key) && body.includes(key);
    })
    .map((item) => ({ term: item.term, unitKey: station.unitKey, at: station.at }));
  const unit = spine.units.find((u) => u.unitKey === station.unitKey);
  const example = unit?.anchorExample;
  const usedExamples =
    example && !memory.usedExamples.some((e) => e.unitKey === station.unitKey && e.title === example.title)
      ? [...memory.usedExamples, { title: example.title, unitKey: station.unitKey }]
      : memory.usedExamples;
  const closing = station.closingLine?.trim();
  return {
    ...memory,
    taughtConcepts: [...memory.taughtConcepts, ...added].slice(-MEMORY_MAX_CONCEPTS),
    usedExamples: usedExamples.slice(-MEMORY_MAX_EXAMPLES),
    ...(closing ? { lastClosingLine: { text: closing.slice(0, 300), unitKey: station.unitKey, at: station.at } } : {}),
  };
}

/** Metnin son cümlesi (dersin kapanış cümlesi); bulunamazsa null. */
export function lastSentence(value: string): string | null {
  const sentences = value
    .replace(/\s+/g, " ")
    .trim()
    .split(/(?<=[.!?])\s+/)
    .map((sentence) => sentence.trim())
    .filter((sentence) => sentence.length >= 8);
  return sentences.length ? sentences[sentences.length - 1] : null;
}
