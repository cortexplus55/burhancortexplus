/**
 * Bir adımın gösterilen puanı (29 Kasım 2026, canlı denetim): serbest tekrar ("Yeniden Çöz") başarıyı yalnız
 * yükseltebilir. Adımın tamamlanmış kayıtlarından en yüksek yüzde sayılır; tekrarın düşük puanı eskisini ezmez.
 * Tek öğeli bitiş (sorusuz podcast 1/1) puan sayılmaz. Saf modül.
 */
export function bestAttemptPct(rows: readonly { score?: unknown; total?: unknown }[], minTotal = 1): number | null {
  let best: number | null = null;
  for (const row of rows) {
    const total = Number(row.total);
    const score = Number(row.score ?? 0);
    if (!Number.isFinite(total) || total < minTotal || total <= 0 || !Number.isFinite(score)) continue;
    const pct = Math.round((Math.max(0, score) / total) * 100);
    if (best == null || pct > best) best = pct;
  }
  return best;
}
