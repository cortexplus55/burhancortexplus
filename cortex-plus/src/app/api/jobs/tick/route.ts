import { NextResponse } from "next/server";
import { cronAuthorized } from "@/lib/notifications/cron-auth";
import { cronDenied } from "@/lib/security/security-event";
import { createServiceClient } from "@/lib/supabase/server";
import { pumpDueGenerationJobs } from "@/lib/learning/mock-exam-durable";

export const dynamic = "force-dynamic";
export const maxDuration = 300;


/** Kira düşünce işi sürdürür. Üçüncü cron değil; günlük iş ve sekme kapanışı burayı çağırır. */
async function tick(request: Request) {
  if (!cronAuthorized(request)) return cronDenied(request, "jobs-tick", { ok: false });
  try {
    const pumped = await pumpDueGenerationJobs(createServiceClient());
    return NextResponse.json({ ok: true, pumped });
  } catch {
    return NextResponse.json({ ok: true, pumped: 0 });
  }
}

export async function GET(request: Request) {
  return tick(request);
}

export async function POST(request: Request) {
  return tick(request);
}
