"use client";

import { studioScreen } from "@/lib/studio-screen";
import Link from "next/link";
import { useMemo, useState } from "react";
import {
  ArrowLeft,
  CheckCircle2,
  RotateCcw,
  Sparkles,
  XCircle,
} from "lucide-react";
import { ReviewTools } from "@/components/parity/review-tools";
import { QuestionReportButton } from "@/components/learning/question-report-button";
import { cn } from "@/lib/utils";
import { rowVerdict, verdictCounts } from "@/lib/learning/mock-exam/verdict-counts";
import { answerOptionState } from "@/lib/learning/answer-option";
import { KEY_TERMS_TITLE } from "@/lib/learning/mock-exam/key-terms";
import { firstErrorSentence, type WorkStepKind, type WorkStepVerdict } from "@/lib/learning/mock-exam/work-steps";
import type { RedPen } from "@/lib/learning/mock-exam/red-pen";
import { RedPenSheet } from "@/components/parity/red-pen-sheet";
import { RichBody } from "@/components/parity/lesson-rich-text";

type ReviewFeedback = {
  met: string[];
  missed: string[];
  note?: string;
  /** Çözümün satırları ve ilk hatalı satır (5 Kasım 2026); eski kayıtta yok. */
  steps?: WorkStepVerdict[];
  firstError?: { line: number; kind?: WorkStepKind; note?: string };
  /** Kırmızı Kalemli Hoca (Faz 7, 20 Kasım 2026); eski kayıtta yok. */
  redPen?: RedPen;
};

/**
 * Kayıttaki kırmızı kalem satırları; soru sonradan geçersiz sayılıp tam puan aldıysa (🚩 bildirim) kırmızı satırlar
 * artık doğru değildir, blok çizilmez.
 */
function liveRedPen(review: ReviewItem | undefined): RedPen | null {
  const redPen = review?.feedback?.redPen;
  if (!redPen) return null;
  const full = review?.points_max != null && review.points_earned != null && review.points_earned >= review.points_max;
  if (full && redPen.deductionAlerts.length) return null;
  return redPen;
}

type ReviewItem = {
  id: string;
  question_id: string;
  user_answer: string | null;
  is_correct: boolean;
  explanation: string | null;
  liked: boolean;
  /** Kayıtlı karar; eski kayıtta yok, o zaman is_correct. */
  verdict?: string | null;
  points_earned?: number | null;
  points_max?: number | null;
  /** Açık uçlu cevapta karşılanan ve eksik kalan ölçütler. */
  feedback?: ReviewFeedback | null;
};

const STEP_STATUS_MARK: Record<WorkStepVerdict["status"], string> = { ok: "✓", error: "✗", unknown: "·" };
const STEP_STATUS_LABEL: Record<WorkStepVerdict["status"], string> = { ok: "doğru", error: "hatalı", unknown: "değerlendirilmedi" };

/**
 * Çözümün satırları (5 Kasım 2026): her satır ✓ / ✗ / · ; ilk hatalı satır vurgulu, altında tek cümle
 * ("3. satırda işaret hatası: …"). Puan notu (`note`) satır cümlesinin kendisiyse ikinci kez yazılmaz.
 */
export function WorkStepList({ steps, firstError, note }: { steps: WorkStepVerdict[]; firstError?: ReviewFeedback["firstError"]; note?: string }) {
  const errorLine = firstError?.line ?? null;
  const sentence = firstError ? note ?? firstErrorSentence(firstError) : null;
  return (
    <ol className="cp-review-steps space-y-1.5" aria-label="Çözümünün satırları">
      {steps.map((step) => {
        const highlighted = step.n === errorLine;
        return (
          <li
            key={step.n}
            className={cn(
              "flex min-w-0 flex-wrap items-start gap-2 rounded-xl border px-3 py-2 text-sm",
              highlighted
                ? "border-rose-500/50 bg-rose-950/30 text-rose-100"
                : step.status === "ok"
                  ? "border-emerald-500/20 bg-emerald-950/10 text-[var(--cp-text)]"
                  : "border-[var(--cp-border)] bg-[var(--cp-surface-2)] text-[var(--cp-text)]",
            )}
            aria-current={highlighted ? "true" : undefined}
          >
            <span className="w-6 shrink-0 text-xs font-bold tabular-nums text-[var(--cp-muted)]">{step.n}.</span>
            <span
              className={cn(
                "w-4 shrink-0 text-center text-sm font-bold",
                step.status === "ok" ? "text-emerald-400" : step.status === "error" ? "text-rose-400" : "text-[var(--cp-muted)]",
              )}
              aria-label={STEP_STATUS_LABEL[step.status]}
              role="img"
            >
              {STEP_STATUS_MARK[step.status]}
            </span>
            <span className="min-w-0 flex-1 basis-[8rem] whitespace-pre-wrap break-words leading-snug">{step.text}</span>
            {highlighted && sentence ? (
              <p className="basis-full pl-12 text-sm font-semibold leading-snug text-rose-300">{sentence}</p>
            ) : null}
          </li>
        );
      })}
    </ol>
  );
}

type Verdict = "dogru" | "kismen" | "yanlis" | "bos";

/** Açık uçlu cevap kısmi puan alabilir (17 Ekim 2026); "Yanlış / Boş" demek 7/10 alanı yanlış gösteriyordu. */
export function reviewVerdict(review: ReviewItem | undefined): Verdict {
  return rowVerdict(review);
}

const VERDICT_LABEL: Record<Verdict, string> = { dogru: "Doğru", kismen: "Kısmen doğru", yanlis: "Yanlış", bos: "Boş" };

type QuestionItem = {
  id: string;
  question_text: string;
  options: string[];
  correct_answer: string | null;
  /** Çok cevaplı soruda bütün doğrular. Eski kayıtta yok; o zaman `correct_answer`. */
  correct_answers?: string[] | null;
  question_type?: string | null;
  sort_order?: number;
  /** Açık uçlu soruda puan getiren kilit terimler ve birimler (Paket J3 #11). */
  key_terms?: string[];
};

/**
 * Sorunun doğru şıkları (28 Ekim 2026, Paket A). İnceleme yalnız eski `correct_answer` sütununu
 * okuyordu: çok cevaplı soruda yalnız ilk doğru "Doğru yanıt" rozetini alıyor, öğrencinin işaretlediği
 * ikinci doğru şık "Senin yanıtın" diye kırmızı görünüyordu.
 */
export function correctOptionSet(question: Pick<QuestionItem, "correct_answer" | "correct_answers">): Set<string> {
  const list = (question.correct_answers ?? []).map((answer) => answer.trim()).filter(Boolean);
  if (list.length) return new Set(list);
  return new Set(question.correct_answer?.trim() ? [question.correct_answer.trim()] : []);
}

/** Öğrencinin işaretledikleri: çok cevaplıda "a|b" olarak kayıtlı. */
export function userAnswerSet(answer: string | null | undefined, multi: boolean): Set<string> {
  const raw = (answer ?? "").trim();
  if (!raw) return new Set();
  if (!multi) return new Set([raw]);
  return new Set(raw.split("|").map((part) => part.trim()).filter(Boolean));
}

export function ExamQuestionReviewClient({
  prepId,
  examId,
  examTitle,
  score: initialScore,
  questions: initialQuestions,
  reviews: initialReviews,
  initialFilter = "all",
}: {
  prepId: string;
  examId: string;
  examTitle: string;
  score: number | null;
  questions: QuestionItem[];
  reviews: ReviewItem[];
  /** P11: sonuçtaki "Yanlışlarımı çalış" doğru olmayanlarla açar (`?filtre=yanlis`). */
  initialFilter?: "all" | "correct" | "wrong";
}) {
  // Bildirilip düzeltilen soru (Paket J2 #10) sayfa yenilenmeden yerinde güncellenir.
  const [score, setScore] = useState(initialScore);
  const [questions, setQuestions] = useState(initialQuestions);
  const [reviews, setReviews] = useState(initialReviews);
  const [filter, setFilter] = useState<"all" | "correct" | "wrong">(initialFilter);

  const reviewMap = useMemo(() => {
    return new Map(reviews.map((r) => [r.question_id, r]));
  }, [reviews]);

  const stats = useMemo(() => {
    // Sonuç sayfası ve notlandırmayla aynı sayım (30 Ekim 2026, Paket I #7): boş yanlış sayılmaz.
    return verdictCounts(questions.map((q) => reviewVerdict(reviewMap.get(q.id))));
  }, [questions, reviewMap]);

  const filteredQuestions = useMemo(() => {
    if (filter === "all") return questions;
    return questions.filter((q) => {
      const r = reviewMap.get(q.id);
      if (filter === "correct") return reviewVerdict(r) === "dogru";
      return reviewVerdict(r) !== "dogru";
    });
  }, [filter, questions, reviewMap]);

  return (
    <div {...studioScreen(42)} className="cp-exam-suite-container exam-review-root max-w-4xl mx-auto px-4 py-6 space-y-6">
      {/* Top Navigation Bar */}
      <div className="exam-review-nav flex flex-wrap items-center justify-between gap-4 pb-2 border-b border-[var(--cp-border)]">
        <Link
          href={`/deneme-sinavlari/${prepId}/sonuc?examId=${examId}${
            score != null ? `&score=${score}` : ""
          }`}
          className="cp-tap inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-surface-2 hover:bg-surface-3 border border-[var(--cp-border)] text-xs font-medium text-[var(--c-text-muted)] hover:text-[var(--cp-text)] transition-all shadow-sm exam-review-back"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Sonuca dön</span>
        </Link>

        <div className="flex items-center gap-2">
          <Link
            href={`/deneme-sinavlari/${prepId}/deneme/${examId}`}
            className="cp-tap inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-action-soft hover:bg-action-soft border border-action/30 text-xs font-semibold text-action transition-all exam-review-retry"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Tekrar Çöz</span>
          </Link>
        </div>
      </div>

      {/* Header Summary Hero */}
      <div className="exam-review-hero rounded-3xl border border-[var(--cp-border)] bg-[var(--cp-surface)] backdrop-blur-xl p-6 sm:p-8 shadow-2xl relative overflow-hidden">
        <div className="exam-review-glow absolute top-0 right-0 -mr-16 -mt-16 w-48 h-48 bg-action-soft rounded-full blur-3xl pointer-events-none" />

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-6">
          <div>
            <div className="exam-review-kicker inline-flex items-center gap-2 px-3 py-1 rounded-full bg-action-soft border border-action/20 text-xs font-semibold text-action mb-3">
              <Sparkles className="w-3.5 h-3.5" />
              <span className="exam-review-full">Soru Soru Çözüm Analizi</span>
              <span className="exam-review-compact">{examTitle} · {questions.length} soru</span>
            </div>
            <h1 className="exam-review-title text-2xl sm:text-3xl font-bold text-[var(--cp-text)] tracking-tight">
              <span className="exam-review-full">{examTitle}</span>
              <span className="exam-review-compact">{stats.correct} doğru</span>
            </h1>
            <p className="text-sm text-[var(--cp-muted)] mt-1">
              Soruların doğru cevaplarını ve Cortex Plus çözüm açıklamalarını incele.
            </p>
          </div>

          {/* Score Badge */}
          {score != null ? (
            <div
              style={{ "--exam-score": `${Math.max(0, Math.min(100, score))}%` } as React.CSSProperties}
              className="exam-review-scorebox flex-shrink-0 flex sm:flex-col items-center justify-center px-6 py-4 rounded-2xl bg-surface-2 border border-[var(--cp-border)] text-center gap-2 sm:gap-0">
              <span className="exam-review-meta text-xs uppercase tracking-wider text-[var(--cp-muted)] font-semibold">
                Sınav Puanı
              </span>
              <span className="exam-review-score text-3xl sm:text-4xl font-bold text-violet-400">
                {score}
              </span>
            </div>
          ) : null}
        </div>

        {/* Filter Tabs & Quick Stats */}
        <dl className="exam-setting-facts">
          <div><dt>Yanlış sayısı</dt><dd>{stats.wrong}</dd></div>
          <div><dt>Boş</dt><dd>{stats.blank}</dd></div>
        </dl>
        <div className="exam-review-filters mt-8 pt-6 border-t border-[var(--cp-border)] flex flex-wrap items-center justify-between gap-4">
          <div className="exam-review-tabs inline-flex p-1 rounded-xl bg-surface-2 border border-[var(--cp-border)]">
            <button
              type="button"
              onClick={() => setFilter("all")}
              data-active={filter === "all" ? "" : undefined}
              className={cn(
                "exam-review-tab px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all",
                filter === "all"
                  ? "bg-action text-white shadow-md shadow-glow-action"
                  : "text-[var(--cp-muted)] hover:text-[var(--cp-text)]",
              )}
            >
              Tüm Sorular ({stats.total})
            </button>
            <button
              type="button"
              onClick={() => setFilter("correct")}
              data-active={filter === "correct" ? "" : undefined}
              className={cn(
                "exam-review-tab px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all",
                filter === "correct"
                  ? "bg-emerald-600 text-white shadow-md shadow-emerald-600/30"
                  : "text-[var(--cp-muted)] hover:text-emerald-400",
              )}
            >
              Doğrular ({stats.correct})
            </button>
            <button
              type="button"
              onClick={() => setFilter("wrong")}
              data-active={filter === "wrong" ? "" : undefined}
              className={cn(
                "exam-review-tab px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all",
                filter === "wrong"
                  ? "bg-rose-600 text-white shadow-md shadow-rose-600/30"
                  : "text-[var(--cp-muted)] hover:text-rose-400",
              )}
            >
              Doğru olmayanlar ({stats.wrong + stats.blank + stats.partial})
            </button>
          </div>

          <div className="exam-review-counts flex flex-wrap items-center gap-4 text-xs font-medium text-[var(--cp-muted)]">
            <span className="flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-emerald-400" />
              {stats.correct} Doğru
            </span>
            {stats.partial ? (
              <span className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-amber-400" />
                {stats.partial} Kısmen
              </span>
            ) : null}
            <span className="flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-rose-400" />
              {stats.wrong} Yanlış
            </span>
            {stats.blank ? (
              <span className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-[var(--cp-muted)]" />
                {stats.blank} Boş
              </span>
            ) : null}
          </div>
        </div>
      </div>

      {/* Questions List */}
      <div className="space-y-6">
        {filteredQuestions.map((question) => {
          const review = reviewMap.get(question.id);
          const options = question.options ?? [];
          const verdict = reviewVerdict(review);
          const open = options.length === 0;
          const points =
            review?.points_max != null && review.points_earned != null
              ? `${Number.isInteger(review.points_earned) ? review.points_earned : review.points_earned.toFixed(1)}/${review.points_max} puan`
              : null;
          const correctSet = correctOptionSet(question);
          const multi = question.question_type === "multi_mcq" || correctSet.size > 1;
          const picked = userAnswerSet(review?.user_answer, multi);
          const explanation =
            review?.explanation ||
            (correctSet.size > 1
              ? `Doğru yanıtlar: ${[...correctSet].join(" · ")}`
              : `Doğru yanıt: ${[...correctSet][0] ?? "—"}`);
          const speakText = `${question.question_text}. ${explanation}`;

          // Find original index in all questions
          const displayNum = questions.findIndex((q) => q.id === question.id) + 1;

          return (
            <div
              key={question.id}
              className="exam-review-item rounded-3xl border border-[var(--cp-border)] bg-surface-1 backdrop-blur-xl p-6 sm:p-7 shadow-xl space-y-5 relative overflow-hidden"
            >
              {/* Card Header: Question Number & Result Verdict */}
              <div className="flex items-center justify-between gap-3">
                <span className="exam-review-qno px-3 py-1 rounded-lg bg-[var(--cp-surface-2)] text-xs font-bold text-[var(--c-text-muted)]">
                  Soru {displayNum}
                </span>

                <div
                  className={cn(
                    "exam-review-verdict inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold tracking-wide",
                    verdict === "dogru"
                      ? "bg-emerald-500/15 border border-emerald-500/30 text-emerald-400"
                      : verdict === "kismen"
                        ? "bg-amber-500/15 border border-amber-500/30 text-amber-300"
                        : "bg-rose-500/15 border border-rose-500/30 text-rose-400",
                  )}
                >
                  {verdict === "dogru" || verdict === "kismen" ? (
                    <CheckCircle2 className="w-3.5 h-3.5" />
                  ) : (
                    <XCircle className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {VERDICT_LABEL[verdict]}
                    {open && points ? ` · ${points}` : ""}
                  </span>
                </div>
              </div>

              {/* Question Text */}
              <h3 className="text-base sm:text-lg font-medium text-[var(--cp-text)] leading-relaxed">
                <RichBody text={question.question_text} inline />
              </h3>

              {open && question.key_terms?.length ? (
                <div className="exam-review-box rounded-2xl border border-[var(--cp-border)] bg-[var(--cp-surface-2)] p-4 space-y-2">
                  <p className="text-xs font-semibold text-[var(--cp-text)]">{KEY_TERMS_TITLE}</p>
                  <ul className="flex flex-wrap gap-2" aria-label={KEY_TERMS_TITLE}>
                    {question.key_terms.map((term) => (
                      <li
                        key={term}
                        className="exam-review-term rounded-full border border-[var(--cp-border-strong)] bg-[var(--cp-surface)] px-3 py-1 text-xs font-semibold text-[var(--cp-text)]"
                      >
                        <RichBody text={term} inline />
                      </li>
                    ))}
                  </ul>
                  <p className="text-sm text-[var(--cp-muted)]">Kâğıdında bunlar geçmeli: puan bu noktalardan gelir.</p>
                </div>
              ) : null}

              {/* Options Breakdown */}
              <div className="space-y-2.5">
                {options.map((option, optIdx) => {
                  const letter = String.fromCharCode(65 + optIdx);
                  const isOptionCorrect = correctSet.has(option.trim());
                  const isOptionUserAnswer = picked.has(option.trim());

                  return (
                    <div
                      key={option}
                      // P10/P11: ortak şık kancası (inceleme: cevap açık); görünüm bayrak açıkken.
                      data-cx-option={answerOptionState({
                        revealed: true,
                        selected: isOptionUserAnswer,
                        correct: isOptionCorrect,
                        multi,
                      })}
                      className={cn(
                        "w-full flex flex-wrap items-center gap-2 sm:gap-3.5 p-3.5 sm:p-4 rounded-2xl text-left text-sm transition-all border min-w-0",
                        isOptionCorrect
                          ? "bg-emerald-950/30 border-emerald-500/60 text-emerald-200 shadow-sm shadow-emerald-900/20"
                          : isOptionUserAnswer && !isOptionCorrect
                            ? "bg-rose-950/30 border-rose-500/60 text-rose-200 shadow-sm shadow-rose-900/20"
                            : "bg-[var(--cp-surface-2)] border-[var(--cp-border)] text-[var(--cp-muted)]",
                      )}
                    >
                      {/* Letter badge */}
                      <div
                        data-cx-letter=""
                        className={cn(
                          "flex-shrink-0 w-8 h-8 rounded-lg flex items-center justify-center font-bold text-xs",
                          isOptionCorrect
                            ? "bg-emerald-500 text-black font-bold"
                            : isOptionUserAnswer && !isOptionCorrect
                              ? "bg-rose-500 text-white font-bold"
                              : "bg-[var(--cp-surface-2)] text-[var(--cp-muted)]",
                        )}
                      >
                        {letter}
                      </div>

                      <span className="min-w-0 flex-1 basis-[9rem] break-words font-normal leading-snug">
                        <RichBody text={option} inline />
                      </span>

                      {/* Status Badges */}
                      {isOptionCorrect ? (
                        <span className="exam-review-badge shrink-0 px-2.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 text-xs font-bold">
                          Doğru Yanıt
                        </span>
                      ) : null}

                      {isOptionCorrect && isOptionUserAnswer && multi ? (
                        <span className="exam-review-badge shrink-0 px-2.5 py-0.5 rounded-full bg-emerald-500/10 text-emerald-300 text-xs font-bold">
                          İşaretledin
                        </span>
                      ) : null}

                      {isOptionUserAnswer && !isOptionCorrect ? (
                        <span className="exam-review-badge shrink-0 px-2.5 py-0.5 rounded-full bg-rose-500/20 text-rose-300 text-xs font-bold">
                          Senin Yanıtın
                        </span>
                      ) : null}
                    </div>
                  );
                })}
              </div>

              {/* Açık uçlu: öğrencinin cevabı ve ölçüt ölçüt not */}
              {open ? (
                <div className="cp-review-open space-y-3">
                  <div className="exam-review-box p-4 rounded-2xl bg-[var(--cp-surface-2)] border border-[var(--cp-border)]">
                    <p className="exam-review-meta text-xs font-bold uppercase tracking-wider text-[var(--cp-muted)]">Senin cevabın</p>
                    <p className="mt-1.5 text-sm leading-relaxed text-[var(--cp-text)] whitespace-pre-line">
                      {review?.user_answer?.trim() || "Boş bıraktın."}
                    </p>
                  </div>
                  {review?.feedback?.steps?.length ? (
                    <div>
                      <p className="exam-review-meta text-xs font-bold uppercase tracking-wider text-[var(--cp-muted)]">Satır satır</p>
                      <div className="mt-1.5">
                        <WorkStepList steps={review.feedback.steps} firstError={review.feedback.firstError} note={review.feedback.note} />
                      </div>
                    </div>
                  ) : null}
                  {/* Kırmızı Kalemli Hoca (Faz 7): puanın nereden geldiği ve nerede kırıldığı tek kâğıtta; o zaman
                      ölçüt listeleri ikinci kez yazılmaz. Eski kayıtta blok yok, listeler bugünkü gibi. */}
                  {liveRedPen(review) ? (
                    <RedPenSheet redPen={liveRedPen(review)!} earned={review?.points_earned} max={review?.points_max} />
                  ) : null}
                  {!liveRedPen(review) && review?.feedback?.met.length ? (
                    <div>
                      <p className="exam-review-meta text-xs font-bold uppercase tracking-wider text-emerald-400">Karşıladığın noktalar</p>
                      <ul className="mt-1.5 space-y-1 text-sm text-[var(--c-text-muted)]">
                        {review.feedback.met.map((point) => (
                          <li key={point} className="flex gap-2">
                            <CheckCircle2 className="mt-0.5 w-4 h-4 flex-shrink-0 text-emerald-400" aria-hidden />
                            <span>
                              <RichBody text={point} inline />
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : null}
                  {!liveRedPen(review) && review?.feedback?.missed.length ? (
                    <div>
                      <p className="exam-review-meta text-xs font-bold uppercase tracking-wider text-rose-400">Eksik kalanlar</p>
                      <ul className="mt-1.5 space-y-1 text-sm text-[var(--c-text-muted)]">
                        {review.feedback.missed.map((point) => (
                          <li key={point} className="flex gap-2">
                            <XCircle className="mt-0.5 w-4 h-4 flex-shrink-0 text-rose-400" aria-hidden />
                            <span>
                              <RichBody text={point} inline />
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : null}
                  {/* Satır cümlesi ilk hatalı satırın altında yazıldı; burada yalnız hatasız çözümün puan notu kalır. */}
                  {review?.feedback?.note && !(review.feedback.steps?.length && review.feedback.firstError) ? (
                    <p className="text-sm text-[var(--cp-muted)]">
                      <RichBody text={review.feedback.note} inline />
                    </p>
                  ) : null}
                </div>
              ) : null}

              {/* AI Explanation & Tutor Insight Card */}
              <div className="exam-review-box p-4 sm:p-5 rounded-2xl bg-[var(--cp-surface)] border border-[var(--cp-border)] space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <div className="exam-review-explain-icon w-6 h-6 rounded-full bg-action-soft border border-action/30 flex items-center justify-center text-action">
                      <Sparkles className="w-3.5 h-3.5" />
                    </div>
                    <span className="exam-review-meta text-xs font-bold text-action uppercase tracking-wider">
                      Cortex Plus Çözüm Açıklaması
                    </span>
                  </div>

                  {review ? (
                    <ReviewTools
                      text={speakText}
                      initialLiked={Boolean(review.liked)}
                      likeHref="/api/learning/exam/review-like"
                      likeBody={{ reviewId: review.id }}
                      copyLabel="Açıklama kopyalandı."
                      ariaLabel={`Soru ${displayNum} araçları`}
                    />
                  ) : null}
                </div>

                <p className="text-[0.9375rem] text-[var(--c-text-muted)] leading-relaxed">
                  <RichBody text={explanation} inline />
                </p>
                {/* "🚩 Soruda hata bildir" (31 Ekim 2026, Paket J2 #10). Düzeltilince soru ve puan yerinde güncellenir. */}
                {review ? (
                  <div className="mt-3 flex justify-end">
                    <QuestionReportButton
                      source="mock"
                      targetId={examId}
                      questionRef={question.id}
                      onResolved={(result) => {
                        if (result.verdict !== "valid") return;
                        const key = result.correctedKey;
                        if (key?.length) {
                          setQuestions((rows) =>
                            rows.map((row) =>
                              row.id === question.id
                                ? { ...row, correct_answer: key[0], correct_answers: key.length > 1 ? key : row.correct_answers ? key : null }
                                : row,
                            ),
                          );
                        }
                        setReviews((rows) =>
                          rows.map((row) =>
                            row.question_id === question.id
                              ? {
                                  ...row,
                                  is_correct: true,
                                  verdict: "dogru",
                                  points_earned: row.points_max ?? row.points_earned,
                                  explanation: result.explanation || row.explanation,
                                }
                              : row,
                          ),
                        );
                        if (typeof result.score === "number") setScore(result.score);
                      }}
                    />
                  </div>
                ) : null}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
