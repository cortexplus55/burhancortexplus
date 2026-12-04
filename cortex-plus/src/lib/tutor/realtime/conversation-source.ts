import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { voiceRecapTopic } from "@/lib/tutor/realtime/voice-recap";

/*
  Sohbet metni kaynağı (4 Aralık 2026, sesli görüşme sonu kısayolları): Çalışma Stüdyosu'nun Kartlar ve Konu Testi uçları
  `conversationId` alınca kaynak olarak bu konuşmanın metnini kullanır. Sahiplik burada: sohbet öğrencinin ve
  silinmemiş olmalı, mesajlar da öğrencinin kimliğiyle süzülür (başkasının sohbeti okunmaz). Metin "Öğrenci: … /
  Öğretmen: …" satırları; üretim motoru yalnız bu metinden yazar (belge kipindeki gibi kaynağa bağlı). Çok kısa konuşma
  (öğretmenin anlattığı neredeyse yok) kaynak sayılmaz: uç kredi ayırmadan 409 döner.
*/

export const CONVERSATION_SOURCE_MAX_CHARS = 14_000;
/** Öğretmen satırlarının toplamı bundan kısaysa konuşma kaynak olamaz. */
export const CONVERSATION_SOURCE_MIN_TEACHER_CHARS = 120;
const MESSAGE_LIMIT = 120;

export type ConversationSource = { title: string | null; topic: string; text: string };

type Row = Record<string, unknown>;

/** Mesaj metninden yalnız işaretleri sadeleştirir (formül ve terim kalır). */
function plain(content: unknown): string {
  return String(content ?? "")
    .replace(/\[\[[^\]]*\]\]/g, " ")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Saf: satırlar → kaynak metni; sınırı aşınca baştan kesilir (konuşmanın başı korunur). */
export function conversationSourceText(rows: readonly { role: unknown; content: unknown }[]): { text: string; teacherChars: number } {
  const lines: string[] = [];
  let total = 0;
  let teacherChars = 0;
  for (const row of rows) {
    if (row.role !== "user" && row.role !== "assistant") continue;
    const text = plain(row.content);
    if (!text) continue;
    const line = `${row.role === "user" ? "Öğrenci" : "Öğretmen"}: ${text}`;
    if (total + line.length > CONVERSATION_SOURCE_MAX_CHARS) break;
    total += line.length + 1;
    if (row.role === "assistant") teacherChars += text.length;
    lines.push(line);
  }
  return { text: lines.join("\n"), teacherChars };
}

export async function loadConversationSource(
  service: SupabaseClient,
  input: { userId: string; conversationId: string },
): Promise<ConversationSource | null> {
  const { data: conversation } = await service
    .from("conversations")
    .select("id, title")
    .eq("id", input.conversationId)
    .eq("user_id", input.userId)
    .is("deleted_at", null)
    .maybeSingle();
  if (!conversation) return null;
  const { data: messages } = await service
    .from("messages")
    .select("role, content")
    .eq("conversation_id", input.conversationId)
    .eq("user_id", input.userId)
    .order("created_at", { ascending: true })
    .limit(MESSAGE_LIMIT);
  const { text, teacherChars } = conversationSourceText(
    (messages as { role: unknown; content: unknown }[] | null) ?? [],
  );
  if (!text || teacherChars < CONVERSATION_SOURCE_MIN_TEACHER_CHARS) return null;
  const title = typeof (conversation as Row).title === "string" ? String((conversation as Row).title) : null;
  return { title, topic: voiceRecapTopic(title), text };
}
