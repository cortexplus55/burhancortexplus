import { spokenNumber } from "./number-response";

// A whole ratio in a single-term question is meaningful only when both labelled
// quantities, the requested order and the server key independently agree.
export type RatioIssue = "order" | "largerFirst" | "usedTotal" | "missedTotal";
type Given = { name: string; value: number };
type Problem = {
  first: Given; other: Given; unit: string; whole: boolean; left: number; right: number; why: boolean;
};

const fold = (s: string) => s.normalize("NFC").toLocaleLowerCase("tr")
  .replace(/[’‘]/gu, "'").replace(/\s+/gu, " ").trim();
const gcd = (a: number, b: number): number => b ? gcd(b, a % b) : a;
const colors = new Set(["kırmızı", "mavi", "yeşil", "sarı", "mor", "turuncu", "pembe", "beyaz", "siyah", "gri", "lacivert"]);
const owns = (name: string, word: string) => word.startsWith(name) && /^(?:n?[ıiuü]n)$/u.test(word.slice(name.length));
const to = (name: string, word: string) => word.startsWith(name) && /^y?[ae]$/u.test(word.slice(name.length));

function problem(prompt: string): Problem | undefined {
  const q = fold(prompt);
  const pair = /^(\p{L}+) ([1-9]\d{0,5}) (cm|mm|m|metre|santimetre)(?:,| ve) (\p{L}+) ([1-9]\d{0,5}) (cm|mm|m|metre|santimetre)\. (\p{L}+) (\p{L}+) oranı(.*)$/u.exec(q);
  if (!pair || pair[3] !== pair[6] || pair[1] === pair[4] || !colors.has(pair[1]) || !colors.has(pair[4])) return;
  const a = { name: pair[1], value: Number(pair[2]) }, b = { name: pair[4], value: Number(pair[5]) };
  const first = [a, b].find(x => owns(x.name, pair[7]));
  if (!first) return;
  const other = first === a ? b : a;
  const whole = /^(?:tamamına|tümüne|toplamına|bütüne)$/u.test(pair[8]);
  if (!whole && !to(other.name, pair[8])) return;
  const total = other.value + (whole ? first.value : 0);
  const divisor = gcd(first.value, total);
  const left = first.value / divisor, right = total / divisor;
  const tail = pair[9];
  if (whole) {
    const ask = /^ (\d+)'?y?[ae] kaç(?:tır| olur)?( ve (?:ikinci sayı |payda )?(?:neden|niçin) değişti)?\?$/u.exec(tail);
    if (!ask || Number(ask[1]) !== left) return;
  } else if (!/^(?:nı sadeleştirince|nın en sade halinde|nın en sade hâlinde|nda) (?:ilk|birinci) (?:sayı|terim) kaç(?:tır| olur)?\?$/u.test(tail)) return;
  return { first, other, whole, left, right, unit: pair[3], why: /neden|niçin/u.test(tail) };
}

// All output is reconstructed from the question and a bounded tag. The student's
// sentence is never stored in the local checkpoint or echoed into rich text.
export function ratioFeedback(prompt: string, issue: RatioIssue, retry = false) {
  const p = problem(prompt);
  if (!p) return;
  const { first, other, left, right, whole } = p;
  const longer = first.value > other.value ? first : other;
  const observation = issue === "largerFirst" ? "Evet, " + longer.name + " daha uzun. " : "";
  const message = issue === "usedTotal" ? "İkinci sıraya iki uzunluğun toplamını koydun." :
    issue === "missedTotal" ? "İkinci sıraya yalnız " + other.name + " uzunluğunu koydun." :
      observation + "Oranı ters sırada okudun.";
  const target = whole ? "toplam" : other.name;
  const second = whole ? first.value + other.value : other.value;
  const explain = "Önce " + first.name + " " + first.value + " " + p.unit + ", sonra " + target + " " + second + " " + p.unit +
    ". " + first.value + ":" + second + (first.value === left ? "." : " sadeleşince " + left + ":" + right + ".");
  // A labelled analogy, not a statement about the student's source or a future check.
  if (retry) {
    const next = whole || issue === "usedTotal"
      ? "Bir rafta 2 roman ve 5 öykü kitabı var. Romanları öykü kitaplarıyla karşılaştırırsan 2:5, tüm kitaplarla karşılaştırırsan 2:7 yazarsın."
      : "3 kalem ve 8 silgi için önce iki kutuya kalem ve silgi yaz. Altlarına sayıları koyunca 3:8 çıkar. Kutuları ters çevirirsen artık silgilerin kalemlere oranını, 8:3’ü bulursun.";
    return { message, explanation: explain + " " + next };
  }
  const example = whole || issue === "usedTotal"
    ? "Başka bir örnek düşün. 3 elma ve 4 armut varsa elma/armut 3:4, elma/tümü 3:7 olur."
    : "Başka bir örnek düşün. 4 kedi ve 7 köpek var. Kedi/köpek 4:7, köpek/kedi 7:4 olur. İlk sayıyı sorudaki sıra belirler.";
  return { message, explanation: explain + " " + example };
}

function amount(raw: string) {
  const normalized = spokenNumber(raw.trim());
  if (!/^[1-9]\d{0,6}$/u.test(normalized)) return NaN;
  const value = Number(normalized);
  return Number.isSafeInteger(value) && value > 0 && value <= 2000000 ? value : NaN;
}

function terms(s: string) {
  const match = /^([\p{L}\d ]+?) *(?:[:/]|'?y?[ae] +| bölü ) *([\p{L}\d ]+)$/u.exec(s);
  return match ? [amount(match[1]), amount(match[2])] : undefined;
}

function hasWholeReason(p: Problem, raw: string) {
  const a = p.first.value, b = p.other.value, sum = a + b;
  const original = a + "/" + sum, reduced = p.left + "/" + p.right;
  const divisor = a / p.left;
  const clause = raw.replace(/\s*([+/=:])\s*/gu, "$1").replace(/:/gu, "/");
  const reasons = new Set(["tamamı iki rengi kapsar", "ikisini de topladım", "iki rengi de topladım",
    "iki uzunluğu topladım", "tamamını aldım", "payda toplam uzunluk", "payda iki rengin toplamı",
    a + "+" + b + "=" + sum, b + "+" + a + "=" + sum]);
  for (const word of ["toplam","toplamı","tümü","tamamı","toplam uzunluk"]) {
    for (const unit of [""," " + p.unit]) reasons.add(word + " " + sum + unit);
  }
  const reductions = new Set([original + "=" + reduced, original + " kesrini " + divisor + " ile sadeleştirince " + reduced,
    original + " kesrini " + divisor + " ile sadeleştirince " + reduced + " çıkar",
    original + " kesrini " + divisor + " ile sadeleştirdim", original + " yani " + reduced]);
  let whole = false;
  for (const part of clause.split(/[,.;] *| (?:ve|o yüzden|bu yüzden|çünkü) /u)) {
    const claim = part.replace(/ (?:olur|eder)$/u, "");
    if (reasons.has(claim)) whole = true;
    else if (!reductions.has(claim)) return false;
  }
  return whole;
}

const clarify = (message: string) => ({ correct: false, unmeasured: true as const, message });
export function ratioVerdict(prompt: string, key: string, text: string) {
  const p = problem(prompt);
  if (!p) return;
  const { first, other, left, right, whole } = p;
  if (key.trim() !== String(whole ? right : left)) return clarify("Soruyla cevap anahtarı uyuşmuyor. Bu adımı puanlamadım.");
  const uncertain = clarify("Bunu puanlamadım. Hangi iki miktarı hangi sırayla karşılaştırdığını yazar mısın?");
  const raw = fold(text).replace(/[.!]$/u, "").replace(/^(?:bence |cevabım |cevap |sonuç |ben )/u, "")
    .replace(/ (?:yazdım|buldum|olur|dedim|derim|diye düşünüyorum|diye düşündüm)$/u, "");
  if (!raw || raw.length > 400 || /[?？]/u.test(raw)) return uncertain;
  const longName = first.value > other.value ? first.name : other.name;
  const shortName = longName === first.name ? other.name : first.name;
  const observations = [longName + " daha uzun", longName + " " + shortName + "dan daha uzun",
    longName + " " + shortName + "den daha uzun"];
  const prefix = observations.flatMap(line => [" olduğu için ", " diye ", ", o yüzden ", ", bu yüzden "]
    .map(link => line + link)).find(open => raw.startsWith(open));
  const observed = Boolean(prefix && first.value !== other.value);
  const content = observed ? raw.slice(prefix!.length) : raw;
  if (whole && observed) return uncertain;
  const sum = first.value + other.value;
  const reduced = left + "/" + right;
  const calculation = raw.replace(/\s*([=+/:()])\s*/gu, "$1").replace(/:/gu, "/");
  if (whole && [first.value + "/(" + first.value + "+" + other.value + ")=" + reduced,
    first.value + "/(" + first.value + "+" + other.value + ")=" + first.value + "/" + sum + "=" + reduced,
    first.value + "+" + other.value + "=" + sum + ", " + first.value + "/" + sum + "=" + reduced,
  ].includes(calculation)) return { correct: true, message: "Doğru. İki uzunluğu birlikte kullandın." };
  const reverse = whole && /^(?:tamamı|tümü|toplam) /u.test(content);
  const separator = reverse ? /, (?:o yüzden |bu yüzden )/u : /(?:[,;.] *(?:çünkü )?| çünkü )/u;
  const split = separator.exec(content);
  const before = split ? content.slice(0, split.index) : content;
  const after = split ? content.slice(split.index + split[0].length) : "";
  if (split && !after) return uncertain;
  const claim = reverse ? after : before;
  let reason = reverse ? before : after;
  const equation = /^(\d+\/\d+) *= *(\d+\/\d+)$/u.exec(claim);
  if (equation && !whole && (equation[1] !== first.value + "/" + other.value || equation[2] !== reduced)) return uncertain;
  if (equation && whole) reason = (reason ? reason + " ve " : "") + claim;
  const ratio = terms(equation?.[2] ?? claim);
  const scalar = ratio ? undefined : amount(claim);
  if (ratio ? ratio.some(Number.isNaN) : !scalar) return uncertain;
  const matches = (l: number, r: number) => ratio?.[0] === l && ratio[1] === r;
  const correct = ratio ? matches(left, right) : scalar === (whole ? right : left);
  const miss = (ratioIssue: RatioIssue) => ({ correct: false, ratioIssue, ...ratioFeedback(prompt, ratioIssue) });
  if (whole) {
    if (reason && !hasWholeReason(p, reason)) return uncertain;
    if (correct && p.why && !reason) return {
      ...clarify("Henüz puanlamadım. İkinci sayıyı nasıl bulduğunu da ekler misin?"),
      clarification: "partial" as const,
    };
    if (!correct && !reason && matches(left, right - left)) return miss("missedTotal");
  } else {
    const length = first.value !== other.value && (observed || observations.includes(reason));
    if (observed && reason) return uncertain;
    // A true observation about length doesn't explain which term comes first.
    // Ask for the ordering rule without storing a miss or supplying the key.
    if (correct && (length || /^(?:büyük|uzun|küçük|kısa) olan (?:önce gelir|önce yazılır)$/u.test(reason))) {
      return {
        ...clarify("Sonucu buldun. Uzunluk tek başına sırayı belirlemez. Soruda hangi renk önce isteniyor? Gerekçeni de ekleyebilirsin."),
        clarification: "partial" as const,
      };
    }
    const d = first.value / left;
    const supported = [first.name + " önce", "önce " + first.name, "önce " + first.name + " geliyor",
      "ikisini de " + d + " ile sadeleştirdim", "her ikisini de " + d + " ile sadeleştirdim",
      first.name + " " + first.value + ", " + other.name + " " + other.value,
      first.value + "/" + other.value + " = " + reduced];
    if (reason && !length && !(correct && supported.includes(reason))) return uncertain;
    if (!correct && (matches(right, left) || (!ratio && scalar === right && length))) {
      return miss(length ? "largerFirst" : "order");
    }
    if (matches(left, right + left)) return miss("usedTotal");
  }
  if (correct) return { correct: true, message: "Doğru." };
  if (ratio || reason || observed || p.why) return uncertain;
  return { correct: false, message: "Bu sayı istenen terimle eşleşmiyor." };
}
