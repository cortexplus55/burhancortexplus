"use client";

/** Ders: adım adım ders (LessonV3) ya da eski düz metin. */
import dynamic from "next/dynamic";
import { SampleExample } from "@/components/parity/sample-example";
import { ExamLessonBodyLazy } from "@/components/parity/exam-lesson-body-lazy";
import { ExamLessonSteps } from "@/components/parity/exam-lesson-steps";
import type { LessonCheckAnswer } from "@/lib/learning/lesson-play";
import { NodeSources } from "@/components/parity/node-sources";
import { readNoteWarnings } from "@/lib/learning/formula-typos";
import { readSourceCorrectionWarning } from "@/lib/learning/source-correction";
import { examPrepCramSheetHref } from "@/lib/learning/cram-sheet";
import { lessonLevelLabel } from "@/lib/learning/lesson-brief";
import { CREDIT_COSTS } from "@/lib/credits/config";
import type { NodeLifecycle } from "./use-node-lifecycle";
import { SessionTools } from "./chrome";

const PracticeSteps = dynamic(() => import("../practice-steps"), {
  loading: () => <p role="status">Ders açılıyor…</p>,
});

export function LessonPlay({ life, listenFirst, sampleOwner, subject }: { life: NodeLifecycle; listenFirst?: boolean; sampleOwner?: string; subject?: string | null }) {
  const { prepId, language, sources, activityMinutes, router, stage, loading, payload, attemptId, finish, structuredLesson, lessonBuilding, gradeLessonCheck, reexplainBadge, familiarity, startedBefore } = life;
  const opener = sampleOwner && !startedBefore && !life.reviewSaved && !life.preview && language === "tr"
    ? <SampleExample key={sampleOwner + ":" + life.topicLabel} owner={sampleOwner} topic={life.topicLabel} subject={subject} /> : null;
  const reexplainStep = life.preview ? undefined : life.reexplainStep;
  if (stage === "play" && payload.type === "lesson" && !life.preview && life.practice &&
      structuredLesson && attemptId && life.generationId) {
    return <PracticeSteps key={attemptId + ":" + life.generationId} lesson={structuredLesson} initial={life.practice}
      prepId={prepId} nodeId={life.nodeId} attemptId={attemptId} generationId={life.generationId} />;
  }
  return (
    <>
      {stage === "play" && payload.type === "lesson" ? (
        structuredLesson ? (
          <>
          {/* Stream-first (3 Kasım 2026): denetim ilk ekranı düzelttiyse tek satırlık sakin not. */}
          {lessonBuilding && (payload as { previewCorrected?: boolean }).previewCorrected ? (
            <p className="als-time-chip" role="status">İlk ekran kontrol edildi ve güncellendi.</p>
          ) : null}
          {/* Yapısal ders adım adım gelir: her bölüm kendi kontrolüyle biter ve öğrenci cevaplamadan ilerleyemez. */}
          <ExamLessonSteps
            key={attemptId + ":" + life.generationId}
            positionKey={life.resumeEnabled && !life.reviewSaved && attemptId && life.generationId
              ? "cp:lesson:v1:" + attemptId + ":" + life.generationId : undefined}
            lesson={structuredLesson}
            building={lessonBuilding}
            upcoming={lessonBuilding ? (payload.upcoming ?? []) : []}
            plannedScreens={lessonBuilding ? (payload.plannedScreens ?? null) : null}
            writingDone={lessonBuilding && payload.writingDone === true}
            listenFirst={listenFirst && !life.preview && language === "tr"}
            previewPending={lessonBuilding && (payload as { previewPending?: boolean }).previewPending === true}
            noteWarnings={readNoteWarnings(payload.noteWarnings)}
            sourceCorrection={readSourceCorrectionWarning(
              payload.sourceCorrectionWarning ??
                (payload.lesson as { sourceCorrectionWarning?: unknown } | null | undefined)?.sourceCorrectionWarning ??
                null,
            )}
            plannedMinutes={activityMinutes}
            language={language}
            gradeCheck={attemptId ? gradeLessonCheck : undefined}
            onRevisit={!life.preview && attemptId ? life.setLessonRevisitItems : undefined}
            onReexplain={reexplainStep}
            reexplainBadge={reexplainBadge}
            onFinish={(missed, lessonAnswers, retryAnswers) => {
              const indexes = (missed ?? []).filter((index) => Number.isInteger(index));
              // `lessonAnswers` her zaman gider, boş da olsa (1 Aralık 2026): sunucu "soru cevaplanmadı"yı açıkça görür
              // ve puanı ölçümsüz yazar ("Soru çözülmedi"). Önceden boş liste hiç gönderilmiyor, eski istemci yolu
              // bütün soruları doğru sayıyordu (zaman aşımında erken bitiş "%100").
              const payloadAnswers: Record<string, unknown> = {
                lessonAnswers: (lessonAnswers ?? {}) as Record<string, LessonCheckAnswer>,
              };
              if (indexes.length) payloadAnswers.lessonMisses = indexes;
              if (retryAnswers && Object.keys(retryAnswers).length) {
                payloadAnswers.retryAnswers = retryAnswers as Record<string, LessonCheckAnswer>;
              }
              return finish(payloadAnswers);
            }}
            onClose={life.preview?.close ?? (() => router.push(`/deneme-sinavlari/${prepId}`))}
            toolbar={life.preview?.toolbar ?? (sources.length ? <NodeSources sources={sources} /> : null)}
            sourceDocs={sources}
            // Konu başı ve sonu (28 Kasım 2026): önsöz yalnız ilk açılışta kendiliğinden; başlanmış derste "Ders özeti".
            brief={life.preview ? undefined : {
              autoOpen: !startedBefore,
              opener,
              levelLabel: lessonLevelLabel(familiarity),
              cramHref: examPrepCramSheetHref(prepId),
              // Merkezi kredi (3 Aralık 2026): paket kilidi yok; kâğıdın ilk açılışı Kredi, sonrası 0.
              cramCost: CREDIT_COSTS.cram_sheet,
            }}
            // Canlı Defter (28 Kasım 2026): adım ilk girişte kelime kelime yazılır; başlanmış derste metin tam açık.
            live={{ autoplay: !startedBefore }}
            // Sinematik adım geçişi (5 Aralık 2026): yeni adım ilerleme yönünden kayarak gelir.
            finishLabel={life.preview ? "Şimdi sen açıkla" : undefined}
            stepMotion
          />
          </>
        ) : (
          <section>
            <SessionTools life={life} />
            <h1>{payload.title}</h1>
            {opener}
            <ExamLessonBodyLazy content={payload.contentMd ?? ""} />
            <button type="button" className="cp-exam-continue cp-exam-continue--primary" disabled={loading} aria-busy={loading} onClick={() => void finish()}>
              {loading ? "Kaydediliyor…" : "Bitir"}
            </button>
          </section>
        )
      ) : null}
    </>
  );
}
