import { NextResponse } from "next/server";
import { z } from "zod";
import { withUser, errorResponse, type ApiContext } from "@/lib/api/guards";
import { cookies } from "next/headers";
import { sessionIdOf } from "@/lib/auth/account-security";
import { hasFreshAuth } from "@/lib/auth/account-security-server";
import { reauthMethodsFor } from "@/lib/auth/account-reauth";

const headers = { "Cache-Control":"private, no-store" };
const unavailable = () => NextResponse.json({ error:"Cihaz bilgileri doğrulanamadı. Sayfayı yenile." }, { status:503, headers });
async function actor(ctx: ApiContext) {
  const { data, error } = await ctx.supabase.auth.getClaims();
  if (error || !data?.claims || data.claims.sub !== ctx.userId) return null;
  const sessionId = sessionIdOf(data.claims);
  return sessionId ? { sessionId, claims: data.claims } : null;
}

export async function GET(request: Request) {
  const guard = await withUser(request, { scope: "student-devices", limit:20 });
  if (!guard.ok) return guard.response;
  const { userId,service } = guard.ctx;
  const current = await actor(guard.ctx);
  if (!current) return unavailable();
  const { data,error } = await service.rpc("student_devices",{ p_user:userId, p_actor:current.sessionId });
  if (error || !Array.isArray(data) || !data.some(row => row.current_device === true)) return unavailable();
  return NextResponse.json({ devices:data },{headers});
}

export async function PATCH(request: Request) {
  const guard = await withUser(request, { scope: "student-device-manage", limit:5 });
  if (!guard.ok) return guard.response;
  const body = z.object({ action:z.enum(["revoke","temporary"]), handle:z.string().uuid() }).strict()
    .safeParse(await request.json().catch(() => null));
  if (!body.success) return errorResponse(400,"invalid_input");
  const { userId,service } = guard.ctx;
  const current = await actor(guard.ctx);
  if (!current) return unavailable();
  if (body.data.action === "revoke" && !hasFreshAuth({ userId, claims: current.claims, cookies: await cookies() })) {
    const { data, error } = await guard.ctx.supabase.auth.getUser();
    if (error || data.user?.id !== userId) return unavailable();
    const methods = reauthMethodsFor(data.user);
    if (!methods.password && !methods.code) return unavailable();
    return NextResponse.json({ error: "reauth_required", methods }, { status: 403, headers });
  }
  const {data,error} = await service.rpc("manage_student_device",{
    p_user:userId, p_actor:current.sessionId, p_handle:body.data.handle, p_action:body.data.action,
  });
  if (error) return unavailable();
  if (data !== true) return NextResponse.json({ error:"Cihaz oturumu değişti. Listeyi yenile." },{status:409,headers});
  return NextResponse.json({ ok:true },{headers});
}
