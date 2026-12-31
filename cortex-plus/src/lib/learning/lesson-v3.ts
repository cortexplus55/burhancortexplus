import { z } from "zod";
import { lessonDiagramSchema } from "@/lib/learning/lesson-diagram";
import {
  lessonCardsSchema,
  lessonExampleSchema,
  lessonFormulaSchema,
  lessonProcedureSchema,
  lessonSourceSchema,
  lessonTableSchema,
  lessonV2Schema,
  looseText,
  sectionCheckSchema,
  sectionNoteSchema,
  type LessonV2,
  type SectionCheck,
} from "@/lib/learning/teaching-standards";
import { rejoinIntervalCells } from "@/lib/learning/interval-text";
import { academicDomainSchema, parseVisualScene, visualArchetypeSchema, visualSceneSchema } from "@/lib/learning/visual-scenes/schema";
import { visualSceneText } from "@/lib/learning/visual-scenes/prompt";
import { checkSceneRelations } from "@/lib/learning/visual-scenes/relation-check";
import { explanationAnswerMismatch, mcqAnswerMismatch } from "@/lib/learning/answer-consistency";
import { unsafeStoredCheck } from "@/lib/learning/answer-key-consistency";
import { guardLessonForCorrection } from "@/lib/learning/lesson-correction-guard";

/**
 * LessonV3 — Ders → Ekran → Blok dizisi (16 Ekim 2026, ürün sahibinin kararı).
 *
 * V2'de bölümün sabit alanları vardı (gövde, kart, formül, adım, tablo, not,
 * soru): her türden en fazla bir tane, hep aynı sırada. V3'te bir ekran sıralı
 * bloklardan oluşur; formül metnin ortasında durabilir, bir kavram 2-3 ekrana
 * yayılabilir (`concept` aynı kalır).
 *
 * Kayıtlı V2 dersler veritabanında olduğu gibi kalır ve okunurken çevrilir
 * (`readLessonV3`). Ders metnini okuyan yan kullanıcılar (sohbet bağlamı,
 * podcast, puanlama) V2 görünümünü okur (`readLessonV2`).
 *
 * İki değişmez:
 * - Ekran i = bölüm i. Cevaplar (`lessonAnswers[i]`), `grade-check`'in
 *   `sectionIndex`'i ve puanlama bu yüzden değişmedi.
 * - Ekran başına bir soru: ilk `check` bloğu ekranın sorusudur.
 */

export const LESSON_V3_FORMAT = 3 as const;

const textBlockSchema = z.object({ type: z.literal("text"), text: z.string().min(2).max(2500) });
const formulaBlockSchema = z.object({ type: z.literal("formula"), formula: lessonFormulaSchema });
const procedureBlockSchema = z.object({ type: z.literal("procedure"), procedure: lessonProcedureSchema });
const tableBlockSchema = z.object({ type: z.literal("table"), table: lessonTableSchema });
const cardsBlockSchema = z.object({ type: z.literal("cards"), cards: lessonCardsSchema });
const noteBlockSchema = z.object({ type: z.literal("note"), note: sectionNoteSchema });
const diagramBlockSchema = z.object({ type: z.literal("diagram"), diagram: lessonDiagramSchema });
const exampleBlockSchema = z.object({ type: z.literal("example"), example: lessonExampleSchema });
const checkBlockSchema = z.object({ type: z.literal("check"), check: sectionCheckSchema });

/*
  Görsel kartlar (25 Ekim 2026, ürün sahibinin kararı). Üçü yeni bilgi taşımaz; kavramın zaten anlatılan bilgisini
  sınavın vurduğu yerden gösterir. Formül kartı ve genel bilgi kutusu yeni tür değil: `formula` (simgeleriyle) ve
  `note` (tone 'general') öyle çizilir; modelin yazabileceği `formula_card` / `general_knowledge_box` adları
  okunurken onlara çevrilir (`blockAlias`) — denetim ve sayım kuralları tek yerde kalsın.
*/

/** Sınav tuzağı: öğrencinin sık düştüğü karışıklık (bilerek yanlış), doğrusu ve ayırt ettiren ipucu. */
export const lessonTrapSchema = z.object({
  title: z.string().min(3).max(90),
  wrong: z.string().min(6).max(260),
  right: z.string().min(6).max(320),
  tell: z.string().min(4).max(220).optional().catch(undefined),
});

/** Hafıza çivisi: benzetme, zihinde canlandırma ya da beş saniyelik kısa yol (ezber kodu `note` tone 'mnemonic'). */
export const lessonHookSchema = z.object({
  kind: z.enum(["analogy", "image", "shortcut"]).catch("analogy"),
  title: z.string().min(3).max(90),
  body: z.string().min(8).max(360),
});

/** Kaydırılan karşılaştırma: iki-üç kavram yan yana ya da bir çözümün adımları; kaynağın tablosu `table` kalır. */
export const lessonCarouselSchema = z.object({
  title: z.string().min(2).max(100).optional().catch(undefined),
  mode: z.enum(["compare", "steps"]).catch("compare"),
  slides: z
    .array(
      z.object({
        title: z.string().min(2).max(80),
        body: z.string().min(4).max(420),
        points: z.array(z.string().min(2).max(160)).min(1).max(5).optional().catch(undefined),
      }),
    )
    .min(2)
    .max(5),
});

const examTrapBlockSchema = z.object({ type: z.literal("exam_trap_card"), trap: lessonTrapSchema });
const memoryHookBlockSchema = z.object({ type: z.literal("memory_hook_card"), hook: lessonHookSchema });
const comparisonCarouselBlockSchema = z.object({ type: z.literal("comparison_carousel"), carousel: lessonCarouselSchema });

/** Parametrik şema (27 Ekim 2026). Model koordinat yazmaz; SVG'yi ekran kurar. */
export const DIAGRAM_KINDS = ["number_line", "balance_scale", "function_curve", "timeline", "process_network"] as const;
export type DiagramKind = (typeof DIAGRAM_KINDS)[number];

export const diagramCardItemSchema = z.object({
  label: z.string().min(1).max(80),
  value: z.union([z.number().finite(), z.string().min(1).max(40)]).optional(),
  detail: z.string().min(1).max(120).optional(),
  highlight: z.boolean().optional(),
});

export const diagramCardBlockSchema = z.object({
  type: z.literal("diagram_card"),
  diagramKind: z.enum(DIAGRAM_KINDS),
  title: z.string().min(2).max(120),
  caption: z.string().min(1).max(200).optional(),
  items: z.array(diagramCardItemSchema).min(2).max(8),
});

/**
 * Branşa özel görsel sahne (19 Kasım 2026, Faz 1-B): disiplinin arketipine göre çizilen SVG sahnesi
 * (`components/learning/visual-scenes`). Model yalnız yapı verisini yazar; yerleşim koddadır.
 */
export const visualSceneBlockSchema = z.object({
  type: z.literal("visual_scene"),
  academicDomain: academicDomainSchema.optional().catch(undefined),
  visualArchetype: visualArchetypeSchema,
  scene: visualSceneSchema,
});

export const lessonBlockSchema = z.discriminatedUnion("type", [
  textBlockSchema,
  formulaBlockSchema,
  procedureBlockSchema,
  tableBlockSchema,
  cardsBlockSchema,
  noteBlockSchema,
  diagramBlockSchema,
  exampleBlockSchema,
  checkBlockSchema,
  examTrapBlockSchema,
  memoryHookBlockSchema,
  comparisonCarouselBlockSchema,
  diagramCardBlockSchema,
  visualSceneBlockSchema,
]);

export type LessonBlock = z.infer<typeof lessonBlockSchema>;
export type LessonBlockType = LessonBlock["type"];
export type LessonTrap = z.infer<typeof lessonTrapSchema>;
export type LessonHook = z.infer<typeof lessonHookSchema>;
export type LessonCarousel = z.infer<typeof lessonCarouselSchema>;

/** Görsel kartların türleri: oynatma paketi ve ekran bunları tanır. */
export const VISUAL_BLOCK_TYPES = ["exam_trap_card", "memory_hook_card", "comparison_carousel", "visual_scene"] as const;

const STRUCTURED_LAYOUTS = new Set(["flow", "cycle", "matrix", "tree", "free"]);

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

function diagramItem(value: unknown): Record<string, unknown> | null {
  if (typeof value === "number" && Number.isFinite(value)) return { label: String(value), value };
  if (typeof value === "string" && value.trim()) return { label: value.trim().slice(0, 80) };
  const row = asRecord(value);
  if (!row) return null;
  const labelRaw =
    typeof row.label === "string" ? row.label : typeof row.name === "string" ? row.name : typeof row.text === "string" ? row.text : "";
  const label = labelRaw.trim().slice(0, 80);
  if (!label) return null;
  const rawValue = row.value ?? row.amount ?? row.date;
  let parsed: string | number | undefined;
  if (typeof rawValue === "number" && Number.isFinite(rawValue)) parsed = rawValue;
  else if (typeof rawValue === "string" && rawValue.trim()) parsed = rawValue.trim().slice(0, 40);
  const detailRaw = typeof row.detail === "string" ? row.detail : typeof row.note === "string" ? row.note : "";
  const detail = detailRaw.trim().slice(0, 120);
  return {
    label,
    ...(parsed !== undefined ? { value: parsed } : {}),
    ...(detail ? { detail } : {}),
    ...(row.highlight === true ? { highlight: true } : {}),
  };
}

function diagramItems(bag: Record<string, unknown>): Record<string, unknown>[] {
  const direct = Array.isArray(bag.items) ? bag.items.flatMap((item) => { const next = diagramItem(item); return next ? [next] : []; }) : [];
  if (direct.length >= 2) return direct.slice(0, 8);
  const left = bag.leftSide ?? bag.left;
  const right = bag.rightSide ?? bag.right;
  if (left !== undefined || right !== undefined) {
    const pair = [left, right].flatMap((item) => { const next = diagramItem(item); return next ? [next] : []; });
    if (pair.length >= 2) return pair.slice(0, 8);
  }
  if (Array.isArray(bag.nodes)) {
    const nodes = bag.nodes.flatMap((item) => { const next = diagramItem(item); return next ? [next] : []; });
    if (nodes.length >= 2) return nodes.slice(0, 8);
  }
  return direct.slice(0, 8);
}

/** `diagram_card` + `diagramKind` parametrik kart kalır. Eski `layout: flow|…` hâlâ `diagram` olur. */
function parametricFromDiagramCard(row: Record<string, unknown>): Record<string, unknown> | null {
  const card = asRecord(row.card) ?? asRecord(row.diagram);
  const bag = { ...(card ?? {}), ...row };
  const layout = typeof bag.layout === "string" ? bag.layout : "";
  const kindRaw = typeof bag.diagramKind === "string" ? bag.diagramKind : typeof bag.kind === "string" ? bag.kind : "";
  const known = (DIAGRAM_KINDS as readonly string[]).includes(kindRaw);
  const structured = STRUCTURED_LAYOUTS.has(layout);
  const kind = known
    ? kindRaw
    : !structured && (bag.leftSide !== undefined || bag.rightSide !== undefined || bag.left !== undefined || bag.right !== undefined)
      ? "balance_scale"
      : !structured && Array.isArray(bag.nodes)
        ? "process_network"
        : "";
  if (!kind) return null;
  const items = diagramItems(bag);
  if (items.length < 2) return null;
  const caption = typeof bag.caption === "string" ? bag.caption.trim().slice(0, 200) : "";
  const title =
    typeof bag.title === "string" && bag.title.trim().length >= 2
      ? bag.title.trim().slice(0, 120)
      : caption.length >= 2
        ? caption.slice(0, 120)
        : "Şema";
  return {
    type: "diagram_card",
    diagramKind: kind,
    title,
    ...(caption && caption !== title ? { caption } : {}),
    items,
  };
}

/** `formula_card` → `formula`, `general_knowledge_box` → `note` (tone 'general'). Öbür bloklar aynen. */
export function blockAlias(item: unknown): unknown {
  if (!item || typeof item !== "object") return item;
  const row = item as Record<string, unknown>;
  if (row.type === "formula_card") return { type: "formula", formula: row.formula ?? row.card };
  if (row.type === "diagram_card") {
    return parametricFromDiagramCard(row) ?? { type: "diagram", diagram: row.diagram ?? row.card };
  }
  if (row.type === "visual_scene") {
    const scene = parseVisualScene(row.scene ?? row.visual, typeof row.visualArchetype === "string" ? (row.visualArchetype as never) : undefined);
    return scene ? { ...row, visualArchetype: scene.archetype, scene } : row;
  }
  if (row.type === "general_knowledge_box") {
    const note = row.note ?? row.box;
    return { type: "note", note: note && typeof note === "object" ? { ...(note as object), tone: "general" } : note };
  }
  return item;
}

/**
 * Görsel kartın düz metni (V2 görünümü, tekrar kaynağı, kalite yargıcı): metni okuyan hiçbir şey kartı kaybetmesin.
 * Tuzaktaki yanlış inanç etiketli kalır ki düz metni okuyan onu bilgi sanmasın.
 */
export function visualBlockText(block: LessonBlock): string {
  if (block.type === "exam_trap_card") {
    const { title, wrong, right, tell } = block.trap;
    return `Sınav tuzağı — ${title}: Sık yapılan yanlış: ${wrong} Doğrusu: ${right}${tell ? ` Ayırt ettiren ipucu: ${tell}` : ""}`;
  }
  if (block.type === "memory_hook_card") return `Hafıza çivisi — ${block.hook.title}: ${block.hook.body}`;
  if (block.type === "comparison_carousel") {
    const slides = block.carousel.slides.map(
      (slide) => `${slide.title}: ${slide.body}${slide.points?.length ? ` (${slide.points.join("; ")})` : ""}`,
    );
    return [block.carousel.title, ...slides].filter(Boolean).join("\n");
  }
  if (block.type === "diagram") {
    const diagram = block.diagram;
    if (diagram.layout === "flow" || diagram.layout === "cycle") {
      return `${diagram.caption}: ${diagram.nodes.map((node) => node.label).join(" → ")}`;
    }
    if (diagram.layout === "matrix") {
      return `${diagram.caption}: ${diagram.cells.map((cell) => cell.label).join(", ")}`;
    }
    if (diagram.layout === "tree") return `${diagram.caption}: ${diagram.root.label}`;
  }
  if (block.type === "visual_scene") return visualSceneText(block.scene);
  if (block.type === "diagram_card") {
    const bits = block.items.map((item) => [item.label, item.value, item.detail].filter((part) => part != null && part !== "").join(" "));
    return [block.title, block.caption, bits.join(" → ")].filter(Boolean).join(": ");
  }
  return "";
}

/** Bozuk tek blok dersi düşürmez: yalnız o blok atılır (V2'deki `.catch` ile aynı ilke). */
const blocksSchema = z.array(z.unknown()).transform((items, ctx): LessonBlock[] => {
  const blocks = items.flatMap((item): LessonBlock[] => {
    const parsed = lessonBlockSchema.safeParse(blockAlias(item));
    return parsed.success ? [parsed.data] : [];
  });
  if (!blocks.length) {
    ctx.addIssue({ code: "custom", message: "Ekranda geçerli blok yok." });
    return z.NEVER;
  }
  return blocks.slice(0, 12);
});

export const lessonScreenSchema = z.object({
  heading: z.string().min(2).max(160),
  /** Giriş kartındaki "Bu derste neler var" listesinde kavramın altında durur. */
  lead: z.string().max(200).optional().catch(undefined),
  /** Aynı kavramın ardışık ekranları aynı adı taşır; yoksa başlık kavramdır. */
  concept: looseText(120),
  source: lessonSourceSchema.optional().catch(undefined),
  blocks: blocksSchema,
});

export type LessonScreen = z.infer<typeof lessonScreenSchema>;

const v2 = lessonV2Schema.shape;

/** Kapsam turunun ek ekranları sığsın. İstem hâlâ 12 ekran ister; bu tavan kayıt içindir. */
export const LESSON_SCREEN_HARD_CAP = 16;

const lessonV3ObjectSchema = z.object({
  format: z.literal(LESSON_V3_FORMAT),
  title: v2.title,
  objective: v2.objective,
  overview: v2.overview,
  screens: z.array(lessonScreenSchema).min(1).max(LESSON_SCREEN_HARD_CAP),
  /** Yalnız eski derslerden gelir; V3 yazarı çözümlü örneği ekranın `example` bloğuna koyar. */
  example: v2.example,
  commonMistake: v2.commonMistake,
  infoCheck: v2.infoCheck,
  findError: v2.findError,
  numericalCheck: v2.numericalCheck,
  summary: v2.summary,
  nextFocus: v2.nextFocus,
  sourceCorrectionWarning: v2.sourceCorrectionWarning,
  /** Faz 1-B: dersin disiplini ve görsel arketipi (üretimde otomatik sınıflandırılır; eski derslerde yok). */
  academicDomain: academicDomainSchema.optional().catch(undefined),
  visualArchetype: visualArchetypeSchema.optional().catch(undefined),
});

/**
 * Dersin doğrulanmış bilgi metni (Faz 1-B ilişki denetimi): metin, formül, adım, tablo, kart, not ve örnek blokları.
 * Soru önermeleri (bilerek yanlış olabilir), tuzak kartları (yanlış inanç) ve görsel sahneler girmez.
 */
export function lessonFactText(lesson: Pick<LessonV3Object, "screens" | "summary">): string {
  const parts: string[] = [];
  for (const screen of lesson.screens) {
    for (const block of screen.blocks) {
      if (block.type === "text") parts.push(block.text);
      else if (block.type === "formula") parts.push(`${block.formula.title}: ${block.formula.expression}`);
      else if (block.type === "procedure") parts.push(block.procedure.steps.map((step) => `${step.label}: ${step.detail}`).join("; "));
      else if (block.type === "table") parts.push([block.table.columns.join(" | "), ...block.table.rows.map((row) => row.join(" | "))].join("\n"));
      else if (block.type === "cards") parts.push(block.cards.map((card) => `${card.title}: ${card.body}`).join("; "));
      else if (block.type === "note") parts.push(`${block.note.title}: ${block.note.body}`);
      else if (block.type === "example") parts.push(`Örnek: ${block.example.prompt} ${block.example.result ?? ""}`);
    }
  }
  parts.push(...(lesson.summary ?? []));
  return parts.join("\n").replace(/==|\*\*/g, "");
}

/**
 * Kayıttaki görsel sahne de okunurken denetlenir: dersin doğrulanmış içeriği ya da kaynak düzeltmesiyle çelişen
 * sahne düşer (ders sahnesiz açılır). Yeni üretimde aynı denetim yayımdan önce çalışır.
 */
export function dropContradictingScenes<T extends Pick<LessonV3Object, "screens" | "summary" | "sourceCorrectionWarning" | "academicDomain"> & { title?: string }>(lesson: T): T {
  if (!lesson.screens.some((screen) => screen.blocks.some((block) => block.type === "visual_scene"))) return lesson;
  const context = { lessonText: lessonFactText(lesson), sourceCorrection: lesson.sourceCorrectionWarning ?? null };
  let changed = false;
  const screens = lesson.screens.map((screen) => {
    const blocks = screen.blocks.filter((block) => block.type !== "visual_scene" || checkSceneRelations(block.scene, {
      ...context, domain: lesson.academicDomain ?? block.academicDomain, subject: [lesson.title, screen.concept, screen.heading].join(" "),
    }).ok);
    if (blocks.length === screen.blocks.length) return screen;
    changed = true;
    return { ...screen, blocks };
  });
  return changed ? { ...lesson, screens } : lesson;
}

type CheckBlockV3 = Extract<LessonV3Object["screens"][number]["blocks"][number], { type: "check" }>;

/** Kontrolün anahtarı açıklama/hesap/gerekçeyle hizalanmış hâli; ikinci soru (tam öğe) de kendi açıklamasıyla. */
function settledCheck(check: CheckBlockV3["check"]): CheckBlockV3["check"] {
  let next = check;
  if (next.type === "mcq") {
    const mismatch = mcqAnswerMismatch(next);
    if (mismatch) next = { ...next, answerIndex: mismatch.expectedIndex };
    const review = next.review;
    if (review?.options && typeof review.answerIndex === "number") {
      const reviewMismatch = explanationAnswerMismatch({ prompt: review.prompt, options: review.options, keyed: [review.answerIndex], explanation: review.explanation });
      if (reviewMismatch) next = { ...next, review: { ...review, answerIndex: reviewMismatch.expectedIndex } };
    }
  }
  return next;
}

/**
 * Kayıtlı ders okunurken cevap anahtarı kapısı (19 Kasım 2026, Faz 1-A §3): yeni üretimdeki aynı kurallar eski
 * kayda da uygulanır. Anahtar açıklamanın hesabıyla ya da şık gerekçeleriyle çelişiyorsa desteklenen şıkka alınır
 * (öğrenci doğru şıkla yanlış sayılmaz); açıklamasındaki işlem yanlış ya da D/Y anahtarı önermedeki işlemle
 * çelişen soru güvenle puanlanamaz: ekrandan düşer (ekranda başka blok kalıyorsa), gösterilmez ve puanlanmaz.
 */
export function settleStoredChecks<T extends Pick<LessonV3Object, "screens">>(lesson: T): T {
  let changed = false;
  const screens = lesson.screens.map((screen) => {
    let screenChanged = false;
    type Block = (typeof screen.blocks)[number];
    const blocks = screen.blocks.flatMap((block): Block[] => {
      if (block.type !== "check") return [block];
      if (unsafeStoredCheck(block.check) && screen.blocks.length > 1) {
        screenChanged = true;
        return [];
      }
      const check = settledCheck(block.check);
      if (check === block.check) return [block];
      screenChanged = true;
      return [{ ...block, check } as Block];
    });
    if (!screenChanged) return screen;
    changed = true;
    return { ...screen, blocks };
  });
  return changed ? { ...lesson, screens } : lesson;
}

type LessonV3Object = z.infer<typeof lessonV3ObjectSchema>;

/**
 * Kayıtlı ders okunurken de kaynak düzeltme bekçisi (20 Kasım 2026): dersin kendi uyarısı varsa yanlışı öğreten cümle,
 * kutu ve soru gösterilmez. Ekran sayısı değişmez (cevaplar ekran sırasına bağlı).
 */
function guardStoredCorrection<T extends LessonV3Object>(lesson: T): T {
  if (!lesson.sourceCorrectionWarning) return lesson;
  return guardLessonForCorrection(lesson, lesson.sourceCorrectionWarning, { keepScreens: true }).lesson;
}

export const lessonV3Schema = lessonV3ObjectSchema.transform((lesson) =>
  settleStoredChecks(guardStoredCorrection(dropContradictingScenes(lesson))),
);

export type LessonV3 = z.infer<typeof lessonV3Schema>;

/** Ekranın sorusu: ilk `check` bloğu. */
export function screenCheck(screen: Pick<LessonScreen, "blocks">): SectionCheck | undefined {
  const block = screen.blocks.find((item) => item.type === "check");
  return block?.type === "check" ? block.check : undefined;
}

/** Soru ilk bloksa "önce dene": sonraki bloklar cevaptan sonra açılır. */
export function screenChecksFirst(screen: Pick<LessonScreen, "blocks">): boolean {
  return screen.blocks[0]?.type === "check";
}

/** Ekranın kavramı (`concept` yoksa başlık). */
export function screenConcept(screen: Pick<LessonScreen, "concept" | "heading">): string {
  return (screen.concept ?? "").trim() || screen.heading.trim();
}

/** Ardışık aynı kavramlı ekranlar tek grup: giriş planı ve "1/2" etiketi bunu okur. */
export function conceptGroups(screens: Pick<LessonScreen, "concept" | "heading">[]): { concept: string; screens: number[] }[] {
  const groups: { concept: string; key: string; screens: number[] }[] = [];
  screens.forEach((screen, index) => {
    const concept = screenConcept(screen);
    const key = concept.toLocaleLowerCase("tr");
    const last = groups[groups.length - 1];
    if (last && last.key === key) last.screens.push(index);
    else groups.push({ concept, key, screens: [index] });
  });
  return groups.map(({ concept, screens: members }) => ({ concept, screens: members }));
}

/** Metin bloklarının birleşimi (kaynak denetimi, okuma süresi, sohbet bağlamı). */
export function screenText(screen: { blocks: readonly { type: string }[] }): string {
  return screen.blocks
    .flatMap((block) => (block.type === "text" ? [String((block as { text?: unknown }).text ?? "").trim()] : []))
    .filter(Boolean)
    .join("\n\n");
}

/**
 * Ekranın düz metni: metin blokları + ikinci ve sonraki formül/adım/tablo/örnek + görsel kartlar.
 * V2 görünümünde bölümün tek formülü/adım listesi/tablosu kendi alanında durur;
 * fazlası gövdeye metin olarak eklenir ki metni okuyan hiçbir şey kaybolmasın.
 */
function screenBodyForV2(screen: LessonScreen): string {
  const seen = new Set<LessonBlockType>();
  const parts: string[] = [];
  for (const block of screen.blocks) {
    const first = !seen.has(block.type);
    seen.add(block.type);
    if (block.type === "text") parts.push(block.text.trim());
    else if (block.type === "example") parts.push(exampleLine(block.example));
    else if (visualBlockText(block)) parts.push(visualBlockText(block));
    else if (!first && block.type === "formula") parts.push(`${block.formula.title}: ${block.formula.expression}`);
    else if (!first && block.type === "procedure") {
      parts.push(block.procedure.steps.map((step, index) => `${index + 1}. ${step.label}: ${step.detail}`).join("\n"));
    } else if (!first && block.type === "table") {
      const columns = rejoinIntervalCells(block.table.columns);
      const rows = block.table.rows.map((row) => rejoinIntervalCells(row));
      parts.push([columns.join(" | "), ...rows.map((row) => row.join(" | "))].join("\n"));
    }
  }
  return parts.filter(Boolean).join("\n\n");
}

function exampleLine(example: z.infer<typeof lessonExampleSchema>): string {
  const steps = example.steps?.length ? ` ${example.steps.join(" ")}` : "";
  const result = example.result ? ` Sonuç: ${example.result}` : "";
  return `Örnek: ${example.prompt}${steps || ` ${example.solution}`}${result}`.trim();
}

function firstBlock<T extends LessonBlockType>(screen: LessonScreen, type: T) {
  return screen.blocks.find((block) => block.type === type) as Extract<LessonBlock, { type: T }> | undefined;
}

/** V3 → V2 görünümü. Ekran i → bölüm i; ekranın sorusu bölümün sorusu. */
export function v3ToV2(lesson: LessonV3): LessonV2 {
  return {
    title: lesson.title,
    objective: lesson.objective,
    overview: lesson.overview,
    sections: lesson.screens.map((screen) => {
      const check = screenCheck(screen);
      return {
        heading: screen.heading,
        ...(screen.lead ? { lead: screen.lead } : {}),
        body: screenBodyForV2(screen),
        ...(screen.source ? { source: screen.source } : {}),
        ...(check ? { check, checkFirst: screenChecksFirst(screen) } : {}),
        note: firstBlock(screen, "note")?.note,
        cards: firstBlock(screen, "cards")?.cards,
        diagram: firstBlock(screen, "diagram")?.diagram,
        formula: firstBlock(screen, "formula")?.formula,
        procedure: firstBlock(screen, "procedure")?.procedure,
        table: firstBlock(screen, "table")?.table,
      };
    }),
    example: lesson.example,
    commonMistake: lesson.commonMistake,
    infoCheck: lesson.infoCheck,
    findError: lesson.findError,
    numericalCheck: lesson.numericalCheck,
    summary: lesson.summary,
    nextFocus: lesson.nextFocus,
    ...(lesson.sourceCorrectionWarning ? { sourceCorrectionWarning: lesson.sourceCorrectionWarning } : {}),
  };
}

/**
 * V2 → V3. Bloklar V2 ekranının çizim sırasıyla dizilir (gövde, kartlar,
 * formül, adımlar, tablo, çizim, not); `checkFirst` ise soru başa, değilse sona.
 */
export function v2ToV3(lesson: LessonV2): LessonV3 {
  return {
    format: LESSON_V3_FORMAT,
    title: lesson.title,
    objective: lesson.objective,
    overview: lesson.overview,
    screens: lesson.sections.map((section) => {
      const content: LessonBlock[] = [];
      if (section.body.trim()) content.push({ type: "text", text: section.body });
      if (section.cards) content.push({ type: "cards", cards: section.cards });
      if (section.formula) content.push({ type: "formula", formula: section.formula });
      if (section.procedure) content.push({ type: "procedure", procedure: section.procedure });
      if (section.table) content.push({ type: "table", table: section.table });
      if (section.diagram) content.push({ type: "diagram", diagram: section.diagram });
      if (section.note) content.push({ type: "note", note: section.note });
      const question: LessonBlock[] = section.check ? [{ type: "check", check: section.check }] : [];
      return {
        heading: section.heading,
        ...(section.lead ? { lead: section.lead } : {}),
        ...(section.source ? { source: section.source } : {}),
        blocks: section.checkFirst ? [...question, ...content] : [...content, ...question],
      };
    }),
    example: lesson.example,
    commonMistake: lesson.commonMistake,
    infoCheck: lesson.infoCheck,
    findError: lesson.findError,
    numericalCheck: lesson.numericalCheck,
    summary: lesson.summary,
    nextFocus: lesson.nextFocus,
    ...(lesson.sourceCorrectionWarning ? { sourceCorrectionWarning: lesson.sourceCorrectionWarning } : {}),
  };
}

export function isLessonV3(value: unknown): boolean {
  return Boolean(value && typeof value === "object" && (value as { format?: unknown }).format === LESSON_V3_FORMAT);
}

/** Kayıtlı ders hangi biçimde olursa olsun V3. Bozuksa null. */
export function readLessonV3(value: unknown): LessonV3 | null {
  if (isLessonV3(value)) return lessonV3Schema.safeParse(value).data ?? null;
  const legacy = lessonV2Schema.safeParse(value);
  return legacy.success ? v2ToV3(legacy.data) : null;
}

/** Kayıtlı ders hangi biçimde olursa olsun V2 görünümü. Bozuksa null. */
export function readLessonV2(value: unknown): LessonV2 | null {
  if (isLessonV3(value)) {
    const parsed = lessonV3Schema.safeParse(value);
    return parsed.success ? v3ToV2(parsed.data) : null;
  }
  return lessonV2Schema.safeParse(value).data ?? null;
}
