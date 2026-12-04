import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";

vi.mock("server-only", () => ({}));
vi.mock("next/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/server")>()),
  after: (task: () => unknown) => void task,
}));

import {
  connectRealtimeSession,
  createRealtimeSession,
  endRealtimeSession,
  runRealtimeWatchdog,
  tickRealtimeSession,
  type MinuteChargeInput,
  type RealtimeDeps,
} from "@/lib/tutor/realtime/session";
import { memoryStore, type RealtimeStore } from "@/lib/tutor/realtime/store";
import {
  billedSeconds,
  minuteChargeKey,
  nextMinuteAffordable,
  refundPlan,
  tickDecision,
  watchdogDueMs,
} from "@/lib/tutor/realtime/billing";
import { REALTIME_MAX_MINUTES, REALTIME_MINUTE_CREDITS } from "@/lib/tutor/realtime/config";
import { CREDIT_COSTS, LIVE_VOICE_BILLING } from "@/lib/credits/config";
import type { DeductResult } from "@/lib/credits/service";

/*
  Canlı sesli öğretmenin sunucu akışı (21 Kasım 2026; Merkezi Kredi 3 Aralık 2026): kapı (paket kilidi yok, bakiye),
  bağlantıya bağlı ilk dakika, dakika başı 15 Kredi, ilk 5 sn teknik kopmada iade, bakiye bitince temiz kapanış, bekçi,
  bitiş ve kayıt. Bütün dış bağımlılıklar sahte (`RealtimeDeps`): OpenAI çağrısı, kredi RPC'leri, veritabanı ve saat.
  Sahte cüzdan `deduct_user_credits` gibi davranır: aynı anahtar ikinci kez kesmez, bakiye yetmezse kesmez (eksiye
  düşmez), iade aynı anahtarı bir kez geri verir.
*/

const service = {} as SupabaseClient;
const USER = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";
const SDP = "v=0\r\no=- 1 2 IN IP4 127.0.0.1\r\ns=-\r\n";

type Wallet = { balance: number; exempt: boolean; charged: Map<string, number>; refunded: Set<string> };

type Harness = {
  deps: RealtimeDeps;
  clock: { now: number };
  scheduled: (() => Promise<void>)[];
  store: RealtimeStore;
  wallet: Wallet;
};

function harness(overrides: Partial<RealtimeDeps> = {}, start: { balance?: number; exempt?: boolean } = {}): Harness {
  const clock = { now: 1_000_000 };
  const scheduled: (() => Promise<void>)[] = [];
  const store = memoryStore();
  const wallet: Wallet = { balance: start.balance ?? 100, exempt: start.exempt ?? false, charged: new Map(), refunded: new Set() };
  let seq = 0;
  const deps: RealtimeDeps = {
    store,
    apiKey: "sk-test",
    now: () => clock.now,
    newId: () => {
      seq += 1;
      return `00000000-0000-4000-8000-${String(seq).padStart(12, "0")}`;
    },
    schedule: (task) => {
      scheduled.push(task);
    },
    sleep: async (ms) => {
      clock.now += ms;
    },
    access: vi.fn(async () => ({ kind: wallet.exempt ? ("founder" as const) : ("paid" as const) })),
    balance: vi.fn(async () => wallet.balance),
    charge: vi.fn(async (_s: SupabaseClient, input: MinuteChargeInput): Promise<DeductResult> => {
      if (wallet.charged.has(input.key)) {
        return { ok: true, alreadyProcessed: true, charged: 0, exempt: wallet.exempt, fromPeriod: 0, fromBonus: 0, balance: wallet.balance };
      }
      if (wallet.exempt) {
        wallet.charged.set(input.key, 0);
        return { ok: true, alreadyProcessed: false, charged: 0, exempt: true, fromPeriod: 0, fromBonus: 0, balance: wallet.balance };
      }
      if (wallet.balance < REALTIME_MINUTE_CREDITS) {
        return {
          ok: false,
          error: "INSUFFICIENT_CREDITS",
          required: REALTIME_MINUTE_CREDITS,
          available: wallet.balance,
          deficit: REALTIME_MINUTE_CREDITS - wallet.balance,
        };
      }
      wallet.balance -= REALTIME_MINUTE_CREDITS;
      wallet.charged.set(input.key, REALTIME_MINUTE_CREDITS);
      return {
        ok: true,
        alreadyProcessed: false,
        charged: REALTIME_MINUTE_CREDITS,
        exempt: false,
        fromPeriod: REALTIME_MINUTE_CREDITS,
        fromBonus: 0,
        balance: wallet.balance,
      };
    }),
    refund: vi.fn(async (_s: SupabaseClient, input: { userId: string; key: string; reason: string }) => {
      const amount = wallet.charged.get(input.key);
      if (amount === undefined || wallet.refunded.has(input.key)) return { ok: true, refunded: 0 };
      wallet.refunded.add(input.key);
      wallet.balance += amount;
      return { ok: true, refunded: amount };
    }),
    loadContext: vi.fn(async (_s, _u, input) => ({
      instructions: `talimat${input.trial ? " (deneme)" : ""}`,
      conversationId: input.conversationId,
      prepId: input.prepId,
    })),
    createCall: vi.fn(async () => ({ ok: true as const, answer: "v=0\r\nanswer", callId: "rtc_abc123" })),
    hangup: vi.fn(async () => true),
    saveConversation: vi.fn(async () => "conv-1"),
    recordUsage: vi.fn(async () => undefined),
    ...overrides,
  };
  return { deps, clock, scheduled, store, wallet };
}

async function open(h: Harness, body: Record<string, unknown> = {}) {
  return createRealtimeSession(service, h.deps, { userId: USER, body: { sdp: SDP, ...body } as never });
}

const sessionIdOf = (outcome: Awaited<ReturnType<typeof open>>) => (outcome.body.ok ? outcome.body.sessionId : "");

async function connect(h: Harness, id: string, userId = USER) {
  return connectRealtimeSession(service, h.deps, { userId, body: { sessionId: id } });
}

async function tick(h: Harness, id: string, minute: number) {
  return tickRealtimeSession(service, h.deps, { userId: USER, body: { sessionId: id, minute } });
}

async function end(h: Harness, id: string, reason: "user" | "disconnected" | "error" = "user", turns: unknown[] = []) {
  return endRealtimeSession(service, h.deps, { userId: USER, body: { sessionId: id, reason, connected: true, turns } });
}

/** Cüzdandan düşen toplam (iadeler düşülmüş). */
const spent = (wallet: Wallet) =>
  [...wallet.charged.entries()].reduce((sum, [key, amount]) => sum + (wallet.refunded.has(key) ? 0 : amount), 0);

describe("ücret kuralı (saf)", () => {
  it("dakikası 15 Kredi, tek kaynak config.ts; anahtar oturum + dakika", () => {
    expect(REALTIME_MINUTE_CREDITS).toBe(CREDIT_COSTS.live_voice_minute);
    expect(REALTIME_MINUTE_CREDITS).toBe(15);
    expect(LIVE_VOICE_BILLING).toMatchObject({ minuteCredits: 15, graceSeconds: 5, warnSecondsBeforeEnd: 15, minuteSeconds: 60 });
    expect(minuteChargeKey("s1", 3)).toBe("live_voice:s1:min:3");
  });

  it("ilk 5 sn içinde teknik kopma: ilk dakika iade; öğrencinin Durdur'u iade değil; başlamamış dakika iade", () => {
    const minutes = [
      { minute: 1, key: "k1", charged: 15, settle: "charged" as const },
      { minute: 2, key: "k2", charged: 15, settle: "charged" as const },
    ];
    expect(refundPlan({ connectedAt: 0, minutes: minutes.slice(0, 1), endedAt: 4_999, reason: "disconnected" }).map((m) => m.minute)).toEqual([1]);
    expect(refundPlan({ connectedAt: 0, minutes: minutes.slice(0, 1), endedAt: 4_999, reason: "error" }).map((m) => m.minute)).toEqual([1]);
    expect(refundPlan({ connectedAt: 0, minutes: minutes.slice(0, 1), endedAt: 5_000, reason: "disconnected" })).toEqual([]);
    expect(refundPlan({ connectedAt: 0, minutes: minutes.slice(0, 1), endedAt: 3_000, reason: "user" })).toEqual([]);
    // 2. dakika saat payıyla 59 sn'de düştü, görüşme 59,5 sn'de bitti: hiç başlamadı, iade.
    expect(refundPlan({ connectedAt: 0, minutes, endedAt: 59_500, reason: "user" }).map((m) => m.minute)).toEqual([2]);
    expect(refundPlan({ connectedAt: null, minutes: [], endedAt: 10_000, reason: "error" })).toEqual([]);
  });

  it("/tick kararı: bağlantıdan sayılır; sıra, erken istek, tekrar ve tavan", () => {
    expect(tickDecision({ connectedAt: 0, paidMinutes: 1, requested: 2, now: 60_000 })).toEqual({ kind: "charge", minute: 2 });
    expect(tickDecision({ connectedAt: 0, paidMinutes: 1, requested: 2, now: 58_500 })).toEqual({ kind: "charge", minute: 2 });
    expect(tickDecision({ connectedAt: 0, paidMinutes: 1, requested: 2, now: 55_000 })).toEqual({ kind: "early" });
    expect(tickDecision({ connectedAt: 0, paidMinutes: 2, requested: 2, now: 60_000 })).toEqual({ kind: "already", minute: 2 });
    expect(tickDecision({ connectedAt: 0, paidMinutes: 1, requested: 3, now: 120_000 })).toEqual({ kind: "invalid" });
    expect(tickDecision({ connectedAt: null, paidMinutes: 0, requested: 2, now: 60_000 })).toEqual({ kind: "invalid" });
    expect(
      tickDecision({ connectedAt: 0, paidMinutes: REALTIME_MAX_MINUTES, requested: REALTIME_MAX_MINUTES + 1, now: REALTIME_MAX_MINUTES * 60_000 }),
    ).toEqual({ kind: "max_duration" });
  });

  it("bekçi: bağlanmadan 15 sn; bağlandıysa ödenen sürenin bitiminden 15 sn sonra", () => {
    expect(watchdogDueMs({ startedAt: 0, connectedAt: null, minutes: 0 })).toBe(15_000);
    expect(watchdogDueMs({ startedAt: 0, connectedAt: 3_000, minutes: 2 })).toBe(138_000);
    expect(billedSeconds(null, 0, 90_000)).toBe(0);
    expect(billedSeconds(0, 1, 90_000)).toBe(60);
    expect(nextMinuteAffordable(14, false)).toBe(false);
    expect(nextMinuteAffordable(15, false)).toBe(true);
    expect(nextMinuteAffordable(null, true)).toBe(true);
  });
});

describe("oturum açılışı: paket kilidi yok, kredi açılışta düşmez", () => {
  it("anahtar yoksa kullanılamıyor (OpenAI çağrısı yok)", async () => {
    const h = harness({ apiKey: undefined });
    expect((await open(h)).status).toBe(503);
    expect(h.deps.createCall).not.toHaveBeenCalled();
  });

  it("kredisi yeten herkes (25 Kredi Hediye ile gelen dahil): çağrı açılır, KREDİ DÜŞMEZ, bağlantı bekçisi kurulur", async () => {
    const h = harness({}, { balance: 25 });
    const outcome = await open(h, { conversationId: null, prepId: null });
    expect(outcome.status).toBe(200);
    expect(outcome.body).toMatchObject({ ok: true, sdp: "v=0\r\nanswer", access: "paid", minuteSeconds: 60, minuteCredits: 15, warnSeconds: 15 });
    expect(h.deps.charge).not.toHaveBeenCalled();
    expect(h.wallet.balance).toBe(25);
    expect(h.scheduled).toHaveLength(1);
    const state = await h.store.get(sessionIdOf(outcome));
    expect(state.ok && state.value).toMatchObject({ billing: 2, connectedAt: null, minutes: [] });
    // İstemciye anahtar gitmez.
    expect(JSON.stringify(outcome.body)).not.toContain("sk-test");
    // Deneme talimatı yok.
    expect(h.deps.loadContext).toHaveBeenCalledWith(service, USER, expect.objectContaining({ trial: false }));
  });

  it("bakiye < 15: 402 INSUFFICIENT_CREDITS (gereken, mevcut, eksik), kesinti yok, çağrı açılmaz", async () => {
    const h = harness({}, { balance: 9 });
    const outcome = await open(h);
    expect(outcome.status).toBe(402);
    expect(outcome.body).toMatchObject({ ok: false, code: "INSUFFICIENT_CREDITS", required: 15, available: 9, deficit: 6 });
    expect(h.deps.charge).not.toHaveBeenCalled();
    expect(h.deps.createCall).not.toHaveBeenCalled();
  });

  it("kurucu muaf: bakiye okunmaz, 0 Krediyle açılır", async () => {
    const h = harness({}, { balance: 0, exempt: true });
    const outcome = await open(h);
    expect(outcome.status).toBe(200);
    expect(outcome.body).toMatchObject({ ok: true, access: "founder" });
    expect(h.deps.balance).not.toHaveBeenCalled();
  });

  it("öğrencinin konuları OpenAI çağrısına gider: dil tr, terim ipucu, yakın alan, 1100 ms sessizlik", async () => {
    const h = harness({
      loadContext: vi.fn(async (_s, _u, input) => ({
        instructions: "talimat",
        conversationId: input.conversationId,
        prepId: input.prepId,
        sttTerms: ["Trafo Bağlantı Grupları", "Asenkron Motorlar"],
      })),
    });
    expect((await open(h)).status).toBe(200);
    const sent = (h.deps.createCall as ReturnType<typeof vi.fn>).mock.calls[0]![0] as {
      session: { audio: { input: { transcription: { model: string; language: string; prompt: string }; noise_reduction: unknown; turn_detection: Record<string, unknown> } } };
    };
    const { transcription, noise_reduction, turn_detection } = sent.session.audio.input;
    expect(transcription.model).toBe("gpt-4o-transcribe");
    expect(transcription.language).toBe("tr");
    expect(transcription.prompt).toContain("Trafo Bağlantı Grupları");
    expect(transcription.prompt).toContain("KOAH");
    expect(noise_reduction).toEqual({ type: "near_field" });
    expect(turn_detection).toMatchObject({ type: "server_vad", silence_duration_ms: 1100, prefix_padding_ms: 450 });
  });

  it("OpenAI çağrısı kurulamazsa: 0 Kredi (zaten düşmemişti)", async () => {
    const h = harness({ createCall: vi.fn(async () => ({ ok: false as const, status: 500, quotaExhausted: false, message: "x" })) });
    expect((await open(h)).status).toBe(502);
    expect(h.deps.charge).not.toHaveBeenCalled();
    expect(spent(h.wallet)).toBe(0);
  });

  it("durum yazılamazsa çağrı kapatılır (kredi düşmedi)", async () => {
    const store = memoryStore();
    const h = harness({ store: { ...store, put: async () => false } });
    expect((await open(h)).status).toBe(503);
    expect(h.deps.hangup).toHaveBeenCalledWith("sk-test", "rtc_abc123");
    expect(h.deps.charge).not.toHaveBeenCalled();
  });

  it("yeni oturum açılınca öğrencinin açık oturumu kapanır (sayfa yenilendi)", async () => {
    const h = harness();
    const first = sessionIdOf(await open(h));
    await connect(h, first);
    h.clock.now += 30_000;
    const second = sessionIdOf(await open(h));
    expect(second).not.toBe(first);
    const previous = await h.store.get(first);
    expect(previous.ok && previous.value).toMatchObject({ status: "ended", endReason: "replaced" });
    // 30 sn konuşulmuştu: 1. dakika ödendi, iade yok.
    expect(spent(h.wallet)).toBe(15);
  });
});

describe("bağlantı koruması: ilk 15 Kredi bağlantı kurulunca", () => {
  it("bağlantı bildirilmeden biten oturum (mikrofon/bağlantı kurulamadı): 0 Kredi", async () => {
    const h = harness({}, { balance: 40 });
    const id = sessionIdOf(await open(h));
    h.clock.now += 8_000;
    const outcome = await endRealtimeSession(service, h.deps, { userId: USER, body: { sessionId: id, reason: "error", connected: false, turns: [] } });
    expect(outcome.body).toMatchObject({ ok: true, chargedMinutes: 0, seconds: 0 });
    expect(h.deps.charge).not.toHaveBeenCalled();
    expect(h.wallet.balance).toBe(40);
  });

  it("/connected: ilk dakika şimdi düşer (live_voice:<oturum>:min:1), bir sonraki dakika için bakiye söylenir", async () => {
    const h = harness({}, { balance: 40 });
    const id = sessionIdOf(await open(h));
    const outcome = await connect(h, id);
    expect(outcome.status).toBe(200);
    expect(outcome.body).toEqual({ ok: true, minute: 1, paidSeconds: 60, balance: 25, nextAffordable: true });
    expect(h.deps.charge).toHaveBeenCalledWith(service, expect.objectContaining({ key: `live_voice:${id}:min:1`, minute: 1 }));
    expect(h.wallet.balance).toBe(25);
    // Aynı bildirim ikinci kez kesmez.
    expect((await connect(h, id)).body).toMatchObject({ ok: true, minute: 1 });
    expect(h.wallet.balance).toBe(25);
  });

  it("başkasının oturumu 404; kesinti yok", async () => {
    const h = harness();
    const id = sessionIdOf(await open(h));
    expect((await connect(h, id, OTHER)).status).toBe(404);
    expect(h.deps.charge).not.toHaveBeenCalled();
  });

  it("ilk 5 sn içinde teknik hatayla kopma: ilk dakika otomatik iade", async () => {
    const h = harness({}, { balance: 40 });
    const id = sessionIdOf(await open(h));
    await connect(h, id);
    expect(h.wallet.balance).toBe(25);
    h.clock.now += 3_000;
    const outcome = await end(h, id, "disconnected");
    expect(outcome.body).toMatchObject({ ok: true, chargedMinutes: 0 });
    expect(h.deps.refund).toHaveBeenCalledWith(service, expect.objectContaining({ key: `live_voice:${id}:min:1` }));
    expect(h.wallet.balance).toBe(40);
  });

  it("5 sn'den sonra kopma ya da öğrencinin Durdur'u: ilk dakika ödenir", async () => {
    for (const [after, reason] of [
      [6_000, "disconnected"],
      [2_000, "user"],
    ] as const) {
      const h = harness({}, { balance: 40 });
      const id = sessionIdOf(await open(h));
      await connect(h, id);
      h.clock.now += after;
      const outcome = await end(h, id, reason);
      expect(outcome.body, reason).toMatchObject({ ok: true, chargedMinutes: 1 });
      expect(h.wallet.balance, reason).toBe(25);
    }
  });

  it("bekçi: bağlantı 15 sn içinde bildirilmezse çağrıyı kapatır, 0 Kredi", async () => {
    const h = harness({}, { balance: 40 });
    const id = sessionIdOf(await open(h));
    const startedAt = h.clock.now;
    await h.scheduled[0]!();
    expect(h.clock.now - startedAt).toBe(15_000);
    expect(h.deps.hangup).toHaveBeenCalledWith("sk-test", "rtc_abc123");
    const state = await h.store.get(id);
    expect(state.ok && state.value).toMatchObject({ status: "ended", endReason: "disconnected" });
    expect(h.deps.charge).not.toHaveBeenCalled();
    // Kapanmış oturuma gelen geç bildirim kesmez.
    expect((await connect(h, id)).status).toBe(409);
    expect(h.wallet.balance).toBe(40);
  });

  it("bakiye bağlanana kadar başka yerde harcandıysa: /connected 402, görüşme kapanır, eksiye düşmez", async () => {
    const h = harness({}, { balance: 20 });
    const id = sessionIdOf(await open(h));
    h.wallet.balance = 10;
    const outcome = await connect(h, id);
    expect(outcome.status).toBe(402);
    expect(outcome.body).toMatchObject({ ok: false, code: "INSUFFICIENT_CREDITS", required: 15, available: 10 });
    expect(h.wallet.balance).toBe(10);
    expect(h.deps.hangup).toHaveBeenCalled();
  });
});

describe("dakika başı 15 Kredi (/tick)", () => {
  let h: Harness;
  let id: string;
  beforeEach(async () => {
    h = harness({}, { balance: 100 });
    id = sessionIdOf(await open(h));
    await connect(h, id);
  });

  it("her 60. saniyede o dakikanın 15 Kredisi düşer; aynı dakika ikinci kez kesilmez", async () => {
    h.clock.now += 60_000;
    expect((await tick(h, id, 2)).body).toEqual({ ok: true, minute: 2, paidSeconds: 120, balance: 70, nextAffordable: true });
    expect((await tick(h, id, 2)).body).toMatchObject({ ok: true, minute: 2 });
    h.clock.now += 60_000;
    expect((await tick(h, id, 3)).body).toMatchObject({ ok: true, minute: 3, balance: 55 });
    expect(h.deps.charge).toHaveBeenLastCalledWith(service, expect.objectContaining({ key: `live_voice:${id}:min:3`, minute: 3 }));
    expect(spent(h.wallet)).toBe(45);
  });

  it("dakika başlamadan istek kesmez; başkasının oturumu 404", async () => {
    h.clock.now += 50_000;
    expect((await tick(h, id, 2)).status).toBe(409);
    expect((await tickRealtimeSession(service, h.deps, { userId: OTHER, body: { sessionId: id, minute: 2 } })).status).toBe(404);
    expect(spent(h.wallet)).toBe(15);
  });

  it("bağlantıdan önce /tick kesmez", async () => {
    const fresh = harness({}, { balance: 100 });
    const freshId = sessionIdOf(await open(fresh));
    fresh.clock.now += 60_000;
    expect((await tick(fresh, freshId, 2)).status).toBe(400);
    expect(fresh.deps.charge).not.toHaveBeenCalled();
  });
});

describe("bakiye bitince temiz kapanış (eksiye düşmez)", () => {
  it("son dakikada nextAffordable=false; sonraki dakikada 402, görüşme kapanır, bakiye 0'ın altına inmez, konuşma kaydedilir", async () => {
    const h = harness({}, { balance: 25 });
    const id = sessionIdOf(await open(h));
    const connected = await connect(h, id);
    // 25 − 15 = 10: bir sonraki dakikaya yetmez (istemci son 15 sn'de uyarır).
    expect(connected.body).toMatchObject({ ok: true, balance: 10, nextAffordable: false });
    h.clock.now += 60_000;
    const outcome = await tick(h, id, 2);
    expect(outcome.status).toBe(402);
    expect(outcome.body).toMatchObject({ ok: false, code: "INSUFFICIENT_CREDITS", required: 15, available: 10, deficit: 5 });
    expect(h.wallet.balance).toBe(10);
    expect(h.deps.hangup).toHaveBeenCalledWith("sk-test", "rtc_abc123");
    const state = await h.store.get(id);
    expect(state.ok && state.value).toMatchObject({ status: "ended", endReason: "quota" });
    // İstemci kapanışta konuşmayı gönderir: kaydedilir, ödenen 1 dakika.
    const ended = await end(h, id, "user", [
      { role: "user", text: "Soru?" },
      { role: "assistant", text: "Cevap." },
    ]);
    expect(ended.body).toMatchObject({ ok: true, saved: true, chargedMinutes: 1 });
    expect(h.wallet.balance).toBe(10);
  });

  it("kurucu muaf: dakikalar 0 Kredi düşer, bir sonraki dakika hep açık", async () => {
    const h = harness({}, { balance: 0, exempt: true });
    const id = sessionIdOf(await open(h));
    expect((await connect(h, id)).body).toMatchObject({ ok: true, balance: null, nextAffordable: true });
    h.clock.now += 60_000;
    expect((await tick(h, id, 2)).body).toMatchObject({ ok: true, minute: 2, nextAffordable: true });
    expect(h.wallet.balance).toBe(0);
  });
});

describe("bekçi (bağlandıktan sonra)", () => {
  it("süre uzamadıysa ödenen sürenin bitiminden 15 sn sonra çağrıyı kapatır", async () => {
    const h = harness();
    const id = sessionIdOf(await open(h));
    await connect(h, id);
    const connectedAt = h.clock.now;
    await h.scheduled[1]!();
    expect(h.clock.now - connectedAt).toBe(75_000);
    const state = await h.store.get(id);
    expect(state.ok && state.value).toMatchObject({ status: "ended", endReason: "watchdog" });
    expect(spent(h.wallet)).toBe(15);
  });

  it("/tick süreyi uzattıysa dokunmaz", async () => {
    const h = harness();
    const id = sessionIdOf(await open(h));
    await connect(h, id);
    h.clock.now += 60_000;
    await tick(h, id, 2);
    const result = await runRealtimeWatchdog(service, h.deps, {
      sessionId: id,
      callId: "rtc_abc123",
      minutesAtSchedule: 1,
      connectedAtSchedule: true,
      dueAt: 0,
    });
    expect(result).toBe("extended");
    expect(h.deps.hangup).not.toHaveBeenCalled();
  });

  it("durum okunamazsa elindeki çağrı kimliğiyle kapatır (bedava konuşma yok)", async () => {
    const h = harness();
    const store: RealtimeStore = { ...memoryStore(), get: async () => ({ ok: false, reason: "unavailable" }) };
    const result = await runRealtimeWatchdog(service, { ...h.deps, store }, { sessionId: "x", callId: "rtc_zz", minutesAtSchedule: 1, dueAt: 0 });
    expect(result).toBe("hung_up_blind");
    expect(h.deps.hangup).toHaveBeenCalledWith("sk-test", "rtc_zz");
  });
});

describe("bitiş", () => {
  const turns = [
    { role: "assistant", text: "Merhaba, bugün ne çalışalım?" },
    { role: "user", text: "Kesirleri anlatır mısın?" },
    { role: "assistant", text: "Tabii. Pay ve paydayla başlayalım." },
  ];

  it("konuşma sohbete bir kez yazılır; kullanım bir kez kaydedilir; çağrı yanıttan sonra kapanır", async () => {
    const h = harness();
    const id = sessionIdOf(await open(h, { conversationId: "33333333-3333-4333-8333-333333333333" }));
    await connect(h, id);
    h.clock.now += 40_000;
    const usage = { textIn: 100, textOut: 20, audioIn: 50, audioOut: 300, responses: 2 };
    const body = { sessionId: id, reason: "user" as const, connected: true, turns, usage };
    const first = await endRealtimeSession(service, h.deps, { userId: USER, body });
    expect(first.body).toMatchObject({ ok: true, conversationId: "conv-1", saved: true, chargedMinutes: 1, seconds: 40 });
    expect(h.deps.saveConversation).toHaveBeenCalledWith(
      service,
      expect.objectContaining({
        userId: USER,
        conversationId: "33333333-3333-4333-8333-333333333333",
        messages: [
          { role: "assistant", content: "Merhaba, bugün ne çalışalım?" },
          { role: "user", content: "Kesirleri anlatır mısın?" },
          { role: "assistant", content: "Tabii. Pay ve paydayla başlayalım." },
        ],
      }),
    );
    expect(h.deps.recordUsage).toHaveBeenCalledWith(service, {
      userId: USER,
      usage: expect.objectContaining({ textIn: 100, audioOut: 300, responses: 2 }),
    });
    expect(h.deps.hangup).not.toHaveBeenCalled();
    await Promise.all(h.scheduled.slice(2).map((task) => task()));
    expect(h.deps.hangup).toHaveBeenCalledWith("sk-test", "rtc_abc123");
    const second = await endRealtimeSession(service, h.deps, { userId: USER, body });
    expect(second.body).toMatchObject({ ok: true, saved: true });
    expect(h.deps.saveConversation).toHaveBeenCalledTimes(1);
    expect(h.deps.recordUsage).toHaveBeenCalledTimes(1);
    expect(spent(h.wallet)).toBe(15);
  });

  it("başkasının oturumunu bitiremez; geçersiz satır ve kartlar düşer", async () => {
    const h = harness();
    const id = sessionIdOf(await open(h));
    expect((await endRealtimeSession(service, h.deps, { userId: OTHER, body: { sessionId: id, reason: "user", connected: true, turns } })).status).toBe(404);
    await connect(h, id);
    h.clock.now += 30_000;
    await endRealtimeSession(service, h.deps, {
      userId: USER,
      body: {
        sessionId: id,
        reason: "user",
        connected: true,
        turns: [{ role: "system", text: "kural" }, { role: "assistant", text: "  " }, { role: "user", text: "Soru?" }, { role: "assistant", text: "Cevap." }],
        cards: [{ kind: "formula", title: "Alan", body: "$A=\\pi r^2$", afterTurn: 3 }, { kind: "script", title: "x", body: "y" }],
      },
    });
    expect(h.deps.saveConversation).toHaveBeenCalledWith(
      service,
      expect.objectContaining({
        messages: [
          { role: "user", content: "Soru?" },
          { role: "assistant", content: "Cevap.\n\n**Alan**\n\n$$A=\\pi r^2$$" },
        ],
      }),
    );
  });

  it("yayın anında açık kalan eski oturum (ücret modeli 2 değil): /tick kesmez, bitiş yalnız kapatır ve kaydeder", async () => {
    const h = harness();
    await h.store.put({
      id: "00000000-0000-4000-8000-00000000abcd",
      userId: USER,
      callId: "rtc_old",
      access: "paid",
      startedAt: h.clock.now,
      connectedAt: null,
      status: "active",
      minutes: [{ minute: 1, reservationId: "res-old", settle: "pending" }] as never,
      exempt: false,
      balance: null,
      endedAt: null,
      endReason: null,
      conversationId: null,
      prepId: null,
      usage: null,
      usageRecorded: false,
      saved: false,
      savedConversationId: null,
    });
    h.clock.now += 60_000;
    expect((await tick(h, "00000000-0000-4000-8000-00000000abcd", 2)).status).toBe(404);
    const ended = await end(h, "00000000-0000-4000-8000-00000000abcd", "user", turns);
    expect(ended.body).toMatchObject({ ok: true, saved: true, chargedMinutes: 0 });
    expect(h.deps.charge).not.toHaveBeenCalled();
    expect(h.deps.refund).not.toHaveBeenCalled();
  });
});
