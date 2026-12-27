import { HISTORY_FIELD, readConsent } from "@/lib/tutor/realtime/retention";
import { NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse, withUser } from "@/lib/api/guards";
import { MEMORY_FIELD, STYLES, readLessonMemory } from "@/lib/tutor/realtime/lesson-memory";

const schema = z.object({ style: z.enum(STYLES), resume: z.boolean() }).strict().nullable();
const headers = { "Cache-Control": "no-store" };

export async function GET(request: Request) {
  const guard = await withUser(request, { scope: "voice-preferences", limit: 60 });
  if (!guard.ok) return guard.response;
  const { transcript, board } = readConsent(guard.ctx.userMetadata);
  return NextResponse.json({ memory: readLessonMemory(guard.ctx.userMetadata), history:{ transcript, board } }, { headers });
}

export async function PATCH(request: Request) {
  const guard = await withUser(request, { scope: "voice-preferences", limit: 15 });
  if (!guard.ok) return guard.response;
  const body: unknown = await request.json().catch(() => undefined);
  const retention = z.object({
    history: z.object({ transcript:z.boolean(), board:z.boolean() }).strict(),
    clearMemory:z.literal(true).optional(),
  }).strict().safeParse(body);
  if (retention.success) {
    const { history, clearMemory } = retention.data;
    const { error } = await guard.ctx.supabase.auth.updateUser({ data:{
      [HISTORY_FIELD]: { ...history, revision:crypto.randomUUID() },
      ...(clearMemory ? { [MEMORY_FIELD]: null } : {}),
    } });
    if (error) return errorResponse(503, "unavailable");
    return NextResponse.json({ history }, { headers });
  }
  const parsed = schema.safeParse(body);
  if (!parsed.success) return errorResponse(400, "invalid_input");
  const { error } = await guard.ctx.supabase.auth.updateUser({ data: { [MEMORY_FIELD]: parsed.data } });
  if (error) return errorResponse(503, "unavailable");
  return NextResponse.json({ memory: parsed.data }, { headers });
}
