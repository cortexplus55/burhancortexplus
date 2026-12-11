import { CREDIT_COSTS, WELCOME_CREDITS } from "@/lib/credits/config";
import { DETAILS, GOALS, type FirstRunAnswers } from "@/lib/platform/first-run";

/**
 * Yeni öğrencinin ilk ekranı (10 Aralık 2026, T-1; hiç hazırlığı yok, mobil ana ekran). Saf metin ve kurallar; bileşen
 * yalnız çizer. Sayılar `config.ts`'ten; süre ilk açılış cevabının kendi aralığıyla yazılır (uydurma gün sayısı yok).
 */

export const FIRST_SCREEN_COPY = {
  /** H1: "İlk dersini *birlikte* kuralım." (vurgu kelimesi italik). */
  titleBefore: "İlk dersini ",
  titleEmphasis: "birlikte",
  titleAfter: " kuralım.",
  invite: "Notunu ver, çalışma yolun çıksın.",
  noteTitle: "Notunu yükle",
  noteBody: "PDF, slayt, Word ya da defter fotoğrafı",
  pick: "Not seç",
  camera: "Fotoğraf çek",
  curriculumTitle: "Hazır müfredattan başla",
  solveTitle: "Tek bir soru çöz",
  solveBody: "Fotoğrafını çek, adım adım çözelim",
} as const;

export function curriculumBody(levelLabel: string): string {
  const level = levelLabel.trim();
  return level ? `${level} derslerinden seç; dosya gerekmez` : "Derslerinden seç; dosya gerekmez";
}

/** Kredi satırı: hediye yazıldıysa bedellerle, yazılmadıysa doğrulama çağrısı. */
export function firstScreenCreditLine(giftGranted: boolean): string {
  return giftGranted
    ? `${WELCOME_CREDITS} Kredi hediyen hesabında. Bir ders ${CREDIT_COSTS.lesson}, bir soru çözümü ${CREDIT_COSTS.question_solve} Kredi.`
    : `E-postanı doğrulayınca ${WELCOME_CREDITS} Kredi hediyen hesabına gelir.`;
}

/** İlk açılışta seçilen hedefin adı: "TYT", "11. sınıf yazılıları", "Tıp vize ve finalleri"; yoksa null. */
export function firstRunGoalLabel(answers: Pick<FirstRunAnswers, "goal" | "detail"> | null): string | null {
  if (!answers?.goal) return null;
  const detail = DETAILS[answers.goal]?.find((item) => item.id === answers.detail) ?? null;
  if (answers.goal === "okul") return detail ? `${detail.title} yazılıları` : "Yazılıların";
  if (answers.goal === "uni") return detail && detail.id !== "dig" ? `${detail.title} vize ve finalleri` : "Vize ve finallerin";
  if (detail) return detail.title;
  return GOALS.find((goal) => goal.id === answers.goal)?.title ?? null;
}

/** Sınava kalan süre, ilk açılıştaki aralığın kendi sözüyle; belli değilse null. */
export function firstRunExamSpan(examDate: string | null | undefined): string | null {
  switch (examDate) {
    case "hafta":
      return "bu hafta";
    case "ay":
      return "2–4 hafta";
    case "uc":
      return "1–3 ay";
    case "uzun":
      return "3 aydan fazla";
    default:
      return null;
  }
}

/**
 * Alt satır: "Hedefin TYT, sınavına 1–3 ay var. Notunu ver, çalışma yolun çıksın." Hedef ya da süre yoksa olanla;
 * ikisi de yoksa yalnız ikinci cümle.
 */
export function firstScreenSubline(answers: Pick<FirstRunAnswers, "goal" | "detail" | "examDate"> | null): string {
  const goal = firstRunGoalLabel(answers);
  const span = firstRunExamSpan(answers?.examDate);
  const when = span === null ? null : span === "bu hafta" ? "sınavın bu hafta" : `sınavına ${span} var`;
  if (goal && when) return `Hedefin ${goal}, ${when}. ${FIRST_SCREEN_COPY.invite}`;
  if (goal) return `Hedefin ${goal}. ${FIRST_SCREEN_COPY.invite}`;
  if (when) return `${when.charAt(0).toLocaleUpperCase("tr")}${when.slice(1)}. ${FIRST_SCREEN_COPY.invite}`;
  return FIRST_SCREEN_COPY.invite;
}
