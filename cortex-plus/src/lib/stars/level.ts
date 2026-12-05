/**
 * Seviye (5 Aralık 2026, ürün sahibinin kararı: "yıldızlar XP olur, tek puan; eski yıldızlar korunur"). Seviye, tüm
 * zamanların yıldız toplamından hesaplanır; ayrı bir puan ya da tablo yok. Eğri yumuşak: 1 → 2 için 100 yıldız, her
 * seviye öncekinden 50 fazla ister (2 → 3: 150, 3 → 4: 200 …). Düzenli çalışan öğrenci (günde ~60-100 yıldız) ilk
 * haftada 4-5. seviyeye, bir ayda ~8. seviyeye gelir. Kod saf: sunucu ve istemci aynı sonucu verir.
 */

export const LEVEL_FIRST_STEP = 100;
export const LEVEL_STEP_GROWTH = 50;
/** Üst sınır yalnız sonsuz döngüye karşı; pratikte ulaşılmaz. */
const LEVEL_CAP = 500;

export type LevelInfo = {
  level: number;
  /** Bu seviyenin başladığı toplam. */
  floor: number;
  /** Sonraki seviyenin başladığı toplam. */
  next: number;
  /** Bu seviyede biriken yıldız (0 … span). */
  into: number;
  /** Bu seviyeden sonrakine gereken toplam yıldız. */
  span: number;
  /** 0-100 arası tam sayı. */
  pct: number;
};

/** `level` seviyesinden bir sonrakine geçmek için gereken yıldız. */
export function levelStep(level: number): number {
  return LEVEL_FIRST_STEP + LEVEL_STEP_GROWTH * Math.max(0, level - 1);
}

export function levelInfo(totalStars: number): LevelInfo {
  const total = Math.max(0, Math.floor(Number.isFinite(totalStars) ? totalStars : 0));
  let level = 1;
  let floor = 0;
  while (level < LEVEL_CAP && floor + levelStep(level) <= total) {
    floor += levelStep(level);
    level += 1;
  }
  const span = levelStep(level);
  const into = total - floor;
  return { level, floor, next: floor + span, into, span, pct: Math.min(100, Math.floor((into / span) * 100)) };
}

/** "Seviye 4 · sonrakine 110 yıldız". */
export function levelLine(totalStars: number): string {
  const info = levelInfo(totalStars);
  return `Seviye ${info.level} · sonrakine ${info.next - Math.max(0, Math.floor(totalStars))} yıldız`;
}
