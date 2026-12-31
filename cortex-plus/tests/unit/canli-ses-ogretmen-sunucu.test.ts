import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";

vi.mock("server-only", () => ({}));
vi.mock("next/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/server")>()),
  after: (task: () => unknown) => void task,
}));

import {
  authorizeVoiceReply,
  connectRealtimeSession,
  createVoiceSession,
  endRealtimeSession,
  runRealtimeWatchdog,
  tickRealtimeSession,
  loadVoiceTurnState,
  setRealtimeActivity,
  activityBodySchema,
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
  bitiş ve kayıt (4 Aralık 2026'dan beri yazı tabanlı ses motoru: açılışta OpenAI çağrısı yok, sözler /turn ucunda).
  Bütün dış bağımlılıklar sahte (`RealtimeDeps`): kredi RPC'leri, veritabanı ve saat.
  Sahte cüzdan `deduct_user_credits` gibi davranır: aynı anahtar ikinci kez kesmez, bakiye yetmezse kesmez (eksiye
  düşmez), iade aynı anahtarı bir kez geri verir.
*/

const service = {} as SupabaseClient;
const USER = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";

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
      instructions: "yönerge",
      conversationId: input.conversationId,
      prepId: input.prepId,
      seedHistory: [{ role: "user" as const, text: "Önceki soru" }],
      greeting: "Merhaba! Seni dinliyorum, ne sormak istersin?",
    })),
    saveConversation: vi.fn(async () => "conv-1"),
    ...overrides,
  };
  return { deps, clock, scheduled, store, wallet };
}

async function open(h: Harness, body: Record<string, unknown> = {}) {
  return createVoiceSession(service, h.deps, { userId: USER, body: body as never });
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
  it("anahtar yoksa kullanılamıyor (sözler işlenemez)", async () => {
    const h = harness({ apiKey: undefined });
    expect((await open(h)).status).toBe(503);
    expect(h.deps.loadContext).not.toHaveBeenCalled();
  });

  it("kredisi yeten herkes (25 Kredi Hediye ile gelen dahil): oturum açılır, KREDİ DÜŞMEZ, bağlantı bekçisi kurulur", async () => {
    const h = harness({}, { balance: 25 });
    const outcome = await open(h, { conversationId: null, prepId: null });
    expect(outcome.status).toBe(200);
    expect(outcome.body).toMatchObject({ ok: true, access: "paid", minuteSeconds: 60, minuteCredits: 15, warnSeconds: 15 });
    expect(outcome.body).not.toHaveProperty("sdp");
    expect(h.deps.charge).not.toHaveBeenCalled();
    expect(h.wallet.balance).toBe(25);
    expect(h.scheduled).toHaveLength(1);
    const state = await h.store.get(sessionIdOf(outcome));
    expect(state.ok && state.value).toMatchObject({
      billing: 2,
      engine: "text",
      connectedAt: null,
      minutes: [],
      // Yönerge, kayıtlı son mesajlar ve selam oturuma bir kez yazılır (turda yeniden okunmaz).
      instructions: "yönerge",
      seedHistory: [{ role: "user", text: "Önceki soru" }],
      greeting: "Merhaba! Seni dinliyorum, ne sormak istersin?",
    });
    // İstemciye anahtar gitmez.
    expect(JSON.stringify(outcome.body)).not.toContain("sk-test");
    // Öğretmen karakteri (10 Aralık 2026, PR-3): sesinden çıkar; varsayılan ses (marin) Bilge.
    expect(h.deps.loadContext).toHaveBeenCalledWith(service, USER, { conversationId: null, prepId: null, character: "bilge" });
  });

  it("bakiye < 15: 402 INSUFFICIENT_CREDITS (gereken, mevcut, eksik), kesinti yok, oturum açılmaz", async () => {
    const h = harness({}, { balance: 9 });
    const outcome = await open(h);
    expect(outcome.status).toBe(402);
    expect(outcome.body).toMatchObject({ ok: false, code: "INSUFFICIENT_CREDITS", required: 15, available: 9, deficit: 6 });
    expect(h.deps.charge).not.toHaveBeenCalled();
    expect(h.deps.loadContext).not.toHaveBeenCalled();
  });

  it("kurucu muaf: bakiye okunmaz, 0 Krediyle açılır", async () => {
    const h = harness({}, { balance: 0, exempt: true });
    const outcome = await open(h);
    expect(outcome.status).toBe(200);
    expect(outcome.body).toMatchObject({ ok: true, access: "founder" });
    expect(h.deps.balance).not.toHaveBeenCalled();
  });

  it("durum yazılamazsa oturum açılmaz (kredi düşmedi)", async () => {
    const store = memoryStore();
    const h = harness({ store: { ...store, put: async () => false } });
    expect((await open(h)).status).toBe(503);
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

describe("bağlantı koruması: ilk 15 Kredi oturum hazır olunca", () => {
  it("bağlantı bildirilmeden biten oturum (mikrofon / oturum hazır olmadı): 0 Kredi", async () => {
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

  it("bekçi: bağlantı 15 sn içinde bildirilmezse oturumu kapatır, 0 Kredi", async () => {
    const h = harness({}, { balance: 40 });
    const id = sessionIdOf(await open(h));
    const startedAt = h.clock.now;
    await h.scheduled[0]!();
    expect(h.clock.now - startedAt).toBe(15_000);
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
    const state = await h.store.get(id);
    expect(state.ok && state.value).toMatchObject({ status: "ended", endReason: "quota" });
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
  it("süre uzamadıysa ödenen sürenin bitiminden 15 sn sonra oturumu kapatır", async () => {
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
      minutesAtSchedule: 1,
      connectedAtSchedule: true,
      dueAt: 0,
    });
    expect(result).toBe("extended");
  });

  it("durum okunamazsa dokunmaz; tur ucu da durumu okuyamadığı için söz işlemez (bedava konuşma yok)", async () => {
    const h = harness();
    const store: RealtimeStore = { ...memoryStore(), get: async () => ({ ok: false, reason: "unavailable" }) };
    const result = await runRealtimeWatchdog(service, { ...h.deps, store }, { sessionId: "x", minutesAtSchedule: 1, dueAt: 0 });
    expect(result).toBe("unreadable");
  });
});

describe("bitiş", () => {
  const turns = [
    { role: "assistant", text: "Merhaba, bugün ne çalışalım?" },
    { role: "user", text: "Kesirleri anlatır mısın?" },
    { role: "assistant", text: "Tabii. Pay ve paydayla başlayalım." },
  ];

  it("izin olmadan ya da kapanışta izin değişince öğrenci metni ve tahta kalıcı yazılmaz", async () => {
    for (const enabled of [true,false]) {
      const h = harness();
      const consent = { revision:"before", transcript:enabled, board:enabled };
      const id = sessionIdOf(await createVoiceSession(service, h.deps, { userId:USER, consent, body:{} }));
      await connect(h,id);
      const outcome = await endRealtimeSession(service,h.deps,{
        userId:USER, consent: enabled ? { ...consent, revision:"after" } : consent,
        body:{ sessionId:id, reason:"user", connected:true, turns, cards:[{kind:"summary",title:"İpucu",body:"Kesirler"}] },
      });
      expect(outcome.body).toMatchObject({ ok:true, saved:false });
      expect(h.deps.saveConversation).not.toHaveBeenCalled();
    }
  });
  it("yalnız tahta izni öğrenci konuşmasını kaydetmez", async () => {
    const h = harness();
    const consent = { revision:"allowed", transcript:false, board:true };
    const id = sessionIdOf(await createVoiceSession(service, h.deps, { userId:USER, consent, body:{} }));
    await connect(h,id);
    await endRealtimeSession(service,h.deps,{
      userId:USER, consent,
      body:{ sessionId:id, reason:"user", connected:true, turns, cards:[{kind:"summary",title:"İpucu",body:"Kesirler"}] },
    });
    expect(h.deps.saveConversation).toHaveBeenCalledTimes(1);
    const saved = JSON.stringify(vi.mocked(h.deps.saveConversation).mock.calls[0]?.[1].messages);
    expect(saved).toContain("İpucu");
    expect(saved).not.toContain("Kesirleri anlatır mısın");
  });

  it("konuşma sohbete bir kez yazılır; eski sekmenin kullanım alanı yok sayılır", async () => {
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
    const second = await endRealtimeSession(service, h.deps, { userId: USER, body });
    expect(second.body).toMatchObject({ ok: true, saved: true });
    expect(h.deps.saveConversation).toHaveBeenCalledTimes(1);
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

describe("Bilge etkin süre • sunucu saati ve gerçek dakika defteri", () => {
  const activity = (h: Harness, sessionId: string, sequence: number, active: boolean, userId = USER) =>
    setRealtimeActivity(service, h.deps, { userId, body: { sessionId, sequence, active } });
  const turn = (h: Harness, sessionId: string, purpose: "greeting" | "listen" | "reply" = "reply", userId = USER) =>
    loadVoiceTurnState(h.deps, { sessionId, userId, purpose });

  it("üretim izni kesinti yapmaz, yanıt hazır olduğunda sınır ve bakiye tekrar denetlenir", async () => {
    const h = harness();
    const id = sessionIdOf(await open(h, { activeBilling: true, maxPaidMinutes: 1 }));
    const controller = new AbortController();
    const authorize = (phase: "check" | "deliver", userId = USER) =>
      authorizeVoiceReply(service, h.deps, userId, id, controller.signal, phase);
    expect((await authorize("check")).ok).toBe(false);
    await connect(h, id);
    expect((await authorize("deliver", OTHER)).ok).toBe(false);
    expect(await authorize("check")).toMatchObject({ok:true, minute:0, active:false, activeMs:0});
    h.clock.now += 55_000;
    expect(h.deps.charge).not.toHaveBeenCalled();
    for (const response of await Promise.all([authorize("deliver"), authorize("deliver")])) {
      expect(response).toMatchObject({ok:true, minute:1, active:false, activeMs:0, sequence:0});
    }
    expect(h.deps.charge).toHaveBeenCalledTimes(1);
    expect((await turn(h, id)).ok).toBe(false);
    h.clock.now += 40_000;
    expect((await activity(h, id, 1, true)).body).toMatchObject({minute:1, activeMs:0});
    h.clock.now += 59_999;
    expect((await authorize("check")).ok).toBe(true);
    h.clock.now += 1;
    expect(await authorize("deliver")).toMatchObject({ok:false,code:"spend_limit"});
    expect(await authorize("check")).toMatchObject({ok:false,code:"spend_limit"});
    expect(h.deps.charge).toHaveBeenCalledTimes(1);
    expect((await end(h, id)).body).toMatchObject({chargedMinutes:1,seconds:60});
  });

  it("geç gelen yanıt iptal veya bakiye kaybından sonra yeni dakika açamaz", async () => {
    const h = harness();
    const id = sessionIdOf(await open(h, { activeBilling: true }));
    await connect(h, id);
    const controller = new AbortController();
    expect((await authorizeVoiceReply(service,h.deps,USER,id,controller.signal,"check")).ok).toBe(true);
    controller.abort();
    expect((await authorizeVoiceReply(service,h.deps,USER,id,controller.signal,"deliver")).ok).toBe(false);
    expect(h.deps.charge).not.toHaveBeenCalled();
    h.wallet.balance = 0;
    expect(await authorizeVoiceReply(service,h.deps,USER,id,new AbortController().signal,"deliver"))
      .toMatchObject({ok:false,code:"INSUFFICIENT_CREDITS"});
    expect(spent(h.wallet)).toBe(0);
  });

  it("ilk soruya kadar bağlantı ve bir selam ücretsiz, süre veya sıra uydurulamaz", async () => {
    const h = harness();
    const created = await open(h, { activeBilling: true });
    expect(created.body).toMatchObject({ ok: true, activeBilling: true });
    const id = sessionIdOf(created);
    expect((await activity(h, id, 1, true)).status).toBe(409);
    expect((await turn(h, id, "greeting")).ok).toBe(false);
    for (let i = 0; i < 2; i++) {
      expect((await connect(h, id)).body).toMatchObject({ minute: 0, paidSeconds: 0, activeBilling: true, active: false, activeMs: 0, sequence: 0 });
    }
    expect((await turn(h, id, "greeting", OTHER)).ok).toBe(false);
    const both = await Promise.all([turn(h, id, "greeting"), turn(h, id, "greeting")]);
    expect(both.filter(t => t.ok)).toHaveLength(1);
    expect((await turn(h, id)).ok).toBe(false);
    expect((await turn(h, id, "listen")).ok).toBe(true);
    await Promise.all(h.scheduled.map(task => task()));
    h.clock.now += 120_000;
    expect((await tick(h, id, 2)).status).toBe(400);
    expect((await activity(h, id, 1, true, OTHER)).status).toBe(404);
    expect((await activity(h, id, 2, false)).body).toMatchObject({ minute: 0, activeMs: 0, sequence: 2, active: false });
    expect((await activity(h, id, 1, true)).body).toMatchObject({ minute: 0, activeMs: 0, sequence: 2, active: false });
    expect((await end(h, id)).body).toMatchObject({ seconds: 0, chargedMinutes: 0 });
    expect(h.deps.charge).not.toHaveBeenCalled();
    for (const extra of [{ sequence: -1 }, { sequence: 1.5 }, { sequence: 0 }, { activeMs: 0 }, { minute: 2 }]) {
      expect(activityBodySchema.safeParse({ sessionId: id, sequence: 1, active: true, ...extra }).success).toBe(false);
    }
  });

  it("öğrencinin iki dakikalık sınırında durur, düşünme ve yinelenen etkinlik ile üçüncü dakika başlamaz", async () => {
    const h = harness();
    const id = sessionIdOf(await open(h, { activeBilling: true, maxPaidMinutes: 2 }));
    await connect(h, id);
    h.clock.now += 180_000;
    expect(spent(h.wallet)).toBe(0);
    await activity(h, id, 1, true);
    h.clock.now += 60_000;
    await activity(h, id, 2, true);
    h.clock.now += 60_000;
    for (const sequence of [3, 3, 4]) {
      expect((await activity(h, id, sequence, true)).body).toMatchObject({ ok: false, code: "spend_limit" });
    }
    expect(h.deps.charge).toHaveBeenCalledTimes(2);
    expect(spent(h.wallet)).toBe(30);
    expect((await end(h, id)).body).toMatchObject({ chargedMinutes: 2 });
  });

  it("20 sn anlatım + 180 sn düşünme + 40 sn anlatım tek dakikadır, devam edince ikinci dakika bir defa kesilir", async () => {
    const h = harness();
    const id = sessionIdOf(await open(h, { activeBilling: true }));
    await connect(h, id);
    h.clock.now += 60_000;
    const first = await Promise.all([activity(h, id, 1, true), activity(h, id, 1, true)]);
    expect(first.every(r => r.body.ok && r.body.minute === 1 && r.body.activeMs === 0 && r.body.active)).toBe(true);
    expect(h.deps.charge).toHaveBeenCalledTimes(1);
    expect((await turn(h, id)).ok).toBe(true);
    h.clock.now += 20_000;
    expect((await activity(h, id, 2, false)).body).toMatchObject({ minute: 1, active: false, activeMs: 20_000 });
    h.clock.now += 180_000;
    expect(await turn(h, id)).toMatchObject({ok: false, outcome: {status: 503, body: {code: "busy"}}});
    expect((await connect(h, id)).body).toMatchObject({ minute: 1, active: false, activeMs: 20_000 });
    expect((await activity(h, id, 1, true)).body).toMatchObject({ active: false, sequence: 2, activeMs: 20_000 });
    expect((await activity(h, id, 3, true)).body).toMatchObject({ minute: 1, activeMs: 20_000, active: true });
    h.clock.now += 39_999;
    expect((await activity(h, id, 4, true)).body).toMatchObject({ active: true, activeMs: 59_999, minute: 1 });
    h.clock.now++;
    expect((await turn(h, id)).ok).toBe(false);
    expect((await activity(h, id, 5, false)).body).toMatchObject({ active: false, activeMs: 60_000, minute: 1 });
    h.clock.now += 40_000;
    expect(spent(h.wallet)).toBe(15);
    expect((await activity(h, id, 6, true)).body).toMatchObject({ active: true, activeMs: 60_000, minute: 2, balance: 70 });
    expect((await activity(h, id, 6, true)).body).toMatchObject({ active: true, activeMs: 60_000, minute: 2 });
    h.clock.now += 5000;
    expect((await end(h, id)).body).toMatchObject({ seconds: 65, chargedMinutes: 2 });
    expect((await activity(h, id, 7, true)).status).toBe(409);
    expect(spent(h.wallet)).toBe(30);
    expect(h.deps.charge).toHaveBeenCalledTimes(2);
    expect(h.scheduled.length).toBeLessThanOrEqual(1);
  });

  it("sessizken dolan bakiye yeni dakika düşürmez, kullanım ödenen süreyi geçemez", async () => {
    const h = harness({}, { balance: 15 });
    const id = sessionIdOf(await open(h, { activeBilling: true }));
    expect((await connect(h, id)).body).toMatchObject({ balance: 15, minute: 0, active: false });
    expect(h.deps.charge).not.toHaveBeenCalled();
    expect((await activity(h, id, 1, true)).body).toMatchObject({ balance: 0, nextAffordable: false });
    h.clock.now += 75_000;
    expect((await activity(h, id, 2, false)).body).toMatchObject({ activeMs: 60_000, minute: 1 });
    h.clock.now += 60_000;
    expect((await activity(h, id, 3, true)).body).toMatchObject({ ok: false, code: "INSUFFICIENT_CREDITS" });
    expect((await end(h, id)).body).toMatchObject({ seconds: 60, chargedMinutes: 1 });
    expect(h.wallet.balance).toBe(0);
  });

  it("kesintide iade ilk etkin saniyelere göre tek kez yapılır", async () => {
    const h = harness();
    const id = sessionIdOf(await open(h, { activeBilling: true }));
    await connect(h, id);
    h.clock.now += 120_000;
    await activity(h, id, 1, true);
    h.clock.now += 4000;
    await activity(h, id, 2, false);
    h.clock.now += 30_000;
    expect((await end(h, id, "error")).body).toMatchObject({ seconds: 0, chargedMinutes: 0 });
    await end(h, id, "disconnected");
    expect(spent(h.wallet)).toBe(0);
    expect(h.deps.refund).toHaveBeenCalledTimes(1);
  });

  it("bildirim kaybolursa aynı defter anahtarı ile ikinci ücret almadan toparlanır", async () => {
    const h = harness();
    const id = sessionIdOf(await open(h, { activeBilling: true }));
    await connect(h, id);
    vi.spyOn(h.store, "put").mockResolvedValueOnce(false);
    expect((await activity(h, id, 1, true)).status).toBe(503);
    expect((await turn(h, id)).ok).toBe(false);
    expect((await activity(h, id, 1, true)).body).toMatchObject({ minute: 1, activeMs: 0, active: true });
    expect(spent(h.wallet)).toBe(15);
  });

  it("otuz dakika duvar saati katı sınırdır, kurucu muafiyeti korunur", async () => {
    const h = harness({}, { balance: 0, exempt: true });
    const id = sessionIdOf(await open(h, { activeBilling: true }));
    expect(h.deps.balance).not.toHaveBeenCalled();
    await connect(h, id);
    await activity(h, id, 1, true);
    h.clock.now += 5000;
    await activity(h, id, 2, false);
    h.clock.now += 1_795_000;
    expect((await turn(h, id, "listen")).ok).toBe(false);
    expect((await activity(h, id, 3, true)).body).toMatchObject({ ok: false, code: "max_duration" });
    expect((await end(h, id)).body).toMatchObject({ seconds: 5 });
    expect(spent(h.wallet)).toBe(0);
  });

  it("hediye ve eski sekme etkin süreye sonradan dönüştürülemez", async () => {
    const h = harness({
      gift: { status: async () => "eligible", claim: async () => "claimed", release: async () => true },
    });
    const gift = await open(h, { activeBilling: true });
    expect(gift.body).toMatchObject({ ok: true, access: "gift" });
    expect(gift.body).not.toHaveProperty("activeBilling");
    expect(h.deps.balance).not.toHaveBeenCalled();
    const id = sessionIdOf(gift);
    await connect(h, id);
    expect((await activity(h, id, 1, true)).status).toBe(400);
    expect(spent(h.wallet)).toBe(0);
    const old = sessionIdOf(await open(h, { gift: false }));
    await connect(h, old);
    expect((await activity(h, old, 1, false)).status).toBe(400);
    expect(spent(h.wallet)).toBe(15);
  });
});

describe("Bilge · yanıt tesliminden önce kesinleşen bağlantı kesintisi", () => {
  async function interrupted(mode: "debit" | "store" = "debit", previous = false, outage?: "refund" | "store", balance = 100) {
    const h = harness({}, { balance });
    const id = sessionIdOf(await open(h, { activeBilling: true }));
    await connect(h, id);
    if (previous) {
      await setRealtimeActivity(service, h.deps, { userId: USER, body: { sessionId: id, sequence: 1, active: true } });
      h.clock.now += 60_000;
      await setRealtimeActivity(service, h.deps, { userId: USER, body: { sessionId: id, sequence: 2, active: false } });
    }
    const controller = new AbortController();
    const debit = h.deps.charge;
    const save = h.store.put;
    const refund = h.deps.refund;
    h.deps.charge = async (...args) => {
      const result = await debit(...args);
      if (mode === "debit") controller.abort();
      return result;
    };
    h.store.put = async state => {
      if (state.status === "ended" && outage === "store") {
        outage = undefined;
        return false;
      }
      const stored = await save(state);
      if (mode === "store" && state.minutes.length > 0) controller.abort();
      return stored;
    };
    let attempts = 0;
    h.deps.refund = async (...args) => {
      // Ücreti iade etmeden önce aynı anahtarla yeni üretim yolu kapanmalı.
      expect(await h.store.get(id)).toMatchObject({ ok: true, value: { status: "ended" } });
      attempts++;
      if (outage === "refund") {
        outage = undefined;
        throw new Error("geçici ağ kesintisi");
      }
      return refund(...args);
    };
    const approval = await authorizeVoiceReply(service, h.deps, USER, id, controller.signal, "deliver");
    expect(approval.ok).toBe(false);
    return { h, id, refundAttempts: () => attempts };
  }

  it.each(["debit", "store"] as const)("iptal %s sırasında gelirse uygulama dönmese bile ücret geri gelir", async mode => {
    const { h, id, refundAttempts } = await interrupted(mode);
    expect(spent(h.wallet)).toBe(0);
    expect(h.wallet.balance).toBe(100);
    expect(await authorizeVoiceReply(service, h.deps, USER, id, new AbortController().signal, "deliver"))
      .toMatchObject({ ok: false, code: "session_gone" });
    await Promise.all(h.scheduled.map(task => task()));
    h.clock.now += 1_801_000;
    expect((await end(h, id)).body).toMatchObject({ seconds: 0, chargedMinutes: 0 });
    await end(h, id, "disconnected");
    expect(refundAttempts()).toBe(1);
  });

  it("önceden oynatılan dakika korunur, geçici kayıt hatasında yalnız çıkmayan yeni yanıt iade edilir", async () => {
    const { h, id, refundAttempts } = await interrupted("debit", true, "store");
    expect(spent(h.wallet)).toBe(15);
    expect([...h.wallet.refunded]).toEqual([minuteChargeKey(id, 2)]);
    expect((await end(h, id)).body).toMatchObject({ seconds: 60, chargedMinutes: 1 });
    expect(refundAttempts()).toBe(1);
  });

  it.each(["end", "replace"] as const)("ilk iade başarısız olursa %s aynı anahtarı yeniden dener", async path => {
    const { h, id, refundAttempts } = await interrupted("debit", false, "refund");
    expect(spent(h.wallet)).toBe(15);
    if (path === "end") await end(h, id);
    else {
      const replacement = await open(h, { activeBilling: true });
      expect(replacement.body.ok).toBe(true);
      expect((await connect(h, sessionIdOf(replacement))).body).toMatchObject({ minute: 0, balance: 100 });
    }
    expect(spent(h.wallet)).toBe(0);
    expect((await end(h, id)).body).toMatchObject({ seconds: 0, chargedMinutes: 0 });
    expect(refundAttempts()).toBe(2);
  });

  it("son 15 kredi için başarısız iade açılışta tekrar doğrulanır, yeni oturumdan kesilmez", async () => {
    const { h, id, refundAttempts } = await interrupted("debit", false, "refund", 15);
    expect(h.wallet.balance).toBe(0);
    // Başka kullanıcıya yanlış işaretçi düşse bile iade edilemez.
    await h.store.setUserSession(OTHER, id);
    expect((await createVoiceSession(service, h.deps, { userId: OTHER, body: { activeBilling: true } })).status).toBe(402);
    expect(refundAttempts()).toBe(1);
    const opened = await open(h, { activeBilling: true });
    expect(opened.body.ok).toBe(true);
    expect((await connect(h, sessionIdOf(opened))).body).toMatchObject({ minute: 0, balance: 15 });
    await end(h, id);
    expect(refundAttempts()).toBe(2);
    expect(h.wallet.balance).toBe(15);
  });

  it("bakiyesi sıfırlanan öğrencinin çalışan dersini kapatmaz veya ücretini geri almaz", async () => {
    const h = harness({}, { balance: 15 });
    const id = sessionIdOf(await open(h, { activeBilling: true }));
    await connect(h, id);
    await setRealtimeActivity(service, h.deps, { userId: USER, body: { sessionId: id, sequence: 1, active: true } });
    expect((await open(h, { activeBilling: true })).status).toBe(402);
    expect(await h.store.get(id)).toMatchObject({ ok: true, value: { status: "active" } });
    expect(h.deps.refund).not.toHaveBeenCalled();
  });

  it("teslim izninden sonraki iptal, oynatılmış dakikayı geri almaz", async () => {
    const h = harness();
    const id = sessionIdOf(await open(h, { activeBilling: true }));
    await connect(h, id);
    const controller = new AbortController();
    expect((await authorizeVoiceReply(service, h.deps, USER, id, controller.signal, "deliver")).ok).toBe(true);
    await setRealtimeActivity(service, h.deps, { userId: USER, body: { sessionId: id, sequence: 1, active: true } });
    h.clock.now += 10_000;
    controller.abort();
    expect((await end(h, id)).body).toMatchObject({ seconds: 10, chargedMinutes: 1 });
    expect(spent(h.wallet)).toBe(15);
    expect(h.deps.refund).not.toHaveBeenCalled();
  });
});

describe("K066 / 8.5 · ödeme hizmeti ve ses oturumu farklı anda kesilirse", () => {
  async function paidMinute(balance = 100) {
    const h = harness({}, { balance });
    const id = sessionIdOf(await open(h, { activeBilling: true }));
    await connect(h, id);
    const active = (sequence: number, active: boolean) => setRealtimeActivity(service, h.deps,
      { userId: USER, body: { sessionId: id, sequence, active } });
    await active(1, true);
    h.clock.now += 60_000;
    await active(2, false);
    const deliver = () => authorizeVoiceReply(service, h.deps, USER, id, new AbortController().signal, "deliver");
    return { h, id, active, deliver };
  }

  it("oturum kaydı baştan kapalıysa yeni kesinti denemez", async () => {
    const { h, deliver } = await paidMinute();
    vi.spyOn(h.store, "put").mockResolvedValue(false);
    expect(await deliver()).toMatchObject({ ok: false, code: "busy" });
    expect(spent(h.wallet)).toBe(15);
    expect(h.deps.charge).toHaveBeenCalledTimes(1);
  });

  it.each(["durma", "yazma", "bağlantı"] as const)("ikinci dakika, %s kaybı sonrası yeniden açarken bir kez uzlaştırılır", async path => {
    const { h, id, deliver } = await paidMinute();
    const debit = h.deps.charge;
    const put = h.store.put;
    h.deps.charge = async (...args) => {
      const result = await debit(...args);
      if (path === "durma") throw new Error("işlemden sonra sunucu durdu");
      if (path === "yazma") h.store.put = async () => false;
      return result;
    };
    if (path === "durma") await expect(deliver()).rejects.toThrow("sunucu durdu");
    else expect((await deliver()).ok).toBe(path === "bağlantı");
    h.store.put = put;
    h.deps.charge = debit;
    h.clock.now += 120_000;
    const replacement = await open(h, { activeBilling: true });
    expect(replacement.body.ok).toBe(true);
    expect((await connect(h, sessionIdOf(replacement))).body).toMatchObject({ ok: true, balance: 85 });
    expect(h.wallet.balance).toBe(85);
    expect((await end(h, id, "disconnected")).body).toMatchObject({ chargedMinutes: 1, seconds: 60 });
    expect([...h.wallet.refunded]).toEqual([minuteChargeKey(id, 2)]);
    expect(h.deps.refund).toHaveBeenCalledTimes(1);
    expect(spent(h.wallet)).toBe(15);
  });

  it("son dakika izni sonrası bağlantı koptuğunda sıfır bakiye iade yolunu kapatmaz", async () => {
    const { h, id, deliver } = await paidMinute(30);
    expect((await deliver()).ok).toBe(true);
    expect(h.wallet.balance).toBe(0);
    h.clock.now += 120_000;
    const next = await open(h, { activeBilling: true });
    expect(next.body.ok).toBe(true);
    expect((await connect(h, sessionIdOf(next))).body).toMatchObject({ balance: 15 });
    expect([...h.wallet.refunded]).toEqual([minuteChargeKey(id, 2)]);
  });

  it("kesinti öncesi sunucu durduğunda defterde bulunmayan dakika için fazladan iade yok", async () => {
    const { h, deliver } = await paidMinute();
    h.deps.charge = async () => { throw new Error("işlem gönderilmedi"); };
    await expect(deliver()).rejects.toThrow("gönderilmedi");
    h.deps.refund = vi.fn(async () => ({ ok: false, refunded: 0, originalMissing: true as const }));
    expect((await open(h, { activeBilling: true })).body.ok).toBe(true);
    expect(h.wallet.balance).toBe(85);
    expect([...h.wallet.refunded]).toEqual([]);
  });

  it("durmaksızın konuşurken ikinci kesinti yarıda kalırsa ilk dakikanın 60 saniyesi korunur", async () => {
    const h = harness();
    const id = sessionIdOf(await open(h, { activeBilling: true }));
    await connect(h, id);
    const active = (sequence: number) => setRealtimeActivity(service, h.deps,
      { userId: USER, body: { sessionId: id, sequence, active: true } });
    await active(1);
    h.clock.now += 60_000;
    const debit = h.deps.charge;
    h.deps.charge = async (...args) => {
      await debit(...args);
      throw new Error("bildirim kayboldu");
    };
    await expect(active(2)).rejects.toThrow("kayboldu");
    expect((await end(h, id, "disconnected")).body).toMatchObject({ chargedMinutes: 1, seconds: 60 });
    expect(h.wallet.balance).toBe(85);
  });

  it("teslim izninden sonra oynatım başlayan ikinci dakika korunur", async () => {
    const { h, id, active, deliver } = await paidMinute();
    expect((await deliver()).ok).toBe(true);
    await active(3, true);
    h.clock.now += 3_000;
    await end(h, id, "disconnected");
    await open(h, { activeBilling: true });
    expect(spent(h.wallet)).toBe(30);
    expect(h.deps.refund).not.toHaveBeenCalled();
  });
});
