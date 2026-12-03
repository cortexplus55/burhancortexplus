/**
 * Kart ön yüzü tek başına anlaşılır mı (1 Aralık 2026, Çalışma Stüdyosu denetimi; ders bağımsız, modelsiz).
 *
 * Kart tek başına gösterilir: yanında şekil, tablo, metin ya da başka bir soru yoktur. Canlı destelerde ön yüzler
 * "Verilen formülde …", "Bu koşulda …", "Şekildeki …" diye kartta olmayan bir içeriğe gönderme yapıyordu; öğrenci
 * soruyu cevaplayamıyordu. Kural yalnız genel Türkçe gönderme kalıplarına bakar (gösterme sözcüğü + içerik adı,
 * "-deki/-daki" ekli içerik adı, "önceki soru"); ders, konu ya da terim adı yok.
 *
 * Gönderme ön yüzün kendisinde karşılanıyorsa kart geçer:
 *   - formül, bağıntı, denklem: ön yüzde bir bağıntı (=, <, √ …) ya da `$…$` ifadesi yazılı;
 *   - tablo: ön yüzde satırları ("|") yazılı tablo;
 *   - koşul, durum, ifade, bilgi, örnek …: geri gönderme ("bu", "verilen", "söz konusu") öncesinde en az üç anlamlı
 *     sözcükle anlatılmış, ileri gönderme ("aşağıdaki", "şu") iki noktadan sonra yazılmış.
 * Şekil, grafik, şema ve "önceki soru/kart" hiçbir zaman ön yüzde karşılanamaz.
 */

/** Kartta gösterilemeyen görsel içerik. */
const FIGURE = /^(?:şek(?:il|l)|şema|grafi[kğ]|diyagram|görsel|resim|harita|çizim)/u;
/** Kendisi yazılmadıkça anlaşılmayan bağıntı. */
const FORMULA = /^(?:formül|bağıntı|denklem|eşitli[kğ]|eşitsizli[kğ])/u;
/** Bağıntı ya da önceki cümleyle karşılanabilen ifade. */
const EXPRESSION = /^(?:ifade|değer(?!lend|li)|oran)/u;
const TABLE = /^(?:tablo|çizelge)/u;
/** Metinle (önceki cümle, iki noktadan sonrası) karşılanabilen içerik. */
const TEXT = /^(?:metin|metn|paragraf|örne[kğ]|soru|liste|cümle|bilgi|sonu[çc]|durum|koşul|olay|vaka|tanım|kavram)/u;

/** İleri gönderme: anlattığı şey ardından (iki noktadan sonra) gelmeli; öbür belirleyiciler geri gönderir. */
const FORWARD = new Set(["şu", "aşağıdaki"]);
/** Ön yüzde bir yere işaret eden sözcük: ardındaki ortaç ("yukarıda verilen") yine gönderme sayılır. */
const POINTER = /^(?:yukarıda|aşağıda|soruda|metinde|şekilde|tabloda|grafikte|kaynakta|örnekte|paragrafta)$/u;
/** Ortaç belirleyiciler: önündeki sözcük bir nesne taşıyorsa ("hücreye verilen sinyal") gönderme değil, sıfat cümleciği. */
const PARTICIPLES = new Set(["verilen", "bahsedilen", "belirtilen", "sözü edilen", "anılan"]);
/** Herhangi bir adla gönderme sayılan belirleyiciler ("yukarıdaki kavramlar", "söz konusu yasa"). */
const ANY_NOUN = new Set(["yukarıdaki", "aşağıdaki", "bahsedilen", "belirtilen", "sözü edilen", "söz konusu", "anılan"]);

const DETERMINER =
  /(?<![\p{L}\d])(sözü edilen|söz konusu|yukarıdaki|aşağıdaki|bahsedilen|belirtilen|verilen|anılan|bu|şu)\s+(\p{L}+)/gu;
const LOCATIVE =
  /(?<![\p{L}\d])((?:şekil|şema|grafik|diyagram|görsel|resim|harita|çizim|tablo|çizelge|metin|paragraf|örnek|soru|liste)(?:deki|daki|teki|taki))(?![\p{L}])/gu;
const PREVIOUS = /(?<![\p{L}\d])((?:bir\s+)?önceki\s+(?:soru|kart|madde|şık|sayfa|örnek)\p{L}*)/gu;

const STOP = new Set([
  "bir", "ile", "için", "gibi", "olan", "olarak", "veya", "ama", "fakat", "hangi", "hangisi", "nedir", "nasıl", "neden",
  "niçin", "kaç", "olur", "göre", "daha", "çok", "her", "tüm", "bütün", "şey", "yani", "ise", "eğer", "ancak", "söz",
  "konusu", "verilen", "yukarıdaki", "aşağıdaki",
]);

/** Anlamlı sözcük sayısı: sayılar ve en az üç harfli, işlev sözcüğü olmayan sözcükler. */
function contentWords(text: string): number {
  return (text.match(/[\p{L}\d]+/gu) ?? []).filter((word) => /\d/.test(word) || (word.length >= 3 && !STOP.has(word))).length;
}

/** Ön yüzde yazılı bir bağıntı ya da işlem var mı. */
function hasMath(front: string): boolean {
  return (
    /[=<>≤≥≠∝√∑∫]/u.test(front) ||
    /\$[^$]+\$/u.test(front) ||
    /[\p{L}\d)²³]\s*[×·*/^+−]\s*[\p{L}\d(√]/u.test(front)
  );
}

const hasTable = (front: string): boolean => (front.match(/\|/g) ?? []).length >= 2;

/** İleri göndermenin içeriği: göndermeden sonraki iki noktanın ardında en az iki anlamlı sözcük. */
function contentAfterColon(front: string, from: number): boolean {
  const colon = front.indexOf(":", from);
  return colon >= 0 && contentWords(front.slice(colon + 1)) >= 2;
}

type Kind = "figure" | "formula" | "expression" | "table" | "text";

function kindOf(noun: string): Kind | null {
  // "bu şekilde", "şu şekliyle" bir anlatım biçimidir (= böyle), şekil değil.
  if (/^şek(?:ilde|liyle)$/u.test(noun)) return "text";
  if (FIGURE.test(noun)) return "figure";
  if (FORMULA.test(noun)) return "formula";
  if (EXPRESSION.test(noun)) return "expression";
  if (TABLE.test(noun)) return "table";
  if (TEXT.test(noun)) return "text";
  return null;
}

/** Göndermenin ön yüzde karşılanıp karşılanmadığı. */
function satisfied(front: string, kind: Kind, direction: "back" | "forward", start: number, end: number): boolean {
  if (kind === "figure") return false;
  if (kind === "table") return hasTable(front);
  if (kind === "formula") return hasMath(front);
  if (kind === "expression" && hasMath(front)) return true;
  // Geri gönderme öncesindeki anlatımla ya da iki noktadan sonra yazılan içerikle karşılanır ("Verilen tanıma uyan kavram
  // hangisidir: …"); ileri gönderme ("aşağıdaki") yalnız ardından yazılanla.
  if (contentAfterColon(front, end)) return true;
  return direction === "back" && contentWords(front.slice(0, start)) >= 3;
}

/**
 * Kartta olmayan bir içeriğe gönderen ilk ifade (küçük harfle), yoksa null. Saf; yalnız ön yüzü okur.
 * Örnek: "Verilen formülde A artarsa P ne olur?" → "verilen formülde"; "Verilen formülde P = F/A; A artarsa P ne olur?" → null.
 */
export function danglingFrontReference(front: string): string | null {
  const text = front.toLocaleLowerCase("tr");
  for (const hit of text.matchAll(PREVIOUS)) return hit[1]!.trim();
  for (const hit of text.matchAll(LOCATIVE)) {
    const word = hit[1]!;
    const kind = kindOf(word) ?? "text";
    const start = hit.index ?? 0;
    if (!satisfied(text, kind, "back", start, start + word.length)) return word;
  }
  for (const hit of text.matchAll(DETERMINER)) {
    const determiner = hit[1]!;
    const noun = hit[2]!;
    const start = hit.index ?? 0;
    const end = start + hit[0].length;
    // "söz konusu olan / olur": "ilgili" anlamında, gönderme değil.
    if (determiner === "söz konusu" && /^ol/u.test(noun)) continue;
    let direction: "back" | "forward" = FORWARD.has(determiner) ? "forward" : "back";
    if (PARTICIPLES.has(determiner)) {
      const before = text.slice(0, start).trimEnd();
      const previous = before.match(/(\p{L}+)$/u)?.[1];
      // Önünde bir nesne varsa ("hücreye verilen sinyal") sıfat cümleciğidir; işaret sözcüğü ya da cümle başı göndermedir.
      if (previous && !POINTER.test(previous)) continue;
      if (previous === "aşağıda") direction = "forward";
    }
    const kind = kindOf(noun) ?? (ANY_NOUN.has(determiner) ? "text" : null);
    if (!kind) continue;
    if (!satisfied(text, kind, direction, start, end)) return hit[0];
  }
  return null;
}

/** Yapı denetiminin cümlesi: yazar ve düzeltici okur. */
export function danglingFrontIssue(phrase: string): string {
  return (
    `Ön yüz kartta olmayan bir içeriğe gönderme yapıyor ('${phrase}'); kart tek başına anlaşılmıyor. Göndermeyi ` +
    "kaldır ya da gereken formülü, değeri ya da koşulu ön yüze yaz."
  );
}
