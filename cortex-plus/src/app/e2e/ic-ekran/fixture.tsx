"use client";

import { ChatPanel } from "@/components/chat/chat-panel";
import { ParitySorShell } from "@/components/parity/sor-shell";
import { PrepRadarChart } from "@/components/parity/prep-radar-chart";
import { QuizStudio } from "@/components/learning/studio/quiz-studio";
import { MistakeNotebookView } from "@/components/parity/mistake-notebook-view";
import { QuestionSolver, SolutionView } from "@/components/learning/question-solver";
import { SOLVER_ACCENT, SolverHero } from "@/components/learning/solver-hero";
import { parseSolution } from "@/lib/solve/question-solver";
import { parseStudentWork, withStudentCheck } from "@/lib/solve/student-work";
import type { SolveDone } from "@/lib/solve/solve-client";
import { PodcastStudio } from "@/components/learning/studio/podcast-studio";
import { ParityExamPrep, type ExamPrepCard } from "@/components/parity/exam-prep";
import { ExamPrepHome, type HomeNode } from "@/components/parity/exam-prep-home";
import { fixtureAccount } from "../ana-ekran/fixture";

const KINDS: [HomeNode["kind"], string][] = [
  ["lesson", "Konu anlatımı"],
  ["quiz", "Konu testi"],
  ["flashcards", "Kartlarla tekrar"],
  ["true_false", "Doğru / Yanlış"],
  ["podcast", "Podcast"],
  ["oral", "Sözlü"],
  ["lesson", "İkinci ders"],
  ["quiz", "İkinci test"],
  ["written_exam", "Yazılı deneme"],
];
const PATH_NODES: HomeNode[] = KINDS.map(([kind, title], index) => ({
  id: `n${index}`,
  kind,
  title,
  dayIndex: 1 + Math.floor(index / 3),
  sortOrder: index,
  status: index < 2 ? "done" : index === 2 ? "ready" : "locked",
}));

/**
 * Konulu yol (B2 anı, 13 Kasım 2026): gerçek hazırlıktaki gibi ders ve test aynı konu bölümünde; ders bitti, test
 * sıradaki.
 */
const TOPIC_PATH_NODES: HomeNode[] = PATH_NODES.map((node, index) => ({
  ...node,
  status: index < 1 ? "done" : index === 1 ? "ready" : "locked",
  sessionMeta: { ...node.sessionMeta, topicTitle: index < 4 ? "Birinci konu" : "İkinci konu" },
}));

const PREP_CARDS: ExamPrepCard[] = [
  {
    id: "p1",
    title: "Biyoloji: Hücre bölünmeleri",
    examType: "YKS",
    progressPct: 34,
    daysLabel: "12 gün kaldı",
    topicsDone: 2,
    topicsTotal: 6,
    targetScore: 80,
    dated: true,
    continueHref: "/deneme-sinavlari/p1",
    next: { kind: "podcast", kindLabel: "Podcast Dinle", heading: "Mayoz bölünmenin evreleri ve genetik çeşitlilik", minutes: 6, href: "/deneme-sinavlari/p1/dugum/n4" },
  },
  {
    id: "p2",
    title: "Matematik: Fonksiyonlar",
    examType: "Okul",
    progressPct: 0,
    daysLabel: "Yola başla",
    topicsDone: 0,
    topicsTotal: 4,
    targetScore: null,
    continueHref: "/deneme-sinavlari/p2",
    next: { kind: "lesson", kindLabel: "Giriş Dersi", heading: "Fonksiyon kavramı", minutes: 5, href: "/deneme-sinavlari/p2/dugum/n0" },
  },
];

/**
 * El yazısı çözüm kontrolü (`?ekran=kontrol`, 21 Kasım 2026): sentetik soru ve öğrencinin uzun satırlı çözümü; işaret
 * hatası 2. satırda. Çözücünün gerçek ayrıştırıcısı ve kontrol kurucusuyla (model yok).
 */
const CHECK_JSON = {
  readable: true,
  subject: "Örnek",
  question: "2x + 7 = 19 ise x kaçtır?",
  options: [
    { letter: "A", text: "4" },
    { letter: "B", text: "6" },
    { letter: "C", text: "12" },
    { letter: "D", text: "13" },
    { letter: "E", text: "26" },
  ],
  kind: "mcq",
  intro: "Bilinmeyeni yalnız bırakıyoruz.",
  given: ["2x + 7 = 19"],
  asked: "x",
  steps: [
    { title: "Sabiti karşıya geçir", math: "2x = 19 - 7 = 12", say: "7 karşıya eksi olarak geçer." },
    { title: "Katsayıya böl", math: "x = 12 / 2 = 6", say: "İki tarafı 2'ye böldük." },
  ],
  answer: { letter: "B", value: "6", text: "x = 6" },
  optionsWhy: [],
  trap: "Sabit karşıya geçerken işareti değişir.",
  tip: "Önce sabiti, sonra katsayıyı at.",
  check: "Kontrol: 2·6 + 7 = 19",
  studentWork: {
    present: true,
    lines: ["2x + 7 = 19", "2x = 19 + 7", "2x = 26", "x = 26 / 2 = 13", "Cevap: D şıkkı, yani x = 13 olur ve sağlamada 2·13 + 7 = 33"],
    answer: { letter: "D", value: "13" },
    steps: [{ n: 1, ok: true }, { n: 2, ok: false, kind: "isaret" }],
  },
};
const CHECK_SOLUTION = parseSolution(CHECK_JSON)!;
const CHECK_PHASE: SolveDone = {
  kind: "done",
  status: "verified",
  ms: 5200,
  verifying: false,
  agreed: true,
  solution: withStudentCheck(CHECK_SOLUTION, parseStudentWork(CHECK_JSON)),
};

/** Yalnız test fikstürü (E2E_FIXTURE=1). */
export function IcEkranFixture({ screen }: { screen: string }) {
  if (screen === "sinav-sohbet") {
    return (
      <ParitySorShell userInitial="Ö" streak={2} account={fixtureAccount(false)} chrome="exam">
        <ChatPanel
          variant="parity"
          composerMode="parity"
          examChrome
          prepId="fixture-prep"
          teacherV2
          teacherFace
          teacherCharacterId="duru"
          greetingLine="TYT · Geometri"
          showEmptyStarter={false}
          showSubjectPicker={false}
          hasDocuments={false}
          returnPath="/deneme-sinavlari/fixture-prep"
          initialTutorStyle="step_by_step"
          tutorStyleLabel="Adım adım"
          placeholder="Sor, konuş veya dosya gönder"
          initialConversationId="local-chat"
          initialMessages={[
            { role: "user", content: "Hipotenüsü nasıl ayırt ederim?" },
            { role: "assistant", content: "Önce dik açıyı bul. Tam karşısındaki kenar **hipotenüs**.\n\nBir merdivenin duvara dayandığını düşün. Duvar ve zemin dik kenarlar, merdiven de hipotenüs." },
            { role: "user", content: "Peki üçgeni ters çevirirsem?" },
            { role: "assistant", content: "Dik açı da üçgenle birlikte döner. Hipotenüs yine o açının karşısında kalır." },
          ]}
        />
      </ParitySorShell>
    );
  }
  return (
    <ParitySorShell
      userInitial="Ö"
      streak={2}
      account={fixtureAccount(false)}
      {...(screen === "yol" || screen === "yol-konu" ? { chrome: "focus" as const, minimalTop: true } : {})}
      {...(screen === "alt-podcast" ? { chrome: "focus" as const, backHref: "/e2e/ic-ekran?ekran=yol" } : {})}
    >
      {screen === "yol" || screen === "yol-konu" ? (
        <ExamPrepHome
          prepId="fixture-prep"
          title="Fikstür hazırlığı"
          examType="Okul"
          examDate={null}
          daysLabel=""
          progressPct={20}
          nodes={screen === "yol-konu" ? TOPIC_PATH_NODES : PATH_NODES}
          hasTopic
          needsIntro={false}
          startHref="/deneme-sinavlari"
          topicCount={3}
          topicsDone={1}
          topicLabels={["Birinci konu", "İkinci konu", "Üçüncü konu"]}
          materials={[]}
        />
      ) : screen === "cozum" ? (
        <main style={{ padding: "1.5rem 1rem", maxWidth: "44rem", margin: "0 auto" }}>
          <SolutionView
            initialTutorStyle="direct_solve"
            phase={{
              kind: "done",
              status: "verified",
              ms: 4200,
              verifying: false,
              agreed: true,
              solution: {
                readable: true,
                subject: "Fizik",
                question: "Seri bağlı 2 Ω ve 4 Ω dirençlerin uçlarına 12 V uygulanıyor. Devreden geçen akım kaç amperdir?",
                options: [
                  { letter: "A", text: "1" },
                  { letter: "B", text: "2" },
                  { letter: "C", text: "3" },
                ],
                kind: "mcq",
                intro: "Önce eşdeğer direnci bulalım.",
                given: ["R1 = 2 Ω", "R2 = 4 Ω", "V = 12 V"],
                asked: "Akım",
                steps: [
                  { title: "Eşdeğer direnç", math: "R = 2 + 4 = 6 Ω", say: "Seride dirençler toplanır." },
                  { title: "Ohm yasası", math: "I = V / R = 12 / 6 = 2 A", say: "Akım gerilimin dirence bölümüdür." },
                ],
                answer: { letter: "B", value: "2 A", text: "Devreden 2 amper akım geçer." },
                optionsWhy: [],
                trap: "Seri bağlamada dirençleri paralel gibi ters toplarsan 1,33 Ω bulur, yanlış akıma gidersin.",
                tip: "Seri bağlamada eşdeğer direnç dirençlerin toplamıdır: R = R1 + R2.",
                check: "Kontrol: 2 A × 6 Ω = 12 V.",
              },
            } as never}
          />
        </main>
      ) : screen === "kontrol" ? (
        <main style={{ padding: "1.5rem 1rem", maxWidth: "44rem", margin: "0 auto" }}>
          <SolutionView initialTutorStyle="direct_solve" phase={CHECK_PHASE} />
        </main>
      ) : screen === "soru" ? (
        <div className="cp-page">
          <div className="cp-solver-page" style={{ ["--solver-accent" as string]: SOLVER_ACCENT }}>
            <SolverHero freeAccount={false} />
            <QuestionSolver tutorStyle="direct_solve" />
          </div>
        </div>
      ) : screen === "sinavlar" || screen === "sinavlar-v2" ? (
        // P6 (`?ekran=sinavlar-v2`): satır kartları ve ikonlu bölümlü seçici (bayrak ui.v2.sinavlar).
        <ParityExamPrep cards={PREP_CARDS} userId={null} rowCards={screen === "sinavlar-v2"} />
      ) : screen === "podcast" || screen === "alt-podcast" ? (
        <PodcastStudio creditCost={12} />
      ) : screen === "test" ? (
        <QuizStudio creditCost={10} documents={[]} initialDocumentId={null} />
      ) : screen === "defter" ? (
        <MistakeNotebookView groups={[]} masteredCount={0} />
      ) : (
        <main style={{ padding: "1.5rem 1rem", maxWidth: "36rem", margin: "0 auto" }}>
          <PrepRadarChart
            view={{
              label: "Fikstür hazırlığı",
              readinessPct: 0,
              targetScore: 95,
              axes: [
                { id: "coverage", label: "Ölçülen Konular", pct: 0 },
                { id: "accuracy", label: "Test Doğruluğu", pct: 0 },
                { id: "mock", label: "Deneme Performansı", pct: 0 },
                { id: "retention", label: "Tekrar & Kalıcılık", pct: 0 },
                { id: "tempo", label: "Tempo & Düzen", pct: 0 },
              ],
            }}
          />
        </main>
      )}
    </ParitySorShell>
  );
}
