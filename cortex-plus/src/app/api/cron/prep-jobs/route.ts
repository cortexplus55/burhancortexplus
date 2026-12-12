import { NextResponse } from "next/server";
import { cronDenied } from "@/lib/security/security-event";
import { cronAuthorized } from "@/lib/notifications/cron-auth";
import { createServiceClient } from "@/lib/supabase/server";
import { runPrepJobs } from "@/lib/learning/prep-jobs";
import { PREP_JOB_HANDLERS } from "@/lib/learning/prep-job-handlers";

/**
 * Hazırlık Motoru Aşama 1 (12 Aralık 2026): kalıcı iş kuyruğunun dakikalık işçisi. Önce süresi dolan kiraları geri
 * alır, sonra sırası gelen işleri koşar. Yalnız `Authorization: Bearer $CRON_SECRET`; anahtarsız 401. Bayrak
 * (`prep_engine_jobs`) kapalıyken kuyruğa iş yazılmaz, işçi boş tur atar; göç yoksa hiçbir şey yapmaz.
 */
export const dynamic = "force-dynamic";
export const maxDuration = 300;

async function handle(request: Request) {
  if (!cronAuthorized(request)) return cronDenied(request, "cron-prep-jobs");
  const summary = await runPrepJobs(createServiceClient(), PREP_JOB_HANDLERS);
  return NextResponse.json({ ok: true, ...summary }, { headers: { "Cache-Control": "no-store" } });
}

export const GET = handle;
export const POST = handle;
