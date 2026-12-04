import { NextResponse } from "next/server";
import { cronAuthorized } from "@/lib/notifications/cron-auth";
import { cronDenied } from "@/lib/security/security-event";
import { createServiceClient } from "@/lib/supabase/server";
import { finalizeCompletedDeletions, processPendingDeletionRequests } from "@/lib/privacy/account-deletion";
import { processPendingDocumentDeletions } from "@/lib/privacy/document-deletion";

export const dynamic = "force-dynamic";


/** Bekleyen veri silme taleplerini işler (yedek; self-serve çoğu zaman anında biter). */
export async function GET(request: Request) {
  if (!cronAuthorized(request)) return cronDenied(request, "cron-data-deletion");

  const service = createServiceClient();
  try {
    const documents = await processPendingDocumentDeletions(service);
    const processed = await processPendingDeletionRequests(service);
    const finalized = await finalizeCompletedDeletions(service);
    return NextResponse.json({ ok: true, processed, documents, finalized });
  } catch {
    console.error("data_deletion_worker_failed");
    return NextResponse.json({ error: "deletion_worker_failed" }, { status: 503 });
  }
}
