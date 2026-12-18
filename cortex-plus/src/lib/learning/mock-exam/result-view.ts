import type { ExamVerdict } from "@/lib/learning/mock-exam/verdict-counts";

/* P11 (17 Aralık 2026, bayrak ui.v2.deneme): deneme sonucunun sade görünümü. Sayım notlandırmayla aynı işlevden. */

export const EXAM_RESULT_COPY = {
  /** Eski görünümün üst etiketi ("DENEME SONUCU"); büyük harf CSS ile. */
  kicker: "Deneme sonucu",
  outOf: "/ 100 puan",
  study: "Yanlışlarımı çalış",
  review: "Cevaplarını incele",
  again: "Yeni deneme oluştur",
  readiness: "Hazırlık durumunu gör",
} as const;

const VERDICT_NAME: Record<ExamVerdict, string> = { dogru: "doğru", kismen: "kısmen", yanlis: "yanlış", bos: "boş" };

/** Soru başına çubuk: soru sırasıyla; değerlendirmesi olmayan soru boş sayılır. Sıra yoksa değerlendirmelerin sırası. */
export function examResultBar(
  questionOrder: readonly string[],
  reviews: ReadonlyArray<{ questionId: string; verdict: ExamVerdict }>,
): { cells: ExamVerdict[]; label: string; legend: string[] } {
  const byId = new Map(reviews.map((r) => [r.questionId, r.verdict]));
  const cells: ExamVerdict[] = questionOrder.length
    ? questionOrder.map((id) => byId.get(id) ?? "bos")
    : reviews.map((r) => r.verdict);
  const count = (v: ExamVerdict) => cells.filter((c) => c === v).length;
  const parts = (["dogru", "kismen", "yanlis", "bos"] as const)
    .map((v) => [v, count(v)] as const)
    .filter(([v, n]) => n > 0 || v === "dogru")
    .map(([v, n]) => `${n} ${VERDICT_NAME[v]}`);
  return {
    cells,
    label: cells.length ? `${cells.length} soru: ${parts.join(", ")}` : "",
    legend: parts,
  };
}
