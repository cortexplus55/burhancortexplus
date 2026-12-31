"use client";

import {
  DEFAULT_TEACHER_CHARACTER,
  teacherCharacter,
  teacherCharacterByVoice,
  type TeacherCharacterId,
} from "@/lib/teacher/characters";
import { readVoicePrefs, VOICE_PREFS_KEY, writeVoicePrefs } from "@/lib/tutor/realtime/voice-prefs";

/**
 * Öğretmen karakteri istemcisi (10 Aralık 2026, PR-3). Hesaptaki seçim tek kaynaktır (`/api/teacher/character`);
 * canlı sesli öğretmenin hızlı okuması için bu cihazda da yansısı tutulur: ses ayarlarının sesi (her karakterin tek
 * sesi var, `voice-prefs.ts`). Seçim değişince olay yayılır; açık ses ayarları ve Ayarlar satırı aynı anda güncellenir.
 */

export const TEACHER_CHARACTER_EVENT = "cp:teacher-character";

/** Bu cihazdaki yansı (ses ayarlarından); yoksa varsayılan. */
export function readTeacherCharacterMirror(): TeacherCharacterId {
  try {
    if (!window.localStorage.getItem(VOICE_PREFS_KEY)) return DEFAULT_TEACHER_CHARACTER;
  } catch {
    return DEFAULT_TEACHER_CHARACTER;
  }
  return teacherCharacterByVoice(readVoicePrefs().voice).id;
}

/** Yalnız bu cihaza yazar (hesap yazımı düşse de ses ayarları seçimi taşır). */
export function writeTeacherCharacterMirror(id: TeacherCharacterId): void {
  const voice = teacherCharacter(id).voice;
  const prefs = readVoicePrefs();
  if (prefs.voice !== voice) writeVoicePrefs({ ...prefs, voice });
  try {
    window.dispatchEvent(new CustomEvent(TEACHER_CHARACTER_EVENT, { detail: id }));
  } catch {
    /* olay yayılamadıysa sayfa yenilenince okunur */
  }
}

// Serialize quick changes and ignore stale GET responses from before a selection.
let revision = 0;
let saving: Promise<boolean> | null = null;

/** Hesaba yazar ve yansıyı günceller. Hesap yazımı düşerse false (yansı yine yazılır). */
export async function saveTeacherCharacter(id: TeacherCharacterId): Promise<boolean> {
  revision++;
  writeTeacherCharacterMirror(id);
  const next = (saving ?? Promise.resolve()).then(() => persistCharacter(id));
  saving = next;
  const ok = await next;
  if (saving === next) saving = null;
  return ok;
}

async function persistCharacter(id: TeacherCharacterId) {
  try {
    const response = await fetch("/api/teacher/character", {
      method: "PATCH",
      credentials: "same-origin",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ character: id }),
    });
    return response.ok;
  } catch {
    return false;
  }
}

/** Hesaptaki seçimi okur ve yansıya yazar (giriş sonrası, ses ayarları açılırken). Okunamazsa null. */
export async function loadTeacherCharacter(suggested?: TeacherCharacterId): Promise<TeacherCharacterId | null> {
  const current = revision;
  if (saving) await saving;
  if (current !== revision) return null;
  try {
    const response = await fetch("/api/teacher/character", { credentials: "same-origin", cache: "no-store" });
    if (!response.ok) return null;
    const body = (await response.json()) as { character?: unknown; automatic?: boolean };
    if (current !== revision) return null;
    // Öneri yalnız bu açılış için. Hesaba ya da cihazdaki kalıcı seçime yazma.
    if (body.automatic === true && suggested) return suggested;
    const id = teacherCharacter(body.character).id;
    writeTeacherCharacterMirror(id);
    return id;
  } catch {
    return null;
  }
}
