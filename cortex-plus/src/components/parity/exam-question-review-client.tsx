"use client";

import { studioScreen } from "@/lib/studio-screen";
import Link from "next/link";
import { useMemo, useState, type ReactNode } from "react";
import "@/styles/exam-focus-review.css";
import {
  CheckCircle2,
  RotateCcw,
  ChevronLeft,
  ChevronRight,
  Grid2X2,
  X,
  XCircle,
} from "lucide-react";
import { ReviewTools } from "@/components/parity/review-tools";
import { QuestionReportButton } from "@/components/learning/question-report-button";
import { cn } from "@/lib/utils";
import { rowVerdict, verdictCounts } from "@/lib/learning/mock-exam/verdict-counts";
import { hasChoiceAnswerKey } from "@/lib/learning/answer-key";
import { answerOptionState } from "@/lib/learning/answer-option";
import { KEY_TERMS_TITLE } from "@/lib/learning/mock-exam/key-terms";
import { firstErrorSentence, isUnansweredStep, type WorkStepKind, type WorkStepVerdict } from "@/lib/learning/mock-exam/work-steps";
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
      {steps.map((raw) => {
        const step = isUnansweredStep(raw.text) ? { ...raw, status: "unknown" as const } : raw;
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
  model_answer?: string | null;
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
export function correctOptionSet(question: Pick<QuestionItem, "correct_answer" | "correct_answers" | "question_type">): Set<string> {
  const list = (question.correct_answers ?? []).map((answer) => answer.trim()).filter(Boolean);
  if (list.length) return new Set(list);
  // Eski çoklu anahtarlar, notlandırmadaki gibi tek sütunda "a|b" biçiminde saklanmış olabilir.
  return userAnswerSet(question.correct_answer, question.question_type === "multi_mcq");
}

/** Öğrencinin işaretledikleri: çok cevaplıda "a|b" olarak kayıtlı. */
export function userAnswerSet(answer: string | null | undefined, multi: boolean): Set<string> {
  const raw = (answer ?? "").trim();
  if (!raw) return new Set();
  if (!multi) return new Set([raw]);
  return new Set(raw.split("|").map((part) => part.trim()).filter(Boolean));
}


/** Görünür bölümde yalnız seçimle doğru cevabı karşılaştır. Diğer seçenekler isteğe bağlı açılır. */
function AnswerGroup({ title, answers, options, tone, keyAnswers }: {
  title: string;
  answers: Set<string>;
  options: string[];
  tone: Verdict;
  keyAnswers?: Set<string>;
}) {
  return (
    <section className="er-answer" data-result={tone}>
      <h3>{title}</h3>
      {!answers.size ? <p>Boş bıraktın.</p> : null}
      {[...answers].map((answer) => {
        const index = options.findIndex((option) => option.trim() === answer);
        return (
          <div className="er-answer-line" key={answer}
            data-result={keyAnswers ? (keyAnswers.has(answer) ? "dogru" : "yanlis") : undefined}>
            {keyAnswers && <strong className="sr-only">{keyAnswers.has(answer) ? "Doğru seçim" : "Yanlış seçim"}</strong>}
            {index >= 0 && <span>{String.fromCharCode(65 + index)}</span>}
            <p><RichBody text={answer} inline /></p>
          </div>
        );
      })}
    </section>
  );
}

function OpenDetails({ review, question }: { review?: ReviewItem; question: QuestionItem }) {
  const feedback = review?.feedback;
  const redPen = liveRedPen(review);
  const steps = feedback?.steps ?? [];
  const showSteps = steps.some((step) => !isUnansweredStep(step.text) && step.status !== "unknown");
  const detail = redPen || showSteps || feedback?.met.length || feedback?.missed.length || feedback?.note || question.key_terms?.length;
  if (!detail) return null;
  return (
    <details className="er-detail">
      <summary>Puanlama ayrıntıları</summary>
      {showSteps && (
        <WorkStepList steps={steps} firstError={feedback?.firstError} note={feedback?.note} />
      )}
      {redPen ? (
        <RedPenSheet redPen={redPen} earned={review?.points_earned} max={review?.points_max} />
      ) : (
        <>
          {feedback?.missed.length ? (
            <div className="er-criteria" data-result="yanlis">
              <h3>Eksik kalanlar</h3>
              <ul>{feedback.missed.map((point) => (
                <li key={point}><XCircle size={16} aria-hidden /><span><RichBody text={point} inline /></span></li>
              ))}</ul>
            </div>
          ) : null}
          {feedback?.met.length ? (
            <div className="er-criteria" data-result="dogru">
              <h3>Karşıladığın noktalar</h3>
              <ul>{feedback.met.map((point) => (
                <li key={point}><CheckCircle2 size={16} aria-hidden /><span><RichBody text={point} inline /></span></li>
              ))}</ul>
            </div>
          ) : null}
        </>
      )}
      {review?.feedback?.note && !(showSteps && feedback?.firstError) ? (
        <p className="text-sm text-[var(--cp-muted)]">
          <RichBody text={review.feedback.note} inline />
        </p>
      ) : null}
      {question.key_terms?.length ? (
        <div className="er-criteria">
          <h3>Anahtar kavramlar ve birimler</h3>
          <ul aria-label={KEY_TERMS_TITLE}>
            {question.key_terms.map((term) => <li key={term}><RichBody text={term} inline /></li>)}
          </ul>
        </div>
      ) : null}
    </details>
  );
}

type ReviewProps = {
  prepId: string;
  examId: string;
  examTitle: string;
  score: number | null;
  questions: QuestionItem[];
  reviews: ReviewItem[];
  /** Sonuçtaki "Yanlışlarımı çalış" doğru olmayanlarla açar. */
  initialFilter?: "all" | "correct" | "wrong";
  children?: ReactNode;
};

export function ExamQuestionReviewClient({
  prepId, examId, examTitle, score: initialScore, questions: initialQuestions,
  reviews: initialReviews, initialFilter = "all", children,
}: ReviewProps) {
  const [score, setScore] = useState(initialScore);
  const [questions, setQuestions] = useState(initialQuestions);
  const [reviews, setReviews] = useState(initialReviews);
  const [filter, setFilter] = useState<"all" | "correct" | "wrong">(initialFilter);
  const [only, setOnly] = useState<Exclude<Verdict, "dogru"> | null>(null);
  const [position, setPosition] = useState(0);
  const [overview, setOverview] = useState(false);
  const reviewMap = useMemo(() => new Map(reviews.map((r) => [r.question_id, r])), [reviews]);
  const stats = useMemo(() =>
    verdictCounts(questions.map((q) => reviewVerdict(reviewMap.get(q.id)))), [questions, reviewMap]);
  const items = useMemo(() => questions.map((q, index) => ({
    question: q, displayNum: index + 1, review: reviewMap.get(q.id), verdict: reviewVerdict(reviewMap.get(q.id)),
  })).filter(({ verdict }) => {
    if (only) return verdict === only;
    if (filter === "correct") return verdict === "dogru";
    if (filter === "wrong") return verdict !== "dogru";
    return true;
  }), [filter, only, questions, reviewMap]);

  // Bir itiraz onaylandığında soru filtre dışına çıkabilir. Aynı sıradaki soruya, yoksa önceki soruya geç.
  const index = Math.max(0, Math.min(position, items.length - 1));
  const item = items[index];
  const resultHref = `/deneme-sinavlari/${prepId}/sonuc?examId=${examId}${score != null ? `&score=${score}` : ""}`;
  const filterOptions = [
    { value: "all", label: "Tümü", count: stats.total },
    { value: "wrong", label: "Tekrar", count: stats.total - stats.correct },
    { value: "yanlis", label: "Yanlışlar", count: stats.wrong },
    { value: "bos", label: "Boşlar", count: stats.blank },
    { value: "kismen", label: "Kısmen", count: stats.partial },
    { value: "correct", label: "Doğrular", count: stats.correct },
  ];
  function selectFilter(value: string) {
    setOnly(value === "yanlis" || value === "bos" || value === "kismen" ? value : null);
    setFilter(value === "all" || value === "correct" ? value : "wrong");
    setPosition(0);
  }

  function showQuestion(i: number) {
    setPosition(i);
    setOverview(false);
  }

  return (
    <div {...studioScreen(42)} className="er-focus">
      <div className="er-shell">
        <header className="er-header">
          <Link className="cp-tap inline-flex items-center er-back" href={resultHref} aria-label="Sonuca dön">
            <ChevronLeft size={22} aria-hidden />
          </Link>
          <div className="er-heading">
            <h1>{overview ? "Soru haritası" : "Cevap inceleme"}</h1>
            <div title={examTitle}>{examTitle}</div>
          </div>
          <div className="exam-review-tabs">
            <button type="button" onClick={() => setOverview(!overview)} aria-expanded={overview} aria-controls="er-questions">
              {overview ? <X size={17} aria-hidden /> : <Grid2X2 size={16} aria-hidden />}
              {overview ? "Kapat" : "Sorular"}
            </button>
          </div>
        </header>
        <div className="er-strip">
          <select aria-label="Soru filtresi" value={only ?? filter} onChange={(e) => selectFilter(e.target.value)}>
            {filterOptions.map(({ value, label, count }) =>
              <option key={value} value={value} disabled={!count}>{label} ({count})</option>)}
          </select>
          <div className="er-track" aria-hidden>
            <div style={{ width: `${items.length ? (index + 1) * 100 / items.length : 0}%` }} />
          </div>
          <span aria-label="Seçilen gruptaki sıra">{items.length ? index + 1 : 0} / {items.length}</span>
        </div>

        <div className="er-flow" id="er-questions" key={overview ? "overview" : item?.question.id ?? "empty"}>
          {overview ? (
            <section className="er-map">
              <h2>{stats.total} soruda {stats.correct} doğru</h2>
              <div className="er-counts">
                <span data-result="yanlis">{stats.wrong} yanlış</span>
                <span data-result="bos">{stats.blank} boş</span>
                {stats.partial > 0 && <span data-result="kismen">{stats.partial} Kısmen</span>}
                {score != null && <span>{score} puan</span>}
              </div>
              <div className="er-numbers">
                {items.map(({ question, displayNum, verdict }, i) => (
                  <button key={question.id} type="button" data-result={verdict}
                    aria-current={i === index ? "true" : undefined}
                    aria-label={`Soru ${displayNum}, ${VERDICT_LABEL[verdict]}`} onClick={() => showQuestion(i)}>
                    {displayNum}
                  </button>
                ))}
              </div>
              {!items.length && <p>Bu grupta soru kalmadı.</p>}
              <Link href={`/deneme-sinavlari/${prepId}/deneme/${examId}`} className="cp-tap inline-flex items-center er-retry">
                <RotateCcw size={16} aria-hidden /> Tekrar Çöz
              </Link>
              {children}
            </section>
          ) : item ? (
            <ReviewCard {...item} examId={examId}
              onLike={(liked) => setReviews((rows) => rows.map((row) => row.id === item.review?.id ? { ...row, liked } : row))}
              onCorrection={(key, message, updatedScore) => {
                if (key?.length) {
                  setQuestions((rows) => rows.map((row) => row.id === item.question.id
                    ? { ...row, correct_answer: key[0]!, correct_answers: key } : row));
                }
                setReviews((rows) => rows.map((row) => row.question_id === item.question.id
                  ? { ...row, is_correct: true, verdict: "dogru", points_earned: row.points_max ?? row.points_earned,
                      explanation: message || row.explanation, feedback: null }
                  : row));
                if (typeof updatedScore === "number") setScore(updatedScore);
              }}
            />
          ) : (
            <section className="er-empty">
              <h2>{stats.total ? "Bu grupta soru kalmadı." : "İncelenecek soru yok."}</h2>
              {stats.total > 0 && <button type="button" onClick={() => selectFilter("all")}>Tüm soruları göster</button>}
            </section>
          )}
        </div>

        <footer className="er-footer">
          {overview ? (
            <button type="button" className="er-primary" onClick={() => setOverview(false)}>İncelemeye dön</button>
          ) : (
            <>
              {index > 0 && <button type="button" onClick={() => showQuestion(index - 1)}><ChevronLeft size={18} aria-hidden /> Önceki</button>}
              {index + 1 < items.length ? (
                <button type="button" className="er-primary" onClick={() => showQuestion(index + 1)}>Sonraki soru <ChevronRight size={18} aria-hidden /></button>
              ) : (
                <Link className="er-primary" href={resultHref}>Sonuca dön <ChevronRight size={18} aria-hidden /></Link>
              )}
            </>
          )}
        </footer>
      </div>
    </div>
  );
}

function ReviewCard({ question, review, verdict, displayNum, examId, onCorrection, onLike }: {
  question: QuestionItem;
  review?: ReviewItem;
  verdict: Verdict;
  displayNum: number;
  examId: string;
  onCorrection: (key?: string[], explanation?: string, score?: number) => void;
  onLike: (liked: boolean) => void;
}) {
  const options = question.options ?? [];
  const open = options.length === 0;
  const correct = correctOptionSet(question);
  const multi = question.question_type === "multi_mcq" || (!question.question_type && correct.size > 1);
  // Eski tek seçimli bir kayıt iki anahtar taşıyorsa birini keyfî olarak doğru ilan etme.
  const ambiguous = !open && (!hasChoiceAnswerKey(options, [...correct], { multi }) || (multi && correct.size < 2));
  const picked = userAnswerSet(review?.user_answer, multi);
  const exact = picked.size === correct.size && [...picked].every((answer) => correct.has(answer));
  const points = review?.points_max != null && review.points_earned != null
    ? `${Number.isInteger(review.points_earned) ? review.points_earned : review.points_earned.toFixed(1)}/${review.points_max} puan` : null;
  const example = open ? (question.model_answer?.trim() || question.correct_answer?.trim()) : null;
  const explanation = review?.explanation?.trim() ?? "";
  const showExplanation = !ambiguous && explanation && explanation !== example;
  const answerText = ambiguous ? "" : example || [...correct].join(" · ");
  const speakText = [question.question_text, answerText, showExplanation ? explanation : null].filter(Boolean).join(" ");

  return (
    <article className="er-card" aria-label={`Soru ${displayNum}`}>
      <div className="er-meta" role="status">
        <span>Soru {displayNum}</span>
        <strong data-result={verdict}>{VERDICT_LABEL[verdict]}{(open || verdict === "kismen") && points ? ` · ${points}` : ""}</strong>
      </div>
      <h2><RichBody text={question.question_text} inline /></h2>
      {open ? (
        <div className="er-pair cp-review-open">
          <section className="er-answer" data-result={verdict}>
            <h3>Senin cevabın</h3>
            <p>{review?.user_answer?.trim() || "Boş bıraktın."}</p>
          </section>
          {example && <section className="er-answer" data-result="dogru">
            <h3>Örnek cevap</h3>
            <p><RichBody text={example} inline /></p>
          </section>}
        </div>
      ) : (
        <>
          {multi && !ambiguous && <p className="er-type">Çoklu seçim · {correct.size} doğru seçenek</p>}
          <div className="er-pair">
            <AnswerGroup title={exact && !ambiguous ? "Doğru cevabın" : "Senin cevabın"}
              answers={picked} options={options} tone={ambiguous ? "bos" : verdict}
              keyAnswers={multi && !ambiguous && !exact ? correct : undefined} />
            {ambiguous ? (
              <p className="er-notice">Cevap anahtarında tutarsızlık var. Kayıtlı puanı inceletmek için soruyu bildirebilirsin.</p>
            ) : !exact && (
              <AnswerGroup title={multi ? "Doğru seçenekler" : "Doğru cevap"} answers={correct} options={options} tone="dogru" />
            )}
          </div>
        </>
      )}

      {showExplanation ? (
        <section className="er-reason">
          <h3>{open ? "Çözüm açıklaması" : "Neden?"}</h3>
          <p className="text-[0.9375rem] text-[var(--c-text-muted)] leading-relaxed">
            <RichBody text={explanation} inline />
          </p>
        </section>
      ) : null}

      {open ? <OpenDetails review={review} question={question} /> : (
        <details className="er-detail">
          <summary>Tüm seçenekler</summary>
          {options.map((option, i) => {
            const right = !ambiguous && correct.has(option.trim());
            const chosen = picked.has(option.trim());
            return (
              <div className="er-option" key={i} data-cx-option={answerOptionState({
                revealed: !ambiguous, selected: chosen, correct: right, multi,
              })}>
                <span data-cx-letter="">{String.fromCharCode(65 + i)}</span>
                <div>
                  <RichBody text={option} inline />
                  {(right || chosen) && <div className="er-annotations">
                    {right && <span>Doğru Yanıt</span>}
                    {chosen && <span>İşaretledin</span>}
                  </div>}
                </div>
              </div>
            );
          })}
        </details>
      )}
      {review && (
        <details className="er-detail" open={ambiguous || undefined}>
          <summary>Soru araçları</summary>
          <ReviewTools text={speakText} initialLiked={Boolean(review.liked)} onLikedChange={onLike}
            likeHref="/api/learning/exam/review-like" likeBody={{ reviewId: review.id }}
            copyLabel="Açıklama kopyalandı." ariaLabel={`Soru ${displayNum} araçları`} />
          <QuestionReportButton source="mock" targetId={examId} questionRef={question.id}
            onResolved={(result) => {
              if (result.verdict === "valid") onCorrection(result.correctedKey, result.explanation, result.score);
            }} />
        </details>
      )}
    </article>
  );
}
