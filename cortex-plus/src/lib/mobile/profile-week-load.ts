import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { addDays, istanbulDay } from "@/lib/istanbul-day";
import { NOT_STUDIO_EXAM_FILTER } from "@/lib/learning/studio-exam";
import { goalMinutesOf, summarizeWeek, type CompletedAttempt, type ProfileWeekStats } from "@/lib/mobile/profile-week";

type AttemptRow = { node_id: string | null; updated_at: string | null; exam_prep_nodes?: { kind?: string | null } | { kind?: string | null }[] | null };

/**
 * Uygulamadaki profilin verisi (öğrencinin kendi oturumuyla; yalnız okur, iki sorgu). Bir okuma düşerse o parça boş
 * döner: dakika yoksa "Günlük hedef" çizilmez, etkinlik okunamazsa "Bu hafta" dürüst boş durumda kalır.
 * Cevap anahtarı taşıyan `payload` okunmaz.
 */
export async function loadProfileWeek(supabase: SupabaseClient, userId: string, now = new Date()): Promise<ProfileWeekStats> {
  const today = istanbulDay(now);
  // İstanbul gününün başı UTC'de bir gün önce 21:00: altı gün öncesinin başından beri.
  const since = new Date(Date.parse(`${addDays(today, -6)}T00:00:00+03:00`)).toISOString();

  const [goal, attempts] = await Promise.all([
    supabase
      .from("exam_preps")
      .select("daily_minutes")
      .eq("user_id", userId)
      .or(NOT_STUDIO_EXAM_FILTER)
      .not("daily_minutes", "is", null)
      .order("created_at", { ascending: false })
      .limit(1)
      .then(
        (result) => (result.error ? null : goalMinutesOf((result.data?.[0] as { daily_minutes?: unknown } | undefined)?.daily_minutes)),
        () => null,
      ),
    supabase
      .from("exam_prep_node_attempts")
      .select("node_id, updated_at, exam_prep_nodes(kind)")
      .eq("user_id", userId)
      .eq("status", "completed")
      .gte("updated_at", since)
      .limit(500)
      .then(
        (result) => (result.error ? [] : ((result.data ?? []) as AttemptRow[])),
        () => [] as AttemptRow[],
      ),
  ]);

  const completed: CompletedAttempt[] = attempts.flatMap((row) => {
    if (!row.node_id || !row.updated_at) return [];
    const node = Array.isArray(row.exam_prep_nodes) ? row.exam_prep_nodes[0] : row.exam_prep_nodes;
    return [{ nodeId: row.node_id, day: istanbulDay(new Date(row.updated_at)), kind: node?.kind ?? null }];
  });

  return { goalMinutes: goal, ...summarizeWeek(completed, today) };
}
