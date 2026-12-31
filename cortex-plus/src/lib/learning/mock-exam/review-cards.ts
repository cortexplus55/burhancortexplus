import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { istanbulDay } from "@/lib/istanbul-day";
import { libraryPlans, type DeckPlan } from "../library-card-reviews";
import { NOT_STUDIO_EXAM_FILTER } from "../studio-exam";
import { singleExamKey, type ExamKeyRow } from "./single-key";
import { rowVerdict, type VerdictRow } from "./verdict-counts";

type Question = ExamKeyRow & {
  id: string; topic_label: string | null; source_document_id: string | null; source_page: number | null;
};
type Review = VerdictRow & { question_id: string; pending: boolean; keyFixed: boolean };
export type ReviewCardOffer = {
  source: string;
  setId: string;
  title: string;
  card: { id: string; front: string; back: string };
  exam: DeckPlan["exams"][number];
  due?: string;
};

const clean = (value: string) => value.normalize("NFC").trim().replace(/\s+/gu, " ");
const term = (value: string) => clean(value).replace(/\.$/u, "").toLocaleLowerCase("tr");

// Yalnız notlanmış sorular için. Bir konu adı, şık harfi veya ortak dosya adı
// tek başına kartı belirlemez. Eşleşme yoksa üretim ya da başka desteye geçiş yok.
export async function reviewCards(
  db: SupabaseClient, userId: string, prepId: string, questions: Question[], reviews: Review[],
) {
  const offers = new Map<string, ReviewCardOffer>();
  const byId = new Map(reviews.map(row => [row.question_id, row]));
  const candidates = questions.flatMap(q => {
    const row = byId.get(q.id);
    const key = singleExamKey(q);
    if (!row || row.pending || row.keyFixed || row.is_correct || rowVerdict(row) !== "yanlis" ||
        typeof row.user_answer !== "string" || !row.user_answer.trim() || row.user_answer.trim() === key ||
        !q.source_document_id || !q.source_page || q.source_page < 1 || !q.topic_label?.trim() ||
        !key || q.question_type === "true_false" || !/\p{L}{4}/u.test(key)) return [];
    return [{ id: q.id, doc: q.source_document_id, page: q.source_page, topic: term(q.topic_label), answer: term(key) }];
  });
  if (!candidates.length) return offers;

  const { data: prep, error } = await db.from("exam_preps").select("id,document_id,source_document_ids")
    .eq("user_id", userId).eq("id", prepId).or(NOT_STUDIO_EXAM_FILTER).gt("exam_date", istanbulDay()).maybeSingle();
  if (error || !prep) return offers;
  const ids = [...new Set(candidates.map(q => q.doc).filter(id =>
    id === prep.document_id || prep.source_document_ids?.includes(id)))];
  const numbers = [...new Set(candidates.map(q => q.page))];
  if (!ids.length || ids.length * numbers.length > 500) return offers;

  const [docs, pages, sets] = await Promise.all([
    db.from("documents").select("id,file_name").eq("user_id", userId).in("id", ids)
      .eq("mime_type", "application/pdf").eq("status", "completed").is("deleted_at", null).is("part_of", null),
    db.from("document_pages").select("document_id,page_number,clean_text,text_content")
      .in("document_id", ids).in("page_number", numbers),
    db.from("flashcard_sets").select("id,title,document_id,flashcards!inner(id,front_text,back_text)")
      .eq("user_id", userId).in("document_id", ids).order("created_at", { ascending: false }).limit(20),
  ]);
  if (docs.error || pages.error || sets.error || !sets.data.length) return offers;
  const matches = candidates.flatMap(q => {
    const file = docs.data.find(doc => doc.id === q.doc)?.file_name;
    const page = pages.data.find(p => p.document_id === q.doc && p.page_number === q.page);
    if (!file || !page || !ids.includes(q.doc)) return [];
    const literal = q.answer.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const quote = new RegExp(`(?<![\\p{L}\\p{N}])${literal}(?![\\p{L}\\p{N}])`, "u");
    if (!quote.test(term(page.clean_text || page.text_content || ""))) return [];
    const found = sets.data.filter(s => s.document_id === q.doc && term(s.title) === q.topic)
      .flatMap(set => set.flashcards.filter(card => card.front_text.trim() && term(card.back_text) === q.answer)
        .map(card => ({ set, card })));
    if (found.length !== 1) return [];
    return [{ questionId: q.id, source: `${file} · s. ${q.page}`, ...found[0] }];
  });
  const plans = await libraryPlans(db, userId, [...new Set(matches.map(m => m.set))]);
  for (const { questionId, source, set, card } of matches) {
    const plan = plans.get(set.id);
    const exam = plan?.exams.find(e => e.id === prepId);
    if (!plan || plan.incomplete || !exam) continue;
    offers.set(questionId, {
      source, setId: set.id, title: set.title, exam, due: plan.dates[card.id],
      card: { id: card.id, front: card.front_text, back: card.back_text },
    });
  }
  return offers;
}
