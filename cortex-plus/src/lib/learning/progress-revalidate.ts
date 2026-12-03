import "server-only";
import { revalidatePath } from "next/cache";

/**
 * İlerleme önbellek senkronizasyonu, sunucu yarısı (1 Aralık 2026). Her tamamlama (yol adımı, atlanan tekrar adımı,
 * yazılı deneme, stüdyo testi ve sözlüsü, Yanlışlar Defteri tekrarı) ilgili hazırlığın sayfasını, hazırlık listesini
 * ve genel İlerleme'yi yeniden doğrulanacak işaretler. Sayfalar zaten her istekte çizilir (`force-dynamic`); bu çağrı
 * Next'in sunucu ve sonraki gezinmedeki önbelleğini tazeler. İstemci yarısı `progress-freshness.ts` (işaret +
 * `router.refresh()`).
 *
 * Asla atmaz: istek bağlamı dışında (test, betik) ya da çizim sırasında Next reddederse sessizce geçer; tamamlama
 * bekletilmez ve düşmez.
 */
export function progressPaths(prepId?: string | null): string[] {
  return [...(prepId ? [`/deneme-sinavlari/${prepId}`] : []), "/deneme-sinavlari", "/ilerleme"];
}

export function revalidatePrepProgress(prepId?: string | null): string[] {
  const done: string[] = [];
  for (const path of progressPaths(prepId)) {
    try {
      revalidatePath(path);
      done.push(path);
    } catch {
      // İstek bağlamı yok (test, arka plan betiği): sayfa yine her istekte çizilir; istemci işareti yeniler.
    }
  }
  return done;
}
