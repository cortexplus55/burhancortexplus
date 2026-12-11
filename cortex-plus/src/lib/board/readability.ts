import { BOARD_FONT_SIZE, BOARD_H, BOARD_W } from "@/lib/board/script";

/**
 * Tahtada okunurluk (11 Aralık 2026, ürün sahibinin kuralı): ekranda hiçbir yazı 11 px'in altına inmez.
 *
 * Tahta 1000 birim geniştir; telefonda ölçek ~0,33–0,37. İki kat birlikte çalışır:
 * - Yerleşim (sunucu): sahnedeki her yazı en az `BOARD_MIN_TEXT` birim (en küçük el yazısı boyu, `s`); formülün tabanı
 *   üst/alt simgesi (KaTeX betik boyu ~0,7) de bu tabanın altına inmesin diye `BOARD_MIN_FORMULA`.
 * - Ölçek (tarayıcı): `boardFitScale` ölçeği `BOARD_MIN_SCALE`'in (11 / en küçük el yazısı boyu) altına indirmez. Tahta görünen alana
 *   okunur ölçekte sığmazsa genişliği doldurur, alan kayar ve çizim kalemi izler (`board-player.tsx`); hiçbir yazı büyütülmez, yerleşim bozulmaz.
 */
export const BOARD_MIN_SCREEN_PX = 11;
export const BOARD_MIN_TEXT = BOARD_FONT_SIZE.s;
export const BOARD_MIN_SCALE = BOARD_MIN_SCREEN_PX / BOARD_MIN_TEXT;
/** KaTeX'in betik (üst/alt simge, satır içi kesir) boyu: tabanın 0,7'si. */
export const BOARD_SCRIPT_RATIO = 0.7;
export const BOARD_MIN_FORMULA = Math.ceil(BOARD_MIN_TEXT / BOARD_SCRIPT_RATIO);

/** Formülün yazı boyu (birim): el yazısı boyunun 0,62'si, tabanı `BOARD_MIN_FORMULA`. */
export function formulaFontSize(size: number): number {
  return Math.max(Math.round(size * 0.62), BOARD_MIN_FORMULA);
}

/** "Genel bilgi" rozeti: yazısı en küçük tahta yazısı kadar; yerleşim bu ölçüyle yer ayırır. */
export const GENERAL_BADGE = { label: "Genel bilgi", w: 300, h: 64, gap: 14, font: BOARD_MIN_TEXT } as const;

/**
 * Tahtanın ekrandaki ölçeği. Tamamı sığıyorsa sığdırır; sığdırmak yazıyı 11 px'in altına indirecekse ölçek
 * `BOARD_MIN_SCALE`'de kalır ve tahta kayar (`scrollY`). Ekran çok darsa (genişlik ölçeği tabanın altında) yine
 * taban kullanılır, tahta yana da kayar (`scrollX`); sayfa yana taşmaz, kayan yalnız tahta alanıdır.
 */
export function boardFitScale(width: number, height: number): { scale: number; scrollX: boolean; scrollY: boolean } {
  const fit = Math.min(width / BOARD_W, height / BOARD_H);
  // Sığmıyorsa genişliği doldurur (dikey kayar); genişlik de tabanın altındaysa taban.
  const scale = fit >= BOARD_MIN_SCALE ? fit : Math.max(width / BOARD_W, BOARD_MIN_SCALE);
  return { scale, scrollX: BOARD_W * scale > width + 0.5, scrollY: BOARD_H * scale > height + 0.5 };
}
