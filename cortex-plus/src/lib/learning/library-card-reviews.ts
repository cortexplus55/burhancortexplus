import type { SupabaseClient } from "@supabase/supabase-js";
import { istanbulDay } from "@/lib/istanbul-day";
import { NOT_STUDIO_EXAM_FILTER } from "@/lib/learning/studio-exam";
import { examReviewInterval } from "@/lib/learning/node-card-reviews";
import { applySm2, clampEase, defaultSm2, qualityFromCorrect } from "@/lib/learning/review-sm2";

type SetRow = { id: string; document_id: string | null; flashcards: { id: string }[] };
type Exam = { id: string; date: string; label: string };
export type DeckPlan = {
  exams: Exam[];
  suggested: string;
  dates: Record<string, string>;
  incomplete: boolean;
};
export type LibraryRating = { setId: string; cardId: string; knew: boolean; examId: string | null };
const key = (setId: string, cardId: string) => "studio:" + setId + ":" + cardId;

// The studio stores real card ids. Equal text in other sets and the node
// review key for an identical question must never share a learning history.
export async function libraryPlans(db: SupabaseClient, userId: string, sets: SetRow[]) {
  const plans = new Map<string, DeckPlan>();
  if (!sets.length) return plans;
  const ids = sets.flatMap(set => set.flashcards.map(card => key(set.id, card.id)));
  const chunks = Array.from({length: Math.ceil(ids.length / 40)},(_,i)=>ids.slice(i*40, (i+1)*40));
  const [exams, pages] = await Promise.all([
    db.from("exam_preps").select("id,title,exam_type,exam_date,document_id,source_document_ids")
      .eq("user_id", userId).or(NOT_STUDIO_EXAM_FILTER).gt("exam_date", istanbulDay())
      .order("exam_date").limit(50),
    Promise.all(chunks.map(keys => db.from("flashcard_reviews").select("card_key,due_at")
      .eq("user_id", userId).eq("card_source","studio").in("card_key", keys))),
  ]);
  const dates = new Map<string,string>();
  for (const page of pages) {
    for (const item of page.data ?? []) {
      const due = new Date(item.due_at);
      if (Number.isFinite(due.getTime())) dates.set(item.card_key, istanbulDay(due));
    }
  }
  const choices = (exams.data ?? []).map(exam => ({
    id: exam.id, date: exam.exam_date, label: exam.title || exam.exam_type || "Sınav",
  }));
  for (const set of sets) {
    const matches = (exams.data ?? []).filter(exam => set.document_id &&
      (exam.document_id === set.document_id || exam.source_document_ids?.includes(set.document_id)));
    const saved: Record<string,string> = {};
    for (const card of set.flashcards) {
      const day = dates.get(key(set.id,card.id));
      if (day) saved[card.id] = day;
    }
    plans.set(set.id, { exams: choices, suggested: matches.length === 1 ? matches[0].id : "",
      dates: saved, incomplete: Boolean(exams.error || pages.some(page=>page.error)) });
  }
  return plans;
}

export async function recordLibraryRating(
  db: SupabaseClient, userId: string, input: LibraryRating, now = new Date(), requestedDay: string | null = null,
) {
  const unavailable = { ok:false, status:503 } as const;
  const missing = { ok:false, status:404 } as const;
  const { setId, cardId, knew, examId } = input;
  const cardKey = key(setId,cardId);
  const [set, exam, history] = await Promise.all([
    db.from("flashcard_sets").select("id,flashcards!inner(id)").eq("user_id",userId)
      .eq("id",setId).eq("flashcards.id",cardId).maybeSingle(),
    examId ? db.from("exam_preps").select("id,exam_date").eq("user_id",userId)
      .eq("id",examId).or(NOT_STUDIO_EXAM_FILTER).maybeSingle() : null,
    db.from("flashcard_reviews").select("ease,interval_days,reps,lapses,last_reviewed_at,due_at")
      .eq("user_id",userId).eq("card_source","studio").eq("card_key",cardKey).maybeSingle(),
  ]);
  if (set.error || exam?.error || history.error) return unavailable;
  if (!set.data || !set.data.flashcards.some(card => card.id === cardId) || (examId && !exam?.data)) return missing;
  const prior = history.data;
  // A repeated key press, a network retry or another free pass through the
  // same deck cannot turn a miss into a success on the same Istanbul day.
  const today = istanbulDay(now);
  // A lost response may arrive on a later day. The client day is only a
  // precondition, never a timestamp to write. Older clients omit the header.
  if (prior?.last_reviewed_at && istanbulDay(new Date(prior.last_reviewed_at)) === (requestedDay ?? today)) {
    return { ok:true, dueOn:istanbulDay(new Date(prior.due_at)) } as const;
  }
  if ((requestedDay && requestedDay !== today) || (exam?.data && exam.data.exam_date <= today)) {
    return { ok:false, status:409 } as const;
  }
  const state = prior ? {
    easeFactor: clampEase(Number(prior.ease)), intervalDays:Number(prior.interval_days), repetitions:Number(prior.reps),
  } : defaultSm2();
  const next = applySm2(state,qualityFromCorrect(knew));
  const days = examReviewInterval(now,next.intervalDays,exam?.data?.exam_date);
  const due = new Date(now.getTime() + days * 86_400_000);
  // The selected exam limits the calendar only. Do not report this practice
  // as an exam answer, change a course's score or add a chat memory.
  const values = {
    ease: next.easeFactor, interval_days: days, reps: next.repetitions, lapses: (prior?.lapses ?? 0) + (knew ? 0 : 1),
    due_at: due.toISOString(), last_rating: knew ? "knew" : "missed", last_reviewed_at: now.toISOString(),
  };
  // Compare-and-set on the previous answer. Concurrent requests cannot
  // increment repetitions twice or replace the first grade.
  const saved = prior
    ? await db.from("flashcard_reviews").update(values).eq("user_id",userId).eq("card_source","studio")
      .eq("card_key",cardKey).eq("last_reviewed_at",prior.last_reviewed_at).select("card_key").maybeSingle()
    : await db.from("flashcard_reviews").insert({...values,user_id:userId,card_key:cardKey,card_source:"studio"})
      .select("card_key").maybeSingle();
  if (saved.error || saved.data?.card_key !== cardKey) return unavailable;
  return {ok:true, dueOn:istanbulDay(due)} as const;
}
