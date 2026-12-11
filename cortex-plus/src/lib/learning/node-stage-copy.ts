import { CREDIT_COSTS } from "@/lib/credits/config";
import { stepCreditCost } from "@/lib/learning/path-step-access";

/*
  Bekleme ekranının metinleri (10 Aralık 2026, T-2; saf). Başlık türe göre ve ikinci kelimesi italik vurgu
  ("Dersin *hazırlanıyor.*"); üstte mono "{TÜR} · {X} KREDİ"; altında "{adım adı} · notunun {N} sayfasından"
  (belgesizde "hazır müfredattan"). Aşama satırları gerçek aşama kaydından (`node-stage.ts`).
*/

const SUBJECT: Record<string, string> = {
  lesson: "Dersin",
  quiz: "Testin",
  true_false: "Doğru/yanlışın",
  flashcards: "Kartların",
  spaced: "Kartların",
  podcast: "Podcast'in",
  qa: "Soru-cevabın",
  focused: "Alıştırman",
  gaps: "Alıştırman",
  final_check: "Son kontrolün",
  written_exam: "Denemen",
  oral: "Sözlün",
};

const KIND_LABEL: Record<string, string> = {
  lesson: "DERS",
  quiz: "KONU TESTİ",
  true_false: "DOĞRU / YANLIŞ",
  flashcards: "KARTLAR",
  spaced: "KARTLAR",
  podcast: "PODCAST",
  qa: "SORU-CEVAP",
  focused: "ODAKLI PRATİK",
  gaps: "ODAKLI PRATİK",
  final_check: "SON KONTROL",
  written_exam: "YAZILI DENEME",
  oral: "SÖZLÜ",
};

/** Başlık iki parça: ilk kelime düz, "hazırlanıyor." italik. */
export function waitHeading(kind: string | null | undefined): { lead: string; emphasis: string } {
  return { lead: (kind && SUBJECT[kind]) || "İçeriğin", emphasis: "hazırlanıyor." };
}

/** Üst mono satır: "DERS · 5 KREDİ"; bedel tarifeden (`stepCreditCost`). Türü bilinmiyorsa null. */
export function waitKicker(kind: string | null | undefined): string | null {
  if (!kind || !KIND_LABEL[kind]) return null;
  const cost = stepCreditCost(kind);
  return `${KIND_LABEL[kind]} · ${cost} KREDİ`;
}

/** Alt satır: "{adım} · notunun 12 sayfasından"; belgesizde "hazır müfredattan"; sayfa bilinmiyorsa yalnız adım. */
export function waitSubline(step: string | null | undefined, input: { pages: number | null; documentFree: boolean } | null): string | null {
  const name = (step ?? "").trim();
  const source = input
    ? input.documentFree
      ? "hazır müfredattan"
      : input.pages && input.pages > 0
        ? `notunun ${input.pages} sayfasından`
        : null
    : null;
  if (name && source) return `${name} · ${source}`;
  return name || source;
}

/** Üç aşamanın adı: belgeli ya da belgesiz; ders ve öbür türler. */
export function waitStages(kind: string | null | undefined, documentFree: boolean): [string, string, string] {
  const first = documentFree ? "Hazır müfredat açılıyor" : "Notun okunuyor";
  if (kind === "lesson") return [first, "Öğretmen dersi yazıyor", "İlk ekran açılıyor"];
  return [first, "Sorular yazılıyor", "Son kontrol yapılıyor"];
}

/** Dipteki üçüncül satır. */
export const WAIT_REFUND_LINE = "Ders açılmazsa kredin kendiliğinden iade edilir.";
export const WAIT_REFUND_LINE_GENERIC = "Açılmazsa kredin kendiliğinden iade edilir.";

export function waitRefundLine(kind: string | null | undefined): string {
  return kind === "lesson" ? WAIT_REFUND_LINE : WAIT_REFUND_LINE_GENERIC;
}

/** Bekleme oyununun başlığı ("BEKLERKEN · DÜNKÜ TEKRARIN") ve sayaç ("1 / 3"). */
export const WAIT_REVIEW_KICKER = "BEKLERKEN · DÜNKÜ TEKRARIN";
export function waitReviewCount(index: number, total: number): string {
  return `${Math.min(total, index + 1)} / ${total}`;
}

/** Kredi tarifesinin dersi (test için). */
export const LESSON_STEP_COST = CREDIT_COSTS.lesson;
