import { upgradeWebSocket } from "@vercel/functions";
import { isFeatureEnabled } from "@/lib/admin/feature-flags";
import { PREP_STATION_CONTEXT_FLAG } from "@/lib/learning/station-context";
import { serveLiveVoice } from "@/lib/tutor/realtime/live-voice-server";
import { realtimeGuard, routeDeps } from "@/lib/tutor/realtime/route-guard";
import { authorizeVoiceReply, loadVoiceTurnState } from "@/lib/tutor/realtime/session";
import { voiceTutorNotes } from "@/lib/tutor/realtime/voice-tutor-notes";
import { voiceTurnDeps } from "@/lib/tutor/realtime/voice-turn-deps";

export const runtime = "nodejs";
export const maxDuration = 130;

// Browser WebSockets carry cookies. Never upgrade a cross-origin request.
// Keep the same account, feature and rate checks as the file-based path.
export async function GET(request: Request) {
  const origin = request.headers.get("origin");
  if (!origin || origin !== "https://" + request.headers.get("host")) {
    return new Response(null, { status: 403 });
  }
  const guard = await realtimeGuard(request, { scope: "tutor-realtime-turn", limit: 40, dailyLimit: 3000 });
  if (!guard.ok) return guard.response;
  const { service, userId } = guard.ctx;
  const deps = routeDeps();
  return upgradeWebSocket(peer => serveLiveVoice(peer, {
    authorizeReply: (sessionId, signal, phase) => authorizeVoiceReply(service, deps, userId, sessionId, signal, phase),
    async session(sessionId, purpose) {
      const result = await loadVoiceTurnState(deps, { userId, sessionId, purpose });
      return result.ok ? result.state : null;
    },
    async engine(session) {
      const topicOnlySearch = await isFeatureEnabled(service, PREP_STATION_CONTEXT_FLAG, userId).catch(() => false);
      const turn = voiceTurnDeps(service, userId, { topicOnlySearch, session });
      turn.deps.teachingCue = voiceTutorNotes(guard.ctx);
      return turn;
    },
  }), { maxPayload: 80_000 });
}
