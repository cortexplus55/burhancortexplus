import type { TeacherCharacterId } from "@/lib/teacher/characters";
import type { BoardModel } from "@/lib/board/model";

// No prompts or answer keys for future steps cross this boundary.
export type PracticePhase = "intro" | "example" | "apply" | "repair" | "retry" | "result" | "transfer" | "report";
export type PracticeView = {
  revision: number;
  phase: PracticePhase;
  concept: string;
  page: number;
  file: string;
  sourceHref?: string;
  board: boolean;
  general?: boolean;
  uploaded?: boolean;
  deferred?: boolean;
  skipCheck?: boolean;
  teacherName?: string;
  teacherId?: TeacherCharacterId;
  override?: TeacherCharacterId;
  listen?: boolean;
  opening?: string;
  outcomes?: Partial<Record<"apply" | "retry" | "transfer", boolean>>;
  assisted?: boolean;
  teacherReason?: string;
  alternative?: { teacher: TeacherCharacterId; reason: string };
  reasonText?: string;
  openBoard?: boolean;
  prompt?: string;
  feedback?: string;
  dueAt?: number;
  evidence: "none" | "initial" | "after_repair" | "delayed" | "review";
};
export type InlineBoard = {
  model: BoardModel;
  clips: Record<string, { mp3: string; durationMs: number }>;
};
