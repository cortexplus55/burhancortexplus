import { actionCreditCost, creditLabel } from "@/lib/credits/config";

/*
  Sor ekranında birden çok soru (30 Kasım 2026, ürün sahibinin kararı: her soru ayrı sayılır, öğrenciye önceden
  söylenir, kaçını çözeceğini seçer). Öğretmen sohbetinin içinde her soru kendi çözüm kartıyla ("Soru 1/3" …) sırayla
  çözülür; /soru-coz'a gitmek gerekmez.

  Merkezi Kredi (3 Aralık 2026, Burhan): soru başına 2 Kredi (`IMAGE_SOLUTION`, tek kaynak `config.ts`). Birden çok
  soru varsa KREDİ DÜŞMEDEN ÖNCE soru sayısı ve toplam kredi gösterilir, öğrenci onaylar:
  - Fotoğraf: kredisiz tespit adımı (`/api/ai/solve/detect`, düşük düşünmeli tek görsel okuma) soruları sayar; tek
    soruysa doğrudan çözülür, birden çoksa teklif kartı ("2 soru bulundu · Toplam 4 Kredi"). Tespit düşerse çözücü
    eskisi gibi 1. soruyu çözer ve öbürlerini (`otherQuestions`) yine önce kredisiyle teklif eder.
  - Yazılı soru ve soru PDF'i: numaralı sorular metinden modelsiz ayrılır; sayı baştan bilinir.
  "Hepsini çöz" onayla tek istekte bütün soruların kredisi düşer (`/api/ai/solve/confirm`, her soru kendi anahtarıyla);
  sonra sorular sırayla çözülür, çözülemeyen sorunun kredisi iade edilir.

  Saf ve modelsiz; ders ya da konu sözcüğü yok.
*/

export type SplitQuestion = { n: string; text: string };

/** Soru çözümünün kredisi (soru başına; tek kaynak `config.ts`). */
export function questionSolveCredits(count = 1): number {
  return actionCreditCost("IMAGE_SOLUTION", Math.max(1, Math.trunc(count) || 1)) ?? 0;
}

/** Sırayla çözülecek en çok soru (tek istekte). */
export const MULTI_SOLVE_MAX = 10;

const fold = (text: string) => text.toLocaleLowerCase("tr").replace(/\s+/g, " ").trim();

/** "Soruları sırayla çöz", "hepsini çöz", "bu soruları çöz", "tüm soruları çöz". */
const SEQUENCE_RE =
  /sırayla\s+çöz|soruları\s+(?:sırayla\s+)?çöz|hepsini\s+çöz|tüm(?:ünü)?\s+(?:soruları\s+)?çöz|bütün\s+soruları\s+çöz|her\s+soruyu\s+çöz/u;

export function sequentialSolveRequested(text: string): boolean {
  return SEQUENCE_RE.test(fold(text));
}

/** Satır başında soru numarası: "1.", "1)", "1-", "Soru 1:", "S1." (şık satırı "A)" değildir). */
const HEAD_RE = /^\s*(?:(?:soru|s)\s*(\d{1,2})\s*[.):\-–]?|(\d{1,2})\s*[.)\-–])\s+(\S[\s\S]*)$/iu;

/**
 * Numaralı soruları ayırır: her numaralı satır yeni soru başlatır, ardından gelen satırlar (şıklar, devam) o soruya
 * eklenir. Numaralar ardışık artmalı (1, 2, 3 …); en az iki soru yoksa boş liste (tek soru bugünkü yoldan çözülür).
 */
export function splitNumberedQuestions(text: string, max = MULTI_SOLVE_MAX): SplitQuestion[] {
  const lines = String(text ?? "").replace(/\r\n/g, "\n").split("\n");
  const out: SplitQuestion[] = [];
  let current: SplitQuestion | null = null;
  for (const line of lines) {
    const head = HEAD_RE.exec(line);
    const number = head ? Number(head[1] ?? head[2]) : NaN;
    // İlk soru herhangi bir numarayla başlayabilir (sayfa 5. sorudan başlıyor olabilir); sonrakiler bir artmalı.
    const last: number | null = current ? Number((current as SplitQuestion).n) : null;
    const startsNew = Boolean(head) && Number.isFinite(number) && number >= 1 && (last === null || number === last + 1);
    if (startsNew) {
      if (current) out.push(current);
      current = { n: String(number), text: head![3]!.trim() };
      continue;
    }
    if (current && line.trim()) current.text += `\n${line.trim()}`;
  }
  if (current) out.push(current);
  const questions = out.filter((item) => item.text.replace(/\s+/g, " ").trim().length >= 8);
  return questions.length >= 2 ? questions.slice(0, max) : [];
}

/** Soru gibi duran metin: soru işareti, şık satırı ya da soru fiili. Ders ya da konu sözcüğü yok. */
const QUESTION_CUE =
  /\?|(?:^|\n)\s*[a-e]\s*[).]\s|kaçtır|kaç\s|nedir|hangisi|bulunuz|hesaplayınız|hesaplayın|çözünüz|gösteriniz|açıklayınız|yazınız|belirtiniz|sıralayınız/u;

/**
 * Yazılı numaralı liste gerçekten bir soru seti mi (öğrenci "1. konu … 2. konu …" diye bir liste de yazabilir): soruların
 * en az yarısı soru gibi durmalı.
 */
export function looksLikeQuestionSet(questions: readonly SplitQuestion[]): boolean {
  if (questions.length < 2) return false;
  // Satır sonları korunur (şık satırı "A)" satır başında aranır).
  const asking = questions.filter((question) => QUESTION_CUE.test(question.text.toLocaleLowerCase("tr"))).length;
  return asking >= Math.ceil(questions.length / 2);
}

/** Fotoğrafın ilk çözümünden sonra sırayla istenecek öbür soruların numaraları (yinelenen ve sayı olmayan atılır). */
export function remainingQuestionNumbers(otherQuestions: readonly string[] | undefined, solved?: string): string[] {
  const seen = new Set<string>(solved ? [solved] : []);
  const out: string[] = [];
  for (const raw of otherQuestions ?? []) {
    const n = String(raw).match(/\d{1,2}/)?.[0];
    if (!n || seen.has(n)) continue;
    seen.add(n);
    out.push(n);
  }
  return out.slice(0, MULTI_SOLVE_MAX - 1);
}

/** Kalan sorunun çözücüye giden notu (ONE_QUESTION_RULE numarayı okur). */
export function questionNote(n: string): string {
  return `${n}. soruyu çöz`;
}

/** Kartın üstündeki etiket: "Soru 2/5 · 3. soru". */
export function sequenceLabel(index: number, total: number, n?: string | null): string {
  return `Soru ${index}/${total}${n ? ` · ${n}. soru` : ""}`;
}

/**
 * Kredi düşmeden önce gösterilen cümle: soru sayısı ve toplam kredi ("2 soru bulundu · Toplam 4 Kredi"). İlk soru
 * çözüldükten sonra kalanlar için: "Bu sayfada 3 soru var · Kalan 2 soru · Toplam 4 Kredi".
 */
export function sequenceOfferLine(total: number, remaining: number, solvedFirst: boolean): string {
  const credits = creditLabel(questionSolveCredits(remaining));
  if (solvedFirst) return `Bu sayfada ${total} soru var · Kalan ${remaining} soru · Toplam ${credits}`;
  return `${total} soru bulundu · Toplam ${credits}`;
}

/** "Hepsini çöz (4 Kredi)" */
export function solveAllLabel(count: number): string {
  return `Hepsini çöz (${creditLabel(questionSolveCredits(count))})`;
}

/** "Yalnız 2. soruyu çöz (2 Kredi)"; numara bilinmiyorsa "Sıradakini çöz (2 Kredi)". */
export function solveOneLabel(n: string | null | undefined): string {
  const credits = creditLabel(questionSolveCredits(1));
  return n ? `Yalnız ${n}. soruyu çöz (${credits})` : `Sıradakini çöz (${credits})`;
}

/**
 * Öğrencinin notu belirli bir soruyu adıyla istiyor mu ("3. soruyu çöz", "3 numaralı soru", "soru 3"): o zaman tespit
 * ve teklif atlanır, yalnız o soru çözülür (2 Kredi). "3 soruyu da çöz" bir sayıdır, soru adı değildir.
 */
const NAMED_QUESTION_RE =
  /(?:^|[^\d.])(\d{1,2})\s*\.\s*sor|(?:^|[^\d])(\d{1,2})\s+numaral[ıi]\s+sor|\bsoru\s+(?:no\.?\s*)?(\d{1,2})\b/u;

export function namedQuestionNumber(note: string | null | undefined): string | null {
  const match = NAMED_QUESTION_RE.exec(String(note ?? "").toLocaleLowerCase("tr"));
  if (!match) return null;
  return match[1] ?? match[2] ?? match[3] ?? null;
}
