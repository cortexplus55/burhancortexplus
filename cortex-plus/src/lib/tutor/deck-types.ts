export type DeckRequest = {
  operationId: string;
  message: string;
  /** Kart onayında görünen tutar. Ses dökümü ve eski istemciler bu alanı göndermez. */
  approvedCredits?: number;
  history: { role: "user" | "assistant"; text: string }[];
  documentId?: string;
  prepId?: string;
  revision?: { before: string; pages: number[]; credits: number };
};

export type TeacherDeckData = {
  kind: "true_false" | "flashcards";
  topic: string;
  setId: string;
  credits: number;
  cards: { front: string; back: string; correct?: boolean }[];
};

export type DeckState =
  | { status: "loading"; kind: TeacherDeckData["kind"]; count: number; topic: string }
  | { status: "error"; message: string; retryable?: false }
  | { status: "ready"; deck: TeacherDeckData };
