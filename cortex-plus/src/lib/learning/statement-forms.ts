// Yalnız kayıtlı ölçütün tam karşılıklarını üretir. Öğrencinin sözlerinden anahtar
// üretme, serbest kök silme, sözcük benzerliğiyle not verme veya birim dönüşümü yok.
import { spokenNumber } from "./number-response";

const multipliers = ["", "", "iki", "üç", "dört", "beş", "altı", "yedi", "sekiz", "dokuz", "on"];
function readWholeNumber(digits: string): string[] {
  if (!/^(?:0|[1-9]\d{0,2})$/u.test(digits)) return [];
  const n = Number(digits);
  if (n === 0) return ["sıfır"];
  const units = ["", "bir", ...multipliers.slice(2, 10)];
  const tens = ["", "on", "yirmi", "otuz", "kırk", "elli", "altmış", "yetmiş", "seksen", "doksan"];
  const h = Math.floor(n / 100);
  return [h > 1 ? units[h] : "", h ? "yüz" : "", tens[Math.floor(n / 10) % 10], units[n % 10]].filter(Boolean);
}

const factors = [
  ["yarıya iner", "yarıya düşer", "yarısı olur", "yarısına iner", "yarısına düşer", "yarısı kalır", "yarıya iniyor", "yarıya düşüyor"],
  ["dörtte bire iner", "dörtte bire düşer", "çeyreğine iner", "çeyreğine düşer", "çeyreği olur", "dörtte biri olur"],
  ["üçte bire düşer", "üçte bire iner", "üçte biri olur"],
  ...multipliers.slice(2).map((word, i) => [word, String(i+2)].flatMap(n => [
    n+" katına çıkar", n+" katına çıkıyor", n+" katına yükselir", n+" katı olur",
    n+" misline çıkar", n+" misli olur", ...(i === 0 ? ["ikiye katlanır", "ikiye katlanıyor"] : []),
  ])),
];
const roles = [
  "özne", "yüklem", "nesne", "belirtili nesne", "belirtisiz nesne", "dolaylı tümleç", "zarf tümleci",
  "çözücü", "çözünen", "pay", "payda", "bölünen", "bölen", "bölüm", "kalan", "taban", "üs",
  "yazar", "oyun yazarı", "yönetmen", "yapımcı", "besteci", "ressam", "şair", "anlatıcı", "kahraman", "başkent", "merkez", "bağımlı değişken", "bağımsız değişken",
];
const unitNames = new Map(Object.entries({
  metre:"m", kilometre:"km", santimetre:"cm", milimetre:"mm", litre:"L", mililitre:"mL",
  gram:"g", kilogram:"kg", miligram:"mg", saniye:"s", dakika:"dk", derece:"°",
  volt:"V", amper:"A", watt:"W", pascal:"Pa", joule:"J", newton:"N", ohm:"Ω",
  metrekare:"m²", kilometrekare:"km²", santimetrekare:"cm²", metreküp:"m³",
}));
const copula = /(?:dır|dir|dur|dür|tır|tir|tur|tür)$/u;
const forbidden = /^(?:değil\p{L}*|yok|yanlış|ya|veya|ama|fakat|çünkü|ancak|önce|sonra|sadece|belki|asla|değilse|ise)$/u;
const span = (s: string) => s.split(" ");

export function statementForms(key: string[], paired: boolean): string[][] {
  if (key.length < 2 || key.length > 14 || key.some(t => forbidden.test(t))) return [];
  const result: string[][] = [];
  const line = key.join(" ");
  // Aynı yanıttaki ekleme bağlacı yalnız doğrulanmış, tam bir yargının içinde.
  function pair(label: string, value: string) {
    result.push(span(label+" "+value), span(label+" ise "+value));
    if (!paired) return;
    const lastVowel = label.match(/[aeıioöuü]/gu)?.at(-1);
    if (lastVowel) result.push(span(label + (/[aıou]/u.test(lastVowel) ? " da " : " de ") + value));
  }

  const classification = line.match(/^([\p{L} ]+?)(?: sözcüğü| kelimesi)? (sıfat|isim|fiil|zamir|edat|bağlaç|zarf|durum zarfı|zaman zarfı|birincil kaynak|ikincil kaynak|birinci el kaynak|ikinci el kaynak)(?:dır|dir|dur|dür|tır|tir|tur|tür)$/u);
  if (classification) pair(classification[1], classification[2]);
  if (key.length > 2 && key.at(-1) === "gerçekleşir" && /(?:ta|te|da|de)$/u.test(key.at(-2)!)) {
    const where = key.slice(0,-1);
    result.push(where, [...where, "olur"], [...where, "gerçekleşiyor"]);
  }
  for (const group of factors) {
    const tail = group.find(form => line.endsWith(" " + form));
    if (!tail) continue;
    const subject = line.slice(0, -tail.length - 1);
    if (/^\p{L}+(?: \p{L}+){0,5}$/u.test(subject)) {
      for (const form of group) result.push(span(subject + " " + form), span(subject + " ise " + form));
    }
  }
  // "Özne Deniz'dir" → "Deniz ise özne". Yalnız adlandırılan rol çevrilebilir.
  for (const role of roles) {
    if (!line.startsWith(role + " ")) continue;
    const rhs = line.slice(role.length + 1);
    if (rhs.includes(" ") && !copula.test(rhs)) continue;
    const value = rhs.replace(/ (?:sözcüğüdür|kelimesidir)$/u, "").replace(/ ' (?:dır|dir|dur|dür|tır|tir|tur|tür)$/u, "").replace(copula, "");
    if (!/^[\p{L}\d]+(?: [\p{L}\d]+){0,3}$/u.test(value) || value.length === 0 ||
        /(?:\bve\b|\bile\b|\d \p{L}+$)/u.test(value)) continue;
    pair(value, role);
    pair(role, value);
    if (role === "çözünen") result.push(span(value+" çözünür"), span(value+" çözünüyor"));
    if (role === "çözücü") result.push(span("çözen "+value), span(value+" çözücüdür"));
  }

  // "Yol 15 kilometredir" → "Yol on beş km". İşaret ve yazılı birim korunur.
  const measurement = /^(?:olur|çıkıyor|oluyor)$/u.test(key.at(-1)!) ? key.slice(0,-1) : key;
  const name = measurement.at(-1)!;
  const unit = name.replace(copula, "");
  const symbol = unitNames.get(unit);
  const names = symbol ? [unit, symbol] : Array.from(unitNames).find(([, code]) => name === code);
  if (names) {
    for (let start = Math.max(1, measurement.length - 6); start < measurement.length - 1; start++) {
      const subject = measurement.slice(0, start);
      if (!subject.every(w => /^\p{L}+$/u.test(w)) || subject.some(w => /^(?:eksi|artı|virgül)$/u.test(w))) continue;
      const quantity = measurement.slice(start, -1);
      const digits = spokenNumber(quantity.join(" "));
      if (!/^\d+(?:[.,]\d+)?$/u.test(digits)) continue;
      for (const u of names) {
        for (const n of [quantity, [digits], readWholeNumber(digits)]) {
          if (!n.length) continue;
          pair(subject.join(" "), [...n, u].join(" "));
        }
      }
      break;
    }
  }
  return result;
}
