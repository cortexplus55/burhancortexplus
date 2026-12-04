import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { voiceRecapTopic } from "@/lib/tutor/realtime/voice-recap";

/*
  Çalışma Stüdyosu'nun `?sohbet=<kimlik>` girişi (4 Aralık 2026, sesli görüşme sonu kısayolu). Sayfa sohbeti öğrencinin
  kendi oturumuyla ve kimliğiyle okur (başkasının sohbeti ya da silinmiş sohbet yok sayılır); yalnız kimlik ve konu
  adı ekrana gider. Metni üretim ucu ayrıca okur (`conversation-source.ts`).
*/

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function studioConversationOption(
  supabase: SupabaseClient,
  userId: string,
  raw: string | undefined,
): Promise<{ id: string; topic: string } | null> {
  if (!raw || !UUID.test(raw)) return null;
  try {
    const { data } = await supabase
      .from("conversations")
      .select("id, title")
      .eq("id", raw)
      .eq("user_id", userId)
      .is("deleted_at", null)
      .maybeSingle();
    if (!data) return null;
    const row = data as { id: string; title: string | null };
    return { id: row.id, topic: voiceRecapTopic(row.title) };
  } catch {
    return null;
  }
}
