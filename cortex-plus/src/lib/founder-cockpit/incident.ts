import "server-only";
import { audioIncidentKey } from "./audio-incident";
import type { SupabaseClient } from "@supabase/supabase-js";
import { sendPushToUser } from "@/lib/notifications/push";
import { SOFT_FAILURE_REASONS } from "@/lib/admin/failure-labels";
import type { AlertCandidate } from "./alerts";

// An operations address is not necessarily a user account. Never send
// operational details to a student, a former founder or a generic inbox.
export async function notifyFounderDevice(service: SupabaseClient, email: string, resolved = false) {
  try {
    const user = await service.rpc("admin_user_id_by_email", { p_email: email });
    if (user.error || typeof user.data !== "string") return false;
    const role = await service.rpc("is_founder", { uid: user.data });
    if (role.error || role.data !== true) return false;
    const result = await sendPushToUser(service, user.data, {
      title: resolved ? "Kritik sorun düzeldi" : "Kritik sistem uyarısı",
      body: "Ayrıntılar için kurucu kokpitini aç.",
      actionUrl: "/admin/kokpit", essential: true, kind: "founder_health",
    });
    return result.delivered > 0;
  } catch {
    return false;
  }
}

// Report an observed count, never equate all students with affected students.
// Incomplete or anonymous rows make the exact count unavailable.
export async function incidentImpact(service: SupabaseClient, item: AlertCandidate, now: Date) {
  if (item.kind !== "health" || item.key === audioIncidentKey) return item;
  const payment = item.key === "health:payments";
  const lesson = item.key === "health:prep" || item.key.startsWith("health:openai_");
  let detail = "Etkilenen kişi sayısı doğrulanamadı.";
  if (payment || lesson) {
    try {
      const query = service.from(payment ? "payments" : "lesson_generation_failures")
        .select("user_id", { count: "exact" })
        .gte("created_at", new Date(now.getTime() - 900_000).toISOString())
        .lte("created_at", now.toISOString());
      const result = await (payment ? query.eq("status", "failed") :
        query.not("reason", "in", "(" + [...SOFT_FAILURE_REASONS].join(",") + ")")).limit(1000);
      if (!result.error && result.data && result.count === result.data.length && result.data.every(row => !!row.user_id)) {
        const total = new Set(result.data.map(row => row.user_id)).size;
        detail = "Son 15 dakikada " + (payment ? "ödeme" : "ders üretimi") + " hatası alan farklı öğrenci sayısı " + total + ".";
      }
    } catch {
      // The original alert still goes out when its own data source is down.
    }
  }
  return { ...item, impact: detail + " " + item.impact };
}
