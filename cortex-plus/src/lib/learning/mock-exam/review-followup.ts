import { rowVerdict, type VerdictRow } from "./verdict-counts";

export function reviewNotes(raw: string | null | undefined) {
  let fields: Record<string, unknown> = {};
  try {
    const parsed = JSON.parse(raw || "{}");
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) fields = parsed;
    else fields = { summary: raw ?? "" };
  } catch {
    fields = { summary: raw ?? "" };
  }
  const ids = (values: unknown): string[] =>
    Array.isArray(values) ? values.filter((id): id is string => typeof id === "string") : [];
  return { fields, uncertain: ids(fields.uncertainIds), outOfTime: ids(fields.outOfTime) };
}

type Question = { id: string; topic_label?: string | null; topic_id?: string | null };
type Review = VerdictRow & { question_id: string; pending?: boolean; keyFixed?: boolean };
type Focus = { topicTitle: string; topicId: string | null; ids: string[]; wrong: number; partial: number };

/** Tek öneri. Önce en çok yanlış, eşitse en çok kısmi yanıt ve sınav sırası.
 * Boş bırakmak konu eksiği kanıtı değildir. Bekleyen itiraz puana dokunmadan çıkar. */
export function examFocus(questions: readonly Question[], reviews: readonly Review[]) {
  const byId = new Map(reviews.map(r => [r.question_id, r]));
  const grouped = new Map<string, Focus>();
  for (const q of questions) {
    const topicTitle = q.topic_label?.trim();
    const review = byId.get(q.id);
    if (!topicTitle || !review || review.pending || review.keyFixed) continue;
    const verdict = rowVerdict(review);
    if (verdict !== "yanlis" && verdict !== "kismen") continue;
    const key = q.topic_id || topicTitle.toLocaleLowerCase("tr");
    const group: Focus = grouped.get(key) ?? { topicTitle, topicId: q.topic_id ?? null, wrong: 0, partial: 0, ids: [] };
    if (verdict === "yanlis") group.wrong += 1;
    else group.partial += 1;
    group.ids.push(q.id);
    grouped.set(key, group);
  }
  const best = [...grouped.values()].sort((a, b) => b.wrong - a.wrong || b.partial - a.partial)[0];
  if (!best) return null;
  return { ...best, minutes: Math.min(3, best.ids.length) * 2, practiceIds: best.ids.slice(0, 3) };
}
