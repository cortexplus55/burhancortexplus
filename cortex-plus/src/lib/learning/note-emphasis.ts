/**
 * Notta işaretli yerler (29 Kasım 2026, Özel Ders Hocası Yükseltmesi, ürün sahibinin kararı). Öğrencinin el yazısı
 * defterinde, slaytında ya da PDF'inde hocanın ya da kendisinin "önemli", "dikkat", "sınavda çıkar" diye işaretlediği,
 * yıldızladığı satırlar dersin öncelikli sınav uyarısıdır. Önceden yalnız öğretmen analizinin (model) gözüne kalmıştı.
 *
 * Modelsiz ve ders-bağımsız: yalnız genel çalışma işaretleri (yıldız simgesi, "!!", satırın başındaki ya da büyük
 * harfle yazılmış işaret sözcüğü, "sınavda çıkar/sorulur" kalıbı). Düz yazıdaki "dikkat eksikliği" ya da "önemli bir
 * rol" gibi kullanım sayılmaz. Satır kaynağın kendisi olduğu için temellidir; kod satırı yeniden yazmaz, yalnız işaret
 * sözcüğünü ve simgeyi atar. Ders YAZARI (`markedNotesBlock`) ve DENETÇİSİ (`markedNotesVerifyBlock`) aynı listeyi okur.
 */

/** İstemlere giren en çok işaretli satır. */
export const MARKED_NOTES_MAX = 6;
/** Bir işaretli satırın en çok uzunluğu (karakter); uzunsa satır cümle sınırında kırpılmaz, hiç alınmaz. */
const MARKED_LINE_MAX = 220;
/** İşaret sözcüğü atıldıktan sonra kalan bilgi bundan kısaysa satır yalnız işarettir; bilgi sonraki satırdadır. */
const MARKER_ONLY_CHARS = 12;

const STAR = /[★☆✪⭐✱✦]/u;
const BANG = /!!|\(!\)/u;
/** Satırın başında (madde imi ya da numaradan sonra) işaret sözcüğü. */
const LEADING_WORD =
  /^[\s\-–•·>*\d.)]*(?:çok\s+önemli|önemli|dikkat|unutma|akılda\s+tut|sınav\s+tuzağı)\s*[:!.\-–]/iu;
/**
 * Büyük harfle yazılmış işaret sözcüğü, ardından iki nokta, ünlem ya da satır sonu ("DİKKAT!", "… ÖNEMLİ"). Büyük
 * harfli bir bölüm başlığı ("DİKKAT EKSİKLİĞİ …") sayılmaz.
 */
const UPPER_WORD = /(?:^|[^\p{L}])(?:ÖNEMLİ|DİKKAT|UNUTMA)\s*(?:[:!]|$)/u;
/** "Sınavda çıkar / çıktı / çıkabilir / çıkmış / sorulur" kalıbı (satırın herhangi bir yerinde). */
const EXAM_HINT = /sınavda\s+(?:çok\s+)?(?:çıkar|çıktı|çıkabilir|çıkmış|çıkıyor|sorulur|soruluyor)/iu;
/** İşaretin kendisi (bilgi değil): satırdan atılır. Satır başındaki sözcük büyük/küçük harf duyarsız. */
const LEADING_STRIP =
  /^[\s\-–•·>*\d.)]*(?:çok\s+önemli|önemli|dikkat|unutma|akılda\s+tut|sınav\s+tuzağı)\s*[:!.\-–]\s*/iu;
const SYMBOL_STRIP = /[★☆✪⭐✱✦]|!!|\(!\)/gu;
const UPPER_STRIP = /(?:^|\s)(?:ÖNEMLİ|DİKKAT|UNUTMA)\s*(?:[:!]+|$)/gu;

function marked(line: string): boolean {
  return STAR.test(line) || BANG.test(line) || LEADING_WORD.test(line) || UPPER_WORD.test(line) || EXAM_HINT.test(line);
}

function content(line: string): string {
  return line
    .replace(SYMBOL_STRIP, " ")
    .replace(LEADING_STRIP, " ")
    .replace(UPPER_STRIP, " ")
    .replace(/\*\*/g, "")
    .replace(/^[\s\-–•·>*:]+/u, "")
    .replace(/\s+/g, " ")
    .trim();
}

function key(text: string): string {
  return text.toLocaleLowerCase("tr").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

/**
 * Sayfalardaki işaretli satırlar (belge sırasıyla, tekrarsız, en çok `MARKED_NOTES_MAX`). İşaret tek başına bir
 * satırdaysa ("ÖNEMLİ!", "★") bilgi bir sonraki dolu satırdan alınır.
 */
export function markedNoteLines(pages: readonly { text: string }[]): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const page of pages) {
    const lines = page.text.split(/\r?\n/);
    for (let index = 0; index < lines.length && out.length < MARKED_NOTES_MAX; index += 1) {
      const line = lines[index]!.trim();
      if (!line || !marked(line)) continue;
      let text = content(line);
      if (text.length < MARKER_ONLY_CHARS) {
        const next = lines.slice(index + 1).find((candidate) => candidate.trim());
        text = next ? content(next) : "";
      }
      if (text.length < MARKER_ONLY_CHARS || text.length > MARKED_LINE_MAX) continue;
      const id = key(text);
      if (seen.has(id)) continue;
      seen.add(id);
      out.push(text);
    }
    if (out.length >= MARKED_NOTES_MAX) break;
  }
  return out;
}

/** Ders yazarının bloğu. İşaretli satır yoksa boş. */
export function markedNotesBlock(lines: readonly string[]): string {
  if (!lines.length) return "";
  return [
    "NOTUNDA İŞARETLİ YERLER (öğrencinin ya da hocasının yıldızladığı, 'önemli / dikkat / sınavda çıkar' diye " +
      "işaretlediği satırlar; dersin öncelikli sınav uyarıları, yalnız KAYNAK'taki bilgi geçerli):",
    ...lines.map((line) => `* ${line}`),
    "Her satırı kendi kavramının ekranında öncelikle 'exam_trap_card' (öğrencinin sık düştüğü yanlış inanç ve " +
      "doğrusu) ya da 'note' tone 'exam' ('Sınav ipucu: …') olarak ver; bilgiyi kaynağın sayı ve terimiyle aktar. " +
      "İşaret sözcüğünü ya da yıldızı yazma, 'notunda işaretlenmiş' deme.",
  ].join("\n");
}

/** Ders denetçisinin bloğu: yazarla aynı liste; eksik satır öğretim sorunu ('medium'). */
export function markedNotesVerifyBlock(lines: readonly string[]): string {
  if (!lines.length) return "";
  return [
    "NOTTA İŞARETLİ YERLER (öğrencinin işaretlediği satırlar):",
    ...lines.map((line) => `* ${line}`),
    "Denetlenen kısmın kavramına ait işaretli bir satır kısımda hiç geçmiyorsa 'medium' yaz (fix: hangi blokla, " +
      "'exam_trap_card' ya da 'Sınav ipucu' notuyla vereceği); bilgi yanlış aktarılmışsa 'high'. Başka kavrama ait " +
      "satırı bu kısımda arama.",
  ].join("\n");
}
