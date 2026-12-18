/**
 * K5 (Ekspres mod) eşitlik testinin sabit girdileri. Değişiklikten önceki koddan alınan istem özetleri
 * (`ekspres-mod.test.ts` → `BEFORE_HASHES`) bu girdilerle hesaplandı; girdiler değişirse özetler de yeniden alınır.
 */
import type { TeacherLessonInput, LessonPart } from "@/lib/learning/teacher-lesson";
import type { LessonV3 } from "@/lib/learning/lesson-v3";

const PAGES: TeacherLessonInput["pages"] = [
  {
    page: 3,
    text: [
      "1. Hücre Zarı",
      "Hücre zarı seçici geçirgendir. Fosfolipit çift tabaka ve proteinlerden oluşur.",
      "Difüzyon: maddeler çok yoğun ortamdan az yoğun ortama geçer. ATP harcanmaz.",
      "SINAV İPUCU: Aktif taşımada ATP harcanır; pasif taşımada harcanmaz.",
      "Osmotik basınç = 2 × derişim (örnek tabloda 0,9 g/100 mL).",
    ].join("\n"),
  },
  {
    page: 4,
    text: [
      "2. Aktif Taşıma",
      "Na+/K+ pompası her döngüde 3 Na+ dışarı, 2 K+ içeri taşır.",
      "! Önemli: pompa ATP olmadan çalışmaz.",
    ].join("\n"),
    label: "Ek kaynak · not.pdf · parça 2",
  },
];

export const DOCUMENT_INPUT: TeacherLessonInput = {
  topicLabel: "Hücre Zarı ve Madde Geçişi",
  prepTitle: "YKS Biyoloji",
  pages: PAGES,
  upcomingTopics: ["Hücre Bölünmesi", "Kalıtım"],
  previousTopic: "Hücrenin Yapısı",
  learnerLine: "Aşinalık: temel. Ruh hali: normal.",
  examPoints: ["Aktif taşımada ATP harcanır.", "Na+/K+ pompası 3 Na+ dışarı, 2 K+ içeri taşır."],
  runningHeaders: ["YKS BİYOLOJİ NOTLARI"],
  mode: "document",
  optionCount: 5,
  siblingTopics: ["Hücre Bölünmesi", "Kalıtım"],
  excludedSiblingTopics: ["Hücre Organelleri"],
};

export const UNIT_INPUT: TeacherLessonInput = {
  ...DOCUMENT_INPUT,
  subtopics: ["Difüzyon", "Osmoz", "Aktif taşıma"],
  excludedSubtopics: ["Endositoz"],
  previousQuestions: ["Difüzyonda enerji harcanır mı?"],
};

export const TOPIC_INPUT: TeacherLessonInput = {
  topicLabel: "Üslü sayılar",
  prepTitle: "TYT Matematik",
  pages: [],
  upcomingTopics: [],
  mode: "topic",
  approvedFacts: "Bir sayının sıfırıncı kuvveti 1'dir (taban sıfır değilse).",
  alternativeOf: "Önceki anlatım: üslü ifadede taban ve üs.",
};

export const LESSON: LessonV3 = {
  format: 3,
  title: "Hücre Zarı ve Madde Geçişi",
  overview: "Zar neden her şeyi geçirmez?",
  objective: "Taşıma türlerini ayırt et.",
  screens: [
    {
      heading: "Hücre zarı",
      concept: "Hücre zarı",
      blocks: [{ type: "text", text: "Hücre zarı seçici geçirgendir; fosfolipit çift tabakadan oluşur." }],
    },
    {
      heading: "Aktif taşıma",
      concept: "Aktif taşıma",
      blocks: [{ type: "text", text: "Aktif taşımada ATP harcanır. Na+/K+ pompası 3 Na+ dışarı, 2 K+ içeri taşır." }],
    },
  ],
  summary: ["Zar seçici geçirgendir.", "Pasif taşımada ATP harcanmaz.", "Aktif taşımada ATP harcanır."],
} as unknown as LessonV3;

export const PARTS: LessonPart[] = [
  { from: 0, to: 0, header: true, closing: false },
  { from: 1, to: 1, header: false, closing: true },
];

export const LEARNING_PREFERENCES: unknown[] = [
  null,
  {},
  { style: "examples", pace: "fast", notes: "Örnekle anlat", modality: "practice", language: "tr", examTrack: "tyt" },
  {
    modalities: ["reading", "listening", "nope"],
    examTime: "10:00",
    examPlace: "Ankara",
    examResult: { score: 80, at: "2026-12-01T10:00:00.000Z", baselinePct: 40, baselineSource: "level" },
    examResultSnoozedUntil: "2026-12-05",
    examFeedbackAt: "2026-12-02T10:00:00.000Z",
    unknownKey: 1,
  },
  { expressModeX: { on: true } },
];
