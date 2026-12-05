"use client";

/** Test (konu testi, zayıf nokta, son kontrol, yazılı deneme): soru soru. */
import { useState } from "react";
import { SessionTools } from "./chrome";
import { ExamQuizPlay } from "@/components/parity/exam-quiz-play";
import { sanitizeStudentCopy } from "@/lib/learning/student-copy";
import { NodeSources } from "@/components/parity/node-sources";
import { QuestionReportButton } from "@/components/learning/question-report-button";
import { TwinQuestionCard } from "@/components/learning/twin-question-card";
import { TwoOptionHint } from "@/components/learning/two-option-hint";
import { selectedOptions } from "@/lib/learning/exam-quiz";
import { mapToOptions, placeKeyOnShown, sameChoice } from "@/lib/learning/option-match";
import type { NodeLifecycle } from "./use-node-lifecycle";

export function QuizPlay({ life }: { life: NodeLifecycle }) {
  const { sources, stage, loading, payload, setPayload, attemptId, markHint, index, setIndex, answers, revealedRef, restoredLocksRef, lockAnswer, isTimedExam, finish, updateAnswer, questions, quizBuilding, mood, answerCheckError } = life;
  // Koç katmanı (7 Kasım 2026): bu sorudan önceki art arda doğrular (yalnız kilitlenmiş cevaplar) ve bu soruda ipucu.
  const [hintAt, setHintAt] = useState<Record<string, boolean>>({});
  // Faz 5 §3.1: "İki Şık Arasında Kaldım" ile elenen çeldirici (soru sırasına göre).
  const [eliminatedAt, setEliminatedAt] = useState<Record<string, string[]>>({});
  let streakBefore = 0;
  for (let at = index - 1; at >= 0; at -= 1) {
    const question = questions[at];
    const key = String(at);
    if (!question?.correct?.length || !revealedRef.current.has(key)) break;
    // Seri de ekrandaki şık kimliğiyle sayılır (ham/süzülmüş metin farkı doğruyu yanlış saymasın).
    if (!sameChoice(mapToOptions(question.options ?? [], selectedOptions(answers[key])), mapToOptions(question.options ?? [], question.correct))) break;
    streakBefore += 1;
  }
  return (
    <>
      {stage === "play" && payload.type === "quiz" && questions[index] ? (
        <div className="cp-written-review">
          {!isTimedExam ? <NodeSources sources={sources} /> : null}
          {isTimedExam ? (
            <p className="cp-exam-silence">
              Yardım kapalı. Süre bitince cevapların gider. Açıklama sınav sonunda.
            </p>
          ) : payload.uncoveredTopics?.length ? (
            <p className="cp-exam-silence">
              Şu konular bu turda yok: {payload.uncoveredTopics.join(", ")}.
            </p>
          ) : null}
          <SessionTools life={life} scratch />
          <ExamQuizPlay
            questions={questions.map((question) => ({
              text: sanitizeStudentCopy(question.text ?? ""),
              options: (question.options ?? []).map((option) => sanitizeStudentCopy(option)),
              multi: Boolean(question.multi),
              correct: isTimedExam ? undefined : question.correct,
              explanation: isTimedExam ? undefined : question.explanation,
              optionWhy: isTimedExam ? undefined : question.optionWhy,
              steps: isTimedExam ? undefined : question.steps,
              misconceptionTag: isTimedExam ? undefined : question.misconceptionTag,
              voided: isTimedExam ? undefined : question.voided,
              keyFixed: isTimedExam ? undefined : question.keyFixed,
            }))}
            index={index}
            plannedTotal={quizBuilding ? payload.promised : undefined}
            value={answers[String(index)]}
            onChange={(value) => updateAnswer(String(index), value)}
            onReveal={() => lockAnswer(String(index))}
            locked={revealedRef.current.has(String(index))}
            answeredBefore={restoredLocksRef.current.has(String(index))}
            streakBefore={isTimedExam ? 0 : streakBefore}
            mood={isTimedExam ? null : mood}
            usedHint={Boolean(hintAt[String(index)])}
            eliminated={eliminatedAt[String(index)]}
            stepMotion={!isTimedExam}
            serverCheck={payload.answerCheck === "server" && !isTimedExam}
            checkError={answerCheckError}
            onContinue={() => {
              if (index + 1 < questions.length) {
                setIndex(index + 1);
                // Yeni soru en üstten (29 Kasım 2026): sayfa açıklamanın altında kalıyor, yeni sorunun metni ekran
                // dışında açılıyordu (Soru-Cevap ve konu testi).
                scrollToQuestionTop();
                return;
              }
              if (quizBuilding) return;
              void finish();
            }}
            continueLabel={
              index + 1 < questions.length
                ? "Sonraki soru"
                : quizBuilding
                  ? "Devam et"
                  : isTimedExam
                    ? "Sınavı bitir"
                    : "Testi bitir"
            }
            disabled={loading}
            examMode={isTimedExam}
            twin={
              // İkiz soru ve iki şık ipucu (31 Ekim 2026, Paket J3 #12): yalnız açıklamalı testte.
              attemptId && !isTimedExam ? (at) => <TwinQuestionCard key={`twin:${attemptId}:${at}`} attemptId={attemptId} index={at} /> : undefined
            }
            twoOption={
              attemptId && !isTimedExam && !quizBuilding
                ? (at) => (
                    <TwoOptionHint
                      key={`two:${attemptId}:${at}`}
                      attemptId={attemptId}
                      index={at}
                      options={questions[at]?.options ?? []}
                      onUsed={() => {
                        markHint();
                        setHintAt((current) => ({ ...current, [String(at)]: true }));
                      }}
                      onEliminate={(option) =>
                        setEliminatedAt((current) => ({ ...current, [String(at)]: [...(current[String(at)] ?? []), option] }))
                      }
                    />
                  )
                : undefined
            }
            report={
              // "🚩 Soruda Hata Bildir" (Paket J2 #10; Faz 5 §3.1): kartın sağ üstünde, cevaptan önce de; test yazılırken değil.
              attemptId && !isTimedExam && !quizBuilding
                ? (at) => (
                    <QuestionReportButton
                      key={`${attemptId}:${at}`}
                      source="node"
                      targetId={attemptId}
                      questionRef={String(at)}
                      onResolved={(result) => {
                        if (!result.question) return;
                        const fixed = result.question;
                        // Düzeltilen anahtar ekrandaki soruya yerleşir; şık sırası ve metni değişmez (28 Kasım 2026, P0).
                        setPayload((current) =>
                          current.type === "quiz" && current.questions
                            ? {
                                ...current,
                                questions: current.questions.map((row, i) =>
                                  i === at ? ((placeKeyOnShown(row, fixed as Parameters<typeof placeKeyOnShown>[1]) ?? row) as typeof row) : row,
                                ),
                              }
                            : current,
                        );
                      }}
                    />
                  )
                : undefined
            }
          />
        </div>
      ) : null}
    </>
  );
}

/** Yeni soruya geçişte sayfa anında başa döner (yumuşak kaydırma yarıda kesilebiliyordu; yeni soru yeni ekran). */
export function scrollToQuestionTop(): void {
  if (typeof window === "undefined" || typeof window.scrollTo !== "function") return;
  window.scrollTo({ top: 0, left: 0, behavior: "auto" });
}
