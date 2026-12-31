import { unresolvedExamReports } from "@/lib/learning/mock-exam/pending-reports";
import { isUsableExamQuestion } from "@/lib/learning/mock-exam/single-key";
import { createServiceClient } from "@/lib/supabase/server";
import Link from "next/link";
import { readMockScore } from "@/lib/learning/prep-mock-results";
import { mockElapsedLabel } from "@/lib/learning/mock-exam/time-limit";
import { notFound } from "next/navigation";
import { ArrowRight, BookOpen, ListChecks, RotateCcw } from "lucide-react";
import { ParitySorShell } from "@/components/parity/sor-shell";
import { CtaArrow } from "@/components/ui/cta-arrow";
import { requireStudentArea } from "@/lib/auth/session";
import { loadParityShellProps } from "@/lib/student/parity-shell-props";
import { ProgressRing } from "@/components/ui/progress-ring";
import { rowVerdict, rowVerdictCounts } from "@/lib/learning/mock-exam/verdict-counts";
import { uiV2 } from "@/lib/ui-v2/flags";
import { UiScope } from "@/lib/ui-v2/scope";
import { examResultBar, EXAM_RESULT_COPY } from "@/lib/learning/mock-exam/result-view";
import "@/styles/ui-v2-deneme.css";
import {
  buildNextSteps,
  scoreBandLabel,
  type MockTopicReportRow,
} from "@/lib/learning/mock-exam";

export const metadata = { title: "Deneme sonucu" };

export default async function ExamPrepSonucPage({
  params,
  searchParams,
}: {
  params: Promise<{ prepId: string }>;
  searchParams: Promise<{ examId?: string; score?: string }>;
}) {
  const { prepId } = await params;
  const query = await searchParams;
  const { supabase, user } = await requireStudentArea();
  const [shell, deneme] = await Promise.all([
    loadParityShellProps(supabase, user.id, user.email),
    // P11 (ui.v2.deneme): büyük puan, soru başına çubuk, tek "Yanlışlarımı çalış".
    uiV2("deneme", user.id),
  ]);

  const { data: prep } = await supabase
    .from("exam_preps")
    .select("id, title, target_score")
    .eq("id", prepId)
    .eq("user_id", user.id)
    .maybeSingle();

  if (!prep) notFound();

  type AttemptRow = {
    id: string;
    score: number | string | null;
    analysis: string | null;
    topic_report: unknown;
    exam_id: string;
    completed_at?: string | null;
    duration_seconds?: number | null;
    practice_exams: { started_at: string | null };
  };

  // Önce öğrencinin bu hazırlığa bağlı sınavlarını süz. Başka bir deneme
  // açıkça istenmişse onu son denemeyle değiştirme.
  const attempts = supabase
    .from("practice_exam_attempts")
    .select("id, score, analysis, topic_report, exam_id, completed_at, duration_seconds, practice_exams!inner(started_at)")
    .eq("user_id", user.id)
    .eq("practice_exams.user_id", user.id)
    .eq("practice_exams.exam_prep_id", prepId)
    .not("completed_at", "is", null);
  if (query.examId !== undefined) {
    attempts.eq("exam_id", query.examId);
  } else {
    attempts.not("score", "is", null).gte("score", 0).lte("score", 100);
  }
  const { data: attempt, error } = await attempts
    .order("completed_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(1)
    .maybeSingle<AttemptRow>();

  // ?score= yok sayılır — yalnız DB
  const scoreNum = attempt ? readMockScore(attempt.score) : null;
  if (error || !attempt || scoreNum == null) {
    const message = error
      ? "Deneme sonucu şu anda yüklenemiyor."
      : !attempt && query.examId !== undefined
        ? "Bu deneme bulunamadı."
        : "Ölçülmedi. Henüz bir puan yok.";
    return (
      <ParitySorShell {...shell}>
        <div className="mx-auto max-w-xl px-4 py-16 text-center">
          <p className="text-[color:var(--cp-muted)]">{message}</p>
          <Link href={`/deneme-sinavlari/${prepId}`} className="mt-4 inline-flex items-center gap-1 text-sm text-action">
            <CtaArrow direction="back" />
            Çalışma yoluna dön
          </Link>
        </div>
      </ParitySorShell>
    );
  }

  const target = prep.target_score != null ? Number(prep.target_score) : null;
  const band = scoreBandLabel(scoreNum, target);

  let topicReport: MockTopicReportRow[] = [];
  if (Array.isArray(attempt.topic_report)) {
    topicReport = attempt.topic_report as MockTopicReportRow[];
  } else if (attempt.analysis) {
    try {
      const parsed = JSON.parse(attempt.analysis) as { topicReport?: MockTopicReportRow[] };
      if (Array.isArray(parsed.topicReport)) topicReport = parsed.topicReport;
    } catch {
      /* ignore */
    }
  }

  // Sadece kimliği ve tamamlanmış denemeye sahipliği doğrulandıktan sonra,
  // anahtarı tarayıcıya taşımadan inceleme ile aynı geçerli soru grubunu say.
  const [{ data: recordedReviews, count: reviewCount }, { data: keys }, pending] = await Promise.all([
    supabase.from("practice_exam_item_reviews")
      .select("question_id, is_correct, verdict, user_answer", { count: "exact" }).eq("attempt_id", attempt.id),
    createServiceClient().from("practice_exam_questions")
      .select("id,question_type,options,correct_answer,correct_answers")
      .eq("exam_id", attempt.exam_id).order("sort_order"),
    unresolvedExamReports(createServiceClient(), user.id, attempt.exam_id),
  ]);
  if (!keys || !recordedReviews) throw new Error("exam_result_unavailable");
  const questionOrder = keys.filter((q) => isUsableExamQuestion(q)).map(({ id }) => ({ id }));
  const included = new Set(questionOrder.map(({ id }) => id));
  const reviews = recordedReviews?.filter((row) => included.has(row.question_id));
  const excluded = (keys ?? []).length - questionOrder.length;
  if (excluded || pending?.size !== 0) topicReport = [];

  // Açık uçlu cevap kısmi puan alabilir (17 Ekim 2026); yanlış sayılmaz, ayrı gösterilir. Sayım notlandırma ve
  // inceleme ekranıyla aynı işlevden (30 Ekim 2026, Paket I #7).
  const { correct, blank, partial, wrong } = rowVerdictCounts(reviews ?? []);

  const nextSteps = pending?.size !== 0 ? [] : buildNextSteps({
    prepId,
    report: topicReport,
    wrongCount: Math.max(0, wrong),
  });

  const ringColor =
    band.tone === "success"
      ? "var(--pm-success,#22c55e)"
      : band.tone === "warning"
        ? "#f59e0b"
        : band.tone === "danger"
          ? "var(--pm-danger,#ef4444)"
          : "var(--cp-muted)";

  return (
    <ParitySorShell {...shell}>
      {/* P11: yeni görünüm sonuç kartını ve altındaki kartları birlikte kapsar (bayrak kapalıyken sarmalayıcı yok). */}
      <UiScope keys={deneme ? ["deneme"] : []}>
        <div className="mx-auto max-w-[640px] px-4 py-8">
          <Link
            href={`/deneme-sinavlari/${prepId}`}
            className="exam-result-back inline-flex items-center gap-1 text-sm text-[color:var(--cp-muted)] hover:text-[color:var(--cp-text)]"
          >
            <CtaArrow direction="back" />
            Çalışma yoluna dön
          </Link>

          {deneme ? (
            <ExamResultV2
              prepId={prepId}
              examId={attempt.exam_id}
              title={`${prep.title} · yazılı deneme`}
              score={scoreNum}
              bar={examResultBar(
                ((questionOrder ?? []) as Array<{ id: string }>).map((q) => q.id),
                ((reviews ?? []) as Array<{ question_id: string; is_correct: boolean; verdict?: string | null }>).map((r) => ({
                  questionId: r.question_id,
                  verdict: rowVerdict(r),
                })),
              )}
              needsWork={wrong + blank + partial}
              target={target == null ? null : band.text}
              goalHref={`/deneme-sinavlari/${prepId}/tanisma`}
            />
          ) : (
          <section className="pm-card mt-6 rounded-3xl p-8 text-center">
            <p className="text-xs font-semibold tracking-widest text-[color:var(--cp-gold,#f4ae0b)]">
              DENEME SONUCU
            </p>
            <h1 className="mt-2 text-2xl font-semibold tracking-[-0.02em] text-[color:var(--cp-text)]">
              {prep.title} · yazılı deneme
            </h1>

            <div className="relative mx-auto mt-8 flex h-40 w-40 items-center justify-center">
              <svg className="absolute inset-0 h-full w-full -rotate-90" viewBox="0 0 120 120" aria-hidden>
                <circle cx="60" cy="60" r="52" fill="none" stroke="rgba(255,255,255,.08)" strokeWidth="8" />
                <circle
                  cx="60"
                  cy="60"
                  r="52"
                  fill="none"
                  stroke={ringColor}
                  strokeWidth="8"
                  strokeLinecap="round"
                  strokeDasharray={`${2 * Math.PI * 52}`}
                  strokeDashoffset={`${2 * Math.PI * 52 * (1 - Math.min(100, scoreNum) / 100)}`}
                  style={{ transition: "stroke-dashoffset 600ms var(--pm-ease, ease)" }}
                />
              </svg>
              <div>
                <div className="text-5xl font-bold tabular-nums">{scoreNum}</div>
                <div className="text-sm text-[color:var(--cp-muted)]">/ 100 puan</div>
              </div>
            </div>

            <p className="mt-4 text-sm text-[color:var(--cp-muted)]">
              {target == null ? (
                <Link href={`/deneme-sinavlari/${prepId}/tanisma`} className="text-action">
                  Hedef puan belirle
                </Link>
              ) : (
                band.text
              )}
            </p>
          </section>
          )}

          {excluded > 0 && (
            <p className="my-3 text-sm text-center text-[color:var(--cp-muted)]">
              {excluded} soru iptal edildi. İptal nedeniyle puanın düşmez.
            </p>
          )}
          {!deneme && (
            <div className="mt-4 grid grid-cols-4 gap-1.5">
              {[
                ["Doğru", correct],
                ["Kısmen", partial],
                ["Yanlış", wrong],
                ["Boş", blank],
              ].map(([label, value]) => (
                <div key={String(label)}
                  className="exam-result-stat rounded-2xl border border-[color:var(--cp-border)] bg-[color:var(--cp-surface)] px-1 py-3 text-center">
                  <div className="exam-result-stat-label text-xs text-[color:var(--cp-muted)]">{label}</div>
                  <div className="exam-result-stat-value mt-1 text-lg font-semibold tabular-nums">{value}</div>
                </div>
              ))}
            </div>
          )}
          {deneme ? null : (
          <div className="mt-4 flex flex-col gap-2">
            {wrong + blank + partial > 0 && <Link className="cp-exam-continue cp-exam-continue--primary inline-flex min-h-12 items-center justify-center rounded-full text-sm font-semibold"
              href={`/deneme-sinavlari/${prepId}/deneme/${attempt.exam_id}/incele?filtre=yanlis`}>Eksiklerimi çalış</Link>}
            <Link
              href={`/deneme-sinavlari/${prepId}/deneme/${attempt.exam_id}/incele`}
              className="cp-exam-continue cp-exam-continue--primary inline-flex h-12 items-center justify-center gap-2 rounded-full text-sm font-semibold"
            >
              <ListChecks className="h-4 w-4" />
              Soruları incele
            </Link>
          </div>
          )}
          <details className="mt-4">
            <summary className="min-h-11 cursor-pointer py-3">Sonuç ayrıntıları</summary>
            <p className="text-sm text-[color:var(--cp-muted)]">
              Harcanan süre · {mockElapsedLabel(attempt.practice_exams.started_at, attempt.completed_at, attempt.duration_seconds ?? null)}
            </p>
            {topicReport.length ? (
              <section className="exam-result-panel mt-6 rounded-2xl border border-[color:var(--cp-border)] bg-[color:var(--cp-surface)] p-5">
                <h2 className="text-base font-semibold">Konu konu karne</h2>
                <ul className="mt-4 space-y-3">
                  {topicReport.map((row) => {
                    const tone = row.percent >= 80 ? "success" : row.percent >= 50 ? "warning" : "danger";
                    const bar =
                      tone === "success"
                        ? "var(--pm-success,#22c55e)"
                        : tone === "warning"
                          ? "#f59e0b"
                          : "var(--pm-danger,#ef4444)";
                    return (
                      <li key={row.topicLabel}>
                        <div className="mb-1 flex items-center gap-2 text-sm">
                          <span className="font-medium">{row.topicLabel}</span>
                          {row.examHeavy ? (
                            <span className="exam-result-heavy rounded-full bg-[color:color-mix(in_srgb,var(--cp-gold)_20%,transparent)] px-2 py-0.5 text-[10px] text-[color:var(--cp-gold)]">
                              Sınavda ağırlıklı
                            </span>
                          ) : null}
                          <span className="ml-auto tabular-nums text-[color:var(--cp-muted)]">
                            {row.correct}/{row.total} · %{row.percent}
                          </span>
                          <Link
                            href={`/deneme-sinavlari/${prepId}/deneme/${attempt.exam_id}/incele?topic=${encodeURIComponent(row.topicLabel)}`}
                            className="exam-result-topic-link text-[color:var(--cp-muted)]"
                            aria-label={`${row.topicLabel} incele`}
                          >
                            <ArrowRight className="h-4 w-4" />
                          </Link>
                        </div>
                        <div className="exam-result-track h-2 overflow-hidden rounded-full bg-white/5">
                          <div
                            className="exam-result-fill h-full rounded-full"
                            data-tone={tone}
                            // Yeni görünümde renk token'dan (CSS); eski görünüm satır içi rengini korur.
                            style={deneme ? { width: `${row.percent}%` } : { width: `${row.percent}%`, background: bar }}
                          />
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </section>
            ) : null}

            {nextSteps.length ? (
              <section className="exam-result-panel mt-6 rounded-2xl border border-[color:var(--cp-border)] bg-[color:var(--cp-surface)] p-5">
                <h2 className="text-base font-semibold">Önerilen sonraki adımlar</h2>
                <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm">
                  {nextSteps.map((step) => (
                    <li key={step.label}>
                      <Link href={step.href} className="exam-result-step-link text-action hover:underline">
                        {step.label}
                      </Link>
                    </li>
                  ))}
                </ol>
              </section>
            ) : null}

          </details>
          {deneme ? null : (
          <div className="mt-4 flex flex-col gap-2">
            <Link
              href={`/deneme-sinavlari/${prepId}/deneme/kurulum`}
              className="inline-flex h-12 items-center justify-center gap-2 rounded-xl border border-[color:var(--cp-border)] bg-[color:var(--cp-surface-2)] text-sm font-semibold"
            >
              <RotateCcw className="h-4 w-4" />
              Yeni deneme oluştur
            </Link>
            <Link
              href={`/deneme-sinavlari/${prepId}/degerlendirme`}
              className="inline-flex h-11 items-center justify-center gap-2 text-sm text-[color:var(--cp-muted)] hover:text-[color:var(--cp-text)]"
            >
              <BookOpen className="h-4 w-4" />
              Hazırlık durumunu gör
            </Link>
          </div>
          )}

          {reviewCount === 0 ? (
            <p className="mt-4 text-center text-sm text-[color:var(--cp-muted)]" aria-live="polite">
              Klasik soruların değerlendiriliyor…
            </p>
          ) : null}
        </div>
      </UiScope>
    </ParitySorShell>
  );
}

/** P11 (ui.v2.deneme): büyük puan, soru başına çubuk, tek ana düğme; öbür yollar sade bağlantı. */
function ExamResultV2({
  prepId,
  examId,
  title,
  score,
  bar,
  needsWork,
  target,
  goalHref,
}: {
  prepId: string;
  examId: string;
  title: string;
  score: number | null;
  bar: ReturnType<typeof examResultBar>;
  needsWork: number;
  target: string | null;
  /** Hedef puan yoksa eski görünümdeki "Hedef puan belirle" bağlantısı. */
  goalHref: string;
}) {
  const review = `/deneme-sinavlari/${prepId}/deneme/${examId}/incele`;
  return (
    <section className="cx-exam-result mt-6" data-exam-result-v2="">
      <div>
        <p className="cx-exam-result-kicker">{EXAM_RESULT_COPY.kicker}</p>
        <h1 className="cx-exam-result-title">{title}</h1>
      </div>
      <div>
        <ProgressRing value={score ?? 0} size={140} color="var(--cx-text-brand)" trackColor="var(--cx-bg-2)">
          <p className="cx-exam-result-score cx-t-num-l">{score ?? "—"}</p>
          <p className="cx-exam-result-of">{EXAM_RESULT_COPY.outOf}</p>
        </ProgressRing>
      </div>
      {bar.cells.length ? (
        <div>
          <div className="cx-exam-result-bar" role="img" aria-label={bar.label}>
            {bar.cells.map((cell, i) => (
              <span key={i} data-verdict={cell} />
            ))}
          </div>
          <p className="cx-exam-result-legend" aria-hidden>
            {bar.legend.map((item) => (
              <span key={item}>{item}</span>
            ))}
          </p>
        </div>
      ) : null}
      {target ? (
        <p className="cx-exam-result-of">{target}</p>
      ) : (
        <p>
          <Link className="cx-exam-result-goal" href={goalHref}>
            Hedef puan belirle
          </Link>
        </p>
      )}
      <Link className="cx-exam-result-cta" href={needsWork > 0 ? `${review}?filtre=yanlis` : review} data-exam-result-cta="">
        {needsWork > 0 ? "Eksiklerimi çalış" : EXAM_RESULT_COPY.review}
      </Link>
      {needsWork > 0 && <div className="cx-exam-result-links">
        <Link href={review}>{EXAM_RESULT_COPY.review}</Link>
      </div>}
      <details>
        <summary className="min-h-11 cursor-pointer py-3">Diğer seçenekler</summary>
        <div className="cx-exam-result-links">
        <Link href={`/deneme-sinavlari/${prepId}/deneme/kurulum`}>{EXAM_RESULT_COPY.again}</Link>
        <Link href={`/deneme-sinavlari/${prepId}/degerlendirme`}>{EXAM_RESULT_COPY.readiness}</Link>
        </div>
      </details>
    </section>
  );
}
