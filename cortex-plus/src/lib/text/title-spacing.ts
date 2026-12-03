/**
 * Başlık boşlukları (1 Aralık 2026, çalışma yolu tutarlılığı): otomatik hazırlık başlığında "Asitler , Bazlar"
 * gibi noktalamadan önce kalan boşluk ve çift boşluk vardı. Hazırlık adı, konu ve ünite adları tek temizleyiciden
 * geçer; yalnız boşluk düzelir, sözcük ve noktalama değişmez.
 *
 * - Ardışık boşluklar (bölünmez boşluk dahil) teke iner, baş ve son kırpılır.
 * - Virgül, noktalı virgül, ünlem, soru işareti ve kapanış ayracından önceki boşluk silinir.
 * - Nokta ve iki nokta üst üsteden önceki boşluk yalnız harften sonra silinir ("Oran 3 : 4", ".5" dokunulmaz).
 * - Açılış ayracından sonraki boşluk silinir; harften önce bitişik kalan virgülün arkasına boşluk konur ("A,B").
 */
export function tidyTitleSpacing(text: string): string {
  return String(text ?? "")
    .replace(/[\s ]+/g, " ")
    .replace(/ +([,;!?)\]])/g, "$1")
    .replace(/(\p{L}) +([.:])(?=\s|$|\p{L})/gu, "$1$2")
    .replace(/([([]) +/g, "$1")
    .replace(/,(?=\p{L})/gu, ", ")
    .trim();
}
