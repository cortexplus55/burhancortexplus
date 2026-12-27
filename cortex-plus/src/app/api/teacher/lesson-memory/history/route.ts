import { NextResponse } from "next/server";
import { withUser, errorResponse } from "@/lib/api/guards";
import { HISTORY_FIELD } from "@/lib/tutor/realtime/retention";

const marker = JSON.stringify([{ kind:HISTORY_FIELD }]);
const headers = { "Cache-Control":"private, no-store" };

export async function GET(request: Request) {
  const guard = await withUser(request, { scope:"voice-history-read", limit:40 });
  if (!guard.ok) return guard.response;
  const { userId,service } = guard.ctx;
  const raw = new URL(request.url).searchParams.get("page") ?? "0";
  if (!/^\d{1,5}$/.test(raw)) return errorResponse(400,"invalid_input");
  const offset = Number(raw) * 50;
  const { data,error } = await service.from("messages")
    .select("role,content,created_at,conversations!inner(id)")
    .eq("user_id",userId).eq("conversations.user_id",userId).is("conversations.deleted_at",null)
    .contains("citations",marker).order("created_at",{ ascending:false }).order("id",{ ascending:false })
    .range(offset,offset + 50);
  if (error || !data) return errorResponse(503,"unavailable");
  return NextResponse.json({ rows:data.slice(0,50).map(({role,content,created_at}) => ({role,content,created_at})),
    more:data.length > 50 }, {headers});
}

export async function DELETE(request: Request) {
  const guard = await withUser(request, { scope:"voice-history-delete", limit:3 });
  if (!guard.ok) return guard.response;
  const { userId,service,supabase } = guard.ctx;
  const body = await request.json().catch(() => null);
  if (body?.confirm !== "delete_voice_history") return errorResponse(400,"invalid_input");
  // Invalidate the consent of still-open sessions before touching saved messages.
  const changed = await supabase.auth.updateUser({ data:{ [HISTORY_FIELD]:{
    revision:crypto.randomUUID(), transcript:false, board:false,
  } } });
  if (changed.error) return errorResponse(503,"unavailable");
  const { error } = await service.from("messages").delete().eq("user_id",userId).contains("citations",marker);
  if (error) return errorResponse(503,"unavailable");
  return NextResponse.json({ ok:true }, {headers});
}
