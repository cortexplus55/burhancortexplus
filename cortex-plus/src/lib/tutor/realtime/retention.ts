export type Retention = { transcript: boolean; board: boolean };
export type Consent = Retention & { revision: string };
export const HISTORY_FIELD = "voice_history_v1";
export const HISTORY_ENDPOINT = "/api/teacher/lesson-memory/history";
export const HISTORY_REVISION = "X-Lesson-Revision";
export const EMPTY_HISTORY: Retention = { transcript:false, board:false };

export function readConsent(metadata?: Record<string, unknown>): Consent {
  const value = metadata?.[HISTORY_FIELD] as Partial<Consent> | null;
  if (typeof value?.revision !== "string" || !value.revision || value.revision.length > 64) {
    return { ...EMPTY_HISTORY, revision:"" };
  }
  return { revision:value.revision, transcript:value.transcript === true, board:value.board === true };
}

// A later opt-in cannot rescue a transcript from a prior private lesson.
export function effectiveRetention(initial?: Consent, current?: Consent): Retention {
  if (!initial?.revision || !current?.revision || initial.revision !== current.revision) return EMPTY_HISTORY;
  return { transcript: initial.transcript && current.transcript, board: initial.board && current.board };
}

/** Pass a flag, never the raw citation array, to both chat views. */
export function voiceHistoryTag(citations:unknown):{voiceHistory?:true} {
  return Array.isArray(citations) && citations.some(entry => entry?.kind === HISTORY_FIELD)
    ? { voiceHistory:true } : {};
}
