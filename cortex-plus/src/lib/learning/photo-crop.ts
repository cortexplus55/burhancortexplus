/**
 * Soru fotoğrafı kırpma (4 Aralık 2026, mobil uygulama). Saf: çerçeve 0–1 arası oranlarla tutulur (görüntünün ekrandaki
 * boyundan bağımsız); kırpma piksel hesabı görüntünün gerçek boyuyla yapılır. Öğrenci sayfadaki tek soruyu çerçeveler,
 * fazladan sorular için kredi harcamaz (çok sorulu sayfa her soruyu ayrı sayar).
 */

export type CropRect = { x: number; y: number; w: number; h: number };
export type CropCorner = "nw" | "ne" | "sw" | "se";

/** En küçük çerçeve (görüntünün oranı olarak): parmakla daraltırken çerçeve kaybolmasın. */
export const CROP_MIN = 0.12;
export const CROP_INITIAL: CropRect = { x: 0.06, y: 0.06, w: 0.88, h: 0.88 };

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max);

export function clampRect(rect: CropRect): CropRect {
  const w = clamp(rect.w, CROP_MIN, 1);
  const h = clamp(rect.h, CROP_MIN, 1);
  return { x: clamp(rect.x, 0, 1 - w), y: clamp(rect.y, 0, 1 - h), w, h };
}

export function moveRect(rect: CropRect, dx: number, dy: number): CropRect {
  return clampRect({ ...rect, x: rect.x + dx, y: rect.y + dy });
}

/** Köşeden boyutlandırma: karşı köşe yerinde kalır. */
export function resizeRect(rect: CropRect, corner: CropCorner, dx: number, dy: number): CropRect {
  let left = rect.x;
  let top = rect.y;
  let right = rect.x + rect.w;
  let bottom = rect.y + rect.h;
  if (corner === "nw" || corner === "sw") left = clamp(left + dx, 0, right - CROP_MIN);
  else right = clamp(right + dx, left + CROP_MIN, 1);
  if (corner === "nw" || corner === "ne") top = clamp(top + dy, 0, bottom - CROP_MIN);
  else bottom = clamp(bottom + dy, top + CROP_MIN, 1);
  return { x: left, y: top, w: right - left, h: bottom - top };
}

/** Görüntünün gerçek boyunda kırpılacak alan (tam sayı piksel, görüntünün içinde). */
export function cropPixels(rect: CropRect, naturalWidth: number, naturalHeight: number) {
  const safe = clampRect(rect);
  const sx = Math.round(safe.x * naturalWidth);
  const sy = Math.round(safe.y * naturalHeight);
  const sw = Math.max(1, Math.min(naturalWidth - sx, Math.round(safe.w * naturalWidth)));
  const sh = Math.max(1, Math.min(naturalHeight - sy, Math.round(safe.h * naturalHeight)));
  return { sx, sy, sw, sh };
}

/** Çerçeve neredeyse tüm görüntüyse kırpmaya gerek yok (dosya olduğu gibi gider). */
export function isWholeImage(rect: CropRect): boolean {
  return rect.x <= 0.01 && rect.y <= 0.01 && rect.w >= 0.98 && rect.h >= 0.98;
}
