import { NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse, withUser } from "@/lib/api/guards";
import { MEMORY_FIELD, STYLES, readLessonMemory } from "@/lib/tutor/realtime/lesson-memory";

const schema = z.object({ style: z.enum(STYLES), resume: z.boolean() }).strict().nullable();
const headers = { "Cache-Control": "no-store" };

export async function GET(request: Request) {
  const guard = await withUser(request, { scope: "voice-preferences", limit: 60 });
  if (!guard.ok) return guard.response;
  return NextResponse.json({ memory: readLessonMemory(guard.ctx.userMetadata) }, { headers });
}

export async function PATCH(request: Request) {
  const guard = await withUser(request, { scope: "voice-preferences", limit: 15 });
  if (!guard.ok) return guard.response;
  const parsed = schema.safeParse(await request.json().catch(() => undefined));
  if (!parsed.success) return errorResponse(400, "invalid_input");
  const { error } = await guard.ctx.supabase.auth.updateUser({ data: { [MEMORY_FIELD]: parsed.data } });
  if (error) return errorResponse(503, "unavailable");
  return NextResponse.json({ memory: parsed.data }, { headers });
}
