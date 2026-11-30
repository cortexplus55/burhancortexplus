/*
  Sor ekranında birden çok soru (30 Kasım 2026, ürün sahibinin kararı: her soru ayrı sayılır, öğrenciye önceden
  söylenir, kaçını çözeceğini seçer). Öğretmen sohbetinin içinde her soru kendi çözüm kartıyla ("Soru 1/3" …) sırayla
  çözülür; /soru-coz'a gitmek gerekmez.

  - Fotoğraf: ilk çözüm (çözücü notta numara yoksa 1. soruyu çözer) fotoğraftaki öbür soruların numaralarını verir
    (`otherQuestions`); kalanlar "N. soruyu çöz" notuyla aynı fotoğraftan sırayla istenir. Soru sayısı ilk çözümden
    sonra bilinir, ek model çağrısı yok.
  - Yazılı soru ve soru PDF'i: numaralı sorular metinden modelsiz ayrılır; sayı baştan bilinir.

  Saf ve modelsiz; ders ya da konu sözcüğü yok.
*/

export type SplitQuestion = { n: string; text: string };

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

/** Her soru ayrı çözüm hakkıdır; öğrenciye önceden söylenen cümle. */
export function sequenceOfferLine(total: number, remaining: number, solvedFirst: boolean): string {
  if (solvedFirst) {
    return `Bu sayfada ${total} soru var. Kalan ${remaining} soru için ${remaining} çözüm hakkı kullanılır (her soru ayrı sayılır).`;
  }
  return `${total} soru buldum. Her soru ayrı çözülür ve ${total} çözüm hakkı kullanılır (her soru ayrı sayılır).`;
}
