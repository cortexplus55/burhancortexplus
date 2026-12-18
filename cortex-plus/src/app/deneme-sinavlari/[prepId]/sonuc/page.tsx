import Link from "next/link";
import { mockElapsedLabel } from "@/lib/learning/mock-exam/time-limit";
import { notFound } from "next/navigation";
import { ArrowRight, BookOpen, ListChecks, RotateCcw } from "lucide-react";
import { ParitySorShell } from "@/components/parity/sor-shell";
import { CtaArrow } from "@/components/ui/cta-arrow";
import { requireStudentArea } from "@/lib/auth/session";
import { loadParityShellProps } from "@/lib/student/parity-shell-props";
import { cn } from "@/lib/utils";
import { rowVerdict, rowVerdictCounts } from "@/lib/learning/mock-exam/verdict-counts";
import { uiV2 } from "@/lib/ui-v2/flags";
import { UiScope } from "@/lib/ui-v2/scope";
import { examResultBar, EXAM_RESULT_COPY } from "@/lib/learning/mock-exam/result-view";
import "@/styles/ui-v2-deneme.css";
import {
  buildNextSteps,
  multiMcqScoringNote,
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
    score: number | null;
    analysis: string | null;
    topic_report: unknown;
    exam_id: string;
    completed_at?: string | null;
    duration_seconds?: number | null;
  };

  let attempt: AttemptRow | null = null;

  if (query.examId) {
    const { data } = await supabase
      .from("practice_exam_attempts")
      .select("id, score, analysis, topic_report, exam_id, completed_at, duration_seconds")
      .eq("exam_id", query.examId)
      .eq("user_id", user.id)
      .not("completed_at", "is", null)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    attempt = (data as AttemptRow | null) ?? null;
  }

  if (!attempt) {
    const { data } = await supabase
      .from("practice_exam_attempts")
      .select("id, score, analysis, topic_report, exam_id, completed_at, duration_seconds")
      .eq("user_id", user.id)
      .not("completed_at", "is", null)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    // prep'e bağlı son deneme
    if (data) {
      const { data: exam } = await supabase
        .from("practice_exams")
        .select("id")
        .eq("id", data.exam_id)
        .eq("exam_prep_id", prepId)
        .maybeSingle();
      if (exam) attempt = data as AttemptRow;
    }
  }

  // ?score= yok sayılır — yalnız DB
  const scoreNum = attempt?.score != null ? Number(attempt.score) : null;
  const target = prep.target_score != null ? Number(prep.target_score) : null;
  const band = scoreBandLabel(scoreNum ?? 0, target);

  let topicReport: MockTopicReportRow[] = [];
  if (Array.isArray(attempt?.topic_report)) {
    topicReport = attempt!.topic_report as MockTopicReportRow[];
  } else if (attempt?.analysis) {
    try {
      const parsed = JSON.parse(attempt.analysis) as { topicReport?: MockTopicReportRow[] };
      if (Array.isArray(parsed.topicReport)) topicReport = parsed.topicReport;
    } catch {
      /* ignore */
    }
  }

  const { data: examRow } = attempt?.exam_id
    ? await supabase
        .from("practice_exams")
        .select("id, duration_minutes, started_at, deadline_at")
        .eq("id", attempt.exam_id)
        .maybeSingle()
    : { data: null };

  const { count: reviewCount } = attempt
    ? await supabase
        .from("practice_exam_item_reviews")
        .select("id", { count: "exact", head: true })
        .eq("attempt_id", attempt.id)
    : { count: 0 };

  const { data: reviews } = attempt
    ? await supabase
        .from("practice_exam_item_reviews")
        .select("question_id, is_correct, verdict")
        .eq("attempt_id", attempt.id)
    : { data: [] };
  // Soru sırası yalnız yeni görünümde (soru başına çubuk); bayrak kapalıyken sorgu yok.
  const { data: questionOrder } =
    deneme && attempt?.exam_id
      ? await supabase.from("practice_exam_questions").select("id").eq("exam_id", attempt.exam_id).order("sort_order")
      : { data: null };

  // Açık uçlu cevap kısmi puan alabilir (17 Ekim 2026); yanlış sayılmaz, ayrı gösterilir. Sayım notlandırma ve
  // inceleme ekranıyla aynı işlevden (30 Ekim 2026, Paket I #7).
  const { correct, blank, partial, wrong } = rowVerdictCounts(reviews ?? []);

  const hasMulti = true;
  const nextSteps = buildNextSteps({
    prepId,
    report: topicReport,
    wrongCount: Math.max(0, wrong),
  });

  if (!attempt) {
    return (
      <ParitySorShell {...shell}>
        <div className="mx-auto max-w-xl px-4 py-16 text-center">
          <p className="text-[color:var(--cp-muted)]">Bu deneme bulunamadı.</p>
          <Link href={`/deneme-sinavlari/${prepId}`} className="mt-4 inline-flex items-center gap-1 text-sm text-action">
            <CtaArrow direction="back" />
            Çalışma yoluna dön
          </Link>
        </div>
      </ParitySorShell>
    );
  }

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
              examId={attempt.exam_id as string}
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
                  strokeDashoffset={`${2 * Math.PI * 52 * (1 - Math.min(100, scoreNum ?? 0) / 100)}`}
                  style={{ transition: "stroke-dashoffset 600ms var(--pm-ease, ease)" }}
                />
              </svg>
              <div>
                <div className="text-5xl font-bold tabular-nums">{scoreNum ?? "—"}</div>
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

          <div className={cn("mt-4 grid grid-cols-2 gap-3", partial ? "sm:grid-cols-5" : "sm:grid-cols-4")}>
            {[
              ["Doğru", correct],
              ...(partial ? [["Kısmen", partial]] : []),
              ["Yanlış", wrong],
              ["Boş", blank],
              [
                "Harcanan süre",
                mockElapsedLabel(
                  examRow?.started_at as string | null | undefined,
                  attempt.completed_at,
                  attempt.duration_seconds ?? null,
                ),
              ],
            ].map(([label, value]) => (
              <div
                key={String(label)}
                className="exam-result-stat rounded-2xl border border-[color:var(--cp-border)] bg-[color:var(--cp-surface)] p-4 text-center"
              >
                <div className="exam-result-stat-label text-xs text-[color:var(--cp-muted)]">{label}</div>
                <div className="exam-result-stat-value mt-1 text-lg font-semibold tabular-nums">{value}</div>
              </div>
            ))}
          </div>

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
                          href={`/deneme-sinavlari/${prepId}/deneme/${attempt!.exam_id}/incele?topic=${encodeURIComponent(row.topicLabel)}`}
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

          {deneme ? null : (
          <div className="mt-6 flex flex-col gap-2">
            <Link
              href={`/deneme-sinavlari/${prepId}/deneme/${attempt.exam_id}/incele`}
              className="cp-exam-continue cp-exam-continue--primary inline-flex h-12 items-center justify-center gap-2 rounded-full text-sm font-semibold"
            >
              <ListChecks className="h-4 w-4" />
              Soruları incele
            </Link>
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

          {hasMulti ? (
            <p className="mt-4 text-center text-xs text-[color:var(--cp-muted)]">
              {multiMcqScoringNote()}
            </p>
          ) : null}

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
        <p className="cx-exam-result-score cx-t-num-l">{score ?? "—"}</p>
        <p className="cx-exam-result-of">{EXAM_RESULT_COPY.outOf}</p>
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
        {needsWork > 0 ? EXAM_RESULT_COPY.study : EXAM_RESULT_COPY.review}
      </Link>
      <div className="cx-exam-result-links">
        <Link href={`/deneme-sinavlari/${prepId}/deneme/kurulum`}>{EXAM_RESULT_COPY.again}</Link>
        <Link href={`/deneme-sinavlari/${prepId}/degerlendirme`}>{EXAM_RESULT_COPY.readiness}</Link>
      </div>
    </section>
  );
}
