import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  PREP_STALE_LEASE_MS,
  PREP_STALE_WINDOW_MS,
  type PrepHealthStats,
} from "@/lib/learning/prep-health";

/**
 * Hazırlık hattı sağlığının okuyucusu (Aşama 0). Yalnız sayar (`count: exact, head: true`), satır ve öğrenci verisi
 * okumaz. Bir sorgu düşerse bütün sonuç null olur ("okunamadı"): eksik sayıyla "her şey yolunda" denmez.
 */
export async function loadPrepHealthStats(service: SupabaseClient, now = new Date()): Promise<PrepHealthStats | null> {
  const hourAgo = new Date(now.getTime() - 60 * 60_000).toISOString();
  const staleBefore = new Date(now.getTime() - PREP_STALE_LEASE_MS).toISOString();
  const windowStart = new Date(now.getTime() - PREP_STALE_WINDOW_MS).toISOString();
  try {
    const [failures, failedAttempts, staleAttempts, stuckDocs, pending, deadJobs, expiredJobs] = await Promise.all([
      service.from("lesson_generation_failures").select("id", { count: "exact", head: true }).gte("created_at", hourAgo),
      service
        .from("exam_prep_node_attempts")
        .select("id", { count: "exact", head: true })
        .eq("status", "failed")
        .gte("updated_at", hourAgo),
      service
        .from("exam_prep_node_attempts")
        .select("id", { count: "exact", head: true })
        .eq("status", "creating")
        .lt("updated_at", staleBefore)
        .gte("updated_at", windowStart),
      service
        .from("documents")
        .select("id", { count: "exact", head: true })
        .eq("status", "processing")
        .lt("updated_at", staleBefore)
        .gte("updated_at", windowStart),
      service.from("exam_prep_pending_materials").select("created_at").order("created_at", { ascending: true }).limit(1),
      // Hazırlık Motoru Aşama 1: kalıcı kuyruk. Tablo yoksa (göç uygulanmadı) sayılmaz; öbür ölçüyü bozmaz.
      service.from("prep_jobs").select("id", { count: "exact", head: true }).eq("status", "dead").gte("updated_at", hourAgo),
      service.from("prep_jobs").select("id", { count: "exact", head: true }).eq("status", "running").lt("lease_until", now.toISOString()),
    ]);
    if (failures.error || failedAttempts.error || staleAttempts.error || stuckDocs.error || pending.error) return null;
    const oldest = (pending.data?.[0] as { created_at?: string } | undefined)?.created_at;
    return {
      failedLastHour: (failures.count ?? 0) + (failedAttempts.count ?? 0) + (deadJobs.error ? 0 : (deadJobs.count ?? 0)),
      staleLeases: (staleAttempts.count ?? 0) + (expiredJobs.error ? 0 : (expiredJobs.count ?? 0)),
      stuckDocuments: stuckDocs.count ?? 0,
      oldestPendingMinutes: oldest ? Math.max(0, (now.getTime() - Date.parse(oldest)) / 60_000) : null,
    };
  } catch {
    return null;
  }
}
