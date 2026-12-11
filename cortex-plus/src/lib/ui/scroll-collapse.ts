/**
 * Kaydırmaya duyarlı küçülme kararı (11 Aralık 2026): mobil "Sor" çubuğu aşağı kaydırınca 54 px'lik yuvarlağa iner,
 * yukarı kaydırınca ya da sayfanın başına dönünce yeniden açılır. Karar saf: kancadan (`use-scroll-collapse.ts`)
 * ayrı, testte ölçülür. DOM, zamanlayıcı ya da tarayıcı okumaz.
 *
 * Kurallar:
 * - Sayfa eşik kadar kaydırılmadıysa çubuk hep açık. Eşik `SCROLL_COLLAPSE_TOP` (80 px), ama kısa sayfada
 *   kaydırılabilir yüksekliğin yarısı (`min(80, kaydırılabilir × 0,5)`): telefonda ana ekran yalnız 39 px kayıyordu,
 *   sabit 80 px eşiğiyle çubuk hiç küçülmüyordu.
 * - Kaydırılabilir yükseklik iki histerezis yolundan (24 px) kısaysa küçülme yok: neredeyse sığan sayfada alt piksel
 *   oynaması çubuğu kapatmasın.
 * - Yön değişimi için `SCROLL_COLLAPSE_HYSTERESIS` (12 px) yol gerekir: açıkken son en yüksek noktadan 12 px aşağı
 *   inince küçülür; kapalıyken son en derin noktadan 12 px yukarı çıkınca açılır. Parmağın titremesi durumu değiştirmez.
 * - Konum önce 0 ile en büyük kaydırma arasına çekilir: iOS'un lastik bant esnemesi (başta eksi, sonda en büyüğün
 *   üstü) ve momentumun sondaki geri sekmesi ters yönde tetiklemez.
 */

export const SCROLL_COLLAPSE_TOP = 80;
export const SCROLL_COLLAPSE_HYSTERESIS = 12;
/** Kısa sayfada eşik kaydırılabilir yüksekliğin bu payı. */
export const SCROLL_COLLAPSE_SHORT_RATIO = 0.5;

export type ScrollCollapseState = {
  collapsed: boolean;
  /** Açıkken son en yüksek (en küçük) konum; kapalıyken son en derin (en büyük) konum. */
  anchor: number;
};

export type ScrollCollapseLimits = {
  topOffset?: number;
  hysteresis?: number;
};

export const SCROLL_COLLAPSE_INITIAL: ScrollCollapseState = { collapsed: false, anchor: 0 };

/** Konumu kaydırılabilir aralığa çeker (lastik bant ve momentum taşmaları). */
export function clampScroll(y: number, max: number): number {
  const top = Number.isFinite(max) ? Math.max(0, max) : 0;
  if (!Number.isFinite(y)) return 0;
  return Math.min(Math.max(y, 0), top);
}

/** Bu sayfada çubuğun açık kalacağı üst bölge (px); küçülme hiç olmayacaksa `Infinity`. */
export function collapseThreshold(
  max: number,
  { topOffset = SCROLL_COLLAPSE_TOP, hysteresis = SCROLL_COLLAPSE_HYSTERESIS }: ScrollCollapseLimits = {},
): number {
  const range = Number.isFinite(max) ? Math.max(0, max) : 0;
  if (range < hysteresis * 2) return Number.POSITIVE_INFINITY;
  return Math.min(topOffset, range * SCROLL_COLLAPSE_SHORT_RATIO);
}

/** Bir kaydırma okumasından sonraki durum. */
export function stepScrollCollapse(
  state: ScrollCollapseState,
  rawY: number,
  max: number,
  { topOffset = SCROLL_COLLAPSE_TOP, hysteresis = SCROLL_COLLAPSE_HYSTERESIS }: ScrollCollapseLimits = {},
): ScrollCollapseState {
  const y = clampScroll(rawY, max);
  if (y < collapseThreshold(max, { topOffset, hysteresis })) return { collapsed: false, anchor: y };
  if (!state.collapsed) {
    const anchor = Math.min(state.anchor, y);
    if (y - anchor >= hysteresis) return { collapsed: true, anchor: y };
    return { collapsed: false, anchor };
  }
  const anchor = Math.max(state.anchor, y);
  if (anchor - y >= hysteresis) return { collapsed: false, anchor: y };
  return { collapsed: true, anchor };
}

/**
 * Durum donukken (klavye açık, odak çubukta) yalnız çapa konuma taşınır: dondurma bitince eski bir fark hemen
 * küçültmesin, yeni bir 12 px yol gereksin.
 */
export function holdScrollCollapse(state: ScrollCollapseState, rawY: number, max: number): ScrollCollapseState {
  return { collapsed: state.collapsed, anchor: clampScroll(rawY, max) };
}
