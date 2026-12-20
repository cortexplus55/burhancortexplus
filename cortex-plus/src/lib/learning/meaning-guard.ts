import { numericContextApproval, provesNumericPair } from "./meaning-numeric-context";
import { sameTurkishPolarity, contradictsTurkishPolarity } from "./meaning-polarity";
import { spokenNumber } from "./number-response";

const english = "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty".split(" ");
const units: Record<string, string> = {
  metre: "m", kilometre: "km", santimetre: "cm", santim: "cm", milimetre: "mm", kilogram: "kg", gram: "g",
  saniye: "s", litre: "L", mililitre: "mL", volt: "V", watt: "W", amper: "A",
  miligram: "mg", ohm: "Ω", pascal: "Pa", joule: "J", newton: "N", kelvin: "K",
  lira: "TL", liraya: "TL",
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
  const named = word.replace(/(?:dır|dir|dur|dür|tır|tir|tur|tür)$/u, "");
  const symbol = named.replace(/(?:kare|küp|s)$/u, "");
  if (Object.hasOwn(units, symbol)) {
    const suffix = named.endsWith("kare") ? "²" : named.endsWith("küp") ? "³" : "";
    const denominator = (t[2] ?? "").toLocaleLowerCase("tr");
    const rate = t[1] === "/" ? "/" + (Object.hasOwn(units, denominator) ? units[denominator] : t[2] ?? "") : "";
    return units[symbol] + suffix + rate;
  }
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
    // N one-unit tiles represent N square units. Bind size, dimension and
    // shape together. Never treat a length or multi-unit tile as a unit area.
    const pieces = tokens.slice(i + 1, i + 5).join(" ").toLocaleLowerCase("tr")
      .match(/^(?:tane|adet) bir ((?:mili|santi|kilo)?metre)(karelik kare|küplük küp)$/u);
    const unit = pieces ? units[pieces[1]] + (pieces[2] === "karelik kare" ? "²" : "³")
      : measurement(tokens.slice(i + 1, i + 4), question);
    values.push((tokens[i-1] === "%" ? "%" : "") + value + "/" + unit);
    if (pieces) i += 4;
  }
  return values;
}

// Secondary guards for model-supported paraphrases. A number or linguistic
// pattern alone never establishes a match. All annotations come from the server.
type ClaimContext = { point: string; student: string; source: string; criterion: string; quote: string };

function phraseAt(text: string, fragment: string): string {
  const at = text.indexOf(fragment);
  if (at < 0) return "";
  const prior = text.slice(0, at).split(/[.!?;]\s+/u).at(-1) ?? "";
  // A quote can include the sentence terminator. Do not append the next
  // sentence and accidentally bind its negation or actor to this one.
  const tail = text.slice(at + fragment.length);
  const endsHere = /[.!?;]$/u.test(fragment) && /^(?:\s|$)/u.test(tail);
  const next = endsHere ? "" : tail.split(/[.!?;](?:\s|$)/u)[0];
  return prior + fragment + next;
}

export function containsEvidence(text: string, part: string) {
  let at = text.indexOf(part);
  const word = /[\p{L}\p{M}\d]/u;
  while (at >= 0) {
    const before = text[at - 1] ?? "", after = text[at + part.length] ?? "";
    const pos = at + part.length;
    const cutStart = /^\d/u.test(part) && (/[+−%⁻-]/u.test(before) || /\d[.,]$/u.test(text.slice(Math.max(at-2, 0), at)));
    const cutEnd = /\d$/u.test(part) && /^(?:[.,]\d|[%²³°]|\s+(?:kg|mm|cm|m|km|mW|MW|g|ml|mL|L|s|ms|Hz)\b)/u.test(text.slice(pos));
    if (!cutStart && !cutEnd && !(word.test(before) && word.test(part[0])) && !(word.test(after) && word.test(part[part.length - 1]))) return true;
    at = text.indexOf(part, at + 1);
  }
  return false;
}

// If two places are explicitly ordered, "already happened at B when
// it happens at A" puts B first. Do not let word overlap reverse time.
function conflictsWithOrder(key: string, text: string) {
  const lower = (s: string) => s.replace(/[’]/gu, "'").toLocaleLowerCase("tr");
  const order = lower(key).match(/(\p{L}+)'[dt][ae]\s+.+?\s+(\p{L}+)'[dt][ae]n\s+(önce|sonra)(?:\s|$)/u);
  if (!order || order[1] === order[2]) return false;
  const [a,b] = order[3] === "önce" ? [order[1], order[2]] : [order[2], order[1]];
  const claim = lower(text).match(/(\p{L}+)'[dt][ae]\s+[^.!?;]*?ken[, ]+(\p{L}+)'[dt][ae]\s+([^.!?;]+)/u);
  if (!claim) return false;
  const already = /(?:çoktan|daha önce|önceden)\s+(?:\p{L}+\s+){0,3}(?:geçti|geçmiş|oldu|olmuş|bitmiş|bitti|başladı|başlamış|gerçekleşti|gerçekleşmiş)/u;
  const notYet = /henüz\s+(?:\p{L}+\s+){0,3}\p{L}*m[ae](?:mış|miş|dı|di)/u;
  return (claim[1] === a && claim[2] === b && already.test(claim[3])) ||
    (claim[1] === b && claim[2] === a && notYet.test(claim[3]));
}

// In a paired explanation bind the ordinal to the cited source clause.
// An adverb can stand for absent output only if the full clause is consistent.
function consistentRoles(ctx: ClaimContext) {
  const { quote, source, student, criterion } = ctx;
  const sentence = phraseAt(student, quote);
  const order = (s: string) => s.match(/\b(first|second|third|fourth)\b/iu)?.[0]?.toLowerCase();
  const left = order(sentence);
  if (!left) return true;
  const fromQuote = source.indexOf(criterion) === source.lastIndexOf(criterion) ? order(phraseAt(source, criterion)) : undefined;
  if (fromQuote && fromQuote !== left) return false;
  // A verbatim rubric quote can omit the ordinal. Use independent, distinctive
  // words to bind it to the matching clause, never the learner's sentence order.
  const terms = (line: string) => new Set(line.toLowerCase().match(/[a-z]{4,}/gu) ?? []);
  const clauses = source.split(/[.!?;]\s+/u).filter(c => order(c));
  if (clauses.length < 2) return !order(criterion) || order(criterion) === left;
  const target = terms(ctx.point);
  const ranked = clauses.map(line => ({
    role: order(line), weight: [...terms(line)].filter(w => target.has(w)).length,
  })).sort((a,b) => b.weight - a.weight);
  if (ranked[0].weight > ranked[1].weight) return ranked[0].role === left;
  return fromQuote === left;
}

function equivalentPolarity(answer: string, key: string, ctx: ClaimContext) {
  const sentence = phraseAt(ctx.student, answer);
  if (/\bwithout\s+(?:displaying|printing|showing|outputting)\b/iu.test(key)) {
    return /\b(?:quietly|silently)\b/iu.test(answer) &&
      /\b(?:stores?|assigns?|puts?|saves?|writes?|returns?)\b/iu.test(answer) &&
      !/\b(?:prints?|shows?|displays?|outputs?|screen|console|not|never|nothing|none|no|without)\b|n['’]t\b/iu.test(sentence);
  }
  if (/\b(?:optional|unnecessary)\b/iu.test(key)) {
    return /\b(?:can|may|allowed to)\b.+\bwithout\b/iu.test(answer) &&
      !/\b(?:not|never|cannot|unless|must|required)\b|n['’]t\b/iu.test(sentence);
  }
  const k = key.toLocaleLowerCase("tr"), a = answer.toLocaleLowerCase("tr").replace(/[’]/gu, "'");
  // Uncertainty expressed as absence of certainty, never as impossibility.
  if (/(?:olasılık|ihtimal|tahmin)/u.test(k)) {
    return /(?:emin değil|kesin değil)/u.test(a) && !/(?:imkânsız|olanaksız|mümkün değil)/u.test(a);
  }
  // "Every multiple is even" and "there are no odd multiples" agree
  // only when both claims refer to the very same integer divisor.
  const divisor = k.match(/(?:^|\s)(\d+)['’]?(?:e|a) tam bölün/u)?.[1];
  if (!divisor || !k.includes("her ") || !k.includes("çift") || !/^\d+['’]?(?:ın|in|un|ün) katları/u.test(a)) return false;
  return Number.isSafeInteger(+divisor) && +divisor > 0 && +divisor % 2 === 0 &&
    a.startsWith(divisor + "'") && /^\d+'(?:ın|in|un|ün) katları arasında tek (?:sayı )?(?:bulamazsın|yoktur|yok|olmaz)[.!]?$/u.test(a);
}

// A counterexample may introduce a new integer. Verify it by division
// rather than trusting the model or ignoring additional numbers.
function validCounterexample(answer: string, key: string, question: string) {
  const k = key.toLocaleLowerCase("tr");
  const requirement = k.match(/(\d+)['’]?(?:e|a) tam bölünmeyen (çift|tek) (?:bir )?(?:tam )?sayı/u);
  if (!requirement || !/(?:örnek|göster)/u.test(k + " " + question.toLocaleLowerCase("tr"))) return false;
  const reply = answer.toLocaleLowerCase("tr").replace(/[’]/gu, "'").trim();
  const example = reply.match(/^(?:(?:mesela|örneğin|örnek)[:,]?\s+)?(-?\d+) (çift|tek)(?:tir)?[,]? (?:ama |fakat )?(\d+)'?(?:e|a) (?:bölünce kalan var|tam bölünmüyor|tam bölünmez)(?:[.!]?|[.] (?:demek ki |yani )?(?:çiftlik|teklik) tek başına (?:yetmiyor|yetmez))$/u);
  if (!example || example[2] !== requirement[2] || example[3] !== requirement[1]) return false;
  const n = Number(example[1]), divisor = Number(example[3]);
  return Number.isSafeInteger(n) && Number.isSafeInteger(divisor) && divisor > 0 &&
    Math.abs(n % 2) === (requirement[2] === "çift" ? 0 : 1) && n % divisor !== 0;
}

// Only normalize inflections of known numbers, never strip arbitrary stems.
// The ordinary numerical exercise parser does not see these substitutions.
function inflectedNumeral(word: string) {
  const base = word.toLocaleLowerCase("tr");
  const counted = base.match(/^(bir|iki|üç|dörd|beş|altı|yedi|sekiz|dokuz|on|yirmi|otuz|kırk|elli|altmış|yetmiş|seksen|doksan|yüz|bin)(?:[ıiuü]?n[ae]|[ıiuü]?n[ıiuü])$/u);
  if (counted) return counted[1] === "dörd" ? "dört" : counted[1];
  const denomination = base.match(/^(on|yirmi|elli|yüz|bin)(?:lık|lik|luk|lük)$/u);
  return denomination?.[1] ?? word;
}

// Some free-text claims are independently checkable. In this path parse the
// entire answer, never just its numerals. Unrecognized forms stay ungraded.
function countOf(text: string) {
  const normalized = spokenNumber(text.split(" ").map(inflectedNumeral).join(" "));
  return /^\d+$/u.test(normalized) && Number.isSafeInteger(Number(normalized)) ? Number(normalized) : NaN;
}

function provesChange(answer: string, point: string, question: string) {
  // Verify the before/after count against a fixed budget. Do not infer the
  // requested object or the direction of a change from a number alone.
  if (/(?:yüzde|oran|%|farkı|açıkla ve|ayrıca)/u.test(question + " " + point)) return false;
  const target = point.match(/^(\d+) (?:liranın|lirayla|tl ile) önce (\d+) sonra (\d+) (\p{L}+)(?: |$)/u);
  if (!/(?:azaldı|düştü|arttı|yükseldi)(?:ğını|ğünü)(?: (?:gösterir|ifade eder|belirtir|açıklar))?$/u.test(point)) return false;
  if (!target || !question.replace(/[?]/gu, "").split(" ").includes(target[4]) || !containsEvidence(question, target[1]) ||
      !point.includes("satın alma") || !/önce.*sonra/u.test(question)) return false;
  const prices = question.match(/(\d+) liradan (\d+) liraya/u);
  if (!prices || (question.match(/\d+/gu) ?? []).length !== 3) return false;
  const [amount, before, after] = target.slice(1, 4).map(Number);
  const [was, now] = prices.slice(1).map(Number);
  if (![amount, before, after, was, now].every(n => n > 0 && Number.isSafeInteger(n)) ||
      Math.floor(amount / was) !== before || Math.floor(amount / now) !== after || before === after) return false;
  const loss = before > after;
  if (!(loss ? /azaldı|düştü/u : /arttı|yükseldi/u).test(point)) return false;
  const parts = answer.match(/^(?:eskiden|önce|başta) ([\p{L}\d ]{1,36}?) (\p{L}+) (?:alabiliyordum|alıyordum|alırdım) (?:şimdi|artık|sonra) aynı ([\p{L}\d ]{1,26}?) (?:ancak |sadece )?(\p{L}+|\d+) (?:yetiyor|yeter) ([\p{L}\d ]{1,32}?) (\p{L}+) (kaybettim|eksildi|kazandım|arttı)$/u);
  if (!parts || !["tane", "adet", target[4]].includes(parts[2]) || parts[6] !== target[4]) return false;
  if (!/(?:lık|lik|luk|lük| lira)$/u.test(parts[3])) return false;
  return countOf(parts[1]) === before && countOf(parts[3].replace(/ lira$/u, "")) === amount &&
    countOf(parts[4]) === after && countOf(parts[5]) === Math.abs(before - after) &&
    /^(?:kaybettim|eksildi)$/u.test(parts[7]) === loss;
}

function provesImplication(answer: string, points: string[], question: string) {
  const universal = points.find(p => p.includes("her ") && p.includes("çift"));
  const exception = points.find(p => p.includes("tam bölünmeyen çift"));
  if (!universal || !exception || !/(?:ifade eder|belirtir|açıklar|gösterir)$/u.test(universal) ||
      !/(?:göstererek açıklar|örnek verir|gösterir)$/u.test(exception) || universal === exception || !question.includes("örnek")) return false;
  const required = universal.match(/^(\d+)'(?:e|a) tam bölünebilen her (?:tam )?sayının çift olması/u)?.[1];
  if (!required || !(Number(required) > 0) || !Number.isSafeInteger(Number(required)) ||
      Number(required) % 2 || !containsEvidence(exception, required + "'") || !containsEvidence(question, required + "'")) return false;
  const universalClaim = answer.match(/(\d+)'(?:ın|in|un|ün) katları arasında tek (?:sayı )?(?:yoktur|yok|olmaz|bulamazsın)$/u);
  if (universalClaim?.[1] !== required) return false;
  const clauses = answer.slice(0, universalClaim.index).trim().replace(/(?:yine de|ancak|fakat)$/u, "").trim();
  const example = clauses.replace(/(?: (?:demek ki|yani|bu yüzden))? çiftlik (?:tek başına )?(?:yetmiyor|yetmez|yeterli değildir)$/u, "");
  return validCounterexample(example, exception, question);
}

export function provesDerivation(text: string, points: string[], prompt: string) {
  if (provesNumericPair(text, points, prompt)) return true;
  if (points.some(p => /[.!?;]\s+\S/u.test(p))) return false;
  if (!/\d/u.test(prompt) || !points.every(p => /\d/u.test(p)) || text.length > 480) return false;
  const normalize = (s: string) => s.normalize("NFC").toLocaleLowerCase("tr")
    .replace(/’/gu, "'").replace(/[,.!](?=\s|$)/gu, " ").replace(/\s+/gu, " ").trim();
  const answer = normalize(text), question = normalize(prompt);
  if (points.length === 2) return provesImplication(answer, points.map(normalize), question);
  return points.length === 1 && provesChange(answer, normalize(points[0]), question);
}

// A model must not bless a bare swap of roles, a changed measurement or an added denial.
export function safeApproval(answer: string, point: string, question = "", context?: ClaimContext): boolean {
  const tokenize = (s: string) => s.normalize("NFC").replace(/−/gu, "-").replace(/[’]/gu, "'")
    .replace(/(\d),(?=\d)/gu, "$1.").match(/[+-]?\d+(?:\.\d+)?|[\p{L}\p{M}]+|[<>→←=±×÷%°²³₺$€/]/gu) ?? [];
  const key = tokenize(point);
  const got = tokenize(answer);
  const fold = (a: string[]) => a.map(s => s.toLocaleLowerCase("tr"));
  const k = fold(key), g = fold(got);
  if ((key.some(w => /[0-9]/u.test(w))) && /(?:^|\s)(?:eksi|minus)\s+\d/iu.test(answer) && !/(?:eksi|minus)/iu.test(point)) return false;
  const denial = (a: string[]) => a.some(s => /^(?:değil\p{L}*|yok|asla|not|never|no|without|\p{L}+(?:m[ae]z(?:s[ıiuü]n)?|m[ıiuü]yor|ma(?:dığı\p{L}*|yız)|me(?:diği\p{L}*|yiz)))$/u.test(s));
  if (conflictsWithOrder(point, context?.student ?? answer) || (context && !consistentRoles(context))) return false;
  if (context) {
    const decision = numericContextApproval(answer, point, question, context.student);
    if (decision !== undefined) return decision;
  }
  if (context && /tam bölünmeyen (?:çift|tek) (?:bir )?(?:tam )?sayı/u.test(point)) {
    return validCounterexample(answer, point, question);
  }
  if (context && /tam bölün/u.test(point) && k.includes("çift") && g.includes("tek") && g.includes("katları")) {
    return equivalentPolarity(answer, point, context);
  }
  if (contradictsTurkishPolarity(answer, point)) return false;
  if (denial(g) !== denial(k) && !(context && (equivalentPolarity(answer, point, context) || sameTurkishPolarity(answer, point, question, context)))) return false;
  if (k.length === g.length && k.length >= 2) {
    const changed = k.filter((s, i) => g[i] !== s);
    if (!changed.length && key.some((s, i) => s !== got[i] && (/^[A-Za-z]$|[A-Z].*[A-Z]|[a-z][A-Z]/u.test(s) || /\d/u.test(key[i-1] ?? "")))) return false;
    if (changed.length && [...k].sort().join(" ") === [...g].sort().join(" ")) return false;
    if (changed.length === 1 && g[0] !== k[0] && k.length >= 2) return false;
  }
  const direction = (terms: string[]) => terms.flatMap(term =>
    /^(?:artar|artıyor|yükselir|yükseliyor|artış|increases?|increasing|rises?|rising|higher)$/u.test(term) ? [1] :
    /^(?:azalır|azalıyor|düşer|düşüyor|azalma|düşüş|decreases?|decreasing|falls?|falling|lower)$/u.test(term) ? [-1] : []);
  // "Birim başına daha çok nesne düşer" bir paylaştırma ifadesidir.
  // Artış/azalışı "düşer" değil, aynı birime bağlanan karşılaştırma belirler.
  const share = /^(?:her (\p{L}{2,}?)y?[ae]|(?:her )?(\p{L}+) başına) daha (çok|fazla|az) (\p{L}+) düşer$/u.exec(g.join(" "));
  const left = direction(k);
  let right = direction(g);
  if (share && left.length === 1) {
    const per = (share[1] || share[2]) + " başına " + share[4];
    if (!context || !containsEvidence(question.toLocaleLowerCase("tr"), per)) return false;
    right = [share[3] === "az" ? -1 : 1];
  }
  if (left.length === 1 && right.length === 1 && left[0] !== right[0]) return false;
  // A written measure is also binding. Plain noun phrases such as "bir örnek"
  // cannot introduce an extra required number.
  const digits = quantities(key, question);
  const written = digits.length ? [] : quantities(key, question, true);
  const required = written.some(v => !v.endsWith("/")) ? written : digits;
  if (required.length && required.join("|") !== quantities(got, question, !/\d/u.test(answer)).join("|")) {
    return !!context && provesDerivation(context.student, [point], question);
  }
  return true;
}
