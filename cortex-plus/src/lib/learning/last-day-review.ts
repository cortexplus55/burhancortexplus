import { examPrepCramSheetHref } from "@/lib/learning/cram-sheet";
import {
  examPrepDueReviewHref, examPrepPodcastHref, examPrepTargetedReviewHref,
} from "@/lib/learning/exam-prep-hrefs";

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
  const audio = minutes === 10 ? 1 : 6;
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
    { label: audio === 1 ? "Özet podcast" : "Diyalog podcast", minutes: audio,
      href: examPrepPodcastHref(prepId, undefined, audio === 1 ? "ozet" : "diyalog") },
  ];
}
