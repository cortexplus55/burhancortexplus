import { readChoiceHistory } from "@/lib/learning/mock-exam/exam-draft";
import { isFeatureEnabled, SPACED_REVIEW_FLAG } from "@/lib/admin/feature-flags";
import { unresolvedExamReports } from "@/lib/learning/mock-exam/pending-reports";
import { reviewCards } from "@/lib/learning/mock-exam/review-cards";
import { reviewNotes } from "@/lib/learning/mock-exam/review-followup";
import { isUsableExamQuestion } from "@/lib/learning/mock-exam/single-key";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ParitySorShell } from "@/components/parity/sor-shell";
import { parseExamAnalysis } from "@/lib/learning/exam-analysis";
import { examThreadKey, loadReviewHistory, reviewKey } from "@/lib/learning/mock-exam/review-thread";
import { teacherCharacter, teacherCharacterFromMetadata } from "@/lib/teacher/characters";
import { ExamQuestionReviewClient } from "@/components/parity/exam-question-review-client";
import { requireStudentArea } from "@/lib/auth/session";
import { loadParityShellProps } from "@/lib/student/parity-shell-props";
import { mockElapsedLabel } from "@/lib/learning/mock-exam/time-limit";
import { scoringKeyTerms } from "@/lib/learning/mock-exam/key-terms";
import { rowVerdictCounts } from "@/lib/learning/mock-exam/verdict-counts";
import { parseStoredFirstError, parseStoredSteps, type WorkStepKind, type WorkStepVerdict } from "@/lib/learning/mock-exam/work-steps";
import { parseRedPen, type RedPen } from "@/lib/learning/mock-exam/red-pen";
import { uiV2 } from "@/lib/ui-v2/flags";
import { UiScope } from "@/lib/ui-v2/scope";
import "@/styles/ui-v2-deneme.css";
import { createServiceClient } from "@/lib/supabase/server";

export const metadata = { title: "Soru inceleme" };

type ReviewFeedback = {
  met: string[];
  missed: string[];
  note?: string;
  /** Çözümün satırları ve ilk hatalı satır (5 Kasım 2026). Eski kayıtta yok. */
  steps?: WorkStepVerdict[];
  firstError?: { line: number; kind?: WorkStepKind; note?: string };
  /** Kırmızı Kalemli Hoca (Faz 7, 20 Kasım 2026): yeşil ve kırmızı satırlar. Eski kayıtta yok. */
  redPen?: RedPen;
};

/** Açık uçlu notun ölçütleri (grade-exam: met / missed), puan notu (`step`) ve adımlar. Eski kayıtta yok. */
function reviewFeedback(raw: unknown): ReviewFeedback | null {
  const row =
    raw && typeof raw === "object" ? (raw as { met?: unknown; missed?: unknown; step?: unknown; steps?: unknown; firstError?: unknown }) : null;
  if (!row) return null;
  const list = (value: unknown) => (Array.isArray(value) ? value.filter((item): item is string => typeof item === "string" && item.trim().length > 0) : []);
  const met = list(row.met);
  const missed = list(row.missed);
  const note = typeof row.step === "string" && row.step.trim() ? row.step.trim() : undefined;
  const steps = parseStoredSteps(row.steps);
  const firstError = steps.length ? parseStoredFirstError(row.firstError, steps) : null;
  const redPen = parseRedPen(raw);
  if (!met.length && !missed.length && !note && !steps.length && !redPen) return null;
  return {
    met,
    missed,
    ...(note ? { note } : {}),
    ...(steps.length ? { steps } : {}),
    ...(firstError ? { firstError } : {}),
    ...(redPen ? { redPen } : {}),
  };
}

export default async function ExamQuestionReviewPage({
  params,
  searchParams,
}: {
  params: Promise<{ prepId: string; examId: string }>;
  searchParams: Promise<{ filtre?: string }>;
}) {
  const { prepId, examId } = await params;
  // P11: sonuçtaki "Yanlışlarımı çalış" doğru olmayanlarla açar.
  const { filtre } = await searchParams;
  const { supabase, user } = await requireStudentArea();
  const [shell, deneme] = await Promise.all([
    loadParityShellProps(supabase, user.id, user.email),
    uiV2("deneme", user.id),
  ]);

  const { data: exam } = await supabase
    .from("practice_exams")
    .select("id, title, exam_prep_id, started_at")
    .eq("id", examId)
    .eq("user_id", user.id)
    .maybeSingle();

  if (!exam || exam.exam_prep_id !== prepId) notFound();

  const { data: attempt } = await supabase
    .from("practice_exam_attempts")
    .select("id, score, analysis, completed_at, duration_seconds")
    .eq("exam_id", examId)
    .eq("user_id", user.id)
    // Yalnız notlanmış kayıt (22 Ekim 2026 inceleme): notlandıktan sonra kaydedilen taslak satırı en yeni
    // kayıt oluyor, inceleme puansız açılıyordu.
    .not("completed_at", "is", null)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  // Faz 2 (madde 7.3): notlanmış kayıt yoksa (sınav sürüyor ya da hiç başlamadı) cevap anahtarı açılmaz; öğrenci
  // sınavın kendisine döner. Eskiden inceleme adresi etkin sınavda bütün doğru cevapları gösteriyordu.
  if (!attempt) redirect(`/deneme-sinavlari/${prepId}/deneme/${examId}`);

  // Analiz sınav biterken zaten üretilip kaydediliyordu ama hiçbir yerde
  // gösterilmiyordu: öğrenci yalnızca doğru/yanlış listesini görüyordu.
  const analysis = parseExamAnalysis(attempt?.analysis as string | null);

  const notes = reviewNotes(attempt.analysis as string | null);
  const [{ data: questions }, { data: reviews }, pending, reviewEnabled] = await Promise.all([
    // Cevap anahtarı sütunları yalnız sunucu anahtarıyla okunur (göç 20261119150000). Buraya yalnız sınavın sahibi ve
    // yalnız NOTLANMIŞ kayıtla gelinir (yukarıdaki iki kontrol); süren sınavda anahtar hiçbir yoldan açılmaz.
    createServiceClient()
      .from("practice_exam_questions")
      .select("id, question_text, question_type, options, correct_answer, correct_answers, sort_order, rubric, model_answer, option_why, topic_id, topic_label, source_document_id, source_page")
      .eq("exam_id", examId)
      .order("sort_order"),
    attempt
      ? supabase
          .from("practice_exam_item_reviews")
          .select("id, question_id, user_answer, is_correct, explanation, liked, verdict, points_earned, points_max, feedback")
          .eq("attempt_id", attempt.id)
      : Promise.resolve({ data: [] as never[] }),
    unresolvedExamReports(createServiceClient(), user.id, examId),
    notes.uncertain.length ? isFeatureEnabled(createServiceClient(), SPACED_REVIEW_FLAG) : false,
  ]);

  if (!questions || !reviews) throw new Error("exam_review_unavailable");
  const reviewable = questions.filter((q) => isUsableExamQuestion(q));
  const ids = new Set(reviewable.map((q) => q.id));
  const excludedCount = (questions ?? []).length - reviewable.length;
  const mappedQuestions = reviewable.map((q) => ({
    id: q.id as string,
    question_text: q.question_text as string,
    topic_id: q.topic_id as string | null,
    topic_label: q.topic_label as string | null,
    option_why: Array.isArray(q.option_why) && q.option_why.every((v: unknown) => typeof v === "string") ? q.option_why as string[] : [],
    options: (q.options as string[]) ?? [],
    correct_answer: q.correct_answer as string | null,
    model_answer: q.model_answer as string | null,
    correct_answers: Array.isArray(q.correct_answers)
      ? (q.correct_answers as unknown[]).filter((item): item is string => typeof item === "string")
      : null,
    question_type: (q.question_type as string | null) ?? null,
    sort_order: (q.sort_order as number) ?? 0,
    // Açık uçlu soruda puan getiren kilit terimler ve birimler (31 Ekim 2026, Paket J3 #11).
    key_terms: ((q.options as string[] | null) ?? []).length
      ? []
      : scoringKeyTerms({
          rubric: (Array.isArray(q.rubric) ? (q.rubric as Array<{ criterion?: string } | string>) : []).map((item) =>
            typeof item === "string" ? item : String(item?.criterion ?? ""),
          ),
          modelAnswer: (q.model_answer as string | null) ?? null,
          questionText: q.question_text as string,
        }),
  }));

  const changes = readChoiceHistory(notes.fields.choiceHistory);
  const mappedReviews = (reviews ?? []).filter((r) => ids.has(r.question_id)).map((r) => ({
    id: r.id as string,
    question_id: r.question_id as string,
    user_answer: r.user_answer as string | null,
    is_correct: Boolean(r.is_correct),
    explanation: r.explanation as string | null,
    liked: Boolean(r.liked),
    pending: pending?.has(String(r.question_id)) ?? false,
    choiceChanges: Math.max(0, (changes[r.question_id]?.length ?? 0) - 1),
    uncertain: notes.uncertain.includes(String(r.question_id)),
    verdict: (r.verdict as string | null) ?? null,
    points_earned: r.points_earned != null ? Number(r.points_earned) : null,
    points_max: r.points_max != null ? Number(r.points_max) : null,
    keyFixed: (r.feedback as { keyFixed?: boolean } | null)?.keyFixed === true,
    feedback: reviewFeedback(r.feedback),
  }));

  // Scope saved explanations to the current completed review and its current
  // key. Missing history must never stop a student from reading the exam.
  const keys = new Map<string,string>();
  const byId = new Map(reviewable.map(q=>[q.id,q]));
  for (const r of reviews) {
    const q = byId.get(r.question_id);
    if (q && pending && !pending.has(q.id)) keys.set(reviewKey(r.id,q.id,q,r),r.id);
  }
  const threads = attempt.completed_at && keys.size
    ? await loadReviewHistory(createServiceClient(),user.id,examThreadKey(user.id,prepId,examId,attempt.id),keys).catch(()=>null)
    : null;

  // Kartlar isteğe bağlıdır. Kaynağı doğrulayamazsak inceleme kesilmesin.
  const cards = pending === null ? null : await reviewCards(supabase, user.id, prepId, reviewable, mappedReviews)
    .catch(() => null);

  // Deftere düşen sorular doğru olmayanlardır; ama "yanlış" diye sayılmaz (30 Ekim 2026, canlı tur: 1 yanlış + 6 boş
  // "7 yanlışın" diye yazıyordu). Sayım sonuç sayfasıyla aynı işlevden.
  const counts = rowVerdictCounts(mappedReviews);
  const wrongCount = counts.wrong + counts.blank + counts.partial;
  const notebookParts = [
    counts.wrong ? `${counts.wrong} yanlış` : "",
    counts.blank ? `${counts.blank} boş` : "",
    counts.partial ? `${counts.partial} kısmen` : "",
  ].filter(Boolean);
  const elapsed = attempt
    ? mockElapsedLabel(
        exam.started_at as string | null,
        attempt.completed_at as string | null,
        (attempt.duration_seconds as number | null) ?? null,
      )
    : "—";

  return (
    <ParitySorShell {...shell} chrome="session">
      {/* P11: yeni görünüm analiz kartını ve süre satırını da kapsar (bayrak kapalıyken sarmalayıcı yok). */}
      <UiScope keys={deneme ? ["deneme"] : []}>
        <ExamQuestionReviewClient
          prepId={prepId}
          examId={examId}
          examTitle={exam.title ?? "Deneme Sınavı"}
          score={attempt?.score != null ? Number(attempt.score) : null}
          excludedCount={excludedCount}
          questions={mappedQuestions}
          coachHistory={threads}
          teacherName={teacherCharacter(teacherCharacterFromMetadata(user.user_metadata)).name}
          reviews={mappedReviews.map(row => ({ ...row, savedCard: cards?.get(row.question_id) }))}
          reviewEnabled={reviewEnabled}
          initialOutOfTime={notes.outOfTime}
          recommendationsReady={pending !== null}
          initialFilter={filtre === "yanlis" ? "wrong" : "all"}
        >
          {!excludedCount && pending?.size === 0 && analysis.summary ? (
            <section className="exam-review-analysis mb-6 rounded-2xl border border-white/10 p-5">
              <h2 className="text-base font-semibold text-[var(--cs-text)]">
                Bu sınav sana ne söylüyor
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-[var(--cs-muted)]">
                {analysis.summary}
              </p>

              {analysis.weakTopics.length ? (
                <div className="mt-4">
                  <p className="exam-review-meta text-xs font-semibold uppercase tracking-wide text-[var(--cs-muted)]">
                    Puanı burada kaybettin
                  </p>
                  <ul className="mt-2 flex flex-wrap gap-2">
                    {analysis.weakTopics.map((topic) => (
                      <li
                        key={topic}
                        className="exam-review-weak rounded-full border border-amber-500/30 bg-amber-500/10 px-3 py-1 text-xs font-semibold text-amber-300"
                      >
                        {topic}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}

              {analysis.nextSteps.length ? (
                <div className="mt-4">
                  <p className="exam-review-meta text-xs font-semibold uppercase tracking-wide text-[var(--cs-muted)]">
                    Sırada ne yapmalısın
                  </p>
                  <ol className="mt-2 flex list-decimal flex-col gap-1 pl-5 text-sm text-[var(--cs-muted)]">
                    {analysis.nextSteps.map((step) => (
                      <li key={step}>{step}</li>
                    ))}
                  </ol>
                </div>
              ) : null}

              {wrongCount > 0 ? (
                <Link
                  href="/yanlislarim"
                  className="exam-review-notebook mt-5 inline-flex items-center gap-2 rounded-xl bg-action px-5 py-2.5 text-sm font-bold text-action-foreground transition-colors hover:bg-action-hover"
                >
                  {wrongCount} soru tekrar defterine düştü ({notebookParts.join(", ")}) — tekrar et
                </Link>
              ) : null}
            </section>
          ) : null}

          {elapsed !== "—" ? (
            <p className="mb-4 text-sm text-[var(--cs-muted)]">
              Çözüm süresi: <span className="font-semibold tabular-nums text-[var(--cs-text)]">{elapsed}</span>
            </p>
          ) : null}
        </ExamQuestionReviewClient>
      </UiScope>
    </ParitySorShell>
  );
}
