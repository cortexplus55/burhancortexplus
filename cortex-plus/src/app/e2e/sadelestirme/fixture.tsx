"use client";

import { ParitySorShell } from "@/components/parity/sor-shell";
import { ExamLessonSteps } from "@/components/parity/exam-lesson-steps";
import { ResultScreen } from "@/components/parity/exam-node/result";
import type { NodeLifecycle } from "@/components/parity/exam-node/use-node-lifecycle";
import type { PublicLessonV3 } from "@/lib/learning/lesson-play-v3";
import { fixtureAccount } from "../ana-ekran/fixture";
import "@/styles/session-simplify.css";
import { fixtureAsyncCallback, fixtureCallback } from "../fixture-callback";

// Ders bitiş ekranının kancası: her eylem üst bileşene bildirilir (fikstürde karşılayan yok).
const noop = fixtureCallback("lifecycle");
const asyncNoop = fixtureAsyncCallback("lifecycle");

/** Ders bitiş kartının okuduğu oturum alanları (gerçek kanca yerine sabit değerler; ağ isteği yok). */
const LIFE = {
  prepId: "fixture-prep",
  kind: "lesson",
  topicId: "fixture-topic",
  rewriteHref: "/e2e/sadelestirme?ekran=bitis",
  beginRewrite: asyncNoop,
  resumeEnabled: false,
  isOral: false,
  stage: "result",
  setStage: noop,
  payload: { type: "lesson", title: "Köklü Sayılar" },
  attemptId: null,
  setIndex: noop,
  setAnswers: noop,
  setCardOffer: noop,
  setCardRepeat: noop,
  cardSummary: null,
  setCardSummary: noop,
  score: { score: 4, total: 5, retried: 0 },
  spentMinutes: () => 7,
  oralGrade: null,
  nextHref: "/e2e/sadelestirme?ekran=bitis#sonraki",
  levelHint: null,
  topicGain: null,
  pathChange: null,
  reviewScheduled: null,
  gainOpen: false,
  setGainOpen: noop,
  feedback: null,
  setFeedback: noop,
  feedbackLoading: false,
  podcastLoading: false,
  setPodcastCheckOpen: noop,
  lessonPodcast: null,
  setLessonPodcast: noop,
  lessonPodcastStatusId: null,
  lessonPodcastAudioReady: false,
  setLessonPodcastAudioReady: noop,
  isTimedExam: false,
  start: asyncNoop,
  loadLessonPodcast: asyncNoop,
  loadFeedback: asyncNoop,
  structuredLesson: { nextFocus: ["Kök içine alma", "Köklü sayıları sıralama"] },
  unscored: false,
  heroScore: 4,
  heroTotal: 5,
  mood: null,
  rewritePending: false,
  regenerateHref: null,
  restudyNextHref: null,
} as unknown as NodeLifecycle;

/** Yalnız test fikstürü (E2E_FIXTURE=1). */
export function SadelestirmeFixture({ screen, lesson }: { screen: "bitis" | "ders"; lesson: PublicLessonV3 }) {
  return (
    <ParitySorShell userInitial="Ö" streak={0} account={fixtureAccount(false)} chrome="session">
      <div className="cp-exam-page cp-exam-node">
        {screen === "bitis" ? (
          <ResultScreen life={LIFE} />
        ) : (
          <ExamLessonSteps
            lesson={lesson}
            closeHref="/e2e/sadelestirme?ekran=ders"
            plannedMinutes={6}
            building
            upcoming={["Kök içine alma"]}
            onReexplain={async () => ({ reply: "Başka bir yoldan: 50'yi 25 ve 2'nin çarpımı olarak düşün; 25'in kökü 5'tir." })}
          />
        )}
      </div>
    </ParitySorShell>
  );
}
