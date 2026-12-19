import { spokenNumber } from "./number-response";

const english = "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty".split(" ");
const units: Record<string, string> = {
  metre: "m", kilometre: "km", santimetre: "cm", milimetre: "mm", kilogram: "kg", gram: "g",
  saniye: "s", litre: "L", mililitre: "mL", volt: "V", watt: "W", amper: "A",
  meter: "m", centimeter: "cm", millimeter: "mm", kilometer: "km", second: "s", liter: "L",
};

// Keep SI prefix case, powers and rates. A bare "degree" inherits a scale only from the question.
function measurement(t: string[], question: string) {
  const first = t[0] ?? "";
  const word = first.toLocaleLowerCase("tr").replace(/(?:lik|lık|luk|lük)$/u, "");
  if (first === "°") return first + (/^[CFK]$/u.test(t[1] ?? "") ? t[1] : "");
  if (/^(?:derece(?:de|dir)?|degrees?)$/u.test(word)) {
    if (/^(?:celsius|santigrat)$/iu.test(t[1] ?? "")) return "°C";
    if (/^fahrenheit$/iu.test(t[1] ?? "")) return "°F";
    return /(?:santigrat|celsius|°C)/iu.test(question) && !/(?:fahrenheit|°F)/iu.test(question) ? "°C" : "°";
  }
  const symbol = word.replace(/(?:kare|küp|s)$/u, "");
  if (Object.hasOwn(units, symbol)) return units[symbol] + (word.endsWith("kare") ? "²" : word.endsWith("küp") ? "³" : "");
  // Do not treat every following word as a unit. Prefixes are case-sensitive.
  if (!/^(?:[qrzyafpnµμmcdhkMGTPEZYRQ]?(?:m|s|g|A|K|mol|cd|Hz|N|Pa|J|W|C|V|F|Ω|S|Wb|T|H|Bq|Gy|Sv|kat|L|l|B|bit)|min|h|rad|sr|kWh|TL|USD|EUR|TRY|[%₺$€])$/u.test(first)) return "";
  return first + (/^[²³]$/u.test(t[1] ?? "") ? t[1] : t[1] === "/" ? "/" + (t[2] ?? "") : "");
}

function quantities(tokens: string[], question: string, allowWords = false) {
  const values: string[] = [];
  for (let i = 0; i < tokens.length; i++) {
    let value = tokens[i];
    if (!/^[+-]?\d/u.test(value)) {
      if (!allowWords) continue;
      const englishNumber = english.indexOf(value.toLowerCase());
      if (englishNumber >= 0) value = String(englishNumber);
      else {
        const phrase = tokens.slice(i, i + 10);
        const parsed = spokenNumber(phrase.join(" ")).split(" ");
        if (!/^-?\d/u.test(parsed[0])) continue;
        value = parsed[0];
        i += phrase.length - parsed.length;
      }
    }
    values.push((tokens[i-1] === "%" ? "%" : "") + value + "/" + measurement(tokens.slice(i+1, i+4), question));
  }
  return values;
}

// A model must not bless a bare swap of roles, a changed measurement or an added denial.
export function safeApproval(answer: string, point: string, question = ""): boolean {
  const tokenize = (s: string) => s.normalize("NFC").replace(/−/gu, "-").replace(/[’]/gu, "'")
    .replace(/(\d),(?=\d)/gu, "$1.").match(/[+-]?\d+(?:\.\d+)?|[\p{L}\p{M}]+|[<>→←=±×÷%°²³₺$€/]/gu) ?? [];
  const key = tokenize(point);
  const got = tokenize(answer);
  const fold = (a: string[]) => a.map(s => s.toLocaleLowerCase("tr"));
  const k = fold(key), g = fold(got);
  const denial = (a: string[]) => a.some(s => /^(?:değil\p{L}*|yok|asla|not|never|no|without|\p{L}+(?:m[ae]z(?:s[ıiuü]n)?|m[ıiuü]yor|ma(?:dığı\p{L}*|yız)|me(?:diği\p{L}*|yiz)))$/u.test(s));
  if (denial(g) !== denial(k)) return false;
  if (k.length === g.length && k.length >= 2) {
    const changed = k.filter((s, i) => g[i] !== s);
    if (!changed.length && key.some((s, i) => s !== got[i] && (/^[A-Za-z]$|[A-Z].*[A-Z]|[a-z][A-Z]/u.test(s) || /\d/u.test(key[i-1] ?? "")))) return false;
    if (changed.length && [...k].sort().join(" ") === [...g].sort().join(" ")) return false;
    if (changed.length === 1 && g[0] !== k[0] && k.length >= 2) return false;
  }
  const direction = (terms: string[]) => terms.flatMap(term =>
    /^(?:artar|artıyor|yükselir|yükseliyor|artış|increases?|increasing|rises?|rising|higher)$/u.test(term) ? [1] :
    /^(?:azalır|azalıyor|düşer|düşüyor|azalma|düşüş|decreases?|decreasing|falls?|falling|lower)$/u.test(term) ? [-1] : []);
  const left = direction(k), right = direction(g);
  if (left.length === 1 && right.length === 1 && left[0] !== right[0]) return false;
  const required = quantities(key, question);
  if (required.length && required.join("|") !== quantities(got, question, !/\d/u.test(answer)).join("|")) return false;
  return true;
}
