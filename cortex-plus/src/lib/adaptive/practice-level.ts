import { bumpDifficulty } from "./mastery-engine";
import type { DifficultyLevel, GovernorAction, LearningAction } from "./types";

export type PracticeLevel = { topicKey: string; difficulty: DifficultyLevel; manual: boolean };

// A manual request is not an answer. Reuse the same validated session,
// objective and sources and give only the next exercise a new identity.
export function manualPractice(
  current: GovernorAction,
  direction: "easier" | "harder",
  traceId: string,
): GovernorAction {
  const easier = direction === "easier";
  return {
    ...current,
    action: easier ? "easier_example" : "practice",
    difficulty: bumpDifficulty(current.difficulty, easier ? -1 : 1),
    manualPracticeLevel: true,
    decisionTraceId: traceId,
    reasonCopy: easier ? "Bu konuyu daha kolay bir örnekle çalışmak istedin." : "Bu konuda daha zor bir soru istedin.",
  };
}

// Keep the measured level within this practice topic. The provider still
// selects the pedagogy. A timed exam and its question allocation never enter here.
export function levelForAction(
  topic: string, action: LearningAction, fallback: DifficultyLevel, level?: PracticeLevel,
) {
  if (!level || level.topicKey !== topic || (action !== "practice" && action !== "retrieval_practice")) {
    return fallback;
  }
  return level.difficulty;
}
