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

export const CONFLICT_NOTICE = "İki kaynakta farklı değerler var. Bu notlara dayanarak hangisinin doğru olduğunu söyleyemem.";
export const SLOPE_REFERENCE = {
  title: "OpenStax · College Algebra 2e · §4.1",
  url: "https://openstax.org/books/college-algebra-2e/pages/4-1-linear-functions",
  value: "Δy/Δx",
};
const formulaNotice = "Pay ve payda yer değiştirmiş. Eksenler farklı seçilmiş olabilir. Notundaki eksenleri doğrulayamıyorum.";

type Quote<T> = { page: T; value: string; amount?: number };
type Pair<T> = { first: Quote<T>; second: Quote<T>; notice: string; kind: "agreement" | "conflict" | "formula" };
const clarify = { kind: "clarify" as const, notice: "Hangi deneyi kastediyorsun? Deneyin adını veya sayfasını söyler misin?" };

function experiments(page: Page) {
  const labels = new Set<string>();
  for (const line of [page.documentName.replace(/\.pdf$/iu, ""), ...page.content.slice(0, 80000).split(/[\r\n]/u)]) {
    const match = /^(?:deney\s*[:#-]?\s*([a-z]|\d+)|([a-z]|\d+|birinci|ikinci|üçüncü)\.?\s+deney(?:i)?)(?=$|[\s:.,-])/u
      .exec(line.trim().toLocaleLowerCase("tr"));
    if (match) labels.add(match[1] ?? match[2]);
  }
  return [...labels].sort().join("|");
}

// Önce yalnız aynı başlığı ve fiziksel boyutu eşleştir. Sonraki bir
// sayfa ilk karşılaştırmayı belirsiz kılabileceğinden erken sonuç verme.
export function compareSourceFacts<T extends Page>(question: string, pages: readonly T[], supplement = false):
  Pair<T> | typeof clarify | { kind: "supplement"; first: Quote<T>; notice: string } | null {
  if (!pages.length) return null;
  const raw = key(question);
  const query = " " + raw.replace(/^.* değil /u, "") + " ";
  const short = shortField(query.trim(), question);
  const slope = / eğim(?:i|in)? /u.test(query) && !/(?:ters|değil|türev|eksenleri değiştir)/u.test(raw);
  type Entry = { quote: Quote<T>; normalized: bigint | string; context: string };
  const fields = new Map<string, Map<string, Entry>>();
  const ambiguous = new Set<string>();
  for (const page of pages) {
    const id = page.documentId?.trim();
    if (!id || !page.pageNumber || !Number.isSafeInteger(page.pageNumber) || page.pageNumber < 1) continue;
    const context = experiments(page);
    for (const part of page.content.slice(0, 80000).split(/[\r\n\u2028\u2029]|(?<=[.!?])\s+/u)) {
      if (part.length > 120) continue;
      const line = part.trim().normalize("NFC").replace(/\s+/gu, " ");
      const ratio = slope && /^(?:[Ee]ğim(?: formülü)?(?: *\(?m\)?)?|m) *[:=] *(?:m *= *)?(Δ[xy] *\/ *Δ[xy])[.]?$/u.exec(line)?.[1].replace(/ /gu, "");
      let field: string, entry: Entry;
      if (ratio === "Δx/Δy" || ratio === "Δy/Δx") {
        field = "slope";
        entry = { quote: { page, value: ratio }, normalized: ratio, context };
      } else {
        const measure = readMeasurement(line);
        if (!measure || !query.includes(" " + measure.label + " ")) continue;
        const { label, dimension, normalized, value, amount } = measure;
        field = label + "|" + dimension;
        if (!label.includes(" ") && (short !== field || !/[:=]/u.test(part))) continue;
        entry = { quote: { page, value, amount }, normalized, context };
      }
      const group = fields.get(field) ?? new Map<string, Entry>();
      const prior = group.get(id);
      if (context.includes("|") || (prior && (prior.normalized !== entry.normalized || prior.context !== context))) ambiguous.add(field);
      group.set(id, entry);
      fields.set(field, group);
    }
  }
  if (fields.size !== 1) return null;
  const [field, group] = [...fields][0];
  const entries = [...group.values()];
  if (ambiguous.has(field) || new Set(entries.map(e => e.context)).size > 1) return field === "slope" ? null : clarify;
  const first = entries[0];
  const other = entries.find(e => e.normalized !== first.normalized);
  if (other) return { kind: field === "slope" ? "formula" : "conflict",
    first: first.quote, second: other.quote, notice: field === "slope" ? formulaNotice : CONFLICT_NOTICE };
  // Bir öğrenci dosyası, adına veya yazarı hakkındaki iddiaya dayanarak
  // güvenilir ek kaynak sayılmaz. Kaynak kısıtında bu dal hiç kullanılmaz.
  const restrictsSources = / (?:sadece|yalnızca|yalnız|tek kaynak|istemiyorum|hariç|kullanma\p{L}*|yararlanma\p{L}*|bakma\p{L}*|karşılaştırma\p{L}*) /u.test(" " + raw + " ");
  if (supplement && !restrictsSources && field === "slope" && first.normalized !== SLOPE_REFERENCE.value &&
      /(?:ek kaynak|güvenilir kaynak|karşılaştır|kontrol et)/u.test(query)) {
    return { kind: "supplement", first: first.quote, notice: formulaNotice };
  }
  if (entries.length > 1 && raw.includes(" değil ") && field !== "slope") {
    return { kind: "agreement", first: first.quote, second: entries[1].quote, notice: "İki notta da ölçüm aynı. " + first.quote.value + "." };
  }
  return null;
}

export function sourceDisagreement<T extends Page>(question: string, pages: readonly T[]) {
  const result = compareSourceFacts(question, pages);
  return result?.kind === "conflict" || result?.kind === "formula" ? result : null;
}
