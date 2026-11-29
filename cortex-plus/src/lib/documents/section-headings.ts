/**
 * Bölüm başlığı satırları (29 Kasım 2026): iskelet (`outline-skeleton.ts`) ve ders başlık tanıyıcısı (`lesson-backbone.ts`)
 * aynı ölçüyü okur. Döngüsel içe aktarma olmasın diye ayrı, bağımlılıksız modül.
 */

const ROMAN_VALUE: Record<string, number> = { i: 1, v: 5, x: 10 };

function romanToNumber(text: string): number | null {
  const chars = text.toLowerCase().replace(/ı/g, "i").split("");
  if (!chars.length || chars.some((char) => !(char in ROMAN_VALUE))) return null;
  let total = 0;
  chars.forEach((char, index) => {
    const value = ROMAN_VALUE[char]!;
    const next = ROMAN_VALUE[chars[index + 1] ?? ""] ?? 0;
    total += value < next ? -value : value;
  });
  return total > 0 && total < 40 ? total : null;
}

/** "Bölüm 2: Hücre", "ÜNİTE III – Kalıtım", "Chapter 4. Cells" (ad ayraçtan sonra). Biçim sözcükleri, ders terimi değil. */
/** Türkçe küçük harfe çevrilmiş satırda aranır ("ÜNİTE" büyük İ yüzünden `i` bayrağıyla eşleşmiyor); ad özgün satırdan. */
const SECTION_WORD_LINE =
  /^(?:bölüm|bolum|ünite|unite|kısım|kisim|konu|chapter|section|unit|part)\s+(\d{1,2}|[ıivx]{1,4})\s*[:.)\-–—]\s*(?=\S.{1,110}$)/u;
/** "1.Hücre zarı" (numaradan sonra boşluk yok, ardından büyük harf). */
const TIGHT_NUMBER_LINE = /^(\d{1,2})\.(\p{Lu}\p{Ll}.{0,110})$/u;

/**
 * Bölüm başlığı satırlarını iskeletin okuduğu numaralı biçime çevirir (29 Kasım 2026, P0): "Bölüm 2: Hücre" ve
 * "1.Hücre" başlık sayılmıyordu; 5 bölümlü ders notu tek konuya iniyordu. Yalnız satırın tamamı bir başlıksa; adın ilk
 * harfi büyütülür. Gövde metnine dokunulmaz.
 */
export function normalizeSectionHeadings(text: string): string {
  return text
    .split("\n")
    .map((raw) => {
      // Markdown başlığı ("## Bölüm 2: …") okunurken kalın satıra çevrilir ("**Bölüm 2: …**", `markdownHeadingsToBold`);
      // sarmal çıkarılmazsa satır numaralı başlık sayılmıyor, kısa bölüm hiç ölçülmüyordu (29 Kasım 2026).
      const line = raw.trim().replace(/^#{1,6}\s+/u, "").replace(/^\*\*(.+?)\*\*:?$/u, "$1").trim();
      const lower = line.toLocaleLowerCase("tr");
      const word = lower.length === line.length ? SECTION_WORD_LINE.exec(lower) : null;
      if (word) {
        const number = /^\d+$/.test(word[1]!) ? Number(word[1]) : romanToNumber(word[1]!);
        const rest = line.slice(word[0].length).trim();
        const name = rest.replace(/:\s*$/u, "").trim();
        // Noktayla biten satır başlık değil cümledir ("Bölüm 2: … burada biter.").
        if (number && name && !/[.?!]$/u.test(rest)) {
          return `${number}. ${name.charAt(0).toLocaleUpperCase("tr")}${name.slice(1)}`;
        }
      }
      const tight = TIGHT_NUMBER_LINE.exec(line);
      if (tight && !/[.?!]$/u.test(tight[2]!)) return `${tight[1]}. ${tight[2]}`;
      return raw;
    })
    .join("\n");
}
