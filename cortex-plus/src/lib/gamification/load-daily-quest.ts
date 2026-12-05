import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { istanbulDay } from "@/lib/istanbul-day";
import { buildDailyQuest, type DailyQuest } from "@/lib/gamification/daily-quest";

/** "Bugün" yıldız sayacına girmeyen bonuslar (`my_stars().today` ile aynı). */
const BONUS_SOURCES = new Set(["daily_goal", "weekly_streak", "invite_welcome"]);

/**
 * Günlük görevlerin verisi (5 Aralık 2026): öğrencinin bugünkü yıldız kayıtları ve sınavı geçmemiş hazırlıklarındaki günü
 * gelmiş tekrar sayısı. Hepsi öğrencinin kendi satırları (`user_id`). Yıldızlar okunamazsa null (kart görünmez); tekrar
 * okunamazsa 0 sayılır (ikinci görev "Öğretmenle konuş" olur).
 */
export async function loadDailyQuest(service: SupabaseClient, userId: string, now?: Date): Promise<DailyQuest | null> {
  const day = istanbulDay(now);
  const [{ data: events, error: eventsError }, { data: preps }] = await Promise.all([
    service.from("star_events").select("source, ref, amount").eq("user_id", userId).eq("day", day).limit(500),
    service.from("exam_preps").select("id, exam_date").eq("user_id", userId).limit(200),
  ]);
  if (eventsError) return null;

  const rows = (events ?? []) as { source: string; ref: string; amount: number }[];
  const starsToday = rows.filter((row) => !BONUS_SOURCES.has(row.source)).reduce((sum, row) => sum + (Number(row.amount) || 0), 0);

  const activePreps = ((preps ?? []) as { id: string; exam_date: string | null }[])
    .filter((prep) => !prep.exam_date || String(prep.exam_date).slice(0, 10) >= day)
    .map((prep) => prep.id);
  let dueReviews = 0;
  let duePrepId: string | null = null;
  if (activePreps.length) {
    try {
      const { data: due, error } = await service
        .from("exam_prep_review_items")
        .select("exam_prep_id")
        .eq("user_id", userId)
        .eq("status", "active")
        .lte("due_on", day)
        .in("exam_prep_id", activePreps)
        .limit(500);
      if (!error && due) {
        const counts = new Map<string, number>();
        for (const row of due as { exam_prep_id: string }[]) counts.set(row.exam_prep_id, (counts.get(row.exam_prep_id) ?? 0) + 1);
        dueReviews = due.length;
        duePrepId = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
      }
    } catch {
      dueReviews = 0;
    }
  }

  return buildDailyQuest({ events: rows, starsToday, dueReviews, duePrepId, day });
}
