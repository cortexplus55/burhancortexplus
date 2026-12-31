"use client";

/** Oturumun çerçevesi: kayıt durumu, tek çıkış ×, çıkış özeti, bekleme ekranları, eğitmen, kredi kapısı. */
import { X } from "lucide-react";
import { ExamNodeCoach } from "@/components/parity/exam-node-coach";
import { CoachAskButton, CoachDrawer } from "@/components/parity/coach-drawer";
import { ScratchPad } from "@/components/parity/scratch-pad";
import { CreditGate } from "@/components/paywall/credit-gate";
import { cn } from "@/lib/utils";
import { useDismiss } from "@/lib/ui/use-dismiss";
import { REOPENED_BADGE } from "@/lib/learning/regenerate-copy";
import { examPrepNodeHref } from "@/lib/learning/exam-prep-hrefs";
import type { NodeLifecycle } from "./use-node-lifecycle";

export function SaveStatus({ life }: { life: NodeLifecycle }) {
  const { stage, saveCursorRef, pendingSaves, saveError, draftRestored, answersRef, persistAnswers } = life;
  return (
    <>
      {/* Kayıt durumu (30 Ekim 2026): "kaydediliyor" yazısı her terminal sonuçta kalkar; düşen
          kaydın düğmesi kilitlenmez. Cevaplar bu arada tarayıcı taslağında. */}
      {life.resumeFailed ? <div role="alert">
        Oturum açılamadı. <button type="button" onClick={life.retryResume}>Oturumu yeniden yükle</button>
      </div> : null}
      {life.unsavedCount > 0 && !pendingSaves && !saveError && stage === "play" ?
        <p role="status">Kaydedilmemiş değişiklik var.</p> : null}
      {pendingSaves > 0 && !saveError && stage === "play" ? <p role="status" className="text-sm">Cevapların kaydediliyor…</p> : null}
      {draftRestored > 0 && stage === "play" ? (
        <p role="status" className="text-sm">Kaydedilmemiş cevapların geri yüklendi.</p>
      ) : null}
      {saveError && stage === "play" ? <div role="alert" className="cp-save-notice">
        <p>{saveError}</p>
        {life.saveConflict ? (
          <button type="button" onClick={() => window.location.reload()}>Güncel kaydı aç</button>
        ) : <button type="button" className="underline"
          onClick={() => { void persistAnswers(answersRef.current, saveCursorRef.current).catch(() => undefined); }}>Kaydı yeniden dene</button>}
      </div> : null}
    </>
  );
}

export function StudyBar({ life, setupTitle }: { life: NodeLifecycle; setupTitle?: string }) {
  const { stage, isTimedExam, timeLeft, formatTimer, requestExit, cinematicLesson, cinematicPodcast, cinematicLoading, oralOwnsChrome } = life;
  return (
    <>
      {cinematicLesson || cinematicLoading || cinematicPodcast || oralOwnsChrome ? null : (
      // kıyas ürününde oturumda tek çıkış sağ üstteki × (3 Ekim 2026); üst çubuk da yok.
      // × hiçbir durumda kilitlenmez (30 Ekim 2026): kayıt sürerken ya da düşmüşken de çıkılabilir.
      <div className="cp-exam-study-bar">
        {setupTitle ? <h1 className="cp-setup-title">{setupTitle}</h1> : null}
        {stage === "play" && isTimedExam ? (
          <span className={cn("cp-exam-timer", timeLeft < 120 && "cp-exam-timer--urgent")}>
            ⏱ {formatTimer(timeLeft)}
          </span>
        ) : null}
        {/* × yazı karakteri değil, çizim (29 Kasım 2026): yazı tipinin "×"i kutunun ortasına oturmuyordu. */}
        <button type="button" className="cp-back-pill cp-session-close" aria-label="Etkinliği kapat" title="Etkinliği kapat" onClick={requestExit}>
          <X aria-hidden className="cp-session-close-icon" />
        </button>
      </div>
      )}
    </>
  );
}

/**
 * "Açıldı · 0 Kredi" (3 Aralık 2026, Merkezi Kredi kural D): kayıtlı içerik yeniden açıldı ("Tekrar incele", "Dersi
 * tekrarla", "Yeniden Çöz", "Önceki setler"); sunucu kredi ayırmadı, model çağırmadı. Durum tutmaz, istek atmaz.
 */
export function ReopenedBadge({ life }: { life: NodeLifecycle }) {
  const { stage, payload } = life;
  const row = payload as { reviewed?: unknown; replayed?: unknown };
  if (stage !== "play" && stage !== "result") return null;
  if (row.reviewed !== true && row.replayed !== true) return null;
  return (
    <p className="cp-reopened-badge" data-testid="reopened-badge">
      {REOPENED_BADGE}
    </p>
  );
}

export function ExitDialog({ life }: { life: NodeLifecycle }) {
  const { prepId, router, saveCursorRef, setExitPrompt, answersRef, persistAnswers, exitSummary } = life;
  useDismiss(Boolean(exitSummary), () => setExitPrompt(false));
  return (
    <>
      {exitSummary ? (
        <div className="cp-oral-modal-back">
          <div className="cp-oral-modal" role="dialog" aria-modal="true" aria-labelledby="exit-save-title">
            <h2 id="exit-save-title">
              {exitSummary.unsaved ? "Bazı cevapların henüz kaydedilmedi" : "Bütün cevapların kaydedildi"}
            </h2>
            <p>
              {exitSummary.saved} cevap kaydedildi, {exitSummary.unsaved} cevap kaydedilemedi.
              {exitSummary.unsaved
                ? " Kaydedilemeyenler bu cihazda saklı; bu adımı yeniden açınca geri yüklenir."
                : null}
            </p>
            <div className="cp-oral-modal-actions">
              <button type="button" className="cp-oral-ghost" onClick={() => setExitPrompt(false)}>
                Geri dön
              </button>
              {exitSummary.unsaved ? (
                <button
                  type="button"
                  className="cp-oral-ghost"
                  onClick={() => void persistAnswers(answersRef.current, saveCursorRef.current).catch(() => undefined)}
                >
                  Kaydı yeniden dene
                </button>
              ) : null}
              <button type="button" className="cp-oral-cta" onClick={() => router.push(`/deneme-sinavlari/${prepId}`)}>
                Yine de çık
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}

export function WaitScreens({ life }: { life: NodeLifecycle }) {
  const { prepId, router, meta, stage, gradingLate, retryGradingNow } = life;
  return (
    <>
      {stage === "grading" ? (
        <section className="cp-exam-setup cp-exam-restoring" aria-busy="true" aria-live="polite">
          <span className="cp-exam-restoring-spin" aria-hidden />
          <p className="cp-lesson-kicker">{meta.setupLabel}</p>
          <h1>Değerlendiriliyor…</h1>
          <p className="text-sm text-[var(--cp-muted)]">
            Sonuç hazır olunca burada görünecek. Cevapların bu cihazda da saklı; ücret yeniden alınmaz.
          </p>
          {gradingLate ? (
            <>
              <p className="text-sm text-[var(--cp-muted)]" role="status">
                Değerlendirme beklenenden uzun sürüyor. Çalışma yoluna dönebilirsin; sonuç bu adımın
                sonuç sayfasında da görünür.
              </p>
              <button type="button" className="cp-exam-continue cp-exam-continue--primary" onClick={() => void retryGradingNow()}>
                Yeniden dene
              </button>
            </>
          ) : null}
          <button type="button" className="cp-exam-continue" onClick={() => router.push(`/deneme-sinavlari/${prepId}`)}>
            Çalışma yoluna dön
          </button>
        </section>
      ) : null}

      {stage === "restoring" && life.restoringVisible ? (
        <section className="cp-exam-setup cp-exam-restoring" aria-busy="true" aria-live="polite">
          <span className="cp-exam-restoring-spin" aria-hidden />
          <p className="cp-lesson-kicker">Devam</p>
          <h1>Kaldığın yer açılıyor…</h1>
          <p className="text-sm text-[var(--cp-muted)]">
            Kaydedilmiş cevapların yükleniyor. Yeniden ücret alınmaz — yarım kalan
            oturum güvenle sürer.
          </p>
          <p className="text-xs text-[var(--cp-muted)]" role="status">
            Bu ekran boş değil; kısa süre sonra sorulara döneceksin.
          </p>
        </section>
      ) : null}
    </>
  );
}

/**
 * Soru araçları satırı (29 Kasım 2026): "İşlem Tahtası" ve yanında "Eğitmene Sor". `scratch` yoksa (kart, sözlü)
 * yalnız eğitmen düğmesi. Eğitmen yoksa (süreli deneme, sonuç) düğme çizilmez.
 */
export function SessionTools({ life, scratch = false }: { life: NodeLifecycle; scratch?: boolean }) {
  const { showCoach, coachItem, coachOpen, setCoachOpen, coachHasThread } = life;
  const ask =
    showCoach && coachItem ? (
      <CoachAskButton expanded={coachOpen} active={coachHasThread} onClick={() => setCoachOpen(true)} />
    ) : null;
  if (scratch) return <ScratchPad aside={ask} />;
  return ask ? <div className="cp-session-tools">{ask}</div> : null;
}

export function SessionCoach({ life }: { life: NodeLifecycle }) {
  const { prepId, nodeId, payload, tutorMessages, setTutorMessages, coachItem, showCoach, markHint, coachOpen, setCoachOpen, coachQuestion } = life;
  return (
    <>
      {showCoach && coachItem ? (
        <CoachDrawer
          open={coachOpen}
          onClose={() => setCoachOpen(false)}
          title={`Eğitmen • ${payload.type === "cards" ? "Kart" : "Soru"} ${coachQuestion + 1}`}
        >
          <ExamNodeCoach
            embedded
            prepId={prepId}
            nodeId={nodeId}
            itemText={coachItem}
            returnPath={examPrepNodeHref(prepId, nodeId)}
            onUsed={markHint}
            messages={tutorMessages}
            onMessagesChange={setTutorMessages}
            questionIndex={coachQuestion}
          />
        </CoachDrawer>
      ) : null}
    </>
  );
}

export function SessionCreditGate({ life }: { life: NodeLifecycle }) {
  const { prepId, nodeId, gateCopy, paywall, setPaywall, paywallGate } = life;
  return (
    <>
      <CreditGate
        open={paywall}
        onOpenChange={setPaywall}
        message={paywallGate?.message ?? gateCopy.message}
        beyondFreeDaily={(paywallGate ?? gateCopy).beyondFreeDaily}
        meter={(paywallGate ?? gateCopy).meter}
        action={paywallGate?.action}
        actionLabel={paywallGate?.actionLabel}
        headline={paywallGate?.headline}
        wins={paywallGate?.wins}
        returnPath={examPrepNodeHref(prepId, nodeId)}
      />
    </>
  );
}
