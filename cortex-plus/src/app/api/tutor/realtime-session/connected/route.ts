import { errorResponse } from "@/lib/api/guards";
import { outcomeResponse, readJson, realtimeGuard, routeDeps } from "@/lib/tutor/realtime/route-guard";
import { connectRealtimeSession, connectedBodySchema } from "@/lib/tutor/realtime/session";

/** Yanıttan sonraki bekçi ücretli görüşmede 75 sn, iki dakikalık hediyede 135 sn bekler. */
export const maxDuration = 180;

/**
 * Oturum hazır (Merkezi Kredi, 3 Aralık 2026): istemci mikrofon izni ve söz yakalayıcı kurulunca bildirir;
 * ilk dakikanın 15 Kredisi şimdi düşer (açılışta değil). Bakiye yetmezse görüşme kapanır, 402 `INSUFFICIENT_CREDITS`.
 * Aynı bildirim ikinci kez kesmez. Dakikada 20.
 */
export async function POST(request: Request) {
  const guard = await realtimeGuard(request, { scope: "tutor-realtime-connected", limit: 20, dailyLimit: 400 });
  if (!guard.ok) return guard.response;
  const parsed = connectedBodySchema.safeParse(await readJson(request));
  if (!parsed.success) return errorResponse(400, "invalid_input");
  const { userId, service } = guard.ctx;
  return outcomeResponse(await connectRealtimeSession(service, routeDeps(), { userId, body: parsed.data }));
}
