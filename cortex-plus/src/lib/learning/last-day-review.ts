import { examPrepCramSheetHref } from "@/lib/learning/cram-sheet";
import {
  examPrepDueReviewHref, examPrepPodcastHref, examPrepTargetedReviewHref,
} from "@/lib/learning/exam-prep-hrefs";
import { DUO_WORDS_PER_MINUTE, SINGLE_WORDS_PER_MINUTE, podcastLengthSpec } from "@/lib/learning/podcast-formats";

export const REVIEW_BUDGETS = [10, 30, 60] as const;
export type ReviewBudget = (typeof REVIEW_BUDGETS)[number];
export type LastDayReview = {
  weak: string[];
  due: number;
  examDate: string;
  startsAt: number | null;
  checkedAt: number;
};

export function availableReviewBudgets(review: LastDayReview, now: number) {
  const remaining = review.startsAt === null ? Infinity : (review.startsAt - now) / 60_000;
  return REVIEW_BUDGETS.filter(minutes => minutes <= remaining);
}

/** Süreler hedef, seçici kendiliğinden üretim başlatmaz. Ölçüm yokken zayıflık iddia etme. */
export function lastDaySteps(prepId: string, review: LastDayReview, minutes: ReviewBudget) {
  const topics = review.weak.slice(0, minutes === 10 ? 1 : minutes === 30 ? 2 : 3);
  const format = minutes === 10 ? "ozet" : "diyalog";
  const spec = podcastLengthSpec(format);
  // Teklifteki ortalama yerine, izin verilen metnin tamamına dinleme payı ayır.
  const speed = spec.speakers === "duo" ? DUO_WORDS_PER_MINUTE : SINGLE_WORDS_PER_MINUTE;
  const audio = Math.ceil(spec.words.max / speed);
  const due = review.due ? Math.min(review.due * 2, minutes === 10 ? 2 : minutes === 30 ? 8 : 15) : 0;
  const formulas = minutes === 10 ? 2 : minutes === 30 ? 6 : 10;
  return [
    {
      label: topics.length ? `Eksiklerini tamamla · ${topics.join(", ")}` : "Henüz hazır olmadığın konuları çalış",
      minutes: minutes - due - formulas - audio,
      href: topics.length ? examPrepTargetedReviewHref(prepId) : null,
    },
    ...(due ? [{ label: "Günü gelenleri hatırla", minutes: due, href: examPrepDueReviewHref(prepId) }] : []),
    { label: "Önemli formüller ve tuzaklar", minutes: formulas, href: examPrepCramSheetHref(prepId) },
    { label: `${spec.label} podcast`, minutes: audio,
      href: examPrepPodcastHref(prepId, undefined, format) },
  ];
}
