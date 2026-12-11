import { NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse, withUser } from "@/lib/api/guards";
import { readNodeStage } from "@/lib/learning/node-stage";

/**
 * Bekleme ekranının gerçek aşaması (10 Aralık 2026, T-2): yalnız okur, yalnız öğrencinin kendi düğümü (anahtar
 * kullanıcı + düğüm). Kayıt yoksa `stage: null` (ekran ilk aşamada kalır).
 */
const query = z.object({ nodeId: z.string().uuid() });

export async function GET(request: Request) {
  const guard = await withUser(request, { scope: "exam-prep-node-stage", limit: 120 });
  if (!guard.ok) return guard.response;
  const parsed = query.safeParse({ nodeId: new URL(request.url).searchParams.get("nodeId") });
  if (!parsed.success) return errorResponse(400, "invalid_input");
  const record = await readNodeStage(guard.ctx.userId, parsed.data.nodeId);
  return NextResponse.json(
    record ? { stage: record.stage, pages: record.pages, documentFree: record.documentFree } : { stage: null },
    { headers: { "Cache-Control": "no-store" } },
  );
}
