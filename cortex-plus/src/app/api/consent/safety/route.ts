import { NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse, withUser } from "@/lib/api/guards";
import { loadSafetyConsent, recordSafetyConsent } from "@/lib/legal/safety-consent";

export const dynamic = "force-dynamic";

/** Güvenlik kaydı için açık rıza: Ayarlar kartı okur ve değiştirir (17 Aralık 2026). */
export async function GET(request: Request) {
  const guard = await withUser(request, { scope: "consent-safety", limit: 60 });
  if (!guard.ok) return guard.response;
  const state = await loadSafetyConsent(guard.ctx.service, guard.ctx.userId);
  if (!state) return errorResponse(503, "unavailable");
  return NextResponse.json({ state }, { headers: { "Cache-Control": "no-store" } });
}

const bodySchema = z.object({ granted: z.boolean() });

export async function POST(request: Request) {
  const guard = await withUser(request, { scope: "consent-safety", limit: 20 });
  if (!guard.ok) return guard.response;
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return errorResponse(400, "invalid_input");
  const ok = await recordSafetyConsent(guard.ctx.service, {
    userId: guard.ctx.userId,
    granted: parsed.data.granted,
    ip: request.headers.get("x-forwarded-for") ?? request.headers.get("x-real-ip"),
  });
  if (!ok) return errorResponse(500, "save_failed");
  return NextResponse.json({ ok: true, state: parsed.data.granted ? "granted" : "refused" });
}
