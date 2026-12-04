import { NextResponse } from "next/server";
import { FIXTURE_USER_ID, fixtureDeps, fixtureNotFound, fixtureTurnDeps, parseFixtureAccess, realtimeFixtureEnabled } from "@/lib/tutor/realtime/fixture";
import { loadVoiceTurnState } from "@/lib/tutor/realtime/session";
import { parseVoiceTurnForm } from "@/lib/tutor/realtime/voice-turn-request";
import { voiceTurnStream } from "@/lib/tutor/realtime/voice-turn-response";

export const maxDuration = 60;

/** Yalnız yerel deneme fikstürü (E2E_FIXTURE=1, üretim dışı): bir söz, gerçek yazıya döküm / model / ses (yerel anahtar). */
export async function POST(request: Request, context: { params: Promise<{ access: string }> }) {
  if (!realtimeFixtureEnabled()) return fixtureNotFound();
  const fixture = parseFixtureAccess((await context.params).access);
  if (!fixture) return fixtureNotFound();
  const form = await request.formData().catch(() => null);
  const parsed = form ? parseVoiceTurnForm(form) : null;
  if (!parsed || !parsed.ok) return NextResponse.json({ error: "invalid_input" }, { status: 400 });
  const session = await loadVoiceTurnState(fixtureDeps(fixture.access), { userId: FIXTURE_USER_ID, sessionId: parsed.value.sessionId });
  if (!session.ok) return NextResponse.json(session.outcome.body, { status: session.outcome.status });
  const { deps, flushUsage } = fixtureTurnDeps();
  return voiceTurnStream({ body: parsed.value, state: session.state, deps, flushUsage, requestSignal: request.signal });
}
