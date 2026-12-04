import "server-only";
import { after, NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { buildVoiceInstructions, voiceGreeting } from "@/lib/tutor/realtime-instructions";
import { REALTIME_VOICE_IDS, type RealtimeVoiceId } from "@/lib/tutor/realtime/config";
import { defaultRealtimeDeps, type RealtimeDeps } from "@/lib/tutor/realtime/session";
import { memoryStore, type RealtimeStore } from "@/lib/tutor/realtime/store";
import type { UsageRow } from "@/lib/tutor/realtime/voice-turn";
import { voiceTurnDeps } from "@/lib/tutor/realtime/voice-turn-deps";

/*
  Yalnız yerel deneme fikstürü (21 Kasım 2026): oturumlu öğrenci olmadan canlı bağlantıyı denemek için. Aynı oturum
  kodunu (`session.ts`) ve aynı talimat kurucusunu koşar; kimlik, kredi ve veritabanı kısmını atlar (sahte öğrenci,
  bellekte durum, kredi ayırma yok, sohbete yazım yok). ÜRETİMDE KAPALI: E2E_FIXTURE=1 ve NODE_ENV / VERCEL_ENV
  "production" değilken açılır; aksi hâlde uçlar 404 (bekçi test).
*/

export const FIXTURE_USER_ID = "00000000-0000-4000-8000-0000000000e2";

export function realtimeFixtureEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return env.E2E_FIXTURE === "1" && env.NODE_ENV !== "production" && env.VERCEL_ENV !== "production";
}

export function fixtureNotFound(): NextResponse {
  return NextResponse.json({ error: "not_found" }, { status: 404 });
}

type FixtureLog = { at: string; sessionId: string | null; usage: UsageRow | null; messages: number };

type FixtureGlobal = { store: RealtimeStore; log: FixtureLog[] };
const holder = globalThis as unknown as { __cxRealtimeFixture?: FixtureGlobal };

function shared(): FixtureGlobal {
  if (!holder.__cxRealtimeFixture) holder.__cxRealtimeFixture = { store: memoryStore(), log: [] };
  return holder.__cxRealtimeFixture;
}

export function fixtureLog(): FixtureLog[] {
  return shared().log;
}

/**
 * Fikstür yolu: "paid" (kredisi yeten öğrenci), "broke" (bakiye bir dakikaya yetmiyor: açılış 402) ya da ses
 * karşılaştırması için "paid-cedar" (yalnız seçilebilen sesler). Merkezi Kredi (3 Aralık 2026): ücretsiz deneme yolu kalktı.
 */
export type FixtureAccess = "paid" | "broke";

export function parseFixtureAccess(param: string): { access: FixtureAccess; voice: RealtimeVoiceId | null } | null {
  const [access, voice] = param.split("-");
  if (access !== "paid" && access !== "broke") return null;
  if (voice && !(REALTIME_VOICE_IDS as readonly string[]).includes(voice)) return null;
  return { access, voice: (voice as RealtimeVoiceId | undefined) ?? null };
}

export function fixtureDeps(access: FixtureAccess): RealtimeDeps {
  const state = shared();
  const balance = access === "broke" ? 10 : 1000;
  return defaultRealtimeDeps({
    store: state.store,
    schedule: (task) => after(task),
    access: async () => ({ kind: "paid" }),
    balance: async () => balance,
    charge: async () => ({
      ok: true,
      alreadyProcessed: false,
      charged: 15,
      exempt: false,
      fromPeriod: 15,
      fromBonus: 0,
      balance: balance - 15,
    }),
    refund: async () => ({ ok: true, refunded: 15 }),
    loadContext: async () => ({
      instructions: "",
      voiceInstructions: buildVoiceInstructions({ prep: null, mood: null }),
      greeting: voiceGreeting(null),
      seedHistory: [],
      conversationId: null,
      prepId: null,
    }),
    saveConversation: async (_service, input) => {
      state.log.push({ at: new Date().toISOString(), sessionId: null, usage: null, messages: input.messages.length });
      return null;
    },
    recordUsage: async () => undefined,
  });
}

/** Tur bağımlılıkları: gerçek OpenAI (yerel anahtar), öğrenci belgesi yok, gider satırı fikstür kaydına. */
export function fixtureTurnDeps() {
  const state = shared();
  return voiceTurnDeps(FIXTURE_SERVICE, FIXTURE_USER_ID, {
    documents: false,
    record: async (row) => {
      state.log.push({ at: new Date().toISOString(), sessionId: null, usage: row, messages: 0 });
      console.info("voice_fixture_usage", row);
    },
  });
}

/** Fikstürde veritabanı istemcisi kullanılmaz; sahte nesne bağımlılıklara iletilir. */
export const FIXTURE_SERVICE = {} as SupabaseClient;
