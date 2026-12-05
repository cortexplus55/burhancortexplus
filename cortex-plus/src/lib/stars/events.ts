/**
 * Yıldız kazanıldı olayı. Sonuç ekranı, video ve günlük tekrar kazancı bildirir; üst çubuktaki yıldız düğmesi sayısını
 * tazeler, kutlama katmanı (`GamificationHost`) sesi, titreşimi ve gerekiyorsa seviye/hedef kutlamasını çalar.
 * `detail.earned` bu kazancın toplamı (bonuslar dahil). `detail.todayEarned` bunun "bugün" sayacına giren kısmı; verilmezse
 * hepsi sayılır. Günlük görev ödülü gibi bonuslar 0 verir: "bugün" sayacı bonusları saymaz, yoksa kutlama katmanı hedefi
 * yeni geçilmiş sanır. Eski dinleyiciler `detail`e bakmaz.
 */

export const STARS_CHANGED_EVENT = "cp:stars-changed";

export type StarsChangedDetail = { earned: number; todayEarned?: number };

export function announceStarsEarned(earned: number, options: { todayEarned?: number } = {}): void {
  if (typeof window === "undefined" || !(earned > 0)) return;
  const detail: StarsChangedDetail = { earned: Math.round(earned) };
  if (typeof options.todayEarned === "number") detail.todayEarned = Math.max(0, Math.round(options.todayEarned));
  window.dispatchEvent(new CustomEvent<StarsChangedDetail>(STARS_CHANGED_EVENT, { detail }));
}
