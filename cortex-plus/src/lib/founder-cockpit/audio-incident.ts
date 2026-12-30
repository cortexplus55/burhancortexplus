import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { AlertCandidate } from "./alerts";

export const audioIncidentKey = "health:audio_refunds";

// Only charged audio requests have this evidence. Neither silence nor the
// model-list probe establishes recovery. Do not include student IDs in logs.
export async function audioEvidence(service: SupabaseClient, now: Date): Promise<{
  candidate?: AlertCandidate;
  successAt?: string;
}> {
  const since = now.getTime() - 15 * 60_000;
  const { data, count, error } = await service.from("credit_reservations")
    .select("user_id,status,created_at", { count: "exact" })
    .eq("action_code", "AUDIO_SYNTHESIZE")
    .gte("created_at", new Date(since).toISOString())
    .lte("created_at", now.toISOString()).limit(1000);
  if (error || !data?.length || count !== data.length) return {};
  const affected = new Set<string>();
  let lastSuccess = 0;
  for (const row of data) {
    const time = Date.parse(row.created_at);
    if (!row.user_id || !(time >= since && time <= now.getTime())) return {};
    if (row.status === "refunded") affected.add(row.user_id);
    else if (row.status === "committed") lastSuccess = Math.max(lastSuccess, time);
    else return {};
  }
  if (lastSuccess) return affected.size ? {} : { successAt: new Date(lastSuccess).toISOString() };
  if (affected.size < 3) return {};
  return { candidate: {
    key: audioIncidentKey, kind: "health", severity: "critical",
    title: "Seslendirme istekleri iade edildi",
    summary: "Son 15 dakikada seslendirme rezervasyonlarının tamamı iade edildi.",
    impact: "İade alan farklı öğrenci sayısı " + affected.size + ".",
    action: "Ses üretimini, depolamayı ve iade kayıtlarını kontrol et.",
  } };
}
