import { errorResponse } from "@/lib/api/guards";
import { outcomeResponse, readJson, realtimeGuard, routeDeps } from "@/lib/tutor/realtime/route-guard";
import { connectRealtimeSession, connectedBodySchema } from "@/lib/tutor/realtime/session";

/** Bekçi (yanıttan sonra) ilk dakikanın bitiminden 15 sn sonrasına kadar uyur. */
export const maxDuration = 120;

/**
 * Bağlantı kuruldu (Merkezi Kredi, 3 Aralık 2026): istemci veri kanalı açılınca ya da öğretmenin sesi gelince bildirir;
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
