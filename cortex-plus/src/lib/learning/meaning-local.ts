// Yerel ikinci kontrol. Sadece tamamı açıklanabilen ifade kabul edilir.
// false, "yanlış" değil, "bu kuralla doğrulanamadı" anlamına gelir.
type Tokens = readonly string[];
const same = (a: Tokens, b: Tokens) => a.length === b.length && a.every((t, i) => t === b[i]);
const ends = (a: Tokens, b: Tokens) => b.length <= a.length && same(a.slice(-b.length), b);
const nominal = (w: string) => /^[a-zçğıöşü]{3,}$/u.test(w);

/** Eki bilinen sözcükten üret. Öğrenci metnini gelişigüzel köklere ayırma. */
function suffixes(stem: string) {
  const last = stem.match(/[aeıioöuü]/gu)?.at(-1);
  if (!last || !nominal(stem)) return;
  const vowel = /[aı]/u.test(last) ? "ı" : /[ei]/u.test(last) ? "i" : /[ou]/u.test(last) ? "u" : "ü";
  const low = /[aıou]/u.test(last) ? "a" : "e";
  const dental = /[fstkçşhp]$/u.test(stem) ? "t" : "d";
  return { copula: dental + vowel + "r", location: dental + low, vowel };
}

// İsim değişmeden yalnız bildirme eki eklenebilir. Özel adın kesmesi ayrı bir token.
function named(answer: Tokens, name: Tokens): boolean {
  const last = name.at(-1);
  if (!last || name.length > 8 || !name.every(t => /^\p{L}+$/u.test(t))) return false;
  const suffix = suffixes(last);
  if (!suffix) return false;
  const { copula } = suffix;
  return same(answer, [...name.slice(0, -1), last + copula]) || same(answer, [...name, "'", copula]);
}

function questionCompletion(answer: Tokens, key: Tokens, question: Tokens) {
  const verb = question.at(-1);
  if (!verb || !question.some(w => /^(?:ne|hangi|hangisi|hangisini|nedir|kimdir)$/u.test(w))) return false;
  if (!key.length || key.length > 8 || !key.every(w => /^\p{L}+$/u.test(w))) return false;
  // Öğrencinin yüklemi soruda gerçekten bulunmalı.
  if (/^(?:yazılır|konur|kullanılır|getirilir|eklenir|seçilir|denir|gerekir|gelir|olur|adlandırılır)$/u.test(verb)) {
    return same(answer, [...key, verb]);
  }
  if (!/^(?:seç|seçersin|seçerdin|seçiyorsun|seçiniz)$/u.test(verb)) return false;
  const stem = key[key.length - 1];
  const suffix = suffixes(stem);
  if (!suffix) return false;
  const marked = /^(?:seçerim|seçiyorum|seçtim)$/u.test(answer.at(-1) ?? "") ? answer.slice(0, -1) : answer;
  const vowel = suffix.vowel;
  const before = key.slice(0, -1);
  const endings = /[aeıioöuü]$/u.test(stem) ? ["y" + vowel, ...(key.length > 1 ? ["n" + vowel] : [])] : [vowel];
  const softened = stem.replace(/p$/u, "b").replace(/ç$/u, "c").replace(/t$/u, "d").replace(/k$/u, "ğ");
  return endings.some(end => same(marked, [...before, stem + end]) ||
    same(marked, [...before, softened + end]) || same(marked, [...key, "'", end]));
}

// Bir sonucun değişmesiyle başka bir şeyi değiştirmesi ayrı yüklemlerdir.
const predicates = [
  ["artar", "artıyor", "yükselir", "yükseliyor", "artış gösterir", "artış gösteriyor", "yükseliş gösterir"],
  ["azalır", "azalıyor", "düşer", "düşüyor", "azalma gösterir", "düşüş gösterir", "düşüş gösteriyor"],
  ["sabit kalır", "sabit kalıyor", "aynı kalır", "aynı kalıyor", "değişmez", "değişmiyor"],
  ["artırır", "artırıyor", "yükseltir", "yükseltiyor"],
  ["azaltır", "azaltıyor", "düşürür", "düşürüyor"],
  ["neden olur", "neden oluyor", "sebep olur", "sebep oluyor", "yol açar", "yol açıyor"],
  ["olarak adlandırılır", "diye adlandırılır", "olarak isimlendirilir", "diye isimlendirilir"],
].flatMap((group, kind) => group.map(s => ({ kind, tail: s.split(" ") })));

function predicate(tokens: Tokens) {
  const found = predicates.find(p => ends(tokens, p.tail));
  if (found) return { kind: found.kind, terms: tokens.slice(0, -found.tail.length), locative: false };
  if (tokens.length < 3 || !/^(?:olur|görülür|yaşanır|vardır)$/u.test(tokens.at(-1)!)) return;
  const noun = tokens.at(-2)!;
  const kind = /^(?:artış|yükseliş)$/u.test(noun) ? 0 : /^(?:azalma|düşüş)$/u.test(noun) ? 1 : -1;
  if (kind >= 0) return { kind, terms: tokens.slice(0, -2), locative: true };
}

function located(subject: Tokens, place: Tokens) {
  const noun = subject.at(-1);
  const suffix = noun && suffixes(noun);
  if (!noun || !suffix) return false;
  const prefix = subject.slice(0, -1);
  return same(place, [...prefix, noun + suffix.location]) ||
    (prefix.length > 0 && /[ıiuü]$/u.test(noun) && same(place, [...prefix, noun + "n" + suffix.location]));
}

function sameClaim(a: Tokens, b: Tokens): boolean {
  if (same(a, b)) return true;
  const left = predicate(a);
  const right = predicate(b);
  return !!left && !!right && sameChange(left, right);
}

type Claim = NonNullable<ReturnType<typeof predicate>>;
function sameChange(left: Claim, right: Claim): boolean {
  if (left.kind !== right.kind) return false;
  if (left.locative !== right.locative) {
    return left.locative ? located(right.terms, left.terms) : located(left.terms, right.terms);
  }
  return same(left.terms, right.terms);
}

// Yalnız aynı niceliğin yönü karşılaştırılır. Örneğin bir yolun kısalması
// ile sürenin kısalması birbirinin yerine geçemez.
function quantityChange(tokens: Tokens) {
  const known = predicate(tokens);
  if (known) return known;
  const noun = tokens.at(-2) ?? "";
  const verb = tokens.at(-1) ?? "";
  const duration = /^(?:süre|süresi|mesafe|mesafesi|uzunluk|uzunluğu|zaman|zamanı)$/u.test(noun);
  const level = /^(?:seviye|seviyesi|yükseklik|yüksekliği|irtifa|irtifası)$/u.test(noun);
  const count = /^(?:sayı|sayısı|miktar|miktarı|adet|adedi)$/u.test(noun);
  const up = (duration && /^(?:uzar|uzuyor)$/u.test(verb)) || (count && /^(?:çoğalır|çoğalıyor)$/u.test(verb));
  const down = (duration && /^(?:kısalır|kısalıyor)$/u.test(verb)) || (level && /^(?:alçalır|alçalıyor)$/u.test(verb));
  const falling = /^(?:fiyat|fiyatı|oran|oranı|payı|seviye|seviyesi|yükü|kullanımı|gelir|geliri|maliyet|maliyeti)$/u.test(noun) &&
    /^(?:geriler|geriliyor)$/u.test(verb);
  if (up || down || falling) return { kind: up ? 0 : 1, terms: tokens.slice(0, -1), locative: false };
}

// Birden fazla ölçüt varsa her değişimi öznesiyle birlikte karşılaştır.
// "basınç artar" ile "basınçta artış olur" farklı uzunlukta olabilir.
export function trendMatches(input: Tokens, key: Tokens, others: Tokens[]): string[][] {
  const claim = quantityChange(key);
  if (!claim || claim.kind > 2 || !claim.terms.length || claim.terms.length > 8 ||
      !claim.terms.every(t => /^\p{L}+$/u.test(t)) ||
      claim.terms.some(t => /^(?:ve|veya|ama|ancak|çünkü|bu|dolayısıyla|önce|sonra|ardından|değil)$/u.test(t)) ||
      others.some(other => same(quantityChange(other)?.terms ?? [], claim.terms))) return [];
  const forms: string[][] = [];
  const parallel = others.some(other => quantityChange(other)?.kind === claim.kind);
  for (let i = 0; i < input.length; i++) {
    if (!input[i].startsWith(claim.terms[0]) && !claim.terms[0].startsWith(input[i])) continue;
    const end = i + claim.terms.length;
    const join = input[end] === "ise" || (parallel && /^(?:da|de)$/u.test(input[end]));
    const width = claim.terms.length + Number(join);
    for (const length of [width + 1, width + 2]) {
      if (i + length > input.length) continue;
      const part = input.slice(i, i + length);
      if (same(key, part) || forms.some(f => same(f, part))) continue;
      const clause = join ? [...input.slice(i, end), ...input.slice(end + 1, i + length)] : part;
      // "X yükselirken Y azalır" requires a second complete, independently
      // verified clause. A dangling -ken is never an answer on its own.
      const verb = clause.at(-1) ?? "";
      const pair = i === 0 && length < input.length && others.length === 1 &&
        /^(?:artar|artıyor|yükselir|yükseliyor|düşer|düşüyor|azalır|azalıyor|kalır|kalıyor)ken$/u.test(verb);
      const reply = quantityChange(pair ? [...clause.slice(0, -1), verb.slice(0, -3)] : clause);
      if (reply && sameChange(claim, reply)) forms.push(part);
    }
  }
  return forms;
}

// Bağlaç iki cümlenin sırasını değiştirebilir. Sebep ve sonuç yer değiştiremez.
function causal(tokens: Tokens) {
  const links = tokens.flatMap((t, i) => t === "çünkü" || t === "dolayısıyla" || t === "bu" &&
    /^(?:nedenle|yüzden|sebeple)$/u.test(tokens[i + 1] ?? "") ? [i] : []);
  if (links.length !== 1 || links[0] < 2) return;
  const split = links[0];
  const first = tokens.slice(0, split);
  const second = tokens.slice(split + (tokens[split] === "bu" ? 2 : 1));
  if (second.length < 2 || !predicate(first) || !predicate(second)) return;
  return tokens[split] === "çünkü" ? { reason: second, effect: first } : { reason: first, effect: second };
}

/** Girdiler response-evidence.words çıktısıdır. Sembol büyüklüğü ve sıra korunur. */
export function localEquivalent(input: string[], key: string[], question: string[]): boolean {
  if ([input, key].some(row => !row.length || row.length > 48 ||
      row.some(w => !w || w.length > 160 || /\s/u.test(w) ||
        /^(?:değil\p{L}*|hayır|yanlış|belki|sanırım|galiba|olabilir|bilmiyorum|anlamadım|ipucu|yardım|ama|ancak|fakat|veya|yoksa|yani|mı|mi|mu|mü|not|never|or|but|\?)$/u.test(w)))) return false;
  const answer = /^(?:cevap|yanıt|cevabım|yanıtım)$/u.test(input[0]) ? input.slice(1) : input;
  if (!answer.length) return false;
  const a = causal(answer), b = causal(key);
  if (a || b) return !!a && !!b && sameClaim(a.reason, b.reason) && sameClaim(a.effect, b.effect);
  if (sameClaim(answer, key)) return true;
  if (predicate(key)) return false;
  return named(answer, key) || questionCompletion(answer, key, question);
}
