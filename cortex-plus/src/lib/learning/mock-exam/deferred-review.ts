/** Sadece deneme incelemesinden eklenen tek soru. Genel odaklı pratiğin tarifesi değişmez. */
export function deferredReviewRef(kind: string, raw: unknown): { examId: string; firstQuestionId: string } | null {
  if (kind !== "focused" || !raw || typeof raw !== "object") return null;
  const meta = raw as Record<string, unknown>;
  if (meta.adaptiveReason !== "mock" || !meta.mockReview || typeof meta.mockReview !== "object") return null;
  const { examId, firstQuestionId } = meta.mockReview as Record<string, unknown>;
  return typeof examId === "string" && examId && typeof firstQuestionId === "string" && firstQuestionId
    ? { examId, firstQuestionId } : null;
}
