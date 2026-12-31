import { errorResponse } from "@/lib/api/guards";
import { outcomeResponse, realtimeGuard, routeDeps } from "@/lib/tutor/realtime/route-guard";
import { authorizeVoiceReply, loadVoiceTurnState } from "@/lib/tutor/realtime/session";
import { voiceTutorNotes } from "@/lib/tutor/realtime/voice-tutor-notes";
import { voiceTurnDeps } from "@/lib/tutor/realtime/voice-turn-deps";
import { parseVoiceTurnForm } from "@/lib/tutor/realtime/voice-turn-request";
import { voiceTurnStream } from "@/lib/tutor/realtime/voice-turn-response";
import { isFeatureEnabled } from "@/lib/admin/feature-flags";
import { PREP_STATION_CONTEXT_FLAG } from "@/lib/learning/station-context";

/** Bir söz: yazıya döküm + (gerekirse) araştırma + akışlı cevap + cümle cümle ses. */
export const maxDuration = 60;

/**
 * Canlı sesli öğretmenin bir sözü (yazı tabanlı ses motoru, 4 Aralık 2026). Gövde multipart (`voice-turn-request.ts`);
 * cevap NDJSON akışı (`VoiceTurnEvent`). Etkin sayaçta açık oturumla önce yalnız yazıya döküm yapılır.
 * Gerçek soruda üretimden önce bakiye ve sınır, ilk yanıtı vermeden önce dakika ödemesi doğrulanır.
 * Oynatma süresi /activity, eski sekmeler /connected ve /tick ile izlenir. İstemci isteği
 * keserse (araya girme, Durdur) model, arama ve seslendirme istekleri de kesilir. Dakikada 40, günde 3000.
 */
export async function POST(request: Request) {
  const guard = await realtimeGuard(request, { scope: "tutor-realtime-turn", limit: 40, dailyLimit: 3000 });
  if (!guard.ok) return guard.response;
  const form = await request.formData().catch(() => null);
  if (!form) return errorResponse(400, "invalid_input");
  const parsed = parseVoiceTurnForm(form);
  if (!parsed.ok) return errorResponse(400, "invalid_input");
  const { userId, service } = guard.ctx;
  const ledger = routeDeps();
  const { sessionId, metered, kind } = parsed.value;
  const session = await loadVoiceTurnState(ledger, {
    userId, sessionId, purpose: kind === "greeting" ? "greeting" : metered ? "listen" : "reply",
  });
  if (!session.ok) return outcomeResponse(session.outcome);
  // A4 eki (bayrak prep_station_context): web aramasına yalnız konu gider.
  const topicOnlySearch = await isFeatureEnabled(service, PREP_STATION_CONTEXT_FLAG, userId).catch(() => false);
  const { deps, flushUsage } = voiceTurnDeps(service, userId, { topicOnlySearch, session: session.state });
  deps.teachingCue = voiceTutorNotes(guard.ctx);
  if (metered) deps.authorizeReply = (signal, phase) => authorizeVoiceReply(service, ledger, userId, sessionId, signal, phase);
  return voiceTurnStream({ body: parsed.value, state: session.state, deps, flushUsage, requestSignal: request.signal });
}
