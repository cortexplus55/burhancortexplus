const normalized = (s: string) => s.normalize("NFC").trim().replace(/[’‘]/gu, "'")
  .replace(/\s+/gu, " ").toLocaleLowerCase("tr");
const lastVowel = (s: string) => s.match(/[aeıioöuü]/gu)?.at(-1) ?? "";
const low = (s: string) => /[aıou]/u.test(lastVowel(s)) ? "a" : "e";
const vowelEnd = (s: string) => /[aeıioöuü]$/u.test(s);

// Belirtme, iyelik ve ilgi eklerinin ortak kısmını yalın addan üret.
function marked(noun: string, buffer: "y" | "s" | "n") {
  const v = lastVowel(noun);
  if (!v) return [];
  const high = /[aı]/u.test(v) ? "ı" : /[ei]/u.test(v) ? "i" : /[ou]/u.test(v) ? "u" : "ü";
  if (vowelEnd(noun)) return [noun + buffer + high];
  const soft = noun.replace(/ç$/u, "c").replace(/k$/u, "ğ").replace(/p$/u, "b").replace(/t$/u, "d");
  return [noun + high, soft + high];
}

// Aynı nesne iki ölçütte de açıkça belirtilmeli. Ayrılma ve yönelme
// eklerini yalnız ilgili ölçütün kişisiyle birlikte doğrula.
function transfer(answer: string, keys: string[], question: string) {
  const [a, b] = keys[0].endsWith(" verdi") ? keys : [keys[1], keys[0]];
  const from = a.match(/^([a-zçğıöşü]{3,}) ([a-zçğıöşü]{2,}) verdi$/u);
  const to = b.match(/^([a-zçğıöşü]{3,}) ([a-zçğıöşü]{2,}) aldı$/u);
  if (!from || !to || from[1] !== to[1] || from[2] === to[2]) return false;
  const noun = answer.split(" ")[0];
  if (!marked(noun, "y").includes(from[1]) ||
      !(" " + question).endsWith(" " + from[1] + " kim verdi, kim aldı?")) return false;
  const giver = from[2], receiver = to[2];
  const ablative = (/[fstkçşhp]$/u.test(giver) ? "t" : "d") + low(giver) + "n";
  const dative = (vowelEnd(receiver) ? "y" : "") + low(receiver);
  return answer === `${noun} ${giver}'${ablative} ${receiver}'${dative} geçti`;
}

function sameSubject(subject: string, key: string) {
  if (subject === key) return true;
  // "X'in uyguladığı Y" → "X Y-si". Her iki adın da eşleşmesi gerekir.
  const phrase = key.match(/^([a-zçğıöşü]{2,}) uyguladığı ([a-zçğıöşü]{3,})$/u);
  const [agent, noun] = subject.split(" ");
  if (!phrase || !noun || !marked(phrase[2], "s").includes(noun)) return false;
  return [...marked(agent, "n"), ...marked(agent, "y")].some(form => form + "n" === phrase[1]);
}

function sharedChange(answer: string, keys: string[], question: string) {
  const claim = answer.match(/^(?:(aşağı indikçe|yukarı çıktıkça) )?(\p{Ll}{2,}(?: \p{Ll}{2,})?) (da|de) (\p{Ll}{2,}(?: \p{Ll}{2,})?) (da|de) (artar|artıyor|azalır|azalıyor)$/u);
  if (!claim) return false;
  const [, condition, x, first, y, second, verb] = claim;
  if (x === y || first !== "d" + low(x) || second !== "d" + low(y)) return false;
  const tail = verb.startsWith("art") ? " artar" : " azalır";
  if (!keys.every(k => k.endsWith(tail))) return false;
  const [a, b] = keys.map(k => k.slice(0, -tail.length));
  if (a === b || !(sameSubject(x, a) && sameSubject(y, b) || sameSubject(x, b) && sameSubject(y, a))) return false;
  const q = " " + question;
  const suffix = [a + " ile " + b, b + " ile " + a, a + " ve " + b, b + " ve " + a]
    .map(pair => " " + pair + " nasıl değişir?").find(end => q.endsWith(end));
  if (!suffix) return false;
  if (!condition) return true;
  const context = q.slice(0, -suffix.length);
  return condition === "aşağı indikçe" ? / aşağı (?:dalan|inen)(?: biri için)?$/u.test(context)
    : / yukarı (?:çıkan|yükselen)(?: biri için)?$/u.test(context);
}

/** Tek yüklem iki ayrı ölçütü de eksiksiz kanıtlamadıkça karar verme. */
export function compactClaims(student: string, criteria: string[], question: string): boolean {
  if (criteria.length !== 2 || [student, ...criteria, question].some(s => !s || s.length > 1600)) return false;
  if ([student, ...criteria].some(s => /\p{L}\p{Lu}/u.test(s))) return false;
  const [answer, ...keys] = [student, ...criteria].map(s => normalized(s).replace(/\.$/u, ""));
  const q = normalized(question);
  return transfer(answer, keys, q) || sharedChange(answer, keys, q);
}
