"use client";

import { studioScreen } from "@/lib/studio-screen";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";

type GovernorAction = {
  action: string;
  topicId: string;
  topicKey: string;
  teachingMode: string;
  difficulty: string;
  durationTarget: number;
  reasonCode: string;
  reasonCopy: string;
  decisionTraceId: string;
};

type PublicQuestion = {
  id: string;
  prompt: string;
  format: "mcq" | "numeric" | "short_text";
  choices?: string[];
  transfer?: boolean;
};

type ActionContent = {
  id: string;
  action: string;
  kind: string;
  title: string;
  bodyMarkdown: string;
  steps?: string[];
  misconceptionAddressed?: string | null;
  question: PublicQuestion | null;
  decisionTraceId: string;
};

type SessionPayload = {
  id: string;
  objective: string;
  plannedDurationMinutes: number;
  completionPct: number;
};

type CompletionSummary = {
  objectivesCompleted: string[];
  masteryGained: { topicKey: string; delta: number }[];
  remainingWeakPoint: string | null;
  scheduledReviews: { topicKey: string; dueAt: string }[];
  nextStudyDay: string | null;
  todayProgressPct: number;
  message: string;
};

const MANUAL = [
  { id: "reteach", label: "Başka şekilde anlat" },
  { id: "easier", label: "Daha kolay örnek" },
  { id: "harder", label: "Daha zor soru" },
  { id: "skip", label: "Bunu atla" },
  { id: "break", label: "Ara ver" },
] as const;

export function AdaptiveStudySession({
  prepId,
  prepTitle,
  daysRemaining,
  planItemId = null,
}: {
  prepId: string;
  prepTitle: string;
  daysRemaining: number | null;
  planItemId?: string | null;
}) {
  const [loading, setLoading] = useState(true);
  const [contentLoading, setContentLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [session, setSession] = useState<SessionPayload | null>(null);
  const [action, setAction] = useState<GovernorAction | null>(null);
  const [content, setContent] = useState<ActionContent | null>(null);
  const [lessonOpen, setLessonOpen] = useState(false);
  const [whyOpen, setWhyOpen] = useState(false);
  const [done, setDone] = useState(false);
  const [summary, setSummary] = useState<CompletionSummary | null>(null);
  const [stepNote, setStepNote] = useState<string | null>(null);
  const [answer, setAnswer] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<{ message: string; retry: () => void } | null>(
    null,
  );

  const activeMs = useRef<() => number>(() => 0);
  useEffect(() => {
    if (!content?.question || !lessonOpen || loading || contentLoading) return;
    let start = document.hidden ? null : performance.now();
    let shown = 0;
    const update = () => {
      const now = performance.now();
      if (start != null) shown += now - start;
      start = document.hidden ? null : now;
    };
    activeMs.current = () => {
      update();
      return Math.min(3600000, Math.max(0, Math.round(shown)));
    };
    document.addEventListener("visibilitychange", update);
    return () => {
      document.removeEventListener("visibilitychange", update);
      activeMs.current = () => 0;
    };
  }, [content, lessonOpen, loading, contentLoading]);

  const loadContent = useCallback(
    async (sess: SessionPayload, act: GovernorAction, misconception?: string | null) => {
      setContentLoading(true);
      setContent(null);
      setAnswer("");
      try {
        const res = await fetch("/api/adaptive/session/content", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            examPrepId: prepId,
            sessionId: sess.id,
            action: act,
            misconception: misconception ?? null,
          }),
        });
        const data = await res.json();
        if (res.ok && data.ok && data.content) {
          setContent(data.content as ActionContent);
        } else {
          setStepNote("İçerik bu sefer gelmedi; yine de devam edebilirsin.");
        }
      } catch {
        setStepNote("Bağlantı sorunu; içeriği yenilemeyi dene.");
      } finally {
        setContentLoading(false);
      }
    },
    [prepId],
  );

  const start = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/adaptive/session/start", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          examPrepId: prepId,
          ...(planItemId ? { planItemId } : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setError("Çalışma oturumu şu an açılamadı. Biraz sonra tekrar dene.");
        return;
      }
      setSession(data.session);
      setAction(data.action);
      if (data.session && data.action) {
        await loadContent(data.session, data.action);
      }
    } catch {
      setError("Bağlantı sorunu. Sayfayı yenileyip tekrar dene.");
    } finally {
      setLoading(false);
    }
  }, [prepId, planItemId, loadContent]);

  useEffect(() => {
    void start();
  }, [start]);

  /**
   * Sıradaki adımı ister. Ağ kopması ya da `ok: false` cevabı ekranda görünür ve "Tekrar dene" ile
   * aynı istek yinelenir; düğmeler `finally`'de yeniden açılır (önceden hata sessizce yutuluyordu).
   */
  async function refreshNext(extra?: Record<string, unknown>): Promise<boolean> {
    if (!session) return false;
    const retry = () => void refreshNext(extra);
    setBusy(true);
    setActionError(null);
    try {
      const res = await fetch("/api/adaptive/session/next", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          examPrepId: prepId,
          sessionId: session.id,
          decisionTraceId: action?.decisionTraceId,
          ...extra,
        }),
      });
      const data = await res.json().catch(() => null);
      if (res.status === 409 && data?.error === "stale_version") {
        await start();
        setStepNote("Başka bir ekranda soru değişti. Son kayıt açıldı.");
        return false;
      }
      if (!res.ok || !data?.ok) {
        setActionError({ message: "Sıradaki adım şu an alınamadı.", retry });
        return false;
      }
      if (data.action) {
        setAction(data.action);
        await loadContent(session, data.action);
      }
      return true;
    } catch {
      setActionError({ message: "Bağlantı sorunu; sıradaki adım alınamadı.", retry });
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function submitAnswer() {
    if (!session || !action || !content?.question) return;
    setSubmitting(true);
    setStepNote(null);
    const idempotencyKey = `${session.id}:${action.decisionTraceId}`;
    try {
      const res = await fetch("/api/adaptive/session/evidence", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          examPrepId: prepId,
          sessionId: session.id,
          idempotencyKey,
          decisionTraceId: action.decisionTraceId,
          topicId: action.topicId || undefined,
          topicKey: action.topicKey,
          studentAnswer: answer,
          difficulty: action.difficulty,
          activeAnswerMs: activeMs.current(),
          independent: true,
          hintUsed: false,
          transfer: Boolean(content.question.transfer),
          retrievalAfterDelay: action.action === "scheduled_review" || action.action === "retrieval_practice",
        }),
      });
      const data = await res.json();
      if (data.ok) {
        setStepNote(data.feedback || (data.correct ? "Doğru." : "Kaydettik."));
        if (data.action) {
          setAction(data.action);
          await loadContent(
            session,
            data.action,
            data.misconceptionTag ?? null,
          );
        }
      } else if (res.status === 409 && data.error === "stale_version") {
        await start();
        setStepNote("Başka bir ekranda soru değişti. Son kayıt açıldı.");
      } else {
        setStepNote("Cevap kaydedilemedi. Tekrar dene.");
      }
    } catch {
      setStepNote("Bağlantı sorunu; cevabın kaydedilemedi, tekrar dene.");
    } finally {
      setSubmitting(false);
    }
  }

  async function continueWithoutAnswer() {
    setStepNote(null);
    await refreshNext({ lastAnswerCorrect: true });
  }

  async function complete() {
    if (!session) return;
    const retry = () => void complete();
    setBusy(true);
    setActionError(null);
    try {
      const res = await fetch("/api/adaptive/session/complete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          examPrepId: prepId,
          sessionId: session.id,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok) {
        setActionError({ message: "Oturum şu an kapatılamadı.", retry });
        return;
      }
      if (data.summary) setSummary(data.summary as CompletionSummary);
      setDone(true);
    } catch {
      setActionError({ message: "Bağlantı sorunu; oturum kapatılamadı.", retry });
    } finally {
      setBusy(false);
    }
  }

  async function manual(kind: (typeof MANUAL)[number]["id"]) {
    if (kind === "break") {
      await complete();
      return;
    }
    setStepNote(null);
    const ok = await refreshNext({
      ...(kind === "harder" || kind === "easier" ? {practiceDirection:kind} : {}),
    });
    if (ok) setStepNote("Tercihin kaydedildi; plan bozulmadan devam ediyoruz.");
  }

  if (loading) {
    return (
      <div {...studioScreen(32)} className="mx-auto max-w-lg px-4 py-16 text-center text-sm text-[var(--cs-muted)]">
        Bugünkü programın hazırlanıyor…
      </div>
    );
  }

  if (error) {
    return (
      <div {...studioScreen(32)} className="mx-auto max-w-lg space-y-4 px-4 py-16 text-center">
        <p className="text-sm text-[var(--cs-text)]">{error}</p>
        <button
          type="button"
          onClick={() => void start()}
          className="rounded-xl bg-action px-4 py-2 text-sm font-semibold text-action-foreground"
        >
          Tekrar dene
        </button>
        <div>
          <Link
            href={`/deneme-sinavlari/${prepId}`}
            className="text-xs text-[var(--cs-muted)] underline"
          >
            Programa dön
          </Link>
        </div>
      </div>
    );
  }

  if (done) {
    return (
      <div {...studioScreen(32)} className="mx-auto max-w-lg space-y-4 px-4 py-16 text-center">
        <h1 className="text-2xl font-semibold tracking-[-0.02em] text-[var(--cs-text)]">
          Bugün tamamlandı
        </h1>
        <p className="text-sm text-[var(--cs-muted)]">
          {summary?.message ||
            "Öğrendiklerin kaydedildi. Yarınki programın otomatik hazırlanacak."}
        </p>
        {summary?.remainingWeakPoint ? (
          <p className="text-sm text-[var(--cs-text)]">
            Zayıf nokta: {summary.remainingWeakPoint}
          </p>
        ) : null}
        {summary?.nextStudyDay ? (
          <p className="text-xs text-[var(--cs-muted)]">
            Sonraki önerilen gün: {summary.nextStudyDay}
          </p>
        ) : null}
        <div className="flex flex-col items-center gap-3">
          <Link
            href={`/deneme-sinavlari/${prepId}`}
            className="inline-flex rounded-xl bg-action px-5 py-2.5 text-sm font-bold text-action-foreground"
          >
            Hazırlığa dön
          </Link>
          <Link
            href="/ogretmen"
            className="text-xs text-[var(--cs-muted)] underline-offset-2 hover:underline"
          >
            Ana sayfaya dön
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div {...studioScreen(32)} data-overview={action && !lessonOpen ? "" : undefined}
      className="exam-study-session mx-auto flex min-h-[70vh] w-full max-w-lg flex-col gap-6 px-4 py-8">
      <header className="space-y-1">
        <span aria-hidden="true" className="v2-gem v2-gem-1 exam-orbit" />
        <p className="text-xs text-[var(--cs-muted)]">
          {prepTitle}
          {daysRemaining != null ? ` · ${daysRemaining} gün` : ""}
        </p>
        <h1 className="text-xl font-semibold tracking-[-0.02em] text-[var(--cs-text)]">
          {session?.objective || "Çalışma oturumu"}
        </h1>
      </header>

      {action && !lessonOpen ? (
        <div className="exam-study-plan">
          <p>{session?.plannedDurationMinutes ? `${session.plannedDurationMinutes} dakikalık çalışma · ` : ""}{content?.title || action.topicKey}</p>
          <ol className="exam-stage-track" aria-label="Oturum akışı">
            <li>Hedef</li><li>{actionLabel(action.action)}</li><li>Özet</li>
          </ol>
          <button type="button" className="cp-exam-continue cp-exam-continue--primary"
            onClick={() => setLessonOpen(true)}>
            {session?.completionPct ? "Derse devam et" : "Derse başla"}
          </button>
        </div>
      ) : null}
      {action ? (
        <section className="space-y-4 rounded-2xl border border-white/10 bg-white/[0.03] p-5">
          <p className="text-xs uppercase tracking-wide text-[var(--cs-muted)]">
            Sıradaki adım · ~{action.durationTarget} dk · {actionLabel(action.action)}
          </p>
          <h2 className="text-lg font-semibold text-[var(--cs-text)]">
            {content?.title || action.topicKey}
          </h2>

          <button
            type="button"
            onClick={() => setWhyOpen((v) => !v)}
            className="text-left text-xs text-amber-200/90 underline-offset-2 hover:underline"
          >
            Bunu neden çalışıyorum?
          </button>
          {whyOpen ? (
            <p className="text-sm text-[var(--cs-text)]">{action.reasonCopy}</p>
          ) : null}

          {contentLoading ? (
            <p className="text-sm text-[var(--cs-muted)]">İçerik hazırlanıyor…</p>
          ) : content ? (
            <div className="space-y-3">
              <div className="whitespace-pre-wrap text-sm leading-relaxed text-[var(--cs-text)]">
                {content.bodyMarkdown}
              </div>
              {content.steps?.length ? (
                <ol className="list-decimal space-y-1 pl-5 text-sm text-[var(--cs-text)]">
                  {content.steps.map((s, i) => (
                    <li key={i}>{s}</li>
                  ))}
                </ol>
              ) : null}
              {content.misconceptionAddressed ? (
                <p className="text-xs text-amber-100/80">
                  Odak: {content.misconceptionAddressed}
                </p>
              ) : null}

              {content.question ? (
                <div className="space-y-3 border-t border-white/10 pt-3">
                  <p className="text-sm font-medium text-[var(--cs-text)]">
                    {content.question.prompt}
                  </p>
                  {content.question.format === "mcq" && content.question.choices ? (
                    <div className="flex flex-col gap-2">
                      {content.question.choices.map((c) => (
                        <button
                          key={c}
                          type="button"
                          onClick={() => setAnswer(c)}
                          className={`rounded-xl border px-3 py-2 text-left text-sm ${
                            answer === c
                              ? "border-action bg-action/20 text-action-foreground"
                              : "border-white/15 text-[var(--cs-text)]"
                          }`}
                        >
                          {c}
                        </button>
                      ))}
                    </div>
                  ) : (
                    <input
                      value={answer}
                      onChange={(e) => setAnswer(e.target.value)}
                      placeholder="Cevabını yaz"
                      aria-label="Sorunun cevabı"
                      className="w-full rounded-xl border border-white/15 bg-transparent px-3 py-2 text-sm text-[var(--cs-text)]"
                    />
                  )}
                  <button
                    type="button"
                    disabled={submitting || !answer.trim()}
                    onClick={() => void submitAnswer()}
                    className="rounded-xl bg-action px-4 py-2 text-sm font-semibold text-action-foreground disabled:opacity-50"
                  >
                    {submitting ? "Kontrol ediliyor…" : "Cevabı gönder"}
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void continueWithoutAnswer()}
                  className="rounded-xl bg-action px-4 py-2 text-sm font-semibold text-action-foreground disabled:opacity-50"
                >
                  {action.action === "advance"
                    ? "Sonraki konuya geç"
                    : "Anladım, devam"}
                </button>
              )}
            </div>
          ) : (
            <button
              type="button"
              onClick={() =>
                session && action
                  ? void loadContent(session, action)
                  : undefined
              }
              className="rounded-xl bg-action px-4 py-2 text-sm font-semibold text-action-foreground"
            >
              İçeriği yükle
            </button>
          )}
        </section>
      ) : (
        <p className="text-sm text-[var(--cs-muted)]">
          Bugün için sıradaki adım bulunamadı. Programa dönüp konuları kontrol et.
        </p>
      )}

      {stepNote ? (
        <p className="text-sm text-emerald-200/90">{stepNote}</p>
      ) : null}

      {actionError ? (
        <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-rose-200">
          <span>{actionError.message}</span>
          <button
            type="button"
            disabled={busy}
            onClick={actionError.retry}
            className="rounded-xl border border-white/20 px-3 py-1.5 text-xs font-semibold text-[var(--cs-text)] disabled:opacity-50"
          >
            Tekrar dene
          </button>
        </div>
      ) : null}

      <div className="flex flex-wrap gap-2">
        {MANUAL.map((m) => (
          <button
            key={m.id}
            type="button"
            disabled={busy}
            onClick={() => void manual(m.id)}
            className="rounded-full border border-white/15 px-3 py-1.5 text-xs text-[var(--cs-muted)] hover:border-white/30 hover:text-[var(--cs-text)]"
          >
            {m.label}
          </button>
        ))}
      </div>

      <div className="mt-auto flex items-center justify-between border-t border-white/10 pt-4">
        <Link
          href={`/deneme-sinavlari/${prepId}`}
          className="text-xs text-[var(--cs-muted)] underline-offset-2 hover:underline"
        >
          Programı gör
        </Link>
        <button
          type="button"
          disabled={busy}
          onClick={() => void complete()}
          className="rounded-xl border border-white/20 px-4 py-2 text-sm text-[var(--cs-text)] disabled:opacity-50"
        >
          Oturumu bitir
        </button>
      </div>
    </div>
  );
}

function actionLabel(a: string): string {
  const map: Record<string, string> = {
    teach: "Kısa anlatım",
    worked_example: "Çözümlü örnek",
    easier_example: "Kolay örnek",
    practice: "Pratik soru",
    retrieval_practice: "Hatırlama",
    prerequisite_review: "Temel tekrar",
    reteach: "Yeniden anlatım",
    mini_assessment: "Mini değerlendirme",
    advance: "İlerleme",
    scheduled_review: "Aralıklı tekrar",
  };
  return map[a] ?? a;
}
