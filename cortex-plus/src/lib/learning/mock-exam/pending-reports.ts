import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

/** İnceleme bilgisi okunamazsa puan ve soru gösterilir, eksik konu çıkarımı bekler. */
export async function unresolvedExamReports(service: SupabaseClient, userId: string, examId: string): Promise<Set<string> | null> {
  const { data, error } = await service.from("question_reports").select("question_ref")
    .eq("user_id", userId).eq("source", "mock").eq("target_id", examId).eq("verdict", "pending");
  if (error || !data) return null;
  return new Set(data.map(row => String(row.question_ref)));
}
