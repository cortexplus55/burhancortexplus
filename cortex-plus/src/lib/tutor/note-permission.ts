import { z } from "zod";

// Sesin, dökümün veya anlatım tercihinin saklanması sohbet notlarına izin vermez.
// Yeni izin ve her düzenleme yeni dönem açar. Eski konuşmalar tekrar not üretemez.
export const NOTE_PERMISSION_FIELD = "tutor_note_permission_v1";
export const NOTE_CHANGE_FIELD = "tutor_note_change_v1";
const consent = z.object({
  enabled: z.literal(true),
  revision: z.string().uuid(),
  since: z.string().datetime(),
}).strict();

export function noteConsent(metadata?: Record<string, unknown>) {
  const parsed = consent.safeParse(metadata?.[NOTE_PERMISSION_FIELD]);
  if (!parsed.success) return null;
  const edit = consent.safeParse(metadata?.[NOTE_CHANGE_FIELD]);
  // Düzenleme, aynı anda başka cihazdan kapatılmış bir izni yeniden açamaz.
  if (edit.success && edit.data.since >= parsed.data.since) return {
    ...parsed.data, since: edit.data.since, revision: parsed.data.revision + "." + edit.data.revision,
  };
  return parsed.data;
}

export function newNoteConsent() {
  return { enabled: true, revision: crypto.randomUUID(), since: new Date().toISOString() } as const;
}

export type NotePermission = { since: string; stillAllowed: () => Promise<boolean> };

export function notePermission(
  userId: string,
  metadata: Record<string, unknown> | undefined,
  currentUser: () => Promise<{ id: string; user_metadata?: Record<string, unknown> } | null>,
): NotePermission | null {
  const initial = noteConsent(metadata);
  if (!initial) return null;
  return {
    since: initial.since,
    async stillAllowed() {
      try {
        const user = await currentUser();
        const fresh = noteConsent(user?.user_metadata);
        return user?.id === userId && fresh?.revision === initial.revision && fresh.since === initial.since;
      } catch {
        return false;
      }
    },
  };
}

// Eski yazılı izin, ses geçmişi ve öğretmen seçimi tek başlarına yeterli değildir.
// Ses izni ana iznin o anki sürümüne bağlıdır. Kapatıp açmak erişimi geri getirmez.
export const VOICE_NOTE_FIELD = "tutor_note_voice_v1";
const voiceGrant = z.object({ parent: z.string().uuid(), revision: z.string().uuid() }).strict();

export function grantVoiceNotes(metadata?: Record<string, unknown>) {
  const parent = consent.safeParse(metadata?.[NOTE_PERMISSION_FIELD]);
  return parent.success ? { parent: parent.data.revision, revision: crypto.randomUUID() } : null;
}

export function voiceNoteRevision(metadata?: Record<string, unknown>): string | null {
  const current = noteConsent(metadata);
  const voice = voiceGrant.safeParse(metadata?.[VOICE_NOTE_FIELD]);
  if (!current || !voice.success || voice.data.parent !== current.revision.split(".")[0]) return null;
  return current.revision + ":" + voice.data.revision;
}
