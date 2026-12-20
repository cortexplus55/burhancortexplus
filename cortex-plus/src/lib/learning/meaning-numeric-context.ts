import { spokenNumber } from "./number-response";

// Two independently named quantities. Only consume *whole* claims, never
// numbers pulled out of arbitrary sentences by the model.
const clean = (s: string) => s.normalize("NFC").toLocaleLowerCase("tr")
  .replace(/\s+/gu, " ").trim().replace(/[.,!]$/u, "").trim();
const clauses = (s: string) => clean(s).split(/(?:[,;.] (?:ve )?| ve )/u);
function cardinal(phrase: string) {
  const n = spokenNumber(phrase);
  return /^(?:0|[1-9]\d{0,8})$/u.test(n) ? Number(n) : NaN;
}

function groupValue(claim: string, role: string, question: string) {
  if (role === "count") {
    // "bir" is the article of the group, only in this exact construction.
    const count = claim.match(/^(?:(?:toplam|birlikte) )?(.+?) (?:kişi|kişilik (?:bir )?grup)(?: olur| eder| var)?$/u);
    return count ? cardinal(count[1]) : NaN;
  }
  const mean = claim.match(/^(?:(?:birleşik|genel|yeni) )?ortalama(?: puan)?( yine)? (.+?)(?: puan)?(?: olur| eder)?$/u);
  if (!mean) return NaN;
  const value = cardinal(mean[2]);
  if (mean[1] && question.match(/(?:ayrı ayrı|ortalaması|ortalama puanı) (\d+)(?=\s|[.!?])/u)?.[1] !== String(value)) return NaN;
  return value;
}

const mm = new Map([["mm", 1], ["cm", 10], ["m", 1000], ["km", 1000000]]);
const lengths = new Map([["milimetre", "mm"], ["santimetre", "cm"], ["santim", "cm"], ["metre", "m"], ["kilometre", "km"]]);
// Do not case-fold a different SI symbol (e.g. Mm) into a length unit here.
const lowerUnit = (s: string) => !/(?:^|[\s\d])(?:[KCM]m|[kKcCmM]?M)(?=(?:[dD][iİ][rR]|[yY]?[eE])?(?:$|\s|[.,!?;]))/u.test(s);

function mapClaim(claim: string, key: RegExpMatchArray, question: string) {
  const [, given, from, place, expected, to] = key;
  const scale = question.match(/(?:^|\s)1\s*:\s*([1-9]\d{0,2}(?:\.\d{3})+|[1-9]\d{0,8})(?=\s|$)/u);
  if (!scale || question.match(/(?:^|\s)1\s*:/gu)?.length !== 1) return false;
  const ratio = Number(scale[1].replace(/\./gu, ""));
  const drawing = place === "haritada" || place === "planda";
  const input = Number(given) * mm.get(from)!;
  const output = Number(expected) * mm.get(to)!;
  if (![ratio, input, output].every(x => x > 0 && Number.isSafeInteger(x)) ||
      (drawing ? output * ratio !== input : input * ratio !== output)) return false;

  // “İlki”/“ikincisi” refer to the order of *questions*, not answer keys.
  const prompts = [...question.matchAll(/(?:^|\s)(\d+) (mm|cm|m|km) (gerçekte|arazide|haritada|planda) kaç (milimetre|santimetre|santim|kilometre|metre)(?:dir| olur)?(?=\s|[?.!,;]|$)/gu)];
  const n = prompts.findIndex(([, x, u, where, wanted]) => x === given && u === from && where === place && lengths.get(wanted) === to);
  if (n < 0 || prompts.length !== 2 || prompts[0][3] === prompts[1][3]) return false;
  if (claim === key[0]) return true;
  const order = claim.match(/^(ilk(?:i)?|birinci(?:si)?|ikinci(?:si)?)(?: uzaklı(?:k|ğı)| mesafe(?:yi)?| uzunlu(?:k|ğu))? (.+)$/u);
  if (!order || Number(order[1].startsWith("ikinci")) !== n) return false;
  const body = order[2].replace(/(?:ye|e) (?:karşılık gelir|denk gelir)$/u, "")
    .replace(drawing ? /(?:dir| olur| eder| çizerim| çizilir)$/u : /(?:dir| olur| eder)$/u, "");
  const amount = body.match(/^(.+) (\p{L}+)$/u);
  return !!amount && (lengths.get(amount[2]) ?? amount[2]) === to && cardinal(amount[1]) === Number(expected);
}

function pairApproval(answer: string, point: string, question: string, student: string): boolean | undefined {
  const key = clean(point), q = clean(question);
  const scale = key.match(/^(\d+) (mm|cm|m|km) (gerçekte|arazide|haritada|planda) (\d+) (mm|cm|m|km)$/u);
  const group = key.match(/^(?:toplam (\d+) kişi|(?:birleşik|genel|yeni) ortalama (\d+) puan)$/u);
  if (scale && !/(?:^|\s)1\s*:/u.test(q)) return undefined;
  if (!scale && !(group && q.includes("kaç kişi") && q.includes("ortalama") && q.includes("puan"))) return undefined;
  if (student.length > 480 || !answer.trim()) return false;
  const a = clean(answer), parts = clauses(student);
  if (parts.length > 2 || !parts.includes(a) || parts.some(p => !p)) return false;
  if (scale) return lowerUnit(student + " " + point + " " + question) && mapClaim(a, scale, q);
  if (!group) return false;
  const role = group[1] ? "count" : "mean";
  // Repetition does not establish a separate quantity, even when a stored
  // rubric has accidentally named the same target twice.
  return groupValue(a, role, q) === Number(group[1] ?? group[2]) &&
    parts.filter(part => Number.isFinite(groupValue(part, role, q))).length === 1;
}

// A replacement describes two ordered, positive durations. Bind both units
// and the possessive noun, not just whichever number can be read as a digit.
function duration(phrase: string) {
  const value = phrase === "yarım" ? "0.5" : spokenNumber(phrase).replace(",", ".");
  return /^\d{1,6}(?:\.\d{1,6})?$/u.test(value) ? Number(value) : NaN;
}

function changedDuration(a: string, key: RegExpMatchArray, question: string) {
  const [, owner, before, unit, after, direction] = key;
  const claim = a.match(/^her (\p{L}{3,}) (?:artık |şimdi )?(.{1,64}?) (\p{L}+) yerine (.{1,64}?) \3 (?:sürer|sürüyor)$/u);
  const words = " " + question.replace(/[.,;:!?]/gu, " ") + " ";
  if (!claim || claim[3] !== unit || !words.includes(" bir " + owner + " süresi ")) return false;
  const noun = claim[1];
  const suffix = /[aeıioöuü]$/u.test(noun) ? /^n[ıiuü]n$/u : /^[ıiuü]n$/u;
  if (!owner.startsWith(noun) || !suffix.test(owner.slice(noun.length))) return false;
  const old = duration(before), now = duration(after);
  return old > 0 && now > 0 && old !== now && (now < old) === /^(?:iner|düşer)$/u.test(direction) &&
    duration(claim[2]) === old && duration(claim[4]) === now;
}

// Keep the count in a mixed word/digit rubric. "N köşeye toplam X derece"
// gives a sum over N angles, not X degrees at each vertex.
function angleSum(a: string, key: RegExpMatchArray, question: string) {
  const asked = question.match(/(?:^| )(?:diğer|kalan) ([\p{L}\d]+) (?:iç )?açının (?:ölçüleri )?toplamı(?: |[?.]|$)/u);
  const claim = a.match(/^(?:(?:diğer|kalan) )?([\p{L}\d]+) (?:köşeye|açıya) toplam(?:da)? (.+?) derece (?:düşer|düşüyor)$/u);
  const count = cardinal(key[1]);
  return !!asked && !!claim && count > 1 && cardinal(asked[1]) === count &&
    cardinal(claim[1]) === count && cardinal(claim[2]) === Number(key[2]);
}

// These paraphrases require the reader's independent evidence. They cannot
// establish an answer locally by combining fragments from two different items.
export function numericContextApproval(answer: string, point: string, question: string, student: string): boolean | undefined {
  const a = clean(answer);
  const time = a.includes(" yerine ") &&
    clean(point).match(/^bir (\p{L}+) süresi (\d+(?:[.,]\d+)?) (milisaniye|saniye|dakika|saat)(?:den|dan|ten) (\d+(?:[.,]\d+)?) \3(?:ye|ya|e) (iner|düşer|çıkar|yükselir)$/u);
  const total = /(?:köşeye|açıya) /u.test(a) &&
    clean(point).match(/^(?:diğer|kalan) ([\p{L}\d]+) (?:iç )?açının (?:ölçüleri )?toplamı (\d+) derece(?:dir)?$/u);
  if (!time && !total) return pairApproval(answer, point, question, student);
  if (student.length > 480 || /[?？]/u.test(student)) return false;
  const sentences = clean(student).split(/[.;] /u);
  const parts = sentences.length > 1 ? sentences : clauses(student);
  if (parts.length > 2 || parts.filter(p => p === a).length !== 1 ||
      parts.some(p => /(?:^| )(?:değil\p{L}*|yanlış\p{L}*|hayır)(?:[ ,!]|$)/u.test(p))) return false;
  const other = parts.find(p => p !== a) ?? "";
  if ((time ? /(?:^| )(?:milisaniye|saniye|saat|dakika)/u : /(?:^| )derece/u).test(other)) return false;
  return time ? changedDuration(a, time, clean(question)) : !!total && angleSum(a, total, clean(question));
}

export function provesNumericPair(text: string, points: string[], prompt: string) {
  if (points.length !== 2 || text.length > 480 || clean(points[0]) === clean(points[1])) return false;
  const parts = clauses(text);
  if (parts.length !== 2 || parts[0] === parts[1]) return false;
  return [0, 1].some(i => pairApproval(parts[i], points[0], prompt, text) === true &&
    pairApproval(parts[1 - i], points[1], prompt, text) === true);
}
