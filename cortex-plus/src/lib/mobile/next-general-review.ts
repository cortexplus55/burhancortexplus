import type { SupabaseClient } from "@supabase/supabase-js";

/** Kart metni veya konu başlığı kilit ekranına gitmez. Kimlik daima doğrulanmış oturumdan gelir. */
export async function nextGeneralReview(service: SupabaseClient, userId: string): Promise<string | null> {
  if (!userId) return null;
  try {
    const { data, error } = await service
      .from("general_review_cards")
      .select("due_on")
      .eq("user_id", userId)
      .eq("status", "active")
      .order("due_on", { ascending: true })
      .limit(1)
      .maybeSingle();
    const day = data?.due_on;
    return !error && typeof day === "string" && /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : null;
  } catch {
    return null;
  }
}
