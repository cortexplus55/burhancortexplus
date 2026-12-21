import { CREDIT_COSTS, WELCOME_CREDITS } from "@/lib/credits/config";
import { DETAILS, GOALS, subjectsFor, type FirstRunAnswers } from "@/lib/platform/first-run";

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
  generalInvite: "Bugün ne öğrenmek istiyorsun?",
  noteTitle: "Notunu yükle",
  noteBody: "PDF, slayt, Word ya da defter fotoğrafı",
  pick: "Not seç",
  camera: "Fotoğraf çek",
  curriculumTitle: "Hazır müfredattan başla",
  solveTitle: "Tek bir soru çöz",
  solveBody: "Fotoğrafını çek, adım adım çözelim",
} as const;

/**
 * U1 (17 Aralık 2026, bayrak `ui.v2.ilkdeneyim`): ilk ekranın ekleri. Konu kutusu sohbetli kurulumu yazılan konuyla
 * açar (`?istem=`); çipler ders adıdır (kodda konu listesi tutulmaz: İÇERİK EV STİLİ). "Örneği dene" iki sayfası da
 * 0 Kredi: hoş geldin kredisi harcanmadan tahta görülür (yeni tarifede tahta 25 Kredi).
 */
export const FIRST_SCREEN_EXTRAS = {
  photoTip: "Işık iyi olsun; sayfayı düz ve tam çek, gölge düşmesin.",
  topicLabel: "Konu yaz",
  topicPlaceholder: "Örn. Hücre bölünmesi",
  topicStart: "Başla",
  sampleTitle: "Örneği dene",
  sampleLesson: "Örnek dersi incele",
  sampleBoard: "Tahta demosunu izle",
  sampleCost: "0 Kredi",
} as const;

export const SAMPLE_LESSON_HREF = "/ornek";
export const SAMPLE_BOARD_HREF = "/tahta/ornek";

/** Konudan sohbetli kurulum (yazılan konu kendiliğinden gönderilir). Boş ya da tek harf: null. */
export function topicSetupHref(topic: string): string | null {
  const value = topic.trim().replace(/\s+/g, " ").slice(0, 120);
  if (value.length < 2) return null;
  return `/deneme-sinavlari/olustur?istem=${encodeURIComponent(value)}`;
}

/** Hazır çipler: ilk açılışta seçilen dersler, yoksa hedefin dersleri (en çok 6). */
export function topicChips(
  answers: (Pick<FirstRunAnswers, "goal" | "subjects"> & Partial<Pick<FirstRunAnswers, "detail">>) | null,
  suggestions?: string[],
): string[] {
  const options = subjectsFor(answers?.goal ?? "", answers?.detail);
  const chosen = (answers?.subjects ?? [])
    .map((id) => options.find((option) => option.id === id)?.title ?? null)
    .filter((title): title is string => Boolean(title));
  const list = chosen.length ? chosen : suggestions?.length ? suggestions : options.map((option) => option.title);
  return [...new Set(list)].slice(0, 6);
}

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
  if (answers?.goal === "genel") return FIRST_SCREEN_COPY.generalInvite;
  const goal = firstRunGoalLabel(answers);
  const span = firstRunExamSpan(answers?.examDate);
  const when = span === null ? null : span === "bu hafta" ? "sınavın bu hafta" : `sınavına ${span} var`;
  if (goal && when) return `Hedefin ${goal}, ${when}. ${FIRST_SCREEN_COPY.invite}`;
  if (goal) return `Hedefin ${goal}. ${FIRST_SCREEN_COPY.invite}`;
  if (when) return `${when.charAt(0).toLocaleUpperCase("tr")}${when.slice(1)}. ${FIRST_SCREEN_COPY.invite}`;
  return FIRST_SCREEN_COPY.invite;
}
