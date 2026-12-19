// Olumsuzluk eki her zaman karşıt anlam vermez. Yalnız bütün yüklem, özne
// ve gerekli koşul birbirine bağlanabiliyorsa iki farklı biçimi eşleştir.
type Evidence = { student: string; source: string; quote: string };
const normalize = (s: string) => s.normalize("NFC").toLocaleLowerCase("tr").replace(/\s+/gu, " ").trim();
const clause = (s: string) => normalize(s).replace(/[.!;,]+$/u, "").trim();
const factor = (s: string) => /^[1-9]\d?$/u.test(s) ? Number(s) :
  ["", "", "iki", "üç", "dört", "beş", "altı", "yedi", "sekiz", "dokuz", "on"].indexOf(s);

// "Süratinin değeri" ve "sürat göstergesi" aynı niceliğe ait olmalı.
// Ekleri yalnız bilinen özneye ekle. İsmin içinden bir parça seçme.
function belongsTo(owner: string, noun: string) {
  if (!noun.startsWith(owner)) return false;
  // Alıntı sözcüklerde son ünlü eki belirlemeyebilir. Ör. sürat → süratinin.
  const suffix = noun.slice(owner.length);
  return /[aeıioöuü]$/u.test(owner)
    ? /^(?:n|s[ıiuü]n)[ıiuü]n$/u.test(suffix)
    : /^(?:[ıiuü]n)?[ıiuü]n$/u.test(suffix);
}

function unchanged(a: string, key: string) {
  const value = /^(\p{L}{3,})( değeri)? (?:değişmez|değişmiyor)$/u.exec(key);
  if (!value) return false;
  const direct = /^(\p{L}{3,})(?: (?:göstergesi|göstergesindeki sayı|göstergesinde sayı))? (?:hep )?(?:aynı kalır|aynı kalıyor|sabit kalır|sabit kalıyor|aynıdır|aynı sayıda duruyor|aynı değeri gösterir)$/u.exec(a);
  return !!direct && (value[2] ? belongsTo(direct[1], value[1]) : direct[1] === value[1]);
}

const boundedIncrease = /^(\p{L}{3,}) (?:artar|artıyor|büyür) (?:ama|fakat|ancak) ([\p{L}\d]+) katına (?:çıkmaz|ulaşmaz)$/u;
const ongoingProcess = /^(\p{L}{3,}) (?:devam eder|sürer|devam ediyor)$/u;
const uniformMotion = /^eşit (?:zaman aralıklarında|sürelerde) eşit (?:yollar|mesafeler) alır$/u;
function belowMultiple(a: string, key: string) {
  const k = boundedIncrease.exec(key);
  if (!k || factor(k[2]) < 2) return false;
  const g = /^(\p{L}{3,})(?: de| da)? (?:büyür|artar|yükselir|artıyor|büyüyor) (?:ama|fakat|ancak) (?:eski (\p{L}+)|eskisinin|öncekinin) ([\p{L}\d]+) katından (?:daha )?(?:az|küçük|düşük) (?:kalır|olur)$/u.exec(a);
  return !!g && g[1] === k[1] && (!g[2] || belongsTo(g[1], g[2])) && factor(g[3]) === factor(k[2]);
}

// "Yapamaz" ifadesi tek başına "durur" anlamına gelmez. Sürecin ihtiyacı
// kaynakta, bu ihtiyacın yokluğu ise sorunun koşulunda açıkça bulunmalı.
function stopped(a: string, key: string, prompt: string, source: string) {
  const process = /^(\p{L}{3,}) (?:durur|kesilir|sona erer)$/u.exec(key)?.[1];
  const statement = /^(?:(\p{L}+) (?:kesilince|yokken|olmayınca)|karanlıkta) (\p{L}+) (?:yapamaz|yapılamaz|gerçekleşmez)$/u.exec(a);
  if (!process || !statement || process !== statement[2]) return false;
  const need = statement[1] ?? "ışık";
  const circumstances = [need + " kesilince", need + " yokken", need + " olmayınca"];
  if (need === "ışık") circumstances.push("karanlık başlayınca", "karanlıkta", "ışık kesildiğinde");
  const question = " " + normalize(prompt).replace(/[.,;?!]/gu, " ") + " ";
  if (!circumstances.some(c => question.includes(" " + c + " ")) ||
      /(?:değil|hariç|aksine|yerine|olmasa|olmasaydı)/u.test(question)) return false;
  return normalize(source).split(/[.;!]\s*/u).some(line =>
    line === process + " " + need + " ister" || line === process + " için " + need + " gerekir");
}

function samePolarity(a: string, key: string, prompt: string, source: string) {
  return unchanged(a, key) || belowMultiple(a, key) || stopped(a, key, prompt, source);
}

export function sameTurkishPolarity(answer: string, point: string, question: string, ctx: Evidence): boolean {
  const a = clause(answer);
  if (a !== clause(ctx.quote) || !samePolarity(a, clause(point), question, ctx.source)) return false;
  // Kesilmiş alıntı, örneğin "aynı kalır [demek yanlış]" kanıt değildir.
  const full = clause(ctx.student);
  const at = full.indexOf(a);
  if (at < 0 || at !== full.lastIndexOf(a)) return false;
  const before = full.slice(0, at), after = full.slice(at + a.length);
  return (!before || /(?:[,;.!] ?| (?:ve|ama|fakat|ancak) )$/u.test(before)) &&
    (!after || /^(?:[,;.!] | (?:ve|ama|fakat|ancak) )/u.test(after));
}

export function contradictsTurkishPolarity(answer: string, point: string): boolean {
  const a = clause(answer), key = clause(point);
  const keep = ongoingProcess.exec(key);
  if (keep && a.startsWith(keep[1] + " ") &&
      / (?:durur|kesilir|biter|sona erer|yapmayı (?:da )?bırakır|bırakılır)$/u.test(a)) return true;
  const bound = boundedIncrease.exec(key);
  if (bound) {
    if (/ (?:azalır|düşer|küçülür|eksilir|azalıyor|düşüyor|küçülüyor)(?: |$)/u.test(a)) return true;
    const ratio = /(?:^| )([\p{L}\d]+) katın(?:a|dan) /u.exec(a);
    if (ratio && factor(bound[2]) >= 2 && factor(ratio[1]) !== factor(bound[2])) return true;
  }
  if (uniformMotion.test(key) && / (?:daha (?:kısa|uzun|az|fazla)|farklı|eşit olmayan) (?:mesafe|yol)/u.test(a)) return true;
  return false;
}

function companion(a: string, key: string, source: string) {
  if (a === key && /^\p{L}{3,}(?: \p{L}{2,})+$/u.test(a)) return true;
  const ongoing = ongoingProcess.exec(key);
  if (ongoing && a.startsWith(ongoing[1] + " ") &&
      /^(?:yapmayı )?(?:sürdürür|sürdürüyor|sürer|devam eder|devam ediyor)$/u.test(a.slice(ongoing[1].length + 1))) return true;
  const multiplier = /^(\p{L}{3,}) ([\p{L}\d]+) katına (?:çıkar|yükselir)$/u.exec(key);
  const result = /^(\p{L}{3,}) (?:eskisinin|öncekinin) ([\p{L}\d]+) (?:misli|katı) olur$/u.exec(a);
  if (multiplier && result) return multiplier[1] === result[1] && factor(multiplier[2]) >= 2 &&
    factor(multiplier[2]) === factor(result[2]);
  const time = /^her (saniye|dakika|saat) (?:aynı|eşit) (?:mesafeyi|yolu) (?:geçiyor|geçer|alır|alıyor|kateder)$/u.exec(a);
  return !!time && uniformMotion.test(key) &&
    normalize(source).includes("her " + time[1] + " ");
}

// Tam olarak iki bağımsız yargıyı tüket. Eşleşmeyen yan cümleyi, belirsiz
// özneyi, farklı koşulu veya üçüncü bir savı sessizce atlama.
export function provesPolarityPair(text: string, points: string[], prompt: string, explanation: string): boolean {
  if (points.length !== 2 || text.length > 480 || /[?？]/u.test(text)) return false;
  if (!points.some(p => /(?:değişmez|değişmiyor|durur|kesilir|sona erer|çıkmaz|ulaşmaz)[.!]?$/u.test(p.trim()))) return false;
  const keys = points.map(clause);
  if (keys[0] === keys[1]) return false;
  const input = clause(text);
  for (const link of input.matchAll(/[,.;!]\s+| (?:ve|ama|fakat|ancak) /gu)) {
    const left = input.slice(0, link.index);
    const right = input.slice(link.index + link[0].length);
    if (!left || !right || left === right) continue;
    for (const [a, b] of [[left, right], [right, left]]) {
      if (keys.some((key, i) => samePolarity(a, key, prompt, explanation) && companion(b, keys[1 - i], explanation))) return true;
    }
  }
  return false;
}
