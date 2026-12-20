import { powerValue } from "./exponent-key";

type NumberResponse = { kind: "value"; value: string; reasoning?: string } | { kind: "clarify" };
const ones = ["sıfır", "bir", "iki", "üç", "dört", "beş", "altı", "yedi", "sekiz", "dokuz"];
const tens = ["", "on", "yirmi", "otuz", "kırk", "elli", "altmış", "yetmiş", "seksen", "doksan"];
const scalar = /^([+-]?\d+(?:[.,]\d+)?)(.*)$/u;

/** Sohbette ve derste aynı ondalık değeri ara. Number'a dönüştürmek son basamakları yuvarlayabilir. */
export function decimalKey(raw: string): string | null {
  const value = raw.trim().replace(/−/gu, "-").replace(",", ".");
  if (!/^[+-]?\d+(?:\.\d+)?$/u.test(value) || !Number.isFinite(Number(value))) return null;
  const [whole, fraction = ""] = value.replace(/^\+/, "").split(".");
  const key = whole.replace(/^(-?)0+(?=\d)/, "$1") + "." + fraction.replace(/0+$/, "");
  return key === "-0." ? "0." : key;
}

/** m/s ile m / s aynıdır. m s ile ms ve mW ile MW farklı birimlerdir. */
export function unitKey(raw: string) {
  return raw.normalize("NFC").trim().replace(/\s+/gu, " ").replace(/ *\/ */gu, "/");
}

/** Yalnız baştaki tek sayı öbeğini tüket. Kalan sözler birim denetiminden geçer. */
export function spokenNumber(input: string): string {
  const parts = input.split(" ");
  const words = parts.map((word) => word.toLocaleLowerCase("tr"));
  const negative = words[0] === "eksi";
  let i = negative || words[0] === "artı" ? 1 : 0;
  function group(): number {
    let n = 0;
    const multiplier = ones.indexOf(words[i]);
    if (words[i] === "yüz" || (multiplier > 0 && words[i + 1] === "yüz")) {
      n = 100 * Math.max(1, multiplier);
      i += multiplier > 0 ? 2 : 1;
    }
    const ten = tens.indexOf(words[i]);
    if (ten > 0) { n += 10 * ten; i += 1; }
    const digit = ones.indexOf(words[i]);
    if (digit > 0) { n += digit; i += 1; }
    return n;
  }
  let number = group();
  if (words[i] === "bin") {
    i += 1;
    number = 1000 * (number || 1) + group();
  } else if (!number) {
    if (words[i] !== "sıfır") return input;
    i += 1;
  }
  let fraction = "";
  if (words[i] === "virgül") {
    i += 1;
    if (tens.indexOf(words[i]) > 0) fraction = String(group());
    else while (ones.includes(words[i])) { fraction += ones.indexOf(words[i]); i += 1; }
    if (!fraction) return input;
  }
  return [`${negative ? "-" : ""}${number}${fraction ? "." + fraction : ""}`, ...parts.slice(i)].join(" ");
}

/** Birimsiz anahtarda yalnız sorunun istediği nesne doğrudan eklenebilir. */
function askedQuantity(prompt: string, tail: string): boolean {
  if (!/^\p{L}+(?: \p{L}+){0,3}$/u.test(tail)) return false;
  const question = " " + unitKey(prompt).replace(/[^\p{L}\p{N}/·]+/gu, " ") + " ";
  return question.split(/ (?:kaç|how many|how much) /iu).slice(1)
    .some(part => {
      const target = part.slice(0, tail.length);
      if (part[tail.length] !== " ") return false;
      if (target === tail) return true;
      // "Kitap" ve "kitap" eşdeğerdir. Kısa simgeler söz konusuysa büyük/küçük harfi koru.
      return tail.split(" ").every(word => word.length > 3) &&
        target.toLocaleLowerCase("tr") === tail.toLocaleLowerCase("tr");
    });
}

/** Gerekçe ayrı denetlenir. Bir cümlede geçen ilk rakam tek başına yanıt sayılmaz. */
export function parseNumberResponse(text: string, expected: string, prompt: string): NumberResponse {
  const unclear = { kind: "clarify" } as const;
  if (!text || text.length > 2000 || !expected.trim() || /[?？]/u.test(text)) return unclear;
  const clean = (s: string) => s.normalize("NFC").replace(/−/gu, "-").replace(/\s+/g, " ").trim().replace(/\.$/, "").trim();
  const key = clean(expected);
  const parts = clean(text).split(/(?:[,;.] *| +)(?:çünkü|because)(?: |$)/iu);
  const reasoning = parts[1]?.trim();
  if (parts.length > 2 || (parts.length === 2 && !reasoning)) return unclear;
  if (reasoning && /(?:^| )(?:bilmiyorum|sanırım|belki|galiba|olabilir|emin değilim|maybe)(?: |$)/iu.test(reasoning)) return unclear;
  const result = (value: string): NumberResponse => reasoning ? { kind: "value", value, reasoning } : { kind: "value", value };
  const raw = parts[0].trim().replace(/^(?:cevap|yanıt|sonuç|answer)(?: *: *| +)/iu, "").replace(/ (?:gerekir|olur|eder)$/iu, "");
  if (!raw) return unclear;
  if (raw === key) return result(raw);

  const percent = /^yüzde /iu.test(raw) || raw.startsWith("%");
  const valueText = raw.replace(/^(?:yüzde |%\s*)/iu, "");
  const parsed = scalar.test(valueText) ? valueText : spokenNumber(valueText);
  if (key.startsWith("%") || percent) {
    if (!percent || !key.startsWith("%") || !/^[+-]?\d+(?:[.,]\d+)?$/u.test(parsed)) return unclear;
    return result("%" + parsed);
  }
  const input = key.startsWith("+") ? parsed : parsed.replace(/^\+/, "");
  // Üslü ifadeyi sayı ve birim diye parçalama. Sayısal değerini mevcut puanlayıcı karşılaştırır.
  if (/[⁰¹²³⁴⁵⁶⁷⁸⁹]/u.test(input + key)) {
    const scalarOrPower = (s: string) => powerValue(s) != null || /^[+-]?\d+[.,]\d+$/u.test(s);
    if (scalarOrPower(input) && scalarOrPower(key)) return result(input);
  }
  const given = input.match(scalar);
  const wanted = key.match(scalar);
  if (!given || !wanted || !Number.isFinite(Number(given[1].replace(",", ".")))) return unclear;
  const tail = given[2].trim();
  const unit = wanted[2].trim();
  // Bir kesrin payını veya üslü ifadenin tabanını birimsiz kısmi yanıt sanma.
  if (unit && !/^[\p{L}°%₺$€μ]/u.test(unit)) return unclear;
  if (!tail || (!unit && askedQuantity(prompt, tail))) return result(given[1]);
  const unitNames: Record<string, string> = {
    metre: "m", kilometre: "km", santimetre: "cm", santim: "cm", milimetre: "mm", kilogram: "kg", gram: "g",
    metrekare: "m²", santimetrekare: "cm²", metreküp: "m³", santimetreküp: "cm³",
    saniye: "s", milisaniye: "ms", litre: "L", mililitre: "mL", volt: "V", watt: "W", amper: "A",
  };
  if (unit && unitNames[tail.toLocaleLowerCase("tr")] === unit) return result(given[1] + " " + unit);
  if (unit && unitKey(tail) === unitKey(unit)) return result(input);
  return unclear;
}

/** Yalnız anahtarda yazılı gerekçeyi veya iki miktarın da aynı çarpanını kanıtlayan işlemi onayla. */
export function supportedReason(reason: string, prompt: string, expected: string, explanation: string): boolean {
  const fold = (s: string) => s.trim().replace(/\.$/, "").toLocaleLowerCase("tr").replace(/\s+/g, " ");
  if (fold(reason) === fold(explanation)) return true;
  const match = fold(reason).match(/^(?:ikisini de|her ikisini de|iki miktarı da) ([\p{L}\d ]+?)(?:['’ ]?y?(?:le|la)| ile) çarptım$/u);
  if (!match) return false;
  const factor = Number(spokenNumber(match[1].trim()));
  const data = prompt.match(/[-+−]?\d+(?:[.,]\d+)?/gu)?.map(s => Number(s.replace(",", "."))) ?? [];
  const answer = Number(expected.replace(",", "."));
  return data.length === 3 && data.every(x => x > 0 && Number.isFinite(x)) &&
    factor > 0 && Number.isSafeInteger(factor) && Number.isFinite(answer) &&
    data[0] * factor === data[2] && data[1] * factor === answer;
}
