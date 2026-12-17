import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { isFeatureEnabled } from "@/lib/admin/feature-flags";
import { PRIVACY_V2_FLAG } from "@/lib/legal/privacy-flag";

/*
  Saklama süresi turu (G7, 17 Aralık 2026). Günlük bakımın içinde (`subscription-renewal`; yeni cron yok), bayrak
  `privacy_v2` açıkken. Süresi dolan kayıtlar silinir; KVKK aydınlatma metninin "Ne kadar saklıyoruz" bölümü aynı
  süreleri yazar (`RETENTION_DAYS`).

  Kapsam bilerek dar: ödeme, denetim ve onay kayıtları yasal saklama için durur; hesap silme kalıntılarını
  `processPendingDeletionRequests` her gün yeniden dener. Silinen hesapların kötüye kullanım kayıtları da (kullanıcısı
  boşalmış satırlar) aynı süreyle gider.
*/

export const RETENTION_DAYS = {
  /** Kötüye kullanım ve güvenlik olayları (IP özeti, kapsam). */
  abuseEvents: 180,
  /** İçerik üretim hatası kayıtları (yönetim teşhisi). */
  generationFailures: 180,
} as const;

const RETENTION_TABLES: { table: string; days: number }[] = [
  { table: "abuse_events", days: RETENTION_DAYS.abuseEvents },
  { table: "lesson_generation_failures", days: RETENTION_DAYS.generationFailures },
];

export type RetentionSummary = { ran: boolean; deleted: Record<string, number | "error"> };

export async function runRetentionSweep(service: SupabaseClient, now: Date = new Date()): Promise<RetentionSummary> {
  if (!(await isFeatureEnabled(service, PRIVACY_V2_FLAG, null))) return { ran: false, deleted: {} };
  const deleted: RetentionSummary["deleted"] = {};
  for (const { table, days } of RETENTION_TABLES) {
    const cutoff = new Date(now.getTime() - days * 86_400_000).toISOString();
    try {
      const { count, error } = await service.from(table).delete({ count: "exact" }).lt("created_at", cutoff);
      deleted[table] = error ? "error" : (count ?? 0);
    } catch {
      deleted[table] = "error";
    }
  }
  return { ran: true, deleted };
}
