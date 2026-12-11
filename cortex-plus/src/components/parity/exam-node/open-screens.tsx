"use client";

/** Açılış ekranları: aşinalık, ruh hali, öneri; kurulum kartı ve hazırlanıyor ekranı. */
import { BUSY_NOTE } from "@/lib/learning/generation-retry";
import { showsSlowWarning } from "@/lib/learning/quiz-delivery";
import { NodeGenerationProgress, preparingTitle } from "@/components/parity/node-generation-progress";
import { LessonOpenChrome } from "@/components/parity/lesson-open-chrome";
import { difficultyFromFamiliarity, markSignalsSkipped, saveSignalsChoice, stepAfterMood } from "@/lib/learning/lesson-open";
import { activityDurationMinutes } from "@/lib/learning/activity-duration";
import { moodAcknowledgement } from "@/lib/companion/voice";
import { startActionLabel } from "@/lib/learning/feedback-copy";
import { PodcastFormatPicker } from "@/components/parity/podcast-format-picker";
import { DifficultyPicker } from "@/components/parity/difficulty-picker";
import Link from "next/link";
import { InstantLessonView } from "@/components/parity/instant-lesson-view";
import { VOICE_MODE_GATE } from "./gates";
import type { NodeLifecycle } from "./use-node-lifecycle";

export function OpenSignals({ life }: { life: NodeLifecycle }) {
  const { prepId, kind, reviewSaved, unitTitle, activityMinutes, topicLabel, meta, stage, setStage, familiarity, setFamiliarity, mood, setMood, setDifficulty, start } = life;
  return (
    <>
      {!reviewSaved && (stage === "familiarity" || stage === "mood") ? (
        <LessonOpenChrome
          step={stage}
          familiarity={familiarity}
          mood={mood}
          recommendedTitle={meta.setupLabel}
          topicLabel={unitTitle ?? topicLabel}
          onFamiliarity={(level) => {
            setFamiliarity(level);
            setDifficulty(difficultyFromFamiliarity(level));
            saveSignalsChoice(typeof window === "undefined" ? null : window.localStorage, prepId, { familiarity: level });
            // Ruh hali derste sorulmaz (30 Kasım 2026): ana ekranın günlük baloncuğu sorar.
            setStage(stepAfterMood(kind));
          }}
          onMood={(next) => {
            setMood(next);
            saveSignalsChoice(typeof window === "undefined" ? null : window.localStorage, prepId, { mood: next });
            setStage(stepAfterMood(kind));
          }}
          onSkip={() => {
            // Atla: varsayılan düzey/ruh haliyle kuruluma geçer; ısınma (arka planda yazım) sürer, ders iptal olmaz.
            markSignalsSkipped(typeof window === "undefined" ? null : window.localStorage);
            setStage(stepAfterMood(kind));
          }}
          onContinue={() => setStage("setup")}
          onCreate={() => void start()}
        />
      ) : null}

      {!reviewSaved && stage === "recommend" ? (
        <LessonOpenChrome
          step="recommend"
          recommendedTitle={meta.setupLabel}
          blurb={meta.blurb}
          minutes={
            typeof activityMinutes === "number" && activityMinutes > 0
              ? activityDurationMinutes(kind, { known: activityMinutes })
              : null
          }
          topicLabel={unitTitle ?? topicLabel}
          onFamiliarity={() => undefined}
          onMood={() => undefined}
          onContinue={() => setStage("setup")}
          onCreate={() => void start()}
        />
      ) : null}
    </>
  );
}

export function SetupScreens({ life }: { life: NodeLifecycle }) {
  const { instantLesson } = life;
  const { prepId, nodeId, kind, prepTitle, reviewSaved, rewriteHref, rewriteLesson, autoOpening, backgroundWait, backgroundFailed, setBackgroundFailed, sourceName, unitTitle, activityMinutes, router, topicLabel, meta, stage, setStage, familiarity, difficulty, setDifficulty, podcastLength, setPodcastLength, voiceLocked, voiceMode, setVoiceMode, loading, generationError, queueNote, generationFailure, setPaywall, setPaywallGate, start, mood } = life;
  // Uzun adımın kalıcı işi (3 Aralık 2026): bekleme kartı işi izler; düşerse hata ve "Kredin iade edildi".
  const backgroundShown = stage === "setup" && Boolean(backgroundWait || backgroundFailed);
  return (
    <>
      {backgroundShown ? (
        <NodeGenerationProgress
          title={preparingTitle(kind)}
          kind={kind}
          nodeId={nodeId}
          stepName={meta.setupLabel}
          documentFree={!sourceName}
          topic={topicLabel}
          reviewPrepId={backgroundFailed ? null : prepId}
          failed={backgroundFailed ? "Bu sefer hazırlanamadı. Yeniden deneyebilirsin." : null}
          refunded={backgroundFailed}
          onRetry={
            backgroundFailed
              ? () => {
                  setBackgroundFailed(false);
                  void start();
                }
              : undefined
          }
          onClose={() => router.push(`/deneme-sinavlari/${prepId}`)}
        />
      ) : null}
      {stage === "setup" && !loading && reviewSaved && generationError ? (
        <section className="cp-exam-empty" role="status">
          <p>{generationError}</p>
          <Link href={`/deneme-sinavlari/${prepId}/dugum/${nodeId}/sonuc`} className="cp-exam-continue">
            Sonuca dön
          </Link>
          {/* Kayıtlı ders bulunamadıysa yeni anlatım yine açık seçim (30 Ekim 2026): kendiliğinden yazılmaz. */}
          {kind === "lesson" && rewriteHref ? (
            <Link href={rewriteHref} className="cp-exam-continue">
              Farklı anlat
            </Link>
          ) : null}
        </section>
      ) : null}

      {stage === "setup" && kind === "lesson" && (autoOpening || (reviewSaved && !generationError)) && !rewriteLesson && instantLesson ? (
        // Havuz dersi doğrudan açılışı: yol sayfasının belleğe yazdığı ilk ekran, gerçek ders gelene dek aynı metin.
        <InstantLessonView lesson={instantLesson} />
      ) : stage === "setup" && !backgroundShown && (loading || autoOpening || (reviewSaved && !generationError)) && kind !== "readiness" ? (
        <NodeGenerationProgress
          title={reviewSaved && !rewriteLesson ? "Kayıtlı içerik açılıyor" : preparingTitle(kind)}
          kind={reviewSaved && !rewriteLesson ? null : kind}
          nodeId={reviewSaved && !rewriteLesson ? null : nodeId}
          stepName={meta.setupLabel}
          sourceName={sourceName}
          documentFree={!sourceName}
          topic={topicLabel}
          reviewPrepId={reviewSaved && !rewriteLesson ? null : prepId}
          note={queueNote ? BUSY_NOTE : undefined}
          warnSlow={showsSlowWarning(kind)}
          onClose={() => router.push(`/deneme-sinavlari/${prepId}`)}
        />
      ) : null}

      {stage === "setup" && loading && kind === "readiness" ? (
        <section className="cp-readiness" aria-busy="true">
          <h1>Hazırlık durumun hesaplanıyor</h1>
          <p>Kayıtlı ilerlemeden okunuyor. Yeni soru üretilmiyor.</p>
        </section>
      ) : null}

      {stage === "setup" && !loading && !autoOpening && !backgroundShown && kind === "lesson" && !reviewSaved ? (
        <LessonOpenChrome
          step="create"
          recommendedTitle={meta.setupLabel}
          minutes={
            typeof activityMinutes === "number" && activityMinutes > 0
              ? activityDurationMinutes(kind, { known: activityMinutes })
              : null
          }
          topicLabel={unitTitle ?? topicLabel}
          moodLine={moodAcknowledgement(
            mood,
            typeof activityMinutes === "number" && activityMinutes > 0 ? activityDurationMinutes(kind, { known: activityMinutes }) : null,
          )}
          familiarity={familiarity}
          onChangeLevel={() => setStage("familiarity")}
          busy={loading}
          canCreate={!generationFailure || generationFailure.canRetryNow}
          error={generationError}
          action={generationFailure?.action ?? null}
          onFamiliarity={() => undefined}
          onMood={() => undefined}
          onContinue={() => setStage("setup")}
          onCreate={() => void start()}
        />
      ) : null}

      {stage === "setup" && !loading && !backgroundShown && kind !== "lesson" && !reviewSaved ? (
        <article className="cp-exam-setup-card">
          <p className="cp-lesson-kicker">{prepTitle}</p>
          <h1>{meta.setupLabel}</h1>
          {topicLabel ? <p className="text-sm text-[var(--cp-muted)]">{topicLabel}</p> : null}
          {/* 8 Kasım 2026: sürgü yerine anlamı yazan üç seçenek; hazır müfredat testinde de soru katmanını belirler. */}
          <DifficultyPicker value={difficulty} onChange={setDifficulty} />
          {kind === "podcast" ? (
            <PodcastFormatPicker value={podcastLength} onChange={setPodcastLength} />
          ) : null}
          {meta.voice ? (
            <label className="cp-exam-voice-row">
              <span>
                Sesli mod
                <em>{voiceLocked ? "Kredin yetmiyor · yazarak sorabilirsin" : "Yazmak yerine konuş"}</em>
              </span>
              <input
                type="checkbox"
                checked={voiceMode}
                onChange={(event) => {
                  // Ücretsiz hesapta açmak kapıyı açar: hemen söylemek, ilk cevapta düşmekten iyi.
                  if (event.target.checked && voiceLocked) {
                    setPaywallGate(VOICE_MODE_GATE);
                    setPaywall(true);
                    return;
                  }
                  setVoiceMode(event.target.checked);
                }}
              />
            </label>
          ) : null}
          {generationFailure && !generationFailure.canRetryNow ? null : (
            <button
              type="button"
              className="cp-exam-continue cp-exam-continue--primary"
              disabled={loading}
              onClick={() => void start()}
            >
              {loading ? "Hazırlanıyor…" : startActionLabel(kind)}
            </button>
          )}
          {generationError ? (
            <p role="alert" className="text-sm text-red-400">
              {generationError}
            </p>
          ) : null}
          {generationFailure?.action ? (
            <Link
              href={generationFailure.action.href}
              className="cp-exam-continue inline-flex"
            >
              {generationFailure.action.label}
            </Link>
          ) : null}
        </article>
      ) : null}
    </>
  );
}
