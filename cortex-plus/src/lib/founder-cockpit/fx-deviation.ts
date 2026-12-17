/**
 * Kur girişinde sapma uyarısı (M1, 17 Aralık 2026). Kullanıcı başına maliyet tavanları (K1) ve gider hesabı bu kurla TL'ye
 * çevrilir; yanlış yazılmış bir kur (51 yerine 5,1 ya da 510) tavanları sessizce bozar. Yeni kur önceki kayıtlı kurdan
 * yüzde 5'ten fazla saparsa form bir kez uyarır; aynı değer ikinci kez gönderilince kaydedilir.
 */
export const FX_DEVIATION_LIMIT = 0.05;

export type FxDeviation = { percent: number; message: string };

export function usdTryDeviation(previous: number, next: number): FxDeviation | null {
  if (!Number.isFinite(previous) || !Number.isFinite(next) || previous <= 0 || next <= 0) return null;
  const ratio = Math.abs(next - previous) / previous;
  if (ratio <= FX_DEVIATION_LIMIT) return null;
  const percent = Math.round(ratio * 100);
  const format = (value: number) => value.toLocaleString("tr-TR", { maximumFractionDigits: 2 });
  return {
    percent,
    message: `Kur önceki değerden %${percent} farklı (${format(previous)} → ${format(next)}). Maliyet tavanları ve gider hesabı bu kurla çevrilir. Doğruysa yeniden "Kaydet"e bas.`,
  };
}
