/**
 * Ölçülmüş puan ile "soru çözülmedi" ayrımı (1 Aralık 2026, ürün sahibi). Saf modül.
 *
 * Kök neden: ders adımı zaman aşımına düşüp öğrenci "Okuduklarımla bitir" dediğinde ya da hiç soru cevaplamadan
 * bitirdiğinde ders puanı varsayılan `1/1` (eski istemcide bütün sorular doğru: `N/N`) yazılıyordu; sonuç ekranı,
 * yoldaki son sonuç ve İlerleme bunu "%100" diye okuyordu. Artık çözülen soru 0 ise puan **ölçülmemiştir**:
 *
 * - Notlandırma `total: 0` döndürür (`scoreLessonFromAnswers`); yanıt gövdesi de `total: 0` taşır.
 * - Tamamlama fonksiyonu `p_total >= 1` istediği için kayıt `0/1` yazılır ve kaydın içeriği `scoreMeasured: false`
 *   işaretini taşır. Kaydı okuyan her yer `measuredAttemptScore` ile okur: işaretli kayıt yüzde üretmez (ne %100 ne %0).
 * - Ekran yüzde yerine `UNMEASURED_LINE` ("Soru çözülmedi") yazar.
 *
 * Soru taşımayan adım (okuma, dinleme) yolda yine **tamamlanmış** sayılır: kapsam artar, doğruluk değişmez
 * (`stepCoverage` ile aynı kural).
 */

/** Ekranın yüzde yerine yazdığı satır. */
export const UNMEASURED_LINE = "Soru çözülmedi";

/** Ölçümsüz bitişin açıklaması (sonuç ekranı). */
export const UNMEASURED_NOTE = "Bu adımda soru cevaplanmadığı için doğruluk ölçülmedi; adım yine tamamlandı sayılır.";

/** Kaydın içeriğindeki işaret: `false` ise puan ölçülmedi. */
export const SCORE_MEASURED_KEY = "scoreMeasured";

/** Tamamlama fonksiyonu `p_total >= 1` ister; ölçümsüz bitiş kayda böyle yazılır (yüzde olarak okunmaz). */
export const UNMEASURED_STORED = { score: 0, total: 1 } as const;

export type MeasuredScore = { score: number; total: number };

/** Notlandırmanın sonucu ölçülmüş mü: çözülen soru 0 (`total < 1`) ise hayır. */
export function isMeasuredTotal(total: unknown): boolean {
  const value = Number(total);
  return Number.isFinite(value) && value >= 1;
}

/** Kaydın içeriği "ölçülmedi" işareti taşıyor mu. */
export function payloadScoreUnmeasured(payload: unknown): boolean {
  if (!payload || typeof payload !== "object") return false;
  const row = payload as Record<string, unknown>;
  // Eski sesli oturumların otomatik 1/1 kaydı da ölçülmüş cevap değildir.
  return row.type === "voice" || row[SCORE_MEASURED_KEY] === false;
}

/**
 * Bitmiş kaydın ölçülmüş puanı ya da `null` (ölçüm yok). Kayıtta `0/1` duran ölçümsüz bitiş yüzde üretmez;
 * `total <= 0` hiçbir zaman %100 sayılmaz.
 */
export function measuredAttemptScore(row: {
  score?: unknown;
  total?: unknown;
  payload?: unknown;
}): MeasuredScore | null {
  if (payloadScoreUnmeasured(row.payload)) return null;
  const total = Number(row.total);
  const score = Number(row.score ?? 0);
  if (!Number.isFinite(total) || total < 1 || !Number.isFinite(score)) return null;
  return { score: Math.max(0, Math.min(score, total)), total };
}

/**
 * İlerleme görünümüne giden puan alanları: ölçümsüz bitişte ikisi de `null` (doğruluğa, tahmin kapısına ve "puanlı
 * etkinlik" sayımına girmez). Kayıt yine biten etkinlik olarak sayılır.
 */
export function measuredAttemptFields(row: { score?: unknown; total?: unknown; payload?: unknown }): {
  score: number | null;
  total: number | null;
} {
  const measured = measuredAttemptScore(row);
  return measured ? { score: measured.score, total: measured.total } : { score: null, total: null };
}

/** Yüzde; ölçüm yoksa `null` (sıfıra bölme yok, sahte %100 yok). */
export function measuredPct(score: number | null | undefined, total: number | null | undefined): number | null {
  if (typeof score !== "number" || typeof total !== "number" || !Number.isFinite(total) || total < 1) return null;
  return Math.round((Math.max(0, Math.min(score, total)) / total) * 100);
}
