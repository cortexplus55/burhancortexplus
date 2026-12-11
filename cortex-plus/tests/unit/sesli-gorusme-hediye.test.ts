import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";

vi.mock("server-only", () => ({}));

import {
  connectRealtimeSession,
  createVoiceSession,
  endRealtimeSession,
  loadVoiceTurnState,
  runRealtimeWatchdog,
  tickRealtimeSession,
  type GiftDeps,
  type MinuteChargeInput,
  type RealtimeDeps,
} from "@/lib/tutor/realtime/session";
import { memoryStore } from "@/lib/tutor/realtime/store";
import { REALTIME_MINUTE_CREDITS } from "@/lib/tutor/realtime/config";
import { chargedMinutes, coveredMinutes } from "@/lib/tutor/realtime/billing";
import {
  VOICE_GIFT_CAP_MESSAGE,
  VOICE_GIFT_DEFAULT_CAP,
  VOICE_GIFT_MINUTES,
  VOICE_GIFT_SECONDS,
  resolveVoiceGiftCap,
  voiceGiftClock,
  voiceGiftOver,
  type VoiceGiftStatus,
} from "@/lib/tutor/realtime/voice-gift-rules";
import { voiceCockpit } from "@/lib/admin/voice-cockpit-math";
import { cockpitWindows } from "@/lib/admin/cockpit-math";
import { runVoiceTurn, type VoiceTurnDeps, type VoiceTurnInput } from "@/lib/tutor/realtime/voice-turn";
import type { DeductResult } from "@/lib/credits/service";
import type { VoiceTurnEvent } from "@/lib/tutor/realtime/config";

/*
  T-3 (11 Aralık 2026): canlı sesli öğretmenin "İlk 2 dakika hediye"si ve akışlı seslendirme (sunucu). Hediye: hak
  bağlantıda alınır, hediye süresince kredi düşmez, üçüncü dakika onaysız kesilmez, ilk saniyelerdeki teknik kopmada hak
  geri verilir; SQL'de ikinci kez verilmez, aynı posta kutusu alamaz, tavan dolunca verilmez (PGlite).
*/

const USER = "11111111-1111-4111-8111-111111111111";
const service = {} as SupabaseClient;

function harness(options: { giftStatus?: VoiceGiftStatus; claim?: VoiceGiftStatus; balance?: number } = {}) {
  const clock = { now: 1_000_000 };
  const store = memoryStore();
  const charged: string[] = [];
  const released: string[] = [];
  const claims: string[] = [];
  let seq = 0;
  const gift: GiftDeps = {
    status: vi.fn(async () => options.giftStatus ?? "eligible"),
    claim: vi.fn(async (_s, input) => {
      claims.push(input.sessionId);
      return options.claim ?? "claimed";
    }),
    release: vi.fn(async (_s, input) => {
      released.push(input.sessionId);
      return true;
    }),
  };
  const deps: RealtimeDeps = {
    store,
    apiKey: "sk-test",
    now: () => clock.now,
    newId: () => {
      seq += 1;
      return `00000000-0000-4000-8000-${String(seq).padStart(12, "0")}`;
    },
    schedule: () => undefined,
    sleep: async (ms) => {
      clock.now += ms;
    },
    access: vi.fn(async () => ({ kind: "paid" as const })),
    balance: vi.fn(async () => options.balance ?? 0),
    charge: vi.fn(async (_s: SupabaseClient, input: MinuteChargeInput): Promise<DeductResult> => {
      charged.push(input.key);
      return {
        ok: true,
        alreadyProcessed: false,
        charged: REALTIME_MINUTE_CREDITS,
        exempt: false,
        fromPeriod: REALTIME_MINUTE_CREDITS,
        fromBonus: 0,
        balance: 100,
      };
    }),
    refund: vi.fn(async () => ({ ok: true, refunded: 0 })),
    loadContext: vi.fn(async (_s, _u, input) => ({
      instructions: "yönerge",
      conversationId: input.conversationId,
      prepId: input.prepId,
      seedHistory: [],
      greeting: "Merhaba!",
    })),
    saveConversation: vi.fn(async () => "conv-1"),
    gift,
  };
  return { deps, clock, store, charged, released, claims, gift };
}

type Harness = ReturnType<typeof harness>;
const open = (h: Harness, body: Record<string, unknown> = {}) => createVoiceSession(service, h.deps, { userId: USER, body: body as never });
const idOf = (outcome: Awaited<ReturnType<typeof open>>) => (outcome.body.ok ? outcome.body.sessionId : "");
const connect = (h: Harness, id: string) => connectRealtimeSession(service, h.deps, { userId: USER, body: { sessionId: id } });
const tick = (h: Harness, id: string, minute: number) => tickRealtimeSession(service, h.deps, { userId: USER, body: { sessionId: id, minute } });
const end = (h: Harness, id: string, reason: "user" | "disconnected" | "error" | "gift" = "user") =>
  endRealtimeSession(service, h.deps, { userId: USER, body: { sessionId: id, reason, connected: true, turns: [] } });

describe("hediye kuralları (saf)", () => {
  it("120 sn, iki dakika; tavan 1–5000 tam sayı, değilse 200", () => {
    expect(VOICE_GIFT_SECONDS).toBe(120);
    expect(VOICE_GIFT_MINUTES).toBe(2);
    expect(resolveVoiceGiftCap({ daily_cap: 50 })).toBe(50);
    expect(resolveVoiceGiftCap({ daily_cap: "75" })).toBe(75);
    for (const bad of [null, {}, { daily_cap: 0 }, { daily_cap: 1.5 }, { daily_cap: 9999 }, { daily_cap: "x" }]) {
      expect(resolveVoiceGiftCap(bad)).toBe(VOICE_GIFT_DEFAULT_CAP);
    }
    expect(voiceGiftClock(72)).toBe("HEDİYE · 1:12");
    expect(voiceGiftClock(-3)).toBe("HEDİYE · 0:00");
    expect(voiceGiftOver(119)).toBe(false);
    expect(voiceGiftOver(120)).toBe(true);
  });
});

describe("hediye oturumu", () => {
  it("hakkı duran öğrenci bakiyesiz açılır; hak bağlantıda alınır, iki hediye dakikası yazılır, KREDİ DÜŞMEZ", async () => {
    const h = harness({ balance: 0 });
    const opened = await open(h, { gift: true });
    expect(opened.status).toBe(200);
    expect(opened.body).toMatchObject({ ok: true, access: "gift", giftSeconds: 120, maxSeconds: 120 });
    expect(h.deps.balance).not.toHaveBeenCalled();
    const id = idOf(opened);
    expect(h.claims).toEqual([]);
    const connected = await connect(h, id);
    expect(connected.body).toMatchObject({ ok: true, minute: 1, paidSeconds: 120, giftSeconds: 120 });
    expect(h.claims).toEqual([id]);
    expect(h.charged).toEqual([]);
    const state = (await h.store.get(id)) as { ok: true; value: { minutes: { settle: string }[] } };
    expect(state.value.minutes.map((minute) => minute.settle)).toEqual(["gift", "gift"]);
    expect(chargedMinutes(state.value.minutes as never)).toBe(0);
    expect(coveredMinutes(state.value.minutes as never)).toBe(2);
    // Aynı bildirim yeniden gelir: hak ikinci kez alınmaz.
    await connect(h, id);
    expect(h.claims).toHaveLength(1);
  });

  it("hediye süresince tur penceresi açık; üçüncü dakika onaysız kesilmez, görüşme temizce biter", async () => {
    const h = harness();
    const id = idOf(await open(h, { gift: true }));
    await connect(h, id);
    h.clock.now += 100_000;
    expect((await loadVoiceTurnState(h.deps, { userId: USER, sessionId: id })).ok).toBe(true);
    // İkinci dakika zaten hediyede.
    expect((await tick(h, id, 2)).body).toMatchObject({ ok: true });
    h.clock.now += 20_000;
    const third = await tick(h, id, 3);
    expect(third).toMatchObject({ status: 409, body: { ok: false, code: "gift_over" } });
    expect(h.charged).toEqual([]);
    const turn = await loadVoiceTurnState(h.deps, { userId: USER, sessionId: id });
    expect(turn.ok).toBe(false);
    if (!turn.ok) expect(turn.outcome.body).toMatchObject({ code: "gift_over" });
  });

  it("bekçi: hediye süresi dolup istemci bitirmezse sebep 'gift'", async () => {
    const h = harness();
    const id = idOf(await open(h, { gift: true }));
    await connect(h, id);
    const result = await runRealtimeWatchdog(service, h.deps, {
      sessionId: id,
      minutesAtSchedule: VOICE_GIFT_MINUTES,
      connectedAtSchedule: true,
      dueAt: h.clock.now + 135_000,
    });
    expect(result).toBe("ended");
    const state = (await h.store.get(id)) as { ok: true; value: { endReason: string } };
    expect(state.value.endReason).toBe("gift");
  });

  it("ilk 5 sn'de teknik kopma: hak geri verilir; öğrencinin Durdur'u geri vermez", async () => {
    const h = harness();
    const id = idOf(await open(h, { gift: true }));
    await connect(h, id);
    h.clock.now += 2_000;
    await end(h, id, "disconnected");
    expect(h.released).toEqual([id]);

    const h2 = harness();
    const id2 = idOf(await open(h2, { gift: true }));
    await connect(h2, id2);
    h2.clock.now += 2_000;
    await end(h2, id2, "user");
    expect(h2.released).toEqual([]);
  });

  it("hak yoksa ve öğrenci hediyeyle başlamak istediyse kredili AÇILMAZ (409); tavanda kendi cümlesi", async () => {
    const used = harness({ giftStatus: "used", balance: 100 });
    const refused = await open(used, { gift: true });
    expect(refused).toMatchObject({ status: 409, body: { ok: false, code: "gift_unavailable" } });
    const cap = harness({ giftStatus: "cap", balance: 100 });
    expect((await open(cap, { gift: true })).body).toMatchObject({ code: "gift_unavailable", message: VOICE_GIFT_CAP_MESSAGE });
    // Hediye istenmedi: bugünkü kredili yol.
    const paid = await open(used, { gift: false });
    expect(paid.body).toMatchObject({ ok: true, access: "paid" });
    expect(used.gift.status).toHaveBeenCalledTimes(1);
  });

  it("hak bağlantıya kadar gittiyse (tavan doldu) oturum 0 Kredi ile kapanır; kredili yol öğrenci seçince", async () => {
    const h = harness({ claim: "cap" });
    const id = idOf(await open(h, { gift: true }));
    const connected = await connect(h, id);
    expect(connected).toMatchObject({ status: 409, body: { code: "gift_unavailable", message: VOICE_GIFT_CAP_MESSAGE } });
    expect(h.charged).toEqual([]);
  });

  it("hediye bağımlılığı verilmezse (eski çağıran) bugünkü kredili yol", async () => {
    const h = harness({ balance: 100 });
    delete (h.deps as { gift?: GiftDeps }).gift;
    const opened = await open(h);
    expect(opened.body).toMatchObject({ ok: true, access: "paid" });
    await connect(h, idOf(opened));
    expect(h.charged).toHaveLength(1);
  });
});

/* --------------------------------------------------------------------------------------------------------------- */
/* SQL (PGlite)                                                                                                     */
/* --------------------------------------------------------------------------------------------------------------- */

async function giftDb() {
  const db = new PGlite();
  await db.exec(`
    DO $$ BEGIN CREATE ROLE anon; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
    DO $$ BEGIN CREATE ROLE authenticated; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
    DO $$ BEGIN CREATE ROLE service_role; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
    CREATE SCHEMA IF NOT EXISTS auth;
    CREATE TABLE auth.users (id uuid PRIMARY KEY, email text, verified boolean NOT NULL DEFAULT true);
    CREATE TABLE public.feature_flags (key text PRIMARY KEY, enabled boolean NOT NULL DEFAULT false, description text,
      metadata jsonb NOT NULL DEFAULT '{}'::jsonb, updated_at timestamptz NOT NULL DEFAULT now());
    CREATE FUNCTION public.account_verified(p_user_id uuid) RETURNS boolean LANGUAGE sql AS
      $$ SELECT COALESCE((SELECT verified FROM auth.users WHERE id = p_user_id), false) $$;
  `);
  const alias = readFileSync("supabase/migrations/20261031162000_email_alias_guard.sql", "utf8");
  const normalize = alias.slice(alias.indexOf("CREATE OR REPLACE FUNCTION public.normalize_email"), alias.indexOf("LANGUAGE sql IMMUTABLE;") + "LANGUAGE sql IMMUTABLE;".length);
  await db.exec(normalize);
  const sql = readFileSync("supabase/migrations/20261211120000_voice_gift.sql", "utf8");
  for (const run of [1, 2]) {
    try {
      await db.exec(sql);
    } catch (error) {
      throw new Error(`göç (çalıştırma ${run}): ${(error as Error).message}`);
    }
  }
  return db;
}

const A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const C = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const D = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";

describe("hediye göçü (PGlite)", () => {
  it("bir kez verilir; aynı posta kutusu alamaz; doğrulanmamışa yok; tavan dolunca yok; geri verilen yeniden alınır", async () => {
    const db = await giftDb();
    await db.query(
      `INSERT INTO auth.users (id, email, verified) VALUES
        ($1, 'ali.veli@gmail.com', true), ($2, 'aliveli+okul@gmail.com', true), ($3, 'ayse@example.com', false),
        ($4, 'can@example.com', true)`,
      [A, B, C, D],
    );
    const status = async (user: string, cap = 200) =>
      (await db.query<{ s: string }>("SELECT public.voice_gift_status($1, $2) AS s", [user, cap])).rows[0]!.s;
    const claim = async (user: string, session: string, cap = 200) =>
      (await db.query<{ s: string }>("SELECT public.claim_voice_gift($1, $2, $3) AS s", [user, cap, session])).rows[0]!.s;

    expect(await status(A)).toBe("eligible");
    expect(await claim(A, "s1")).toBe("claimed");
    expect(await status(A)).toBe("used");
    expect(await claim(A, "s2")).toBe("used");
    // Aynı Gmail kutusunun öbür yazımı.
    expect(await status(B)).toBe("alias_used");
    expect(await claim(B, "s3")).toBe("alias_used");
    expect(await status(C)).toBe("unverified");
    // Tavan: bugün 1 hak verildi, tavan 1 → dolu.
    expect(await status(D, 1)).toBe("cap");
    expect(await claim(D, "s4", 1)).toBe("cap");
    // Geri verme: yalnız aynı oturumun hakkı; sayaç düşer, hak yeniden alınabilir.
    expect((await db.query<{ r: boolean }>("SELECT public.release_voice_gift($1, $2) AS r", [A, "baska"])).rows[0]!.r).toBe(false);
    expect((await db.query<{ r: boolean }>("SELECT public.release_voice_gift($1, $2) AS r", [A, "s1"])).rows[0]!.r).toBe(true);
    expect(await claim(D, "s5", 1)).toBe("claimed");
    const days = await db.query<{ claimed: number }>("SELECT claimed FROM public.voice_gift_days");
    expect(days.rows.map((row) => row.claimed)).toEqual([1]);

    const flag = await db.query<{ enabled: boolean; metadata: { daily_cap: number } }>(
      "SELECT enabled, metadata FROM public.feature_flags WHERE key = 'voice_gift'",
    );
    expect(flag.rows[0]).toEqual({ enabled: true, metadata: { daily_cap: 200 } });

    const access = await db.query<{ a: boolean; t: boolean; tbl: boolean }>(
      `SELECT has_function_privilege('anon', 'public.claim_voice_gift(uuid, integer, text)', 'execute') AS a,
              has_function_privilege('authenticated', 'public.voice_gift_status(uuid, integer)', 'execute') AS t,
              has_table_privilege('authenticated', 'public.voice_gift_claims', 'select') AS tbl`,
    );
    expect(access.rows[0]).toEqual({ a: false, t: false, tbl: false });
    await db.close();
  });

  it("göç yalnız ekler; hesap silmede satır gider", () => {
    const sql = readFileSync("supabase/migrations/20261211120000_voice_gift.sql", "utf8");
    expect(sql).not.toMatch(/\bDROP\b|ALTER TABLE public\.(?!voice_gift)/);
    expect(readFileSync("src/lib/privacy/account-deletion.ts", "utf8")).toContain('"voice_gift_claims"');
  });
});

/* --------------------------------------------------------------------------------------------------------------- */
/* Kokpit                                                                                                           */
/* --------------------------------------------------------------------------------------------------------------- */

describe("kokpit: hediyeyi kullanan, sonra kredi harcayan ve paket alan", () => {
  it("harcama ve ödeme hediyeden SONRA sayılır", () => {
    const now = new Date("2026-12-11T12:00:00Z");
    const windows = cockpitWindows(now);
    const cockpit = voiceCockpit({
      windows,
      reservations: [],
      usage: [],
      prices: new Map(),
      trials: [
        { userId: "u1", at: "2026-12-11T08:00:00Z" },
        { userId: "u2", at: "2026-12-11T08:00:00Z" },
      ],
      spends: [
        { userId: "u1", at: "2026-12-11T09:00:00Z" },
        { userId: "u1", at: "2026-12-11T10:00:00Z" },
        { userId: "u2", at: "2026-12-11T07:00:00Z" },
      ],
      payments: [{ userId: "u2", beneficiaryId: null, status: "paid", at: "2026-12-11T11:00:00Z", planSlug: "plus-aylik" }],
    });
    expect(cockpit.trialUsers.today).toBe(2);
    expect(cockpit.spentAfterTrial.today).toBe(1);
    expect(cockpit.convertedAfterTrial.today).toBe(1);
    // Harcama kaynağı okunamadı: sayı okunamadı.
    expect(voiceCockpit({ windows, reservations: [], usage: [], prices: new Map(), trials: [], payments: [], spends: null }).spentAfterTrial.today).toBeNull();
  });
});

/* --------------------------------------------------------------------------------------------------------------- */
/* Akışlı seslendirme (sunucu)                                                                                      */
/* --------------------------------------------------------------------------------------------------------------- */

function turnInput(overrides: Partial<VoiceTurnInput> = {}): VoiceTurnInput {
  return {
    kind: "greeting",
    audioParts: [],
    priorText: [],
    imageDataUrl: null,
    history: [],
    speed: 1,
    voice: "marin",
    instructions: "yönerge",
    seedHistory: [],
    greeting: "Merhaba! Bugün ne çalışalım?",
    ...overrides,
  };
}

function turnDeps(tts: VoiceTurnDeps["tts"]): VoiceTurnDeps {
  let now = 0;
  return {
    now: () => (now += 5),
    stt: vi.fn(),
    llm: vi.fn(),
    tts,
    filler: vi.fn(async () => null),
    searchDocuments: vi.fn(async () => []),
    searchWeb: vi.fn(async () => null),
    ttsModel: "gpt-realtime-2.1-mini",
    usage: vi.fn(),
    log: vi.fn(),
  } as unknown as VoiceTurnDeps;
}

describe("akışlı seslendirme", () => {
  it("istemci akışı çalabiliyorsa ilk cümlenin sesi parça parça gider, sonra yalnız bitiş işareti", async () => {
    const tts = vi.fn(async (input: Parameters<VoiceTurnDeps["tts"]>[0]) => {
      input.onChunk?.(Buffer.from([1, 0, 2, 0]));
      input.onChunk?.(Buffer.from([3, 0, 4, 0]));
      return { audio: Buffer.from("wav"), chars: 10, mime: "audio/wav" };
    });
    const events: VoiceTurnEvent[] = [];
    await runVoiceTurn(turnInput({ stream: true }), turnDeps(tts), (event) => events.push(event), new AbortController().signal);
    const chunks = events.filter((event) => event.t === "audio_chunk");
    expect(chunks).toHaveLength(2);
    expect(chunks[0]).toMatchObject({ index: 0, pcm: Buffer.from([1, 0, 2, 0]).toString("base64") });
    const audio = events.find((event) => event.t === "audio");
    expect(audio).toMatchObject({ index: 0, streamed: true });
    expect(audio && "audio" in audio ? audio.audio : undefined).toBeUndefined();
    const timing = events.find((event) => event.t === "timing");
    expect(timing && "timing" in timing ? timing.timing.firstAudioReadyMs : null).not.toBeNull();
  });

  it("akış istenmezse bugünkü gibi bütün ses; parçalar gittikten sonra düşen cümle yeniden okutulmaz", async () => {
    const plain = vi.fn<VoiceTurnDeps["tts"]>(async () => ({ audio: Buffer.from("wav"), chars: 10, mime: "audio/wav" }));
    const events: VoiceTurnEvent[] = [];
    await runVoiceTurn(turnInput(), turnDeps(plain), (event) => events.push(event), new AbortController().signal);
    expect(events.some((event) => event.t === "audio_chunk")).toBe(false);
    expect(plain.mock.calls[0]![0]).not.toHaveProperty("onChunk");
    expect(events.find((event) => event.t === "audio")).toMatchObject({ index: 0, audio: Buffer.from("wav").toString("base64") });

    const broken = vi.fn(async (input: Parameters<VoiceTurnDeps["tts"]>[0]) => {
      input.onChunk?.(Buffer.from([1, 0]));
      throw new Error("koptu");
    });
    const failed: VoiceTurnEvent[] = [];
    await runVoiceTurn(turnInput({ stream: true }), turnDeps(broken), (event) => failed.push(event), new AbortController().signal);
    expect(broken).toHaveBeenCalledTimes(1);
    expect(failed.find((event) => event.t === "audio")).toMatchObject({ index: 0, failed: true, streamed: true });
  });

  it("Realtime soketi: her ses parçası dinleyiciye gider, sonuç yine bütün", async () => {
    const { speakWithRealtime } = await import("@/lib/ai/realtime-speech");
    const seen: number[] = [];
    let socket: { onopen?: () => void; onmessage?: (m: { data: string }) => void; send: () => void; close: () => void } | null = null;
    const promise = speakWithRealtime({
      apiKey: "k",
      model: "gpt-realtime-2.1-mini",
      text: "Merhaba",
      voice: "marin",
      timeoutMs: 5_000,
      onAudioDelta: (pcm) => seen.push(pcm.length),
      socketFactory: () => {
        socket = { send: () => undefined, close: () => undefined };
        return socket as never;
      },
    });
    const s = socket as unknown as { onmessage: (m: { data: string }) => void };
    s.onmessage({ data: JSON.stringify({ type: "response.output_audio.delta", delta: Buffer.from([1, 0, 2, 0]).toString("base64") }) });
    s.onmessage({ data: JSON.stringify({ type: "response.output_audio.delta", delta: Buffer.from([3, 0]).toString("base64") }) });
    s.onmessage({ data: JSON.stringify({ type: "response.output_audio_transcript.done", transcript: "Merhaba" }) });
    s.onmessage({ data: JSON.stringify({ type: "response.done", response: { status: "completed", usage: {} } }) });
    const result = await promise;
    expect(seen).toEqual([4, 2]);
    expect(result.pcm.length).toBe(6);
  });
});
