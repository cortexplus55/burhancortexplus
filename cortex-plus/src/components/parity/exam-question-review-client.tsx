"use client";

import type { ReviewCardOffer } from "@/lib/learning/mock-exam/review-cards";
import { examFocusGroups } from "@/lib/learning/mock-exam/review-followup";
import { markProgressStale } from "@/lib/learning/progress-freshness";
import { studioScreen } from "@/lib/studio-screen";
import Link from "next/link";
import { lazy, Suspense, useMemo, useRef, useState, type ReactNode } from "react";
import "@/styles/exam-focus-review.css";
import {
  CheckCircle2,
  Check,
  Lightbulb,
  ListFilter,
  MoreHorizontal,
  Rows3,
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
import { isUsableExamQuestion, singleExamKey } from "@/lib/learning/mock-exam/single-key";
import { answerOptionState } from "@/lib/learning/answer-option";
import { KEY_TERMS_TITLE } from "@/lib/learning/mock-exam/key-terms";
import { firstErrorSentence, isUnansweredStep, type WorkStepKind, type WorkStepVerdict } from "@/lib/learning/mock-exam/work-steps";
import type { RedPen } from "@/lib/learning/mock-exam/red-pen";
import { RedPenSheet } from "@/components/parity/red-pen-sheet";
import { NewPractice, isPracticeExample, type PracticeExample } from "./exam-review-practice";
import { RichBody } from "@/components/parity/lesson-rich-text";

const SavedCard = lazy(() => import("@/components/learning/flashcard-deck").then(m => ({ default: m.FlashcardLibrary })));
const ReviewCoach = lazy(() => import("./exam-review-coach"));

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
  keyFixed?: boolean;
  savedCard?: ReviewCardOffer;
  choiceChanges?: number;
  uncertain?: boolean;
  pending?: boolean;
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
  option_why?: string[];
  topic_label?: string | null;
  topic_id?: string | null;
  /** Eski denemelerde iki farklı sütunda saklanabilen anahtar. */
  correct_answers?: string[] | null;
  question_type?: string | null;
  sort_order?: number;
  /** Açık uçlu soruda puan getiren kilit terimler ve birimler (Paket J3 #11). */
  key_terms?: string[];
};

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
        <RedPenSheet redPen={redPen} />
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
  coachHistory?: import("@/lib/learning/mock-exam/review-thread").ReviewHistory | null;
  teacherName?: string;
  prepId: string;
  examId: string;
  examTitle: string;
  score: number | null;
  questions: QuestionItem[];
  reviews: ReviewItem[];
  /** Sonuçtaki "Yanlışlarımı çalış" doğru olmayanlarla açar. */
  excludedCount?: number;
  initialOutOfTime?: string[];
  recommendationsReady?: boolean;
  reviewEnabled?: boolean;
  initialFilter?: "all" | "correct" | "wrong";
  children?: ReactNode;
};

export function ExamQuestionReviewClient({
  prepId, examId, examTitle, score: initialScore, questions: initialQuestions,
  coachHistory, teacherName, reviews: initialReviews, initialFilter = "all", excludedCount = 0, initialOutOfTime = [], recommendationsReady = true, reviewEnabled = false, children,
}: ReviewProps) {
  const [score, setScore] = useState(initialScore);
  // A closed board stays mounted across question changes. This keeps late
  // replies and retries with their own review, outside the keyed card.
  const [coach, setCoach] = useState<string | null>();
  const [rows, setQuestions] = useState(initialQuestions);
  const questions = useMemo(() => rows.filter(isUsableExamQuestion), [rows]);
  const excluded = excludedCount + rows.length - questions.length;
  const [reviews, setReviews] = useState(initialReviews);
  const [filter, setFilter] = useState<"all" | "correct" | "wrong">(initialFilter);
  const [only, setOnly] = useState<Exclude<Verdict, "dogru"> | null>(null);
  const [position, setPosition] = useState(0);
  const [overview, setOverview] = useState(false);
  const [suggest, setSuggest] = useState(initialFilter === "wrong");
  const [alternate, setAlternate] = useState<PracticeExample | null>(null);
  const [practiceIds, setPracticeIds] = useState<string[] | null>(null);
  const [outOfTime, setOutOfTime] = useState(() => new Set(initialOutOfTime));
  const [timeSelection, setTimeSelection] = useState<Set<string> | null>(null);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState("");
  const [plannedIds, setPlannedIds] = useState<Set<string>>(new Set());
  const [chosenGroup, setChosenGroup] = useState<string | null>(null);
  const groups = useMemo(() => recommendationsReady ? examFocusGroups(questions, reviews) : [], [questions, reviews, recommendationsReady]);
  const focus = groups.find(group => group.ids[0] === chosenGroup) ?? groups[0];
  const planned = focus && plannedIds.has(focus.ids[0]);
  const proposing = Boolean(suggest && focus && !overview);
  const pending = reviews.some(row => row.pending);
  const [preferredId, setPreferredId] = useState<string | null>(() =>
    initialFilter === "all" ? initialReviews.find(r=>r.id === coachHistory?.latest)?.question_id ?? null : null);
  const reviewMap = useMemo(() => new Map(reviews.map((r) => [r.question_id, r])), [reviews]);
  const stats = useMemo(() =>
    verdictCounts(questions.map((q) => reviewVerdict(reviewMap.get(q.id)))), [questions, reviewMap]);
  const items = useMemo(() => questions.map((q, index) => ({
    question: q, displayNum: index + 1, review: reviewMap.get(q.id), verdict: reviewVerdict(reviewMap.get(q.id)),
  })).filter(({ question, verdict, review }) => {
    if (practiceIds) return practiceIds.includes(question.id) && !review?.pending;
    if (timeSelection) return verdict === "bos" && Boolean(review);
    if (only) return verdict === only;
    if (filter === "correct") return verdict === "dogru";
    if (filter === "wrong") return verdict !== "dogru";
    return true;
  // İlk turda yanlış, kısmen doğru ve boşları sınav içindeki sırasıyla göster.
  // Haritanın numaraları ve açıklanacak soru daima asıl sınava ait.
  }).sort((a, b) => filter === "all" && !practiceIds && !timeSelection
    ? Number(a.verdict === "dogru") - Number(b.verdict === "dogru") : 0),
  [filter, only, questions, reviewMap, practiceIds, timeSelection]);

  // Bir itiraz onaylandığında soru filtre dışına çıkabilir. Aynı sıradaki soruya, yoksa önceki soruya geç.
  const match = preferredId ? items.findIndex(({ question }) => question.id === preferredId) : -1;
  const index = match >= 0 ? match : Math.max(0, Math.min(position, items.length - 1));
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
  async function saveDecision(action: "time" | "plan") {
    if (saving) return;
    setSaving(true);
    setNotice("");
    try {
      const response = await fetch("/api/learning/exam/review-actions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(action === "time"
          ? { action, examId, questionIds: [...(timeSelection ?? [])], previousQuestionIds: [...outOfTime] }
          : { action, examId, firstQuestionId: focus?.ids[0] }),
      });
      if (!response.ok) {
        if (action === "time" && response.status === 409) {
          const conflict = await response.json().catch(() => null);
          if (Array.isArray(conflict?.savedQuestionIds)) {
            const saved = new Set<string>(conflict.savedQuestionIds);
            setOutOfTime(saved);
            setTimeSelection(saved);
            setNotice("Başka bir cihazda kaydedilen işaretler açıldı. Kaydetmeden önce kontrol et.");
            return;
          }
        }
        setNotice(response.status === 409 ? "Denemen güncellendi. Sayfayı yenileyip tekrar dene." : "Kaydedilemedi. Tekrar dene.");
        return;
      }
      if (action === "time" && timeSelection) {
        setOutOfTime(timeSelection);
        setTimeSelection(null);
        setNotice(`${timeSelection.size} soruyu süre nedeniyle boş bıraktın.`);
      } else {
        if (focus) setPlannedIds(previous => new Set(previous).add(focus.ids[0]));
        markProgressStale(prepId);
        setNotice("Bu konu çalışma planında.");
      }
    } catch {
      setNotice("Kaydedilemedi. Bağlantını kontrol edip tekrar dene.");
    } finally { setSaving(false); }
  }

  async function startPractice() {
    if (!focus || saving) return;
    setSaving(true);
    setNotice("");
    let example: PracticeExample | null = null;
    try {
      const response = await fetch("/api/learning/exam/review-actions", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "practice", examId, firstQuestionId: focus.ids[0] }),
        signal: AbortSignal.timeout(6000),
      });
      if (response.ok) {
        const data = await response.json();
        if (isPracticeExample(data)) example = data;
      }
    } catch { /* Çevrimdışıysa daha önce kaydedilmiş soruyla çalışılabilir. */ }
    setSaving(false);
    setAlternate(example);
    setSuggest(false);
    setPracticeIds(focus.practiceIds);
    setPosition(0);
    setPreferredId(null);
  }

  function openMap() {
    if (saving) return;
    setOverview(!overview);
    setPracticeIds(null);
    setTimeSelection(null);
    setSuggest(false);
    setNotice("");
  }

  function selectFilter(value: string) {
    setOnly(value === "yanlis" || value === "bos" || value === "kismen" ? value : null);
    setFilter(value === "all" || value === "correct" ? value : "wrong");
    setPreferredId(null);
    setPosition(0);
  }

  function showQuestion(i: number) {
    setPreferredId(items[i]?.question.id ?? null);
    setPosition(i);
    setOverview(false);
  }

  return (
    <div {...studioScreen(42)} className="er-focus">
      <div className="er-shell">
        <header className="er-header">
          <Link className="er-back" href={resultHref} aria-label="Sonuca dön">
            <ChevronLeft size={22} aria-hidden />
          </Link>
          <h1 title={examTitle}>{overview ? "Soru haritası" : examTitle}</h1>
          <button className="er-grid-toggle" type="button" aria-label={overview ? "Kapat" : "Sorular"}
            aria-expanded={overview} aria-controls="er-questions" onClick={openMap}>
            {overview ? <X size={19} aria-hidden /> : <Grid2X2 size={18} aria-hidden />}
          </button>
        </header>
        <div className="er-progress" aria-hidden>
          {items.length > 0 && items.length <= 20 ? items.map((entry, i) => (
            <span key={entry.question.id} data-result={entry.verdict} data-current={i === index} />
          )) : <span style={{ width: `${items.length ? (index + 1) * 100 / items.length : 0}%` }} data-current="true" />}
        </div>
        <div className="er-flow" id="er-questions" key={overview ? "overview" : item?.question.id ?? "empty"}>
          {proposing && focus ? (
            <section className="er-card er-proposal">
              <span className="er-notice">Önerilen tekrar · Yaklaşık {focus.minutes} dk</span>
              <h2>{focus.topicTitle}</h2>
              <p>Bu konuda {[focus.wrong && `${focus.wrong} yanlış`, focus.partial && `${focus.partial} kısmen doğru`].filter(Boolean).join(" ve ")} yanıtın var.
                {" "}Önce {focus.practiceIds.length} soruyu tekrar çözebilirsin.</p>
              <button type="button" className="er-plan" disabled={planned || saving} onClick={() => void saveDecision("plan")}>
                {planned ? "Planında" : saving ? "Kaydediliyor…" : "Planıma ekle"}
              </button>
              {notice && <p role="status" className="er-notice">{notice}</p>}
            </section>
          ) : overview ? (
            <section className="er-map">
              <div className="er-stats">
                <div className="er-score"><strong>{score ?? "–"}</strong><span>puan</span></div>
                <div>
                  <h2>{stats.total} soruda {stats.correct} doğru</h2>
                  <div className="er-counts">
                    <span data-result="yanlis">{stats.wrong} yanlış</span>
                    <span data-result="bos">{stats.blank} boş</span>
                    {stats.partial > 0 && <span data-result="kismen">{stats.partial} Kısmen</span>}
                  </div>
                </div>
              </div>
              {!timeSelection && <label className="er-filters">
                <ListFilter size={18} aria-hidden />
                <select aria-label="Soru filtresi" value={only ?? filter} onChange={(e) => selectFilter(e.target.value)}>
                  {filterOptions.map(({ value, label, count }) =>
                    <option key={value} value={value} disabled={!count}>{label} ({count})</option>)}
                </select>
              </label>}
              {stats.blank > 0 && <button type="button" disabled={saving} className="er-time-button"
                onClick={() => {
                  setNotice("");
                  if (timeSelection) { setTimeSelection(null); return; }
                  const blanks = questions.filter(q => reviewVerdict(reviewMap.get(q.id)) === "bos").map(q => q.id);
                  setTimeSelection(new Set(blanks.filter(id => outOfTime.has(id))));
                }}>{timeSelection ? "Vazgeç" : "Sürem yetmedi"}</button>}
              {timeSelection && <p className="er-notice mb-3">Sürenin yetmediği soruları seç. Diğer boşlar için neden belirtmen gerekmiyor.</p>}
              {notice && <p role="status" className="er-notice mb-3">{notice}</p>}
              <div className="er-numbers">
                {items.map((entry, i) => ({ ...entry, i })).sort((a, b) => a.displayNum - b.displayNum)
                  .map(({ question, displayNum, verdict, i }) => (
                  <button key={question.id} type="button" data-result={verdict}
                    aria-current={!timeSelection && i === index ? "true" : undefined}
                    aria-pressed={timeSelection?.has(question.id)}
                    disabled={saving}
                    aria-label={`Soru ${displayNum}, ${VERDICT_LABEL[verdict]}${outOfTime.has(question.id) ? ", süre yetmedi" : ""}`}
                    onClick={() => {
                      if (!timeSelection) { showQuestion(i); return; }
                      const next = new Set(timeSelection);
                      if (next.has(question.id)) next.delete(question.id); else next.add(question.id);
                      setTimeSelection(next);
                    }}>
                    {displayNum}
                  </button>
                ))}
              </div>
              {!items.length && <p>Bu grupta soru kalmadı.</p>}
              {!timeSelection && outOfTime.size > 0 && !notice && (
                <p className="er-notice mt-3">Süre yetmedi · {outOfTime.size} soru. Konu eksiği olarak sayılmadı.</p>
              )}
              {!timeSelection && groups.length > 0 && (
                <details className="er-detail mt-3">
                  <summary>Konulara göre tekrar · {groups.length} konu</summary>
                  {groups.map(group => (
                    <button type="button" key={group.ids[0]} className="er-time-button" disabled={saving}
                      onClick={() => {
                        setChosenGroup(group.ids[0]);
                        setNotice("");
                        setOverview(false);
                        setSuggest(true);
                      }}>
                      {group.topicTitle} · {group.ids.length} soru
                    </button>
                  ))}
                </details>
              )}
              {excluded > 0 && <p className="er-notice">{excluded} soru iptal edildi. İptal nedeniyle puanın düşmez.</p>}
              <Link href={`/deneme-sinavlari/${prepId}/deneme/kurulum`} className="er-retry">Yeni deneme hazırla <ChevronRight size={17} aria-hidden /></Link>
              {!pending && !timeSelection && children}
            </section>
          ) : item && practiceIds ? (
            alternate && item.question.id === practiceIds[0] ? (
              <NewPractice key={alternate.proof} examId={examId} firstQuestionId={item.question.id}
                replace={next => setAlternate(current => current === alternate ? next : current)}
                lesson={item.review?.explanation} example={alternate} />
            ) : <>
              {!alternate && item.question.id === practiceIds[0] && <p className="er-notice">Farklı soru bulunamadı. Kayıtlı soruyu yeniden çözebilirsin.</p>}
              <ReviewPractice key={item.question.id} question={item.question} review={item.review} />
            </>
          ) : item ? (
            <ReviewCard {...item} onCoach={() => setCoach(item.question.id)} canVerify={recommendationsReady && reviewEnabled} examId={examId} total={stats.total} outOfTime={outOfTime.has(item.question.id)}
              onCardSaved={(cardId, due) => setReviews(rows => rows.map(row => {
                const offer = row.savedCard;
                if (!offer || offer.card.id !== cardId) return row;
                return { ...row, savedCard: { ...offer, due } };
              }))}
              onPendingChange={value => setReviews(rows => rows.map(row => row.question_id === item.question.id ? { ...row, pending: value } : row))}
              onLike={(liked) => setReviews((rows) => rows.map((row) => row.id === item.review?.id ? { ...row, liked } : row))}
              onCorrection={(key, message, updatedScore) => {
                setPreferredId(item.question.id);
                const hasKey = singleExamKey(item.question) !== null;
                if (key?.length === 1 && hasKey && singleExamKey({ ...item.question, correct_answer: key[0], correct_answers: key })) {
                  setQuestions((rows) => rows.map((row) => row.id === item.question.id
                    ? { ...row, correct_answer: key[0]!, correct_answers: key } : row));
                } else if (!key?.length && hasKey) {
                  // İptal edilen sorunun eski anahtarı bir daha gösterilmez.
                  setQuestions((rows) => rows.map((row) => row.id === item.question.id
                    ? { ...row, correct_answer: null, correct_answers: [] } : row));
                } else if (key?.length) {
                  return;
                }
                const picked = item.review?.user_answer?.trim();
                const matched = !key?.length || key[0] === picked;
                setReviews((rows) => rows.map((row) => row.question_id === item.question.id
                  ? { ...row, is_correct: matched, verdict: matched ? "dogru" : picked ? "yanlis" : "bos",
                      keyFixed: Boolean(key?.length), points_earned: row.points_max ?? row.points_earned,
                      explanation: message || row.explanation, feedback: null }
                  : row));
                if (typeof updatedScore === "number") setScore(updatedScore);
              }}
            />
          ) : (
            <section className="er-empty">
              <h2>{stats.total ? "Bu grupta soru kalmadı." : "İncelenecek soru yok."}</h2>
              {excluded > 0 && <p className="er-notice">{excluded} soru iptal edildi. Kayıtlı puanın {score ?? "–"}.</p>}
              {stats.total > 0 ? <button type="button" onClick={() => selectFilter("all")}>Tüm soruları göster</button> :
                <Link href={`/deneme-sinavlari/${prepId}/deneme/kurulum`} className="er-retry">Yeni deneme hazırla</Link>}
            </section>
          )}
        </div>
        {coach !== undefined && <Suspense fallback={<p role="status">Tahta açılıyor…</p>}>
          <ReviewCoach key={examId} prepId={prepId} examId={examId} teacherName={teacherName}
            versions={coachHistory?.versions} restored={coachHistory === null ? null : coachHistory?.turns} initialReviews={initialReviews}
            open={!!item && item.question.id === coach && !overview && !practiceIds && !proposing}
            question={item?.question} number={item?.displayNum} review={item?.review}
            onClose={() => setCoach(null)} />
        </Suspense>}
        <footer className="er-footer">
          {proposing && focus ? (
            <>
              <button type="button" disabled={saving} onClick={() => {
                if (chosenGroup) {
                  setOnly(null);
                  setFilter("wrong");
                  setPreferredId(focus.ids[0]);
                }
                setSuggest(false);
              }}>İncele</button>
              <button type="button" className="er-primary" disabled={saving} onClick={() => void startPractice()}>Şimdi çalış</button>
            </>
          ) : timeSelection ? (
            <button type="button" disabled={saving} className="er-primary" onClick={() => void saveDecision("time")}>
              {saving ? "Kaydediliyor…" : `Kaydet · ${timeSelection.size} soru`}
            </button>
          ) : overview ? (
            <button type="button" className="er-primary" onClick={openMap}>İncelemeye dön</button>
          ) : (
            <>
              {index > 0 && <button type="button" aria-label="Önceki soru" onClick={() => showQuestion(index - 1)}><ChevronLeft size={22} aria-hidden /></button>}
              {index + 1 < items.length ? (
                <button type="button" className="er-primary" onClick={() => showQuestion(index + 1)}>Sonraki soru <ChevronRight size={19} aria-hidden /></button>
              ) : (
                <Link className="er-primary" href={resultHref}>Sonuca dön <ChevronRight size={19} aria-hidden /></Link>
              )}
            </>
          )}
        </footer>
      </div>
    </div>
  );
}

/** Tekrar denemenin puanını veya ilk yanıtı değiştirmez. Çözüm ancak istenince açılır. */
function ReviewPractice({ question, review }: { question: QuestionItem; review?: ReviewItem }) {
  const [picked, setPicked] = useState("");
  const [revealed, setRevealed] = useState(false);
  const key = singleExamKey(question);
  const answer = key || question.model_answer || question.correct_answer || review?.explanation;
  const options = question.question_type === "true_false" && !question.options?.length ? ["Doğru", "Yanlış"] : question.options;
  return (
    <section className="er-card er-practice">
      <p className="er-notice">Tekrar · Deneme puanın değişmez.</p>
      <h2><RichBody text={question.question_text} inline /></h2>
      {key ? <div className="er-options">{options.map((option, index) => (
        <button key={option} type="button" aria-pressed={picked === option} className="er-option" disabled={revealed}
          data-result={revealed ? key === option.trim() ? "dogru" : picked === option ? "yanlis" : undefined : undefined}
          onClick={() => setPicked(option)}>
          <span className="er-letter">{String.fromCharCode(65 + index)}</span><RichBody text={option} inline />
        </button>
      ))}</div> : <textarea aria-label="Tekrar yanıtın" rows={3} value={picked} readOnly={revealed} onChange={event => setPicked(event.target.value)} />}
      {!revealed ? <button type="button" className="er-plan" disabled={!picked.trim()} onClick={() => setRevealed(true)}>
        {key ? "Kontrol et" : "Örnek yanıtı gör"}
      </button> : (
        <div className="er-reason" role="status">
          <h3>{key ? key === picked.trim() ? "Doğru" : "Doğru yanıt" : "Örnek yanıt"}</h3>
          {answer && <p><RichBody text={answer} inline /></p>}
          {review?.explanation && review.explanation !== answer && <p><RichBody text={review.explanation} inline /></p>}
        </div>
      )}
    </section>
  );
}

function VerifyCorrect({ examId, questionId }: { examId: string; questionId: string }) {
  const [state, setState] = useState<"idle" | "busy" | "done" | "unavailable" | "error">("idle");
  async function schedule() {
    setState("busy");
    try {
      const response = await fetch("/api/learning/exam/review-actions", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "verify", examId, questionId }),
      });
      setState(response.ok ? "done" : response.status === 409 ? "unavailable" : "error");
    } catch { setState("error"); }
  }
  if (state === "done") return <p role="status" className="er-notice">Farklı soru tekrar listende. Puanın değişmedi.</p>;
  if (state === "unavailable") return <p role="status" className="er-notice">Şu an farklı bir soru eklenemiyor. Puanın değişmedi.</p>;
  return (
    <button type="button" className="er-time-button" disabled={state === "busy"} onClick={() => void schedule()}>
      {state === "busy" ? "Kaydediliyor…" : state === "error" ? "Kaydedilemedi. Tekrar dene" : "Farklı bir soruyla tekrar et"}
    </button>
  );
}

function ReviewCard({ question, review, onCardSaved, onCoach, verdict, displayNum, total, examId, onCorrection, onLike, outOfTime, onPendingChange, canVerify }: {
  onCardSaved: (cardId: string, due: string) => void;
  onCoach: () => void;
  canVerify: boolean;
  outOfTime: boolean;
  onPendingChange: (value: boolean) => void;
  question: QuestionItem;
  review?: ReviewItem;
  verdict: Verdict;
  displayNum: number;
  total: number;
  examId: string;
  onCorrection: (key?: string[], explanation?: string, score?: number) => void;
  onLike: (liked: boolean) => void;
}) {
  const [studying, setStudying] = useState(false);
  const offer = verdict === "yanlis" && !review?.pending && !review?.keyFixed ? review?.savedCard : undefined;
  const [showAll, setShowAll] = useState(false);
  const [board, setBoard] = useState(false);
  const tools = useRef<HTMLDialogElement>(null);
  const options = question.question_type === "true_false" && !question.options?.length ? ["Doğru", "Yanlış"] : question.options ?? [];
  const open = options.length === 0;
  const key = singleExamKey(question);
  const picked = review?.user_answer?.trim() ?? "";
  const answer = open ? question.model_answer?.trim() || question.correct_answer?.trim() : key;
  const exact = !open && key === picked;
  const points = review?.points_max != null && review.points_earned != null
    ? `${Number.isInteger(review.points_earned) ? review.points_earned : review.points_earned.toFixed(1)}/${review.points_max} puan` : null;
  const detail = review?.explanation?.trim();
  const explanation = detail !== answer ? detail : null;
  const lost = open && review?.points_max != null && review.points_earned != null
    ? Math.max(0, review.points_max - review.points_earned) : 0;
  const firstGap = liveRedPen(review)?.deductionAlerts[0]?.step || review?.feedback?.missed[0]
    || review?.feedback?.firstError?.note || review?.feedback?.note;
  const correction = answer || explanation;
  const canCompare = !open && Boolean(key && picked && !exact && !review?.pending);
  const reasonFor = (choice: string) => !review?.keyFixed && question.option_why?.length === options.length
    ? question.option_why[options.findIndex(option => choice === option.trim())]?.trim() : null;
  const speakText = [question.question_text, answer, explanation].filter(Boolean).join(" ");
  const letter = (text: string) => {
    const at = options.findIndex(value => value.trim() === text);
    return at < 0 ? null : String.fromCharCode(65 + at);
  };
  if (studying && offer) return (
    <section className="er-card [--cs-surface-elevated:var(--v2-raised)]" aria-label="Kayıtlı kart">
      <button type="button" className="er-time-button" onClick={() => setStudying(false)}>Soruya dön</button>
      <p className="er-notice">{offer.source}</p>
      <Suspense fallback={<p role="status">Kart açılıyor…</p>}>
        <SavedCard onExamReviewSaved={onCardSaved} decks={[{
          id: offer.setId, title: offer.title, cards: [offer.card],
          plan: { exams: [offer.exam], suggested: offer.exam.id, incomplete: false,
            dates: offer.due ? { [offer.card.id]: offer.due } : {} },
        }]} />
      </Suspense>
    </section>
  );
  return (
    <article className="er-card" aria-label={`Soru ${displayNum}`}>
      <div className="er-meta" role="status">
        <span>Soru {displayNum}<span> / {total}</span></span>
        <strong data-result={verdict}>
          {verdict === "dogru" ? <Check size={15} aria-hidden /> : verdict === "yanlis" ? <X size={15} aria-hidden /> : null}
          {VERDICT_LABEL[verdict]}{(open || verdict === "kismen") && points ? ` · ${points}` : ""}
        </strong>
      </div>
      {review?.pending && <p className="er-notice" role="status">İnceleniyor · Puanın korunuyor.</p>}
      {outOfTime && verdict === "bos" && <p className="er-notice">Süre yetmedi</p>}
      {review?.uncertain && <p className="er-notice">Emin olmadığını işaretledin.{review.choiceChanges ? ` Seçimini ${review.choiceChanges} kez değiştirdin.` : ""}</p>}
      {canVerify && review?.uncertain && verdict === "dogru" && !review.pending && !review.keyFixed && question.topic_label?.trim() && (
        <VerifyCorrect key={question.id} examId={examId} questionId={question.id} />
      )}
      <h2><RichBody text={question.question_text} inline /></h2>
      {board && canCompare && key ? (
        <section className="er-board" aria-label="Bilge’nin tahtası">
          <h3>Bilge · İki yanıt arasındaki fark</h3>
          {[picked, key].map((choice, index) => (
            <div key={choice} data-result={index ? "dogru" : "yanlis"}>
              <strong>{index ? "Doğru yanıt" : "Senin yanıtın"} · {letter(choice)}</strong>
              <p><RichBody text={choice} inline /></p>
              {reasonFor(choice) && <p className="er-board-note"><RichBody text={reasonFor(choice)!} inline /></p>}
            </div>
          ))}
          {explanation && explanation !== reasonFor(key) && <p><RichBody text={explanation} inline /></p>}
          {review && <button className="er-compare" type="button" onClick={onCoach}>Bilge ile tahtada çalış</button>}
        </section>
      ) : showAll ? (
        <div className="er-options" aria-label="Tüm seçenekler">
          {options.map((option, i) => {
            const right = key === option.trim();
            const chosen = picked === option.trim();
            return (
              <div key={i} className="er-option" data-cx-option={answerOptionState({
                revealed: true, selected: chosen, correct: right, multi: false,
              })} data-result={right ? "dogru" : chosen ? "yanlis" : undefined}>
                <span className="er-letter">{String.fromCharCode(65 + i)}</span>
                <div>
                  {(right || chosen) && <h3>{right ? (chosen ? "Doğru cevabın" : "Doğru yanıt") : "Senin yanıtın"}</h3>}
                  <RichBody text={option} inline />
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className={cn("er-answers", open && "cp-review-open")}>
          {open && lost > 0 && (
            <section className="er-reason">
              <h3>{Number(lost.toFixed(2)).toLocaleString("tr-TR")} puan nereden gitti?</h3>
              {verdict === "bos" ? <p>Boş bıraktın.</p> : firstGap
                ? <p><RichBody text={`Eksik adım · ${firstGap}`} inline /></p>
                : <p>Bu yanıt için ayrıntılı puanlama kaydı yok.</p>}
            </section>
          )}
          {!open && !exact && (
            <section className="er-answer er-mine" data-result={verdict}>
              <span className="er-letter" aria-hidden>{picked ? letter(picked) || "–" : "–"}</span>
              <div>
                <h3>Senin yanıtın</h3>
                <p>{picked ? <RichBody text={picked} inline /> : "Boş bıraktın."}</p>
              </div>
            </section>
          )}
          {(open ? correction : answer) && (
            <section className="er-answer er-solution" data-result="dogru">
              <span className="er-orbit" aria-hidden>{open ? <Check size={23} /> : letter(answer!)}</span>
              <div>
                <h3>{open ? (answer ? lost > 0 ? "Düzeltme örneği" : "Örnek cevap" : "Çözüm açıklaması") : exact ? "Doğru cevabın" : "Doğru yanıt"}</h3>
                <p><RichBody text={(open ? correction : answer)!} inline /></p>
              </div>
            </section>
          )}
          {open && picked && (
            <details className="er-detail">
              <summary>Senin yanıtın</summary>
              <p className="whitespace-pre-wrap"><RichBody text={picked} inline /></p>
            </details>
          )}
          {open && !picked && !lost && <p>Boş bıraktın.</p>}
          {open && explanation && answer && (
            <details className="er-detail"><summary>Çözüm açıklaması</summary><RichBody text={explanation} inline /></details>
          )}
        </div>
      )}
      {review?.keyFixed && <p role="status" className="er-notice">Cevap düzeltildi. Bu sorudan tam puan aldın.</p>}
      {!open && !showAll && (explanation || canCompare) && (
        <section className="er-reason">
          <div className="flex items-center justify-between gap-2">
            {!board && explanation && <h3><Lightbulb size={17} aria-hidden />Neden?</h3>}
            {canCompare && <button className="er-compare" type="button" aria-expanded={board} onClick={() => setBoard(!board)}>
              {board ? "Özete dön" : "Bilge’ye sor"}
            </button>}
          </div>
          {!board && explanation && <p className="text-[0.9375rem] text-[var(--c-text-muted)] leading-relaxed">
            <RichBody text={explanation} inline />
          </p>}
        </section>
      )}
      {offer && <button type="button" className="er-time-button" onClick={() => setStudying(true)}>
        Kayıtlı kartı çalış · Ücretsiz
      </button>}
      {open && <OpenDetails review={review} question={question} />}
      <div className="er-actions">
        {!open && <button type="button" className="cp-tap inline-flex items-center" onClick={() => { setBoard(false); setShowAll(value => !value); }} aria-pressed={showAll}>
          <Rows3 size={17} aria-hidden /> {showAll ? "Özete dön" : "Tüm şıklar"}
        </button>}
        {review && <button type="button" className="cp-tap inline-flex items-center er-more" onClick={() => tools.current?.showModal()} aria-label="Soru araçları">
          <MoreHorizontal size={20} aria-hidden />{open && "Soru araçları"}
        </button>}
      </div>
      {review && (
        <dialog className="er-tools" ref={tools} aria-label="Soru araçları"
          onCancel={event => { if (tools.current?.querySelector(".cp-qreport-backdrop")) event.preventDefault(); }}
          onClick={event => { if (event.target === event.currentTarget) tools.current?.close(); }}>
          <div>
            <header><h3>Soru araçları</h3>
              <button type="button" onClick={() => tools.current?.close()} aria-label="Araçları kapat"><X size={20} aria-hidden /></button>
            </header>
            {!review.pending && <button type="button" className="er-compare" onClick={() => {
              tools.current?.close();
              onCoach();
            }}>Bilge ile tahtada çalış</button>}
            <ReviewTools text={speakText} initialLiked={Boolean(review.liked)} onLikedChange={onLike}
              likeHref="/api/learning/exam/review-like" likeBody={{ reviewId: review.id }}
              copyLabel="Açıklama kopyalandı." ariaLabel={`Soru ${displayNum} araçları`} />
            <QuestionReportButton source="mock" targetId={examId} questionRef={question.id} onPendingChange={onPendingChange}
              onResolved={(result) => {
                if (result.verdict === "valid") {
                  tools.current?.close();
                  onCorrection(result.correctedKey, result.explanation, result.score);
                }
              }} />
          </div>
        </dialog>
      )}
    </article>
  );
}
