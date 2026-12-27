/**
 * Kâğıtta çöz (17 Ekim 2026, ürün sahibinin kararı: kıyas ürünündeki gibi).
 *
 * kıyas ürününde canlı bakıldı: "Nasıl çözmek istiyorsun? Uygulamada / Kağıtta" → çalışma
 * kâğıdı yazdırılır ("Önce çalışma kağıdını yazdır"; Başla ancak sonra açılır) →
 * halka sayaç "89:59 kaldı" → "Bitir ve çözümlerini yükle" → her sayfanın fotoğrafı
 * (en çok 10) → "el yazını okuyup çözümlerini değerlendirir ve not verir".
 *
 * Bizde fotoğraflar öğretmen modeline okutulur; okunan cevaplar uygulamadaki cevapla
 * aynı biçime çevrilir (çoktan seçmelide tek şıkkın metni, açık uçluda
 * yazı) ve aynı notlandırmadan geçer.
 */

import { UNREADABLE_LINE_MARK } from "@/lib/learning/mock-exam/work-steps";

export const PAPER_MAX_PHOTOS = 10;
export const PAPER_LETTERS = ["A", "B", "C", "D", "E", "F"] as const;
/** Yazılı cevaptan okunan en çok satır ve satır başına karakter. */
const PAPER_MAX_LINES = 40;
const PAPER_LINE_CHARS = 300;

export type PaperQuestion = {
  id: string;
  text: string;
  options: string[];
  question_type: string;
};

/**
 * Modelin okuduğu tek soru: numara (1'den), işaretli harfler, yazılı cevap. `lines` çözümün satırları kâğıttaki
 * sırayla (okunamayan satır `UNREADABLE_LINE_MARK` ile yerinde durur); `text` son cevap, yalnız yedek.
 */
export type PaperRead = { n: number; choices?: string[]; text?: string; lines?: string[]; unreadable?: boolean };

const CHOICE_TYPES = new Set(["mcq", "true_false"]);

/** Baskı ve fotoğraf okuma aynı, kesintisiz numaralandırmayı kullanır. */
export function paperQuestions(questions: PaperQuestion[]): PaperQuestion[] {
  return questions.filter((q) => q.question_type !== "multi_mcq").map((q) =>
    q.question_type === "true_false" && !q.options.length ? { ...q, options: ["Doğru", "Yanlış"] } : q,
  );
}

/** Kâğıtta şıkları olan soru (çoktan seçmeli, doğru/yanlış). */
export function isChoiceQuestion(question: PaperQuestion): boolean {
  return CHOICE_TYPES.has(question.question_type) && question.options.length > 0;
}

export const PAPER_READ_SYSTEM =
  "Fotoğraflarda bir öğrencinin kâğıt üzerinde çözdüğü sınav var. Sana soruların listesini (numara, tür, şıklar) " +
  "veriyorum. Her soru için öğrencinin cevabını oku:\n" +
  "- Şıklı soruda öğrencinin işaretlediği kutu(lar)ın harfini yaz (A, B, C…). Karalanmış/silinmiş işaret sayılmaz. " +
  "İşaret yoksa choices boş dizi.\n" +
  "- Yazılı cevaplı soruda öğrencinin yazdığını OLDUĞU GİBİ yaz; düzeltme, tamamlama, yorum yok. Sayıda birimi de yaz.\n" +
  "- Yazılı cevapta öğrencinin ÇÖZÜMÜNÜ satır satır aktar: lines dizisine kâğıttaki her satırı kâğıttaki sırayla, " +
  "orijinal gösterimle (sayı, birim, işaret, denklem, ok) ayrı bir öğe olarak yaz; son cevap da son satır olur. " +
  "Hiçbir satırı düzeltme, tamamlama, sadeleştirme ya da atlama; hatalı görünen satırı da olduğu gibi yaz. " +
  "Karalanmış/üstü çizilmiş satırı alma. Okuyamadığın tek satır için o konuma {\"unreadable\":true} nesnesi koy; " +
  "tahmin yazma. text alanına yalnız son cevabı yaz.\n" +
  "- Okuyamadığın ya da fotoğrafta görünmeyen soruda unreadable true.\n" +
  "- Cevabı sen çözme; yalnız öğrencinin yazdığını oku. Soru numarası kâğıttaki numaradır; öğrenci cevabı kendi " +
  "kâğıdında devam ettirdiyse yanındaki soru numarasına bak.\n" +
  'Yalnız JSON döndür: {"answers":[{"n":1,"choices":["B"]},{"n":2,"lines":["…","…",{"unreadable":true},"…"],"text":"…"},' +
  '{"n":3,"unreadable":true}]}';

/** Model çıktısındaki `lines`: metin ya da `{unreadable:true}` nesnesi; sıra korunur, boş satır düşer. */
function readLines(raw: unknown): string[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const lines: string[] = [];
  for (const item of raw) {
    if (typeof item === "string") {
      const text = item.trim().slice(0, PAPER_LINE_CHARS);
      if (text) lines.push(text);
    } else if (item && typeof item === "object" && (item as { unreadable?: unknown }).unreadable === true) {
      lines.push(UNREADABLE_LINE_MARK);
    } else if (item && typeof item === "object" && typeof (item as { text?: unknown }).text === "string") {
      const text = (item as { text: string }).text.trim().slice(0, PAPER_LINE_CHARS);
      if (text) lines.push(text);
    }
  }
  return lines.slice(0, PAPER_MAX_LINES);
}

const compact = (text: string) => text.toLocaleLowerCase("tr").replace(/\s+/g, "");

/**
 * Yazılı cevabın metni: satırlar `\n` ile; son cevap satırlarda geçmiyorsa sona eklenir; satır yoksa `text`.
 * Böylece notlandırma (`/api/learning/exam/grade`) uygulamada yazılan cevapla aynı gövdeyi alır.
 */
export function paperAnswerText(row: Pick<PaperRead, "text" | "lines">): string {
  const lines = (row.lines ?? []).filter(Boolean);
  const text = row.text?.trim() ?? "";
  if (!lines.length) return text;
  const final = compact(text);
  const covered = !final || lines.some((line) => compact(line).includes(final));
  return (covered ? lines : [...lines, text]).join("\n");
}

export function paperReadUserPrompt(questions: PaperQuestion[]): string {
  const lines = paperQuestions(questions).map((question, index) => {
    const n = index + 1;
    if (isChoiceQuestion(question)) {
      const letters = question.options.map((_, i) => PAPER_LETTERS[i] ?? String(i + 1)).join(", ");
      return `${n}. şıklı soru; şıklar: ${letters}`;
    }
    return `${n}. yazılı cevaplı soru`;
  });
  return `SORULAR (${lines.length}):\n${lines.join("\n")}`;
}

export function parsePaperRead(raw: unknown): PaperRead[] {
  const list = (raw as { answers?: unknown } | null)?.answers;
  if (!Array.isArray(list)) return [];
  return list.flatMap((item) => {
    const row = (item ?? {}) as Record<string, unknown>;
    const n = Number(row.n);
    if (!Number.isInteger(n) || n < 1) return [];
    const lines = readLines(row.lines);
    return [
      {
        n,
        choices: Array.isArray(row.choices) ? row.choices.map((value) => String(value).trim().toUpperCase()) : undefined,
        text: typeof row.text === "string" ? row.text.trim() : undefined,
        ...(lines?.length ? { lines } : {}),
        unreadable: row.unreadable === true,
      },
    ];
  });
}

/**
 * Okunanı uygulamadaki cevap biçimine çevirir. Harf şık metnine; tek cevaplıda birden çok
 * işaret ya da tanınmayan harf boş sayılır (kâğıttaki kural: "tek kutucuğu işaretle").
 */
export function paperAnswers(
  questions: PaperQuestion[],
  read: PaperRead[],
): { answers: Record<string, string>; unread: number[] } {
  // Aynı soru iki fotoğrafta görünebilir. Son okuma önceki işareti ezmemeli.
  const byNumber = new Map<number, PaperRead[]>();
  for (const row of read) {
    const rows = byNumber.get(row.n);
    if (rows) rows.push(row);
    else byNumber.set(row.n, [row]);
  }
  const answers: Record<string, string> = {};
  const unread: number[] = [];
  paperQuestions(questions).forEach((question, index) => {
    const n = index + 1;
    const readings = byNumber.get(n) ?? [];
    const row = readings.at(-1);
    const choice = isChoiceQuestion(question);
    if (!row || row.unreadable || (choice && readings.some((reading) => reading.unreadable))) {
      unread.push(n);
      return;
    }
    if (choice) {
      const marks = [...new Set(readings.flatMap((reading) => reading.choices ?? []))];
      if (marks.length !== 1) {
        if (readings.length > 1 && marks.length > 1) unread.push(n);
        return;
      }
      const index = PAPER_LETTERS.indexOf(marks[0] as (typeof PAPER_LETTERS)[number]);
      if (index >= 0 && index < question.options.length) answers[question.id] = question.options[index]!;
      return;
    }
    const text = paperAnswerText(row);
    if (text) answers[question.id] = text.slice(0, 2000);
  });
  return { answers, unread };
}
