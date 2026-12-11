import { z } from "zod";

/**
 * "Tahtada anlat" (11 Aralık 2026): öğretmenin canlı tahtada çizerek, sesli anlattığı ders.
 *
 * Model doğrudan SVG yazmaz; bu dosyadaki şemaya uyan bir ADIM LİSTESİ (tahta senaryosu) üretir. Koordinatlar normalize
 * tahtadadır (0–1000 × 0–1400, dikey); çizici telefona ölçekler. Senaryo sunucuda doğrulanır ve deterministik
 * yerleşimden (`layout.ts`) geçer: çakışan ya da ekran dışına taşan öğe düzeltilir, bozuk senaryo bir kez yeniden
 * üretilir, yine bozuksa Canlı Defter düz anlatımına düşülür (`generate.ts`).
 *
 * Saf dosya: tarayıcıda ve sunucuda çalışır.
 */

export const BOARD_W = 1000;
export const BOARD_H = 1400;
/** Tahtanın kenar payı (birim). */
export const BOARD_MARGIN = 40;
/** Soru ve başlığın ayrıldığı üst bant; modelin içeriği bunun altına yerleşir. */
export const BOARD_HEADER_H = 250;

/** Tahta mürekkepleri. Kehribar yok: üründe yalnız seri, Plus ve başarı rengidir (11 Aralık 2026). */
export const BOARD_COLORS = ["chalk", "muted", "indigo", "red", "green", "cyan"] as const;
export type BoardColor = (typeof BOARD_COLORS)[number];

export const BOARD_SIZES = ["s", "m", "l", "xl"] as const;
export type BoardSize = (typeof BOARD_SIZES)[number];

/** El yazısı boyutları (tahta birimi; telefonda ~0,39 ile çarpılır: s ≈ 17 px, m ≈ 21 px, xl ≈ 37 px). */
export const BOARD_FONT_SIZE: Record<BoardSize, number> = { s: 44, m: 54, l: 68, xl: 96 };

export const BOARD_SHAPES = ["circle", "ellipse", "rect", "line", "arrow", "curve", "polyline"] as const;
export type BoardShape = (typeof BOARD_SHAPES)[number];

/** Bir senaryoda en çok bu kadar adım (yükleme ve çizim süresi sınırı). */
export const BOARD_MAX_STEPS = 64;
/** Konuşma satırının üst sınırı (altyazı tek bakışta okunur). */
export const BOARD_SAY_MAX = 240;
/** Tahta yazısının üst sınırı (uzun cümle tahtaya değil sese). */
export const BOARD_WRITE_MAX = 90;

const num = z.coerce.number().finite();
/** Model eski "amber"ı (uyarı/ipucu) yazarsa indigo olur; tanınmayan renk tebeşir. */
const color = z.preprocess((value) => (value === "amber" ? "indigo" : value), z.enum(BOARD_COLORS)).catch("chalk");
const size = z.enum(BOARD_SIZES).catch("m");
const id = z.string().trim().min(1).max(40).optional();
const point = z.object({ x: num, y: num });

const writeStep = z.object({
  type: z.literal("write"),
  id,
  text: z.string().trim().min(1).max(400),
  x: num.optional(),
  y: num.optional(),
  size: size.optional(),
  color: color.optional(),
  align: z.enum(["left", "center"]).catch("left").optional(),
  /** Notta olmayan bilgi: tahtada küçük "Genel bilgi" etiketiyle ayrılır. */
  general: z.boolean().optional(),
});

const drawStep = z.object({
  type: z.literal("draw"),
  id,
  shape: z.enum(BOARD_SHAPES).optional(),
  /** Şema kitaplığından parça (`assets/index.ts`); verilirse `shape` yok sayılır. */
  asset: z.string().trim().max(40).optional(),
  params: z.record(z.string(), z.unknown()).optional(),
  points: z.array(point).max(40).optional(),
  x: num.optional(),
  y: num.optional(),
  w: num.optional(),
  h: num.optional(),
  r: num.optional(),
  color: color.optional(),
  general: z.boolean().optional(),
});

const labelStep = z.object({
  type: z.literal("label"),
  id,
  /** Hedef öğenin kimliği (çoğunlukla bir şema). */
  target: z.string().trim().min(1).max(40),
  /** Şemadaki adlandırılmış nokta ("nucleus", "golgi" …). */
  anchor: z.string().trim().max(40).optional(),
  text: z.string().trim().min(1).max(120),
  side: z.enum(["left", "right", "auto"]).catch("auto").optional(),
  color: color.optional(),
});

const highlightStep = z.object({
  type: z.literal("highlight"),
  id,
  target: z.string().trim().min(1).max(40),
  anchor: z.string().trim().max(40).optional(),
  style: z.enum(["box", "underline", "circle"]).catch("box").optional(),
  color: color.optional(),
});

const formulaStep = z.object({
  type: z.literal("formula"),
  id,
  tex: z.string().trim().min(1).max(200),
  x: num.optional(),
  y: num.optional(),
  size: size.optional(),
  general: z.boolean().optional(),
});

const sayStep = z.object({
  type: z.literal("say"),
  id,
  text: z.string().trim().min(1).max(600),
});

const askStep = z.object({
  type: z.literal("ask"),
  id,
  question: z.string().trim().min(1).max(220),
  options: z.array(z.string().trim().min(1).max(90)).length(3),
  correct: z.coerce.number().int().min(0).max(2),
  /** İlk yanlışta tahtaya yazılan ipucu: en güçlü iki şıkkın farkı, doğruyu söylemeden. */
  hint: z.string().trim().min(1).max(200),
  /** Doğru cevaptan sonra (ve ikinci yanlışta) söylenen açıklama. */
  explanation: z.string().trim().min(1).max(320),
});

const strikeStep = z.object({ type: z.literal("strike"), id, target: z.string().trim().min(1).max(40) });

const checkStep = z.object({
  type: z.literal("check"),
  id,
  target: z.string().trim().max(40).optional(),
  text: z.string().trim().max(120).optional(),
  x: num.optional(),
  y: num.optional(),
});

const clearStep = z.object({
  type: z.literal("clear_region"),
  id,
  x: num.optional(),
  y: num.optional(),
  w: num.optional(),
  h: num.optional(),
  /** Bölge yerine silinecek öğeler. */
  targets: z.array(z.string().trim().min(1).max(40)).max(40).optional(),
});

const figureStep = z.object({
  type: z.literal("figure"),
  id,
  documentId: z.string().uuid().optional(),
  page: z.coerce.number().int().min(1).max(2000),
  x: num.optional(),
  y: num.optional(),
  w: num.optional(),
  h: num.optional(),
});

export const boardStepSchema = z.discriminatedUnion("type", [
  writeStep,
  drawStep,
  labelStep,
  highlightStep,
  formulaStep,
  sayStep,
  askStep,
  strikeStep,
  checkStep,
  clearStep,
  figureStep,
]);

export type BoardStep = z.infer<typeof boardStepSchema>;
export type BoardStepType = BoardStep["type"];
export type BoardAskStep = z.infer<typeof askStep>;

export const boardScriptSchema = z.object({
  title: z.string().trim().min(1).max(80),
  /** Tahtanın sonunda "Tahta notu" olarak kaydedilen 2–4 kısa madde. */
  summary: z.array(z.string().trim().min(1).max(160)).max(4).optional(),
  steps: z.array(z.unknown()).min(1).max(120),
});

export type BoardScript = {
  title: string;
  /** Öğrencinin sorusu (sol üstte küçük el yazısı). */
  question: string;
  summary: string[];
  steps: BoardStep[];
};

export type BoardParse = { script: BoardScript | null; dropped: number; problems: string[] };

/**
 * Modelin JSON'unu senaryoya çevirir. Tanınmayan adım tek tek düşer (sayılır); başlık ya da adım yoksa senaryo yok.
 * Düşen adım bir "sorun"dur: yerleşim sonrası sorunlar yeniden üretim kararına girer.
 */
export function parseBoardScript(raw: unknown, question: string): BoardParse {
  const top = boardScriptSchema.safeParse(raw);
  if (!top.success) return { script: null, dropped: 0, problems: ["Senaryo biçimi okunamadı (title ve steps gerekli)."] };
  const steps: BoardStep[] = [];
  let dropped = 0;
  const problems: string[] = [];
  for (const [index, entry] of top.data.steps.entries()) {
    const parsed = boardStepSchema.safeParse(entry);
    if (parsed.success) steps.push(parsed.data);
    else {
      dropped += 1;
      if (problems.length < 6) problems.push(`${index + 1}. adım şemaya uymuyor.`);
    }
  }
  if (!steps.length) return { script: null, dropped, problems: [...problems, "Geçerli adım yok."] };
  return {
    script: {
      title: top.data.title,
      question: question.trim().slice(0, 200),
      summary: (top.data.summary ?? []).slice(0, 4),
      steps: steps.slice(0, BOARD_MAX_STEPS),
    },
    dropped,
    problems,
  };
}
