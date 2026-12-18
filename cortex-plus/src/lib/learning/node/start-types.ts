/**
 * Açılışın (`action: "start"`) aşamalar arasında taşıdığı değerler. Bağlamdan gelenler (`NodeContext`) açılışta
 * değişebilir (konu yönlendirme, yerel oturumun seçtiği konu); aşama modülleri yalnız okuduklarını alır.
 */
import "server-only";
import type { QuizQuestion } from "@/lib/learning/exam-quiz";
import type { LessonQuizContext } from "@/lib/learning/lesson-quiz-context";
import type { AttemptRow } from "@/lib/learning/attempt-lifecycle-persist";
import type { NodeContext } from "./context";

/** Son kontrolün hazır soruları ve sorusu olmayan konular (konu başına üretim). */
export type FinalFill = { seed: QuizQuestion[]; topics: string[]; perTopic: number; previousStems?: string[] };

export type StartLocals = {
  sessionMeta: NodeContext["sessionMeta"];
  topic: NodeContext["topic"];
  topicDocumentId: NodeContext["topicDocumentId"];
  topicNodeId: NodeContext["topicNodeId"];
  topicSourceRefs: NodeContext["topicSourceRefs"];
  topicLabel: NodeContext["topicLabel"];
  topicWiden: NodeContext["topicWiden"];
  title: NodeContext["title"];
  clientRequestId: string | undefined;
  existingForKey: AttemptRow | null;
  voiceSession: boolean;
  premium: boolean;
  practiceTopics: string[] | undefined;
  finalFill: FinalFill | null;
  retargetedTopic: string | null;
  quizLesson: LessonQuizContext | null;
  /**
   * K5 Ekspres mod (bayrak `express_mode`): işaretli ders düğümü (`session_meta.express`) ve bayrak öğrencinin hesabında
   * açık. Kısa ders öğretmen motorundan yazılır (havuz dersi uzun; atlanır). Yoksa açılış bugünkü gibi.
   */
  expressLesson?: boolean;
};
