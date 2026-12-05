/**
 * Yıldız kazanıldı olayı. Sonuç ekranı, video ve günlük tekrar kazancı bildirir; üst çubuktaki yıldız düğmesi sayısını
 * tazeler, kutlama katmanı (`GamificationHost`) sesi, titreşimi ve gerekiyorsa seviye/hedef kutlamasını çalar.
 * `detail.earned` bu kazancın toplamı (bonuslar dahil). Eski dinleyiciler `detail`e bakmaz.
 */

export const STARS_CHANGED_EVENT = "cp:stars-changed";

export type StarsChangedDetail = { earned: number };

export function announceStarsEarned(earned: number): void {
  if (typeof window === "undefined" || !(earned > 0)) return;
  window.dispatchEvent(new CustomEvent<StarsChangedDetail>(STARS_CHANGED_EVENT, { detail: { earned: Math.round(earned) } }));
}
