/**
 * Yüzde biçimi (P6, 17 Aralık 2026): ekranda yüzdeler tek yardımcıdan, Türkçe biçimde ("%75"). Değer tam sayıya
 * yuvarlanır ve 0-100 aralığına çekilir; sayı değilse "%0".
 */
export function trPercent(value: number): string {
  return `%${clampPercent(value)}`;
}

/** 0-100 arası tam sayı (çubuk genişlikleri de aynı değeri kullanır). */
export function clampPercent(value: number): number {
  const n = Number.isFinite(value) ? Math.round(value) : 0;
  return Math.max(0, Math.min(100, n));
}
