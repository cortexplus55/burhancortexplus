import { errorResponse } from "@/lib/api/guards";
import { outcomeResponse, readJson, realtimeGuard, routeDeps } from "@/lib/tutor/realtime/route-guard";
import { activityBodySchema, setRealtimeActivity } from "@/lib/tutor/realtime/session";

/** Yalnız "etkin" veya "bekle" bildirimi kabul edilir. Süre istemciden alınmaz. */
export async function POST(request: Request) {
  const guard = await realtimeGuard(request, { scope: "tutor-realtime-activity", limit: 120, dailyLimit: 9000 });
  if (!guard.ok) return guard.response;
  const parsed = activityBodySchema.safeParse(await readJson(request));
  if (!parsed.success) return errorResponse(400, "invalid_input");
  const { userId, service } = guard.ctx;
  return outcomeResponse(await setRealtimeActivity(service, routeDeps(), { userId, body: parsed.data }));
}
