import { NextResponse } from "next/server";
import { NO_STORE, realtimeGuard } from "@/lib/tutor/realtime/route-guard";
import { resolveRealtimeAccess } from "@/lib/tutor/realtime/access";
import { voiceGiftStatus } from "@/lib/tutor/realtime/voice-gift";
import { VOICE_GIFT_SECONDS } from "@/lib/tutor/realtime/voice-gift-rules";

/**
 * "İlk 2 dakika hediye" rozeti (11 Aralık 2026, T-3): öğrencinin hakkı duruyor mu. Yalnız okur (hak bağlantıda,
 * /connected'da alınır). Kurucu ve yönetici zaten muaf: rozet yok. Okuma düşerse hak yok sayılır (rozet görünmez,
 * kredili yol bugünkü gibi). Dakikada 30.
 */
export async function GET(request: Request) {
  const guard = await realtimeGuard(request, { scope: "tutor-voice-gift", limit: 30, dailyLimit: 600 });
  if (!guard.ok) return guard.response;
  const { userId, service } = guard.ctx;
  const access = await resolveRealtimeAccess(service, userId).catch(() => ({ kind: "paid" as const }));
  if (access.kind === "founder") {
    return NextResponse.json({ eligible: false, seconds: VOICE_GIFT_SECONDS }, { headers: NO_STORE });
  }
  const status = await voiceGiftStatus(service, userId).catch(() => "unknown" as const);
  return NextResponse.json({ eligible: status === "eligible", seconds: VOICE_GIFT_SECONDS }, { headers: NO_STORE });
}
