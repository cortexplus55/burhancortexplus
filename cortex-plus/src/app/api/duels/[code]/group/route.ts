import { z } from "zod";
import { guestLimit } from "@/lib/api/guards";
import { createClient, createServiceClient } from "@/lib/supabase/server";
import { groupCommand, groupRequest } from "@/lib/learning/duel-workspace";

const input = z.object({ viewerId: z.string().uuid(), command: groupCommand }).strict();
function json(body: object, status: number) {
  return Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}

export async function POST(request: Request, context: { params: Promise<{ code: string }> }) {
  const { code } = await context.params;
  const unavailable = () => json({ error: "not_available" }, 404);
  if (!/^[a-z0-9]{6,16}$/.test(code)) return unavailable();
  if (request.headers.get("content-type")?.split(";")[0].trim() !== "application/json") {
    return json({ error: "invalid_input" }, 400);
  }
  try {
    const { data: { user } } = await (await createClient()).auth.getUser();
    if (!user) return json({ error: "auth_required" }, 401);
    const limited = await guestLimit(request, { scope: "duel-group", subject: "u:" + user.id, limit: 60 });
    if (limited) return limited;
    const parsed = input.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return json({ error: "invalid_input" }, 400);
    if (user.id !== parsed.data.viewerId) return unavailable();
    const db = createServiceClient();
    const { data, error } = await db.from("prep_duels").select("id,creator_id,exam_prep_id,questions")
      .eq("share_code", code).maybeSingle();
    if (error) throw new Error("duel_unavailable");
    if (!data) return unavailable();
    const result = await groupRequest(db, data, user.id, parsed.data.command);
    return json(result.body, result.status);
  } catch {
    return json({ error: "group_unavailable" }, 503);
  }
}
