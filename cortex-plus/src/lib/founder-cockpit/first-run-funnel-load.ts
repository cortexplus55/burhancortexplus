import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { buildFunnel, funnelSinceDay, type FunnelStep } from "@/lib/admin/first-run-funnel";

export const FUNNEL_DAYS = 30;

/** Son 30 günün hunisi; tablo yoksa ya da okunamazsa null. */
export async function loadFirstRunFunnel(service: SupabaseClient, today: string): Promise<FunnelStep[] | null> {
  try {
    const { data, error } = await service
      .from("first_run_metric_daily")
      .select("day, platform, step, count")
      .gte("day", funnelSinceDay(today, FUNNEL_DAYS))
      .limit(2000);
    if (error) return null;
    return buildFunnel((data ?? []) as { day: string; platform: string; step: string; count: number }[]);
  } catch {
    return null;
  }
}

/**
 * U1 (17 Aralık 2026): hunin "ilk ders açıldı" ucu. Cihazda sayaç tutulmadığı için (L-1) veritabanından: son 30 günde
 * açılan hesaplardan en az bir ders adımı kaydı olanlar. Kimlik dışarı çıkmaz, yalnız sayı. Okunamazsa null.
 */
export async function loadFirstLessonOpened(service: SupabaseClient, now: Date = new Date()): Promise<number | null> {
  try {
    const since = new Date(now.getTime() - FUNNEL_DAYS * 86_400_000).toISOString();
    const [attempts, profiles] = await Promise.all([
      service
        .from("exam_prep_node_attempts")
        .select("user_id, exam_prep_nodes!inner(kind)")
        .eq("exam_prep_nodes.kind", "lesson")
        .gte("created_at", since)
        .limit(5000),
      service.from("profiles").select("id").gte("created_at", since).limit(5000),
    ]);
    if (attempts.error || profiles.error) return null;
    const fresh = new Set(((profiles.data ?? []) as { id: string }[]).map((row) => row.id));
    const opened = new Set(
      ((attempts.data ?? []) as { user_id: string }[]).map((row) => row.user_id).filter((id) => fresh.has(id)),
    );
    return opened.size;
  } catch {
    return null;
  }
}
