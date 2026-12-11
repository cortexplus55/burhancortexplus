import type { Box } from "@/lib/board/geometry";
import type { BoardColor } from "@/lib/board/script";

/**
 * Yerleşimden geçmiş tahta (11 Aralık 2026): çizicinin ve zaman çizelgesinin okuduğu biçim. Model senaryosu
 * (`BoardScript`) buna `layoutBoard` ile çevrilir; koordinatlar mutlak tahta birimidir (0–1000 × 0–1400).
 *
 * Bir "vuruş" (beat) bir konuşma satırıdır: o satırın sesi çalarken vuruşun öğeleri sırayla çizilir. Soru vuruşu
 * (`kind: "ask"`) oynatmayı durdurur; öğrencinin cevabına göre tepki vuruşu eklenir (`ask.ts`).
 */

export type BoardTextAnchor = "start" | "middle" | "end";

type ElementBase = {
  id: string;
  /** Vuruş sırası. */
  beat: number;
  /** Vuruş içindeki sıra (çizim sırası). */
  order: number;
  /** Çizim süresinin payı (göreli). */
  cost: number;
  box: Box;
  role?: "question" | "title" | "label" | "hint" | "answer" | "summary";
};

export type BoardTextElement = ElementBase & {
  kind: "text";
  lines: string[];
  /** İlk satırın taban çizgisi değil üst kenarı; çizici taban çizgisini `size` ile hesaplar. */
  x: number;
  y: number;
  size: number;
  lineHeight: number;
  color: BoardColor;
  anchor: BoardTextAnchor;
  italic?: boolean;
  /** Notta olmayan bilgi: küçük "Genel bilgi" etiketi. */
  general?: boolean;
  /** Etiketin sol üst köşesi (yerleşim yer ayırır; ölçü `GENERAL_BADGE`). */
  badge?: { x: number; y: number };
};

export type BoardPathPart = { d: string; len: number; color: BoardColor; width: number; fill?: boolean; tint?: number; dashed?: boolean };

export type BoardPathElement = ElementBase & {
  kind: "path";
  parts: BoardPathPart[];
  /** Şema ölçeği: `translate(x y) scale(s)`; ilkel şekilde yok. */
  transform?: { x: number; y: number; scale: number };
  general?: boolean;
  badge?: { x: number; y: number };
};

export type BoardFormulaElement = ElementBase & {
  kind: "formula";
  /** `$…$` içindeki TeX (çizici `UnicodeFormulaText` ile). */
  tex: string;
  size: number;
  general?: boolean;
};

export type BoardFigureElement = ElementBase & {
  kind: "figure";
  documentId: string | null;
  page: number;
};

/** Silgi: hedefler bu öğenin süresi boyunca solar ve sonra görünmez. */
export type BoardEraseElement = ElementBase & {
  kind: "erase";
  targets: string[];
};

export type BoardElement = BoardTextElement | BoardPathElement | BoardFormulaElement | BoardFigureElement | BoardEraseElement;

export type BoardBeat = {
  index: number;
  kind: "say" | "ask" | "reaction";
  /** Altyazı ve ses; yoksa vuruş sessizdir (çizim süresi kadar). */
  say: string | null;
  /** Ses belirtecindeki satırın kimliği. */
  speechId: string | null;
  askId?: string;
};

export type BoardAskSlots = {
  /** Tepki satırlarının yeri: ilk cevap, ipucu, ikinci cevap, doğrusu. */
  rows: { x: number; y: number }[];
  width: number;
};

export type BoardAsk = {
  id: string;
  beat: number;
  question: string;
  options: [string, string, string];
  correct: number;
  hint: string;
  explanation: string;
  speech: { hint: string; correct: string; reveal: string };
  slots: BoardAskSlots;
};

export type BoardSpeech = { id: string; text: string };

export type BoardModel = {
  version: 1;
  title: string;
  question: string;
  summary: string[];
  elements: BoardElement[];
  beats: BoardBeat[];
  asks: BoardAsk[];
  /** Seslendirilecek bütün satırlar (vuruşlar + soru tepkileri); ses belirteci bunları imzalar. */
  speech: BoardSpeech[];
};

export type BoardLayoutResult = {
  model: BoardModel;
  /** Yeniden üretimi gerektiren sorunlar (çizim yok, konuşma yok, soru yok, adımların çoğu düştü). */
  severe: string[];
  /** Kendiliğinden düzeltilen ya da düşen küçük sorunlar (günlük için). */
  repaired: string[];
};
