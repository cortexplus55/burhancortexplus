import { deviceConsent } from "@/lib/tutor/realtime/device-consent";
import { NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse, withUser } from "@/lib/api/guards";
import { MEMORY_FIELD, STYLES, readLessonMemory } from "@/lib/tutor/realtime/lesson-memory";

const schema = z.object({ style: z.enum(STYLES), resume: z.boolean() }).strict().nullable();
const headers = { "Cache-Control": "private, no-store" };

export async function GET(request: Request) {
  const guard = await withUser(request, { scope: "voice-preferences-read", limit: 60 });
  if (!guard.ok) return guard.response;
  const current = await deviceConsent(guard.ctx);
  if (!current) return errorResponse(403, "unavailable");
  const { transcript, board, revision } = current;
  return NextResponse.json({ memory: readLessonMemory(guard.ctx.userMetadata), revision, history:{ transcript, board } }, { headers });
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
    const current = await deviceConsent(guard.ctx, request, {action:"write", next:history});
    if (!current) return errorResponse(409, "unavailable");
    if (clearMemory) {
      const {error} = await guard.ctx.supabase.auth.updateUser({data:{[MEMORY_FIELD]:null}});
      if (error) return errorResponse(503, "unavailable");
    }
    return NextResponse.json({ history, revision:current.revision }, { headers });
  }
  const parsed = schema.safeParse(body);
  if (!parsed.success) return errorResponse(400, "invalid_input");
  if (!await deviceConsent(guard.ctx, request)) return errorResponse(409, "unavailable");
  const { error } = await guard.ctx.supabase.auth.updateUser({ data: { [MEMORY_FIELD]: parsed.data } });
  if (error) return errorResponse(503, "unavailable");
  return NextResponse.json({ memory: parsed.data }, { headers });
}
