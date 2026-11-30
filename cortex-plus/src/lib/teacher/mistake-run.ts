import { QUICK_CHECK_MARK, parseQuickCheck } from "@/lib/teacher/quick-check";
import type { ChatAction } from "@/lib/ai/chat-material-link";

/*
  Yanlışlar defteri öğretmen sohbetinde (30 Kasım 2026, ürün sahibinin isteği): "Yanlışlar defterimdeki soruları
  çalıştır ve ilerlememi göster" denince öğretmen defterin ilk çözülmemiş sorusunu sohbetin içinde BİREBİR sorar ve
  altına "Yanlışlar Defterini Aç" ile "İlerleme Raporunu Gör" düğmelerini koyar.

  - Soru metni ve şıklar kayıttan, değiştirilmeden: yoklama kartını sunucu ekler (model yazmaz; yeniden yazınca soru
    değişebilirdi). Doğru şık modele de öğrenciye de bu turda gitmez.
  - Öğrenci şıkka dokununca ("Cevabım: B) …") cevap defterin kendi değerlendirmesiyle (`reviewMistake`) modelsiz
    notlanır ve defterdeki ilerleme güncellenir; öğretmene yalnız sonuç, doğru cevap ve kayıtlı açıklama gider.

  Saf yardımcılar burada; veritabanı okumaları çağıranda.
*/

export type NotebookMistake = {
  id: string;
  topicLabel: string | null;
  question: string;
  options: string[];
  correctAnswer: string | null;
  firstWrongAnswer: string | null;
  explanation: string | null;
  wrongCount: number;
};

const fold = (text: string) => text.toLocaleLowerCase("tr").replace(/\s+/g, " ").trim();

/** "Yanlışlar defterimdeki soruları çalıştır", "yanlışlarımı çöz", "yanlış defterimden soru sor", "ilerlememi göster". */
const NOTEBOOK_RE = /yanlış(?:lar)?(?:ım|ımı|ımdan|ımdaki)?\s*defter|yanlışlarım(?:ı|dan|daki)?\b|hata\s+defter/u;
const RUN_RE = /çalıştır|çöz|sor\b|sorar|tekrar|başla|göster|ilerleme|devam/u;

export function mistakeRunRequested(message: string): boolean {
  const text = fold(message);
  return NOTEBOOK_RE.test(text) && RUN_RE.test(text);
}

/** Defter turunda kart gelene kadar yanıtın altında duran durum satırı (ham kart taslağı yerine). */
export const MISTAKE_PENDING_LABEL = "Yanlışlar defterinden soru hazırlanıyor…";

/** Öğrencinin "ilerlememi göster" de dediği tur. */
export function progressRequested(message: string): boolean {
  return /ilerleme|ne\s+kadar\s+ilerle|durumum/u.test(fold(message));
}

/** Sohbet içinde sorulabilir mi: metni ve en az iki şıkkı olan kayıt. */
export function askableMistake(row: NotebookMistake): boolean {
  return row.question.trim().length > 0 && row.options.filter((option) => option.trim()).length >= 2;
}

const LETTERS = ["A", "B", "C", "D", "E"] as const;

/** Yoklama kartı (sunucu ekler): soru ve şıklar kayıttaki gibi, A'dan sırayla, en çok beş şık. */
export function mistakeQuickCheckBlock(row: NotebookMistake): string {
  const question = row.question.replace(/\s+/g, " ").trim();
  const options = row.options.map((option) => option.replace(/\s+/g, " ").trim()).filter(Boolean).slice(0, LETTERS.length);
  return [`> ${QUICK_CHECK_MARK} ${question}`, ...options.map((option, index) => `> ${LETTERS[index]}) ${option}`)].join("\n");
}

export const MISTAKE_ACTIONS: ChatAction[] = [
  { kind: "mistakes", label: "📕 Yanlışlar Defterini Aç", context: "Bütün çözülmemiş soruların", href: "/yanlislarim" },
  { kind: "progress", label: "📈 İlerleme Raporunu Gör", context: "Konu konu durumun", href: "/ilerleme" },
];

export type NotebookCounts = { open: number; mastered: number };

/** Bu turun satırı: öğretmen kısa bir giriş yazar; soruyu kendisi yazmaz (kartı sistem ekler). */
export function mistakeRunTurnLine(input: { first: NotebookMistake | null; counts: NotebookCounts; progress: boolean }): string {
  const { first, counts } = input;
  const progress = input.progress
    ? ` İlerlemesi: defterde ${counts.open} çözülmemiş, ${counts.mastered} öğrenilmiş soru var; bunu tek cümleyle, sayılarla söyle.`
    : "";
  if (!first) {
    return (
      "YANLIŞLAR DEFTERİ — BU TUR (kesin): Öğrenci defterindeki soruları çalışmak istiyor ama defterde şu an sorulabilecek " +
      `çözülmemiş soru yok.${progress} Bunu sıcak ve kısa söyle; uydurma soru yazma. Cevabın altında defteri ve ilerleme ` +
      "raporunu açan düğmeler var."
    );
  }
  const topic = first.topicLabel?.trim() ? ` (konu: ${first.topicLabel.trim()})` : "";
  const earlier = first.firstWrongAnswer?.trim() ? ` Öğrenci bu soruda daha önce «${first.firstWrongAnswer.trim()}» demişti.` : "";
  return (
    "YANLIŞLAR DEFTERİ — BU TUR (kesin): Öğrenci defterindeki çözülmemiş soruları çalışmak istiyor. Defterin ilk sorusu" +
    `${topic} cevabının hemen altına sistem tarafından şıklarıyla birlikte BİREBİR eklenecek.${earlier}${progress} ` +
    "Sen yalnız 1-2 kısa, sıcak cümleyle başlat (ör. ilk sorudan başladığınızı söyle, acele etmemesini iste). Soruyu, " +
    "şıkları, ipucunu ya da doğru cevabı YAZMA; başka yoklama ya da soru sorma. Cevabın altında defteri ve ilerleme " +
    "raporunu açan düğmeler var."
  );
}

/** Öğrencinin yoklama cevabı ("Cevabım: B) metin") → şıkkın metni; değilse null. */
export function quickCheckAnswerText(message: string): string | null {
  const match = /^\s*Cevabım:\s*[A-E]\)\s*([\s\S]+?)\s*$/u.exec(message);
  return match ? match[1]!.trim() : null;
}

/** Son öğretmen mesajındaki yoklamanın sorusu defterdeki hangi kayıt (birebir). */
export function mistakeForAnsweredCheck(lastAssistant: string, rows: readonly NotebookMistake[]): NotebookMistake | null {
  const check = parseQuickCheck(lastAssistant);
  if (!check) return null;
  const asked = fold(check.question);
  return rows.find((row) => fold(row.question) === asked) ?? null;
}

/** Notlanan cevabın satırı: sonuç kesin (sistem notladı), öğretmen açıklar ve sıradakini teklif eder. */
export function mistakeGradeTurnLine(input: {
  correct: boolean;
  mastered: boolean;
  correctAnswer: string | null;
  explanation: string | null;
  remaining: number;
}): string {
  const verdict = input.correct
    ? `Öğrencinin cevabı DOĞRU (sistem defterin anahtarıyla kontrol etti).${input.mastered ? " Bu soru artık öğrenildi sayıldı ve defterden çıktı." : ""}`
    : `Öğrencinin cevabı YANLIŞ (sistem defterin anahtarıyla kontrol etti). Doğru cevap: «${input.correctAnswer ?? "kayıtta yok"}».`;
  const why = input.explanation?.trim() ? ` Kayıtlı açıklama: ${input.explanation.trim().slice(0, 600)}` : "";
  const next =
    input.remaining > 0
      ? ` Defterde ${input.remaining} çözülmemiş soru daha var; sonunda sıradaki soruya geçmeyi tek cümleyle teklif et.`
      : " Defterde çözülmemiş soru kalmadı; bunu kutla.";
  return (
    `YANLIŞLAR DEFTERİ — CEVAP (kesin): ${verdict}${why} Sonucu ilk cümlede söyle; yanlışsa yargısız, nedenini 2-3 ` +
    `kısa cümleyle açıkla. Sonucu değiştirme.${next}`
  );
}
