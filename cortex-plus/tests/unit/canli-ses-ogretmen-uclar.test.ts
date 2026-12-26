import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextResponse } from "next/server";

vi.mock("server-only", () => ({}));

const state = vi.hoisted(() => ({ signedIn: true, flag: true, created: 0, turnLoads: 0, character: "", voice: "" }));

vi.mock("@/lib/api/guards", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api/guards")>()),
  withUser: vi.fn(async () =>
    state.signedIn
      ? { ok: true, ctx: { userId: "u-1", userMetadata: { teacher_character: state.character }, service: {}, email: null, isAdmin: false, supabase: {} } }
      : { ok: false, response: NextResponse.json({ error: "Giriş yapmalısın." }, { status: 401 }) },
  ),
}));
vi.mock("@/lib/admin/feature-flags", () => ({ isFeatureEnabled: vi.fn(async () => state.flag) }));
vi.mock("@/lib/tutor/realtime/session", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/tutor/realtime/session")>();
  return {
    ...actual,
    createVoiceSession: vi.fn(async (_service, _deps, input) => {
      state.voice = input.body.voice;
      state.created += 1;
      return { status: 200, body: { ok: true, sessionId: "s" } };
    }),
    loadVoiceTurnState: vi.fn(async () => {
      state.turnLoads += 1;
      return { ok: false, outcome: { status: 404, body: { ok: false, code: "session_gone", message: "x" } } };
    }),
  };
});

import { POST as createPOST } from "@/app/api/tutor/realtime-session/route";
import { POST as activityPOST } from "@/app/api/tutor/realtime-session/activity/route";
import { POST as tickPOST } from "@/app/api/tutor/realtime-session/tick/route";
import { POST as endPOST } from "@/app/api/tutor/realtime-session/end/route";
import { watchdogDueMs } from "@/lib/tutor/realtime/billing";
import { VOICE_GIFT_MINUTES } from "@/lib/tutor/realtime/voice-gift-rules";
import { maxDuration as connectedMaxDuration, POST as connectedPOST } from "@/app/api/tutor/realtime-session/connected/route";
import { POST as turnPOST } from "@/app/api/tutor/realtime-session/turn/route";

const request = (body: unknown) =>
  new Request("http://localhost/api/tutor/realtime-session", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

const turnRequest = (fields: Record<string, string | Blob>) => {
  const form = new FormData();
  for (const [key, value] of Object.entries(fields)) form.append(key, value);
  return new Request("http://localhost/api/tutor/realtime-session/turn", { method: "POST", body: form });
};

const SESSION = "00000000-0000-4000-8000-000000000001";

describe("canlı ses uçlarının kapısı", () => {
  beforeEach(() => {
    state.signedIn = true;
    state.flag = true;
    state.character = "";
    state.created = 0;
    state.turnLoads = 0;
  });

  it.each([["aras", "cedar"], ["bilge", "marin"], ["duru", "coral"]])(
    "hesap ayarı eski cihaz seçiminin önünde • %s", async (character, expected) => {
      state.character = character;
      for (const body of [{}, { voice: "cedar" }, { voice: "coral" }]) {
        expect((await createPOST(request(body))).status).toBe(200);
        expect(state.voice).toBe(expected);
      }
    });
  it("öğrencinin onayladığı ses hesaptakinden farklıysa oturum veya hediye açmadan seçim yenilenir", async () => {
    state.character = "bilge";
    const stale = await createPOST(request({ voice: "cedar", requireVoiceMatch: true, gift: true }));
    expect(stale.status).toBe(409);
    expect(await stale.json()).toMatchObject({ ok: false, code: "voice_changed", voice: "marin" });
    expect(state.created).toBe(0);
    const confirmed = await createPOST(request({ voice: "marin", requireVoiceMatch: true, gift: true }));
    expect(confirmed.status).toBe(200);
    expect(state.created).toBe(1);
    expect(state.voice).toBe("marin");
  });

  it("oturum yoksa 401", async () => {
    state.signedIn = false;
    expect((await createPOST(request({}))).status).toBe(401);
    expect((await tickPOST(request({}))).status).toBe(401);
    expect((await activityPOST(request({}))).status).toBe(401);
    expect((await endPOST(request({}))).status).toBe(401);
    expect((await connectedPOST(request({}))).status).toBe(401);
    expect((await turnPOST(turnRequest({ sessionId: SESSION, kind: "greeting" }))).status).toBe(401);
  });

  it("teacher.v2 bayrağı kapalıyken 404 (özellik görünmez)", async () => {
    state.flag = false;
    const response = await createPOST(request({}));
    expect(response.status).toBe(404);
    expect(state.created).toBe(0);
    expect((await tickPOST(request({ sessionId: SESSION, minute: 2 }))).status).toBe(404);
    expect((await activityPOST(request({ sessionId: SESSION, sequence: 1, active: true }))).status).toBe(404);
    expect((await endPOST(request({ sessionId: SESSION }))).status).toBe(404);
    expect((await connectedPOST(request({ sessionId: SESSION }))).status).toBe(404);
    expect((await turnPOST(turnRequest({ sessionId: SESSION, kind: "greeting" }))).status).toBe(404);
  });

  it("geçersiz gövde 400; geçerli gövde oturum akışına gider (SDP yok), önbelleğe alınmaz", async () => {
    expect((await createPOST(request({ voice: 5 }))).status).toBe(400);
    expect((await activityPOST(request({ sessionId: SESSION, sequence: 1, active: true, activeMs: 1 }))).status).toBe(400);
    expect((await createPOST(request({ speed: 9 }))).status).toBe(400);
    expect((await tickPOST(request({ sessionId: "x", minute: 2 }))).status).toBe(400);
    expect((await connectedPOST(request({ sessionId: "x" }))).status).toBe(400);
    const response = await createPOST(request({ conversationId: null, prepId: null, voice: "cedar", speed: 1.15 }));
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(state.created).toBe(1);
  });

  it("tur ucu: bozuk söz 400 (oturuma bakılmaz); geçerli söz oturum denetiminden geçer, oturum yoksa işlenmez", async () => {
    expect((await turnPOST(turnRequest({ sessionId: "x", kind: "speech" }))).status).toBe(400);
    // Sesi ya da önceki metni olmayan söz geçersiz.
    expect((await turnPOST(turnRequest({ sessionId: SESSION, kind: "speech" }))).status).toBe(400);
    expect(state.turnLoads).toBe(0);
    const audio = new Blob([new Uint8Array(200)], { type: "audio/wav" });
    const response = await turnPOST(turnRequest({ sessionId: SESSION, kind: "speech", audio }));
    expect(response.status).toBe(404);
    expect(state.turnLoads).toBe(1);
  });

  it("hız sınırı ve bekçinin süresi", () => {
    const create = readFileSync("src/app/api/tutor/realtime-session/route.ts", "utf8");
    expect(create).toContain('scope: "tutor-realtime-session", limit: 6');
    expect(create).toContain("export const maxDuration = 120;");
    expect(readFileSync("src/app/api/tutor/realtime-session/tick/route.ts", "utf8")).toContain("export const maxDuration = 120;");
    // /connected yanıtından sonra çalışan bekçi iki dakikalık hediyeyi de kapatabilmeli.
    const giftDueMs = watchdogDueMs({ startedAt: 0, connectedAt: 0, minutes: VOICE_GIFT_MINUTES });
    expect(connectedMaxDuration * 1_000).toBeGreaterThan(giftDueMs);
    const turn = readFileSync("src/app/api/tutor/realtime-session/turn/route.ts", "utf8");
    expect(turn).toContain('scope: "tutor-realtime-turn", limit: 40');
    expect(turn).toContain("export const maxDuration = 60;");
    const guard = readFileSync("src/lib/tutor/realtime/route-guard.ts", "utf8");
    expect(guard).toContain("isFeatureEnabled(guard.ctx.service, TEACHER_V2_FLAG, guard.ctx.userId)");
    expect(guard).toContain("after(task)");
  });

  it("istemci OpenAI'ye doğrudan istek atmaz (anahtar ve uç yalnız sunucuda); CSP değişmedi", () => {
    for (const file of [
      "src/lib/tutor/realtime/use-realtime-tutor.ts",
      "src/lib/tutor/realtime/voice-conversation.ts",
      "src/lib/tutor/realtime/voice-turn-client.ts",
      "src/lib/tutor/realtime/voice-playback.ts",
      "src/lib/tutor/realtime/voice-capture.ts",
    ]) {
      const source = readFileSync(file, "utf8");
      expect(source, file).not.toContain("api.openai.com");
      expect(source, file).not.toMatch(/OPENAI_API_KEY|client_secret|ephemeral/i);
    }
    expect(readFileSync("src/lib/security/csp.ts", "utf8")).not.toContain("api.openai.com");
  });
});
