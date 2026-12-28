import { splitTurkishSentences } from "@/lib/text/turkish-sentences";
import type { LessonBoard } from "./live-board";

export const REPHRASE_LINE = "Bu satırı farklı anlat.";
export const RESUME_SOLUTION = "Kaldığımız yerden devam et.";

// Match only a reference to the teacher's working. A new arithmetic question
// ("eksi beş artı iki kaç?") should start a new page.
const signs: [RegExp, RegExp][] = [
  [/(?:^|\s)eksi(?=$|[^\p{L}])/u, /[−-]\s*(?:[\d($]|\p{L}(?!\p{L}))|(?:^|\s)eksi(?=$|[^\p{L}])/iu],
  [/(?:^|\s)artı(?=$|[^\p{L}])/u, /\+|(?:^|\s)artı(?=$|[^\p{L}])/iu],
  [/(?:^|\s)çarp(?:ı|ma)(?=$|[^\p{L}])/u, /×|\\times|\\cdot|\d\s*[*x]\s*\d|(?:^|\s)çarpı(?=$|[^\p{L}])/iu],
  [/(?:^|\s)böl(?:ü|me)(?=$|[^\p{L}])/u, /÷|\\frac|\d\s*\/\s*\d|(?:^|\s)bölü(?=$|[^\p{L}])/iu],
  [/(?:^|\s)eşit(?:lik|tir)?(?=$|[^\p{L}])/u, /=|(?:^|\s)eşittir(?=$|[^\p{L}])/iu],
];

export function signQuestion(text: string) {
  const ask = text.toLocaleLowerCase("tr").normalize("NFC");
  if (!/(?:^|\s)(?:neden|niye|niçin|nereden|nerden|buradaki|şuradaki|oradaki|işareti\p{L}*|nasıl geldi|nasıl oldu)(?:$|[^\p{L}])/u.test(ask)) return null;
  const matches = signs.filter(([name]) => name.test(ask));
  return matches.length === 1 ? matches[0][1] : null;
}

export function uniqueSignLine(sign: RegExp, rows: string[]) {
  const matches = rows.filter(row => sign.test(row));
  return matches.length === 1 ? matches[0] : null;
}

export function spokenSignLine(text: string, spoken: string) {
  const sign = signQuestion(text);
  return sign && uniqueSignLine(sign, splitTurkishSentences(spoken));
}

export function boardSignLine(text: string, lesson: LessonBoard, items: string[]) {
  if (!lesson.card) return spokenSignLine(text, lesson.spoken);
  const sign = signQuestion(text);
  return sign && uniqueSignLine(sign, lesson.card.kind === "summary" ? items : [lesson.card.body]);
}
