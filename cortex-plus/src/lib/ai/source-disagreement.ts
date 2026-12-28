// K087. İki farklı belgeden, soruda açıkça geçen aynı başlıktaki tek değerli
// satırları karşılaştır. Ölçeği yalnız kıyas için değiştir, alıntı için değil.
type Page = { documentId?: string; documentName: string; pageNumber: number | null; content: string };
const key = (s: string) => s.normalize("NFC").toLocaleLowerCase("tr").replace(/[^\p{L}]+/gu, " ").trim();
const measurement = /^([\p{L}][\p{L} ]{3,64}?)(?: *[:=] *| +)(% *)?([-−+]? *(?:\d{1,3} \d{3}|\d{1,6})(?:[,.]\d{1,4})?) *(%|° *[CF]|[\p{L}]{1,12}(?: *\/ *[\p{L}]{1,4})?)?[.!]?$/iu;

// Yalnız tam oranı bilinen birimler. Sembolün büyük/küçük harf ayrımını
// koru (Mg ile mg farklıdır). Ay ve yıl sabit gün sayısına çevrilmez.
const scales = new Map<string, [string, number]>([
  ["s", ["s", 1]], ["sn", ["s", 1]], ["saniye", ["s", 1]],
  ["dk", ["s", 60]], ["dakika", ["s", 60]], ["sa", ["s", 3600]], ["saat", ["s", 3600]],
  ["mg", ["mg", 1]], ["miligram", ["mg", 1]], ["g", ["mg", 1000]], ["gram", ["mg", 1000]],
  ["kg", ["mg", 1000000]], ["kilogram", ["mg", 1000000]],
  ["mm", ["mm", 1]], ["milimetre", ["mm", 1]], ["cm", ["mm", 10]], ["santimetre", ["mm", 10]],
  ["m", ["mm", 1000]], ["metre", ["mm", 1000]], ["km", ["mm", 1000000]], ["kilometre", ["mm", 1000000]],
  ["mL", ["mL", 1]], ["ml", ["mL", 1]], ["mililitre", ["mL", 1]],
  ["cL", ["mL", 10]], ["cl", ["mL", 10]], ["santilitre", ["mL", 10]],
  ["dL", ["mL", 100]], ["dl", ["mL", 100]], ["desilitre", ["mL", 100]],
  ["L", ["mL", 1000]], ["l", ["mL", 1000]], ["litre", ["mL", 1000]],
  ["Pa", ["Pa", 1]], ["kPa", ["Pa", 1000]],
]);
const sameUnit = new Set(["", "%", "°C", "°F", "gün", "hafta", "ay", "yıl", "km/sa", "m/s", "puan", "kişi", "oy"]);
function scaleOf(unit: string): [string, number] | undefined {
  const symbol = unit.replace(/ /gu, "");
  const lower = symbol.toLocaleLowerCase("tr");
  const word = /^(?:sn|dk|sa|saniye|dakika|saat|miligram|gram|kilogram|milimetre|santimetre|metre|kilometre|(?:mili|santi|desi)?litre|gün|hafta|ay|yıl|puan|kişi|oy)$/u.test(lower)
    ? lower : symbol;
  if (sameUnit.has(word)) return [word, 1];
  return scales.get(word);
}

// Kısa başlık ancak doğrudan o ölçü sorulursa yeterli. “Kalan süre”
// veya “süre sınırı” gibi nitelikli başlıkları “süre” ile birleştirme.
const shortDimensions = new Map([
  ["süre", "s"], ["hacim", "mL"], ["kütle", "mg"], ["basınç", "Pa"],
  ["uzunluk", "mm"], ["mesafe", "mm"], ["yükseklik", "mm"], ["derinlik", "mm"],
]);
function shortField(query: string, original: string) {
  const subject = query.replace(/^(?:.* )?(?:not(?:lar)?(?:ım)?da|notta|belge(?:ler)?(?:im)?de|kaynak(?:lar)?da|kaynakta|göre) /u, "");
  const match = /^([\p{L}]+)(?: nedir| kaç(?:tır| ([\p{L}]+))?)?$/u.exec(subject);
  if (!match) return null;
  const dimension = shortDimensions.get(match[1]);
  if (!dimension) return null;
  if (match[2]) {
    const unit = original.normalize("NFC").match(/([\p{L}]+)[^\p{L}]*$/u)?.[1];
    if (!unit || scaleOf(unit)?.[0] !== dimension) return null;
  }
  return match[1] + "|" + dimension;
}

function readMeasurement(line: string) {
  const match = measurement.exec(line.replace(/(?<=[\p{L}\d%])['’]?(?:dir|dır|dur|dür|tir|tır|tur|tür)(?=[.!]?$)/iu, ""));
  if (!match || (match[2] && match[4])) return null;
  const scale = scaleOf(match[2] ? "%" : match[4] ?? "");
  if (!scale) return null;
  const literal = match[3].replace(/ /gu, "").replace("−", "-").replace(",", ".");
  const [whole, fraction = ""] = literal.split(".");
  // 1.500 veya 1,500 hem ondalık hem de binlik ayracı olabilir.
  if (fraction.length === 3 && /^[+-]?[1-9]\d{0,2}$/u.test(whole)) return null;
  const [dimension, factor] = scale;
  // En çok dört ondalık hane. 0,29 kg ve 290 g kayan nokta hatasıyla ayrışmasın.
  const normalized = BigInt(whole + fraction.padEnd(4, "0")) * BigInt(factor);
  const value = (match[2] ?? "") + match[3].trim() + (match[4] ? " " + match[4] : "");
  return { label: key(match[1]), dimension, normalized, value, amount: Number(literal) };
}

export function sourceDisagreement<T extends Page>(question: string, pages: readonly T[]) {
  if (pages.length < 2) return null;
  const query = " " + key(question) + " ";
  const short = shortField(query.trim(), question);
  const byDocument = new Map<string, bigint>();
  type Quote = { page: T; value: string; amount: number };
  let shortConflict: { first: Quote; second: Quote } | null = null;
  const found = new Map<string, { quote: Quote; normalized: bigint }>();
  for (const page of pages) {
    if (!page.documentId?.trim() || !page.pageNumber || !Number.isSafeInteger(page.pageNumber) || page.pageNumber < 1) continue;
    for (const part of page.content.slice(0, 80000).split(/[\r\n\u2028\u2029]|(?<=[.!?])\s+/u)) {
      if (part.length > 120) continue;
      const measure = readMeasurement(part.trim().normalize("NFC").replace(/\s+/gu, " "));
      if (!measure) continue;
      const { label, dimension, normalized, value, amount } = measure;
      if (!query.includes(" " + label + " ")) continue;
      const field = label + "|" + dimension;
      if (!label.includes(" ")) {
        if (short !== field || !/[:=]/u.test(part)) continue;
        // Başka bir sayfada aynı kısa etiket başka bir deneyi gösterebilir.
        const id = page.documentId.trim();
        const recorded = byDocument.get(id);
        if (recorded !== undefined && recorded !== normalized) return null;
        byDocument.set(id, normalized);
      }
      const current = { page, value, amount };
      const prior = found.get(field);
      if (!prior) found.set(field, { quote: current, normalized });
      else if (prior.quote.page.documentId?.trim() !== page.documentId.trim() && prior.normalized !== normalized) {
        const conflict = { first: prior.quote, second: current };
        if (field !== short) return conflict;
        shortConflict ??= conflict;
      }
    }
  }
  return shortConflict;
}

export const CONFLICT_NOTICE = "İki kaynakta farklı değerler var. Bu notlara dayanarak hangisinin doğru olduğunu söyleyemem.";
