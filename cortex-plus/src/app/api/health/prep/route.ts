import { NextResponse } from "next/server";
import { cronDenied } from "@/lib/security/security-event";
import { cronAuthorized } from "@/lib/notifications/cron-auth";
import { createServiceClient } from "@/lib/supabase/server";
import { loadPrepHealthStats } from "@/lib/learning/prep-health-load";
import { evaluatePrepHealth } from "@/lib/learning/prep-health";

/**
 * Hazırlık hattının sağlığı (12 Aralık 2026, Hazırlık Motoru Aşama 0): son 1 saatte başarısız iş sayısı, 10 dakikadan
 * uzun süren kiralar (takılı yazım ve belge okuması), en eski bekleyen adım. Yalnız `Authorization: Bearer $CRON_SECRET`
 * ile; anahtarsız 401. Yalnız sayı döner, öğrenci verisi yok. Kurucu sağlık kontrolü aynı ölçüyü 15 dakikada bir okur.
 */
export const dynamic = "force-dynamic";
export const maxDuration = 30;

export async function GET(request: Request) {
  if (!cronAuthorized(request)) return cronDenied(request, "health-prep");
  const stats = await loadPrepHealthStats(createServiceClient());
  const check = evaluatePrepHealth(stats);
  return NextResponse.json(
    { ok: check.level !== "critical" && stats !== null, level: check.level, summary: check.summary, stats },
    { status: stats ? 200 : 503, headers: { "Cache-Control": "no-store" } },
  );
}
