import { z } from "zod";
import { guestLimit } from "@/lib/api/guards";
import { createClient, createServiceClient } from "@/lib/supabase/server";
import { loadDuelBoard } from "@/lib/learning/duel-board";
import { pairedResults, studyRequest, type StudyCommand } from "@/lib/learning/duel-group";

const command = z.union([
  z.object({ action: z.literal("invite") }).strict(),
  z.object({ action: z.literal("join"), invite: z.string().uuid() }).strict(),
  z.object({ action: z.enum(["study", "break", "stopped"]), revision: z.number().int().nonnegative() }).strict(),
]);
type Context = { params: Promise<{ code: string }> };

function json(body: object, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}

async function handle(request: Request, { params }: Context, change: boolean) {
  const { code } = await params;
  const unavailable = () => json({ error: "not_found" }, 404);
  if (!/^[a-z0-9]{6,16}$/.test(code)) return unavailable();
  try {
    const { data: { user } } = await (await createClient()).auth.getUser();
    if (!user) return json({ error: "auth_required" }, 401);
    const limited = await guestLimit(request, {
      scope: change ? "duel-study-change" : "duel-study-read", subject: "u:" + user.id, limit: change ? 20 : 60,
    });
    if (limited) return limited;
    let cmd: StudyCommand | undefined;
    if (change) {
      const parsed = command.safeParse(await request.json().catch(() => null));
      if (!parsed.success) return json({ error: "invalid_input" }, 400);
      cmd = parsed.data;
    }
    const service = createServiceClient();
    const { data: duel, error } = await service.from("prep_duels").select("id,creator_id,exam_prep_id")
      .eq("share_code", code).maybeSingle();
    if (error) throw new Error("duel_read_failed");
    if (!duel) return unavailable();
    if (!change && new URL(request.url).searchParams.get("board") === "1") {
      const pair = await pairedResults(service, duel, user.id);
      if (!pair) return unavailable();
      const board = await loadDuelBoard(service, duel, user.id, pair.audience);
      return json({ ...pair.clock, board });
    }
    const result = await studyRequest(service, duel, user.id, cmd);
    return result ? json(result) : unavailable();
  } catch {
    return json({ error: "study_unavailable" }, 503);
  }
}

export function GET(request: Request, context: Context) { return handle(request, context, false); }
export function POST(request: Request, context: Context) { return handle(request, context, true); }
