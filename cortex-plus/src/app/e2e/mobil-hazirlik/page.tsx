import { notFound } from "next/navigation";
import { e2eFixturesEnabled } from "@/lib/e2e-fixture";
import { PrepFixtureShell } from "./fixture";
import { bank } from "./bank";
import { PrepDuelList } from "@/components/duel/prep-duel-list";
import { NewDuelButton } from "@/components/duel/new-duel-button";
import { SavedQuizzes } from "@/components/learning/saved-quizzes";
import { PageShell } from "@/components/parity/page-shell";
import { CampCard } from "@/components/camp/camp-card";
import { campOffer } from "@/lib/camp/offer";
import { UiScope } from "@/lib/ui-v2/scope";
import "@/styles/duel.css";
import "@/styles/ui-v2-duello.css";
import "@/styles/ui-v2-deneme.css";
import { ExamTopicPick } from "@/components/parity/exam-topic-pick";
import { AdaptiveStudySession } from "@/components/parity/adaptive-study-session";
import { MockExamSetup } from "@/components/parity/mock-exam-setup";
import { ExamQuestionReviewClient } from "@/components/parity/exam-question-review-client";
import { ChallengeSetPlay } from "@/components/parity/challenge-set-play";
import { PrepSearchView } from "@/components/parity/prep-search-view";
import { SchoolPrepsPage } from "@/components/parity/exam-catalog-pages";
import { ExamIntroQuiz } from "@/components/parity/exam-intro-quiz";
import { PaperExamRunner } from "@/components/parity/paper-exam-runner";
import { ExamPrepHome, type HomeNode } from "@/components/parity/exam-prep-home";

export const dynamic = "force-dynamic";

const prepId = "local-geometri";
const examId = "local-deneme";
const title = "Üçgenler ve açılar";
const topics = ["Üçgende açılar", "Dik üçgenler", "Eşlik ve benzerlik", "Üçgende alan"]
  .map((label, i) => ({ id: "t" + i, label }));

const questions = bank.map(({text, options}, index) => ({
  id: "q" + index, text, options, question_type: "mcq",
}));
const reviewQuestions = bank.map(({text, options, answer}, i) => ({
  id: "q" + i, question_text: text, options, question_type: "mcq",
  correct_answer: options[answer], sort_order: i,
}));
const reviews = bank.map(({options, answer, explanation}, i) => ({
  question_id: "q" + i, id: "r" + i, liked: false, is_correct: i !== 0,
  user_answer: options[i === 0 ? 2 : answer], explanation,
}));
const schoolName = "Örnek Anadolu Lisesi";
const names = ["Ece A.", "Arda K.", "Elif S."];
const shared = ["Pisagor bağıntısı", "Hücrenin yapısı", "Üçgenlerde benzerlik"].map((topic, i) => ({
  id: "p" + i,
  title: topic,
  examType: i === 1 ? "Biyoloji" : "Geometri",
  examDate: null,
  viewCount: [12, 6, 4][i],
  ownerName: names[i],
  isOwn: false,
  topicCount: [4, 5, 3][i],
}));
const searchRows = shared.map((item, i) => ({
  ...item, ownerKey: "author-" + i, joinCount: item.viewCount, createdAt: "2026-12-2" + (3 - i) + "T12:00:00Z",
}));
const nodes: HomeNode[] = [
  { id: "step-a", kind: "lesson", title: "Üçgende açılar", dayIndex: 1, sortOrder: 1, status: "done",
    sessionMeta: { topicId: "t0", topicTitle: topics[0].label } },
  { id: "step-b", kind: "quiz", title: "Açıları hesapla", dayIndex: 1, sortOrder: 2, status: "done",
    sessionMeta: { topicId: "t0", topicTitle: topics[0].label } },
  { id: "step-c", kind: "lesson", title: "Dik üçgenler", dayIndex: 2, sortOrder: 3, status: "ready",
    sessionMeta: { topicId: "t1", topicTitle: topics[1].label } },
];

/** Üretim ekranları gerçek üst ve alt menüleriyle. Örnek verilerin ağ yanıtları yalnız Playwright'ta sağlanır. */
export default async function E2eMobilHazirlikPage({ searchParams }: { searchParams: Promise<{ ekran?: string }> }) {
  if (!e2eFixturesEnabled()) notFound();
  const { ekran } = await searchParams;
  switch (ekran) {
    case "konu":
      return <PrepFixtureShell><ExamTopicPick prepId={prepId} topics={[{id:"t0", label:"Mayoz"}, {id:"t1", label:"Mitoz"}]} /></PrepFixtureShell>;
    case "oturum":
      return (
        <PrepFixtureShell>
          <AdaptiveStudySession prepId={prepId} prepTitle="TYT · Geometri" daysRemaining={12} />
        </PrepFixtureShell>
      );
    case "deneme":
      return (
        <PrepFixtureShell>
          <MockExamSetup
            prepId={prepId}
            topics={topics}
            formatSummary="Matematik · 20 soru"
            realMinutes={30}
            realQuestionCount={20}
            isAdmin={false}
          />
        </PrepFixtureShell>
      );
    case "incele":
      return (
        <PrepFixtureShell chrome="session">
          <UiScope keys={["deneme"]}>
            <ExamQuestionReviewClient prepId={prepId} examId={examId} examTitle={title} score={75}
              questions={reviewQuestions} reviews={reviews} initialFilter="wrong" />
          </UiScope>
        </PrepFixtureShell>
      );
    case "zor-sorular":
      return <PrepFixtureShell><ChallengeSetPlay prepId={prepId} /></PrepFixtureShell>;
    case "yol": {
      const offer = campOffer({ daysLeft: 5, examPassed: false, showsUpgradeChrome: true, weeklyKurus: 34900 });
      return (
        <PrepFixtureShell chrome="focus" minimalTop backHref="/deneme-sinavlari">
          <ExamPrepHome
            prepId={prepId}
            title={title}
            examType="TYT Geometri"
            examDate={null}
            daysLabel="5 gün"
            progressPct={50}
            hasTopic
            needsIntro={false}
            activeTopicLabel={topics[1].label}
            topicCount={2}
            topicsDone={1}
            nodes={nodes}
            shareTools={{}}
            pathFooter={offer ? <CampCard offer={offer} /> : null}
            startHref={`/deneme-sinavlari/${prepId}/dugum/step-c`}
          />
        </PrepFixtureShell>
      );
    }
    case "ara":
      return (
        <PrepFixtureShell chrome="focus" backHref="/deneme-sinavlari">
          <PrepSearchView rows={searchRows} hasSchool />
        </PrepFixtureShell>
      );
    case "okulum":
      return (
        <PrepFixtureShell chrome="focus" backHref="/deneme-sinavlari">
          <SchoolPrepsPage initialSchoolName={schoolName}
            summary={{schoolId:"a", schoolName, memberCount:28, sharedCount:shared.length}} rows={shared} />
        </PrepFixtureShell>
      );
    case "tanisma":
      return <PrepFixtureShell><ExamIntroQuiz prepId={prepId} topicLabel={title} /></PrepFixtureShell>;
    case "duello":
      return (
        <PrepFixtureShell chrome="focus" backHref={`/deneme-sinavlari/${prepId}`}>
          <UiScope keys={["duello"]}>
            <PrepDuelList error={false} rows={[
              { code: "ornek1", title, topic: topics[0].label, created: "19 Aralık", plays: 5, best: 92 },
              { code: "ornek2", title, topic: topics[1].label, created: "18 Aralık", plays: 2, best: 88 },
            ]}>
              <NewDuelButton prepId={prepId} gated />
            </PrepDuelList>
          </UiScope>
        </PrepFixtureShell>
      );
    case "quizler":
      return (
        <PrepFixtureShell>
          <PageShell title="Quizler" width="list">
            <SavedQuizzes cost={4} quizzes={[{ id: "local-saved", title: topics[1].label, questions }]} />
          </PageShell>
        </PrepFixtureShell>
      );
    case "kagit":
      return (
        <PrepFixtureShell chrome="session">
          <PaperExamRunner prepId={prepId} examId={examId} title={title} questions={questions} />
        </PrepFixtureShell>
      );
    default:
      notFound();
  }
}
