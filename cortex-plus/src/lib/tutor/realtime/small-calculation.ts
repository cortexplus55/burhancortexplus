import { spokenNumber } from "@/lib/learning/number-response";
import { intToWords as name } from "@/lib/learning/speech-normalizer";

const capital = (text: string) => text[0]!.toLocaleUpperCase("tr") + text.slice(1);
const powers = "⁰¹²³⁴⁵⁶⁷⁸⁹";

/** A complete request for one small natural-number calculation. No partial
 * matching: leave signs, compound expressions, units and follow-ups alone.
 * Return the same internal markup that a streamed answer would produce. */
export function smallCalculation(text: string): string | null {
  if (text.length > 100) return null;
  const request = text.toLocaleLowerCase("tr").trim().replace(/[.!?]+$/u, "").replace(/\s+/gu, " ")
    .replace(/^(?:bilge|hocam)[,]? /u, "").replace(/^bana /u, "");
  const parts = /^(.+?) (kaç(?:tır| eder)?|nedir|öğret|anlat|açıkla)(?: lütfen)?$/u.exec(request);
  if (!parts) return null;
  const teach = /^(?:öğret|anlat|açıkla)$/u.test(parts[2]);
  const value = teach ? parts[1].replace(/(?<=\d)['’]y?[ıiuü]$/u, "").replace(/ dördü$/u, " dört") : parts[1];
  const formula = value.replace(/(?<=\d)[²³⁴]$/u, digit => "^" + powers.indexOf(digit));
  const power = /^([\p{L}\d]+)(?: (?:üzeri|üssü) | *\^ *)([\p{L}\d]+)$/u.exec(formula);
  if (power) {
    const base = spokenNumber(power[1]), exponent = spokenNumber(power[2]);
    if (!/^[2-9]$/u.test(base) || !/^[2-4]$/u.test(exponent)) return null;
    const x = Number(base), n = Number(exponent), result = x ** n;
    const factors = Array<string>(n).fill(base).join("\\times");
    const explanation = n === 4
      ? "İkişer gruplayalım. Her grupta " + name(x) + " kere " + name(x) + ", yani " + name(x * x) + " var. " +
        capital(name(x * x)) + " kere " + name(x * x) + ", " + name(result) + " eder."
      : capital(Array<string>(n).fill(name(x)).join(" çarpı ")) + ", " + name(result) + " eder.";
    const answer = teach
      ? capital(name(x)) + " üzeri " + name(n) + " ifadesinde taban " + name(x) + ". Üs bize " +
        name(n) + " tane " + name(x) + " yazıp çarpacağımızı söyler. " + explanation
      : capital(name(result)) + ". Çarpımda " + name(n) + " tane " + name(x) + " var.";
    return answer + "\n[[tahta|formula|Üslü sayılar|$" + base + "^" + exponent + "=" + factors + "=" + result + "$]]";
  }
  const root = /^(?:karekök |kare kök |√ *)([\p{L}\d]+(?: \p{L}+)?)$/u.exec(formula);
  if (!root || /^(?:eksi|artı) /u.test(root[1])) return null;
  const area = spokenNumber(root[1]);
  if (!/^[1-9]\d?$/u.test(area)) return null;
  const side = Math.sqrt(Number(area));
  if (side < 2 || !Number.isInteger(side)) return null;
  const a = name(Number(area)), s = name(side);
  const answer = teach
    ? "Karekök " + a + " için birim karelerden büyük bir kare yapalım. Her sırada " + s + " kare, toplam " + s +
      " sıra var. " + capital(s) + " kere " + s + ", " + a + " eder. Aradığımız kenar uzunluğu " + s + " birim."
    : capital(s) + ". Çünkü " + s + " kere " + s + ", " + a + " eder.";
  return answer + "\n[[tahta|formula|Karekök|$\\sqrt{" + area + "}=" + side + "$]]";
}
