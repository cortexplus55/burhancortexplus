import { z } from "zod";
import { deviceConsent } from "@/lib/tutor/realtime/device-consent";
import { NextResponse } from "next/server";
import { withUser, errorResponse } from "@/lib/api/guards";
import { HISTORY_FIELD } from "@/lib/tutor/realtime/retention";

const marker = JSON.stringify([{ kind:HISTORY_FIELD }]);
const restore = z.object({conversation:z.string().uuid(),voice:z.string().uuid().nullable()}).strict();
const headers = { "Cache-Control":"private, no-store" };

export async function GET(request: Request) {
  const guard = await withUser(request, { scope:"voice-history-read", limit:40 });
  if (!guard.ok) return guard.response;
  const { userId,service } = guard.ctx;
  const raw = new URL(request.url).searchParams.get("page") ?? "0";
  if (!/^\d{1,5}$/.test(raw)) return errorResponse(400,"invalid_input");
  const valid = await deviceConsent(guard.ctx, request);
  if (!valid) return errorResponse(409,"unavailable");
  const offset = Number(raw) * 50;
  const { data,error } = await service.from("messages")
    .select("role,content,created_at,conversations!inner(id)")
    .eq("user_id",userId).eq("conversations.user_id",userId).is("conversations.deleted_at",null)
    .contains("citations",marker).order("created_at",{ ascending:false }).order("id",{ ascending:false })
    .range(offset,offset + 50);
  if (error || !data) return errorResponse(503,"unavailable");
  if (!await deviceConsent(guard.ctx, request)) return errorResponse(409,"unavailable");
  return NextResponse.json({ revision:valid.revision, rows:data.slice(0,50).map(({role,content,created_at}) => ({role,content,created_at})),
    more:data.length > 50 }, {headers});
}

export async function DELETE(request: Request) {
  const guard = await withUser(request, { scope:"voice-history-delete", limit:3 });
  if (!guard.ok) return guard.response;
  const body = await request.json().catch(() => null);
  if (body?.confirm !== "delete_voice_history") return errorResponse(400,"invalid_input");
  const current = await deviceConsent(guard.ctx, request, {action:"erase"});
  if (!current) return errorResponse(409,"unavailable");
  return NextResponse.json({ ok:true, revision:current.revision }, {headers});
}

// A restored browser page can outlive the session or an erasure on another
// device. Check only the conversation and one persisted voice marker via RLS.
// No message body, access token or history identifier goes into a URL.
export async function POST(request: Request) {
  const guard = await withUser(request, {scope:"lesson-return",limit:40});
  if (!guard.ok) return guard.response;
  const body = await request.json().catch(() => null);
  const parsed = restore.safeParse(body);
  if (!parsed.success) return errorResponse(400,"invalid_input");
  const {supabase,userId} = guard.ctx;
  const {conversation,voice} = parsed.data;
  const owned = await supabase.from("conversations").select("id").eq("id",conversation)
    .eq("user_id",userId).is("deleted_at",null).maybeSingle();
  if (owned.error) return errorResponse(503,"unavailable");
  if (owned.data?.id !== conversation) return errorResponse(403,"unavailable");
  if (!voice) return NextResponse.json({voice:false},{headers});
  const message = await supabase.from("messages").select("id").eq("id",voice)
    .eq("conversation_id",conversation).eq("user_id",userId).contains("citations",marker).maybeSingle();
  if (message.error) return errorResponse(503,"unavailable");
  return NextResponse.json({voice:message.data?.id === voice},{headers});
}
