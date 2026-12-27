import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { isSensitiveNote } from "@/lib/tutor/memory-notes";
import { lessonNotebook } from "./lesson-notebook";
import { isContinuation } from "./board-pages";
import { VOICE_CONVERSATION_LABEL } from "./transcript";
import { sameVoiceConversation } from "./voice-source";
import { styleHint, type LessonMemory } from "./lesson-memory";

type Row = { role?: unknown; content?: unknown; citations?: unknown };

// Only a short, non-sensitive, teacher-authored board title is eligible for the spoken greeting.
// Never put excerpts from yesterday's document or untrusted student utterances in system instructions.
export function boardTopic(rows: readonly Row[]) {
  // Reuse the notebook's subject checks. Never greet from a stale or unmatched card.
  const notes = lessonNotebook(rows.flatMap(({role,content}) =>
    (role === "assistant" || role === "user") && typeof content === "string"
      ? [{ role, content }] : []));
  for (const note of notes.reverse()) {
    const subject = note.steps.at(-1)?.match(/^\*\*([^*\n]+)\*\*/u)?.[1]?.trim() ?? "";
    if (subject && /^[\p{L}][\p{L}\p{N} ’'–-]{1,45}$/u.test(subject) && !isSensitiveNote(subject)
      && !/talimat|komut|unut|cevapla|mesaj|söyle|sistem|özet$|açıklama$|örnek$/iu.test(subject)) return subject;
    if (!isContinuation(note.question)) break;
  }
  return "";
}

export function lessonHints(memory: LessonMemory | undefined, rows: Row[]) {
  const questions = rows.filter(row => row.role === "user" && typeof row.content === "string").map(row => String(row.content));
  const needsHelp = questions.slice(-2).some(q => /anlamadım|nasıl buldun|nereden geldi|takıldım/iu.test(q));
  return {
    title: memory?.resume ? boardTopic(rows) : "",
    style: styleHint(memory, questions),
    revisit: Boolean(memory?.resume && needsHelp),
  };
}

// Cross-session opt-in is never a shortcut around per-document isolation. Failure returns no context.
export async function previousVoiceLesson(service: SupabaseClient, userId: string, prepId: string | null, now: Date) {
  const { data, error } = await service.from("conversations").select("id")
    .eq("user_id", userId).is("deleted_at", null).like("title", VOICE_CONVERSATION_LABEL + " · %")
    .gte("updated_at", new Date(now.getTime() - 7 * 86400_000).toISOString())
    .order("updated_at", { ascending: false }).limit(1).maybeSingle();
  if (error || !data?.id || !await sameVoiceConversation(service, userId, data.id, prepId)) return [];
  const messages = await service.from("messages").select("role, content, citations")
    .eq("user_id", userId).eq("conversation_id", data.id).order("created_at", { ascending: false }).limit(10);
  if (messages.error || !messages.data) return [];
  const rows = messages.data as Row[];
  if (rows.some(row => row.citations != null && (!Array.isArray(row.citations) || row.citations.some(cite => cite?.kind !== "voice_history_v1")))) return [];
  return rows.reverse();
}
