import "server-only";
import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { deductCredits, refundCreditsByKey, type DeductResult } from "@/lib/credits/service";
import { readVoiceBalance, resolveRealtimeAccess } from "@/lib/tutor/realtime/access";
import {
  billedSeconds,
  chargedMinutes,
  minuteChargeKey,
  nextMinuteAffordable,
  paidUntilMs,
  refundPlan,
  tickDecision,
  turnWindowOpen,
  watchdogDueMs,
  type MinuteCharge,
} from "@/lib/tutor/realtime/billing";
import {
  BOARD_CARD_MAX,
  END_REASONS,
  REALTIME_MAX_SESSION_SECONDS,
  REALTIME_MINUTE_CREDITS,
  REALTIME_MINUTE_SECONDS,
  REALTIME_TICK_LEAD_SECONDS,
  REALTIME_VOICE_IDS,
  REALTIME_WARN_SECONDS,
  REFUSAL_MESSAGE,
  SDP_MAX_CHARS,
  TRANSCRIPT_MAX_TURNS,
  insufficientVoiceMessage,
  type RealtimeAccess,
  type RealtimeConnectedResponse,
  type RealtimeCreateResponse,
  type RealtimeEndReason,
  type RealtimeEndResponse,
  type RealtimeFailure,
  type RealtimeFailureCode,
  type RealtimeMinuteOk,
  type RealtimeTickResponse,
  type RealtimeUsageSnapshot,
} from "@/lib/tutor/realtime/config";
import { createRealtimeCall, hangupRealtimeCall, realtimeSessionConfig, realtimeVoice } from "@/lib/tutor/realtime/openai-call";
import { loadVoiceContext, recordRealtimeUsage, saveVoiceConversation, type VoiceContext } from "@/lib/tutor/realtime/persist";
import { defaultRealtimeStore, type RealtimeSessionState, type RealtimeStore } from "@/lib/tutor/realtime/store";
import { composeSavedTurns, type SavedTurn } from "@/lib/tutor/realtime/transcript";
import { laterUsage, sanitizeUsage } from "@/lib/tutor/realtime/usage";

/*
  Canlı sesli öğretmenin sunucu akışı (21 Kasım 2026; ücret 3 Aralık 2026 Merkezi Kredi). Dört uç (/realtime-session,
  /connected, /tick, /end) ve bekçi bu dosyadaki işlevleri çağırır; uç dosyaları yalnız kimlik, bayrak ve hız sınırını
  yapar. Bağımlılıklar (`RealtimeDeps`) dışarıdan verilebilir: birim testleri sahteyle, fikstür ucu kimliksiz ve kredisiz
  bir yolla aynı kodu koşar.

  Kural özeti (ayrıntı `billing.ts`):
  - Açılış: paket kilidi yok. Kurucu muaf; öbür herkesin bakiyesi bir dakikaya (15 Kredi) yetmeli, yetmiyorsa
    `INSUFFICIENT_CREDITS` (hiçbir şey düşmez). Sonra OpenAI çağrısı. Kredi açılışta DÜŞMEZ.
  - /connected: bağlantı gerçekten kurulunca ilk dakikanın 15 Kredisi düşer. Yetmezse görüşme kapanır
    (`INSUFFICIENT_CREDITS`).
  - /tick: dakika başlayınca (sunucu saatiyle) o dakikanın 15 Kredisi düşer, aynı dakika ikinci kez kesilmez; yetmezse
    eksiye düşürmeden görüşme kapanır (402). Cevap bir sonraki dakikaya bakiyenin yetip yetmediğini söyler (istemci son
    15 sn'de uyarır).
  - Bekçi: bağlantı 15 sn içinde bildirilmezse (0 Kredi) ya da ödenen sürenin bitiminden 15 sn sonra yeni dakika yoksa
    çağrıyı kapatır.
  - /end: çağrıyı kapatır, ilk 5 sn'de teknik hatayla kopan görüşmenin ilk dakikasını iade eder, konuşmayı sohbete
    yazar, gider satırlarını kaydeder (her biri bir kez).
  - Aynı öğrencinin açık oturumu varsa yenisi açılırken eskisi kapanır (sayfa yenilendi, ikinci sekme).
*/

export type MinuteChargeInput = { userId: string; sessionId: string; minute: number; key: string };

export type RealtimeDeps = {
  store: RealtimeStore;
  apiKey: string | undefined;
  now: () => number;
  newId: () => string;
  /** Yanıttan sonra çalışacak iş (uçta `after`). */
  schedule: (task: () => Promise<void>) => void;
  sleep: (ms: number) => Promise<void>;
  access: typeof resolveRealtimeAccess;
  /** Harcanabilir bakiye; okunamazsa null. */
  balance: (service: SupabaseClient, userId: string) => Promise<number | null>;
  /** Dakikanın kredisi (doğrudan kesinti, anahtarla bir kez). */
  charge: (service: SupabaseClient, input: MinuteChargeInput) => Promise<DeductResult>;
  /** Dakikanın iadesi (aynı havuzlara, bir kez). */
  refund: (service: SupabaseClient, input: { userId: string; key: string; reason: string }) => Promise<{ ok: boolean; refunded: number }>;
  loadContext: typeof loadVoiceContext;
  createCall: typeof createRealtimeCall;
  hangup: typeof hangupRealtimeCall;
  saveConversation: typeof saveVoiceConversation;
  recordUsage: typeof recordRealtimeUsage;
};

export function defaultRealtimeDeps(overrides: Partial<RealtimeDeps> = {}): RealtimeDeps {
  return {
    store: defaultRealtimeStore(),
    apiKey: process.env.OPENAI_API_KEY,
    now: () => Date.now(),
    newId: () => randomUUID(),
    schedule: (task) => void task().catch(() => undefined),
    sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    access: resolveRealtimeAccess,
    balance: readVoiceBalance,
    charge: (service, input) =>
      deductCredits(service, {
        userId: input.userId,
        amount: REALTIME_MINUTE_CREDITS,
        featureKey: "live_voice_minute",
        idempotencyKey: input.key,
        metadata: { action_code: "REALTIME_VOICE_MINUTE", session: input.sessionId, minute: input.minute },
      }),
    refund: (service, input) =>
      refundCreditsByKey(service, { userId: input.userId, originalIdempotencyKey: input.key, reason: input.reason }),
    loadContext: loadVoiceContext,
    createCall: createRealtimeCall,
    hangup: hangupRealtimeCall,
    saveConversation: saveVoiceConversation,
    recordUsage: recordRealtimeUsage,
    ...overrides,
  };
}

export type Outcome<T> = { status: number; body: T };

const refusal = (status: number, code: RealtimeFailureCode): Outcome<RealtimeFailure> => ({
  status,
  body: { ok: false, code, message: REFUSAL_MESSAGE[code] },
});

/** 402 `INSUFFICIENT_CREDITS`: gereken (15), mevcut, eksik. */
function insufficient(available: number): Outcome<RealtimeFailure> {
  const have = Math.max(0, Math.trunc(available));
  return {
    status: 402,
    body: {
      ok: false,
      code: "INSUFFICIENT_CREDITS",
      message: insufficientVoiceMessage(have),
      required: REALTIME_MINUTE_CREDITS,
      available: have,
      deficit: Math.max(0, REALTIME_MINUTE_CREDITS - have),
    },
  };
}

export const createBodySchema = z.object({
  sdp: z.string().min(10).max(SDP_MAX_CHARS),
  conversationId: z.string().uuid().nullish(),
  prepId: z.string().uuid().nullish(),
  /** Öğretmenin sesi (4 Aralık 2026): yalnız listedeki sesler; yeniden bağlanmada oturumun sesi kalır. */
  voice: z.enum(REALTIME_VOICE_IDS).optional(),
  /** Başlangıç konuşma hızı; listede yoksa normal. */
  speed: z.number().min(0.5).max(1.5).optional(),
  /** Bağlantı kopunca aynı oturuma yeniden bağlanma (ek dakika ya da kredi yok). */
  resumeSessionId: z.string().uuid().optional(),
});

/** Bir oturumda en çok bu kadar yeniden bağlanma (istemci her kopuşta en çok 3 dener; kötüye kullanım sınırı). */
export const REALTIME_RESUME_MAX = 10;

export const connectedBodySchema = z.object({
  sessionId: z.string().uuid(),
});

export const tickBodySchema = z.object({
  sessionId: z.string().uuid(),
  minute: z.number().int().min(2).max(1000),
  usage: z.unknown().optional(),
});

export const endBodySchema = z.object({
  sessionId: z.string().uuid(),
  reason: z.enum(END_REASONS as unknown as [RealtimeEndReason, ...RealtimeEndReason[]]).default("user"),
  connected: z.boolean().default(true),
  turns: z.array(z.unknown()).max(TRANSCRIPT_MAX_TURNS * 2).default([]),
  cards: z.array(z.unknown()).max(BOARD_CARD_MAX * 4).optional(),
  usage: z.unknown().optional(),
});

/** Yeni ücret modelinin oturumu mu (yayın anında açık kalan eski oturum değil). */
function current(state: RealtimeSessionState): boolean {
  return state.billing === 2 && Array.isArray(state.minutes);
}

function minuteOk(state: RealtimeSessionState, minute: number): Outcome<RealtimeMinuteOk> {
  return {
    status: 200,
    body: {
      ok: true,
      minute,
      paidSeconds: minute * REALTIME_MINUTE_SECONDS,
      balance: state.exempt ? null : state.balance,
      nextAffordable: nextMinuteAffordable(state.balance, state.exempt),
    },
  };
}

/* ---------------------------------------------------------------------------------------------------------------- */
/* Dakikanın kredisi                                                                                                  */
/* ---------------------------------------------------------------------------------------------------------------- */

type ChargeOutcome = { kind: "charged" } | { kind: "insufficient"; available: number } | { kind: "error" };

/** Dakika n'nin kredisini düşer ve durumu günceller (aynı dakika ikinci kez kesilmez). */
async function chargeMinute(
  service: SupabaseClient,
  deps: RealtimeDeps,
  state: RealtimeSessionState,
  minute: number,
): Promise<ChargeOutcome> {
  const key = minuteChargeKey(state.id, minute);
  const result = await deps.charge(service, { userId: state.userId, sessionId: state.id, minute, key });
  if (!result.ok) {
    if (result.error === "INSUFFICIENT_CREDITS") return { kind: "insufficient", available: result.available ?? 0 };
    console.warn("realtime_minute_charge_failed", { sessionId: state.id, minute });
    return { kind: "error" };
  }
  if (!state.minutes.some((entry) => entry.minute === minute)) {
    state.minutes.push({ minute, key, charged: result.charged, settle: "charged" });
  }
  state.exempt = state.exempt || result.exempt;
  state.balance = result.exempt ? null : result.balance;
  return { kind: "charged" };
}

/** İade edilecek dakikalar (bir kez). Düşerse satır "charged"da kalır; kayıtta görünür. */
async function refundMinutes(
  service: SupabaseClient,
  deps: RealtimeDeps,
  state: RealtimeSessionState,
  entries: MinuteCharge[],
  reason: string,
): Promise<void> {
  for (const entry of entries) {
    try {
      const result = await deps.refund(service, { userId: state.userId, key: entry.key, reason });
      if (result.ok) entry.settle = "refunded";
      else console.warn("realtime_minute_refund_failed", { sessionId: state.id, minute: entry.minute });
    } catch {
      console.warn("realtime_minute_refund_failed", { sessionId: state.id, minute: entry.minute });
    }
  }
}

/* ---------------------------------------------------------------------------------------------------------------- */
/* Kapanış: çağrıyı kapat, kurala göre iade et (bir kez).                                                             */
/* ---------------------------------------------------------------------------------------------------------------- */

/** Oturumu kapatır (çağrı + iadeler). Kilit çağıranda. Zaten kapalıysa dokunmaz. */
async function finalize(
  service: SupabaseClient,
  deps: RealtimeDeps,
  state: RealtimeSessionState,
  input: { reason: RealtimeEndReason; at: number; hangupAfterResponse?: boolean },
): Promise<RealtimeSessionState> {
  if (state.status === "ended") return state;
  // Öğrenci bitirdiyse bağlantıyı istemci zaten kapattı: çağrının sunucuda kapatılması yanıtı bekletmez (yanıttan sonra).
  const apiKey = deps.apiKey;
  if (apiKey && input.hangupAfterResponse) deps.schedule(() => deps.hangup(apiKey, state.callId).then(() => undefined));
  else if (apiKey) await deps.hangup(apiKey, state.callId);
  if (current(state)) {
    // Ücrete esas bitiş ödenen süreyi geçemez (bekçi geç kalsa da fazladan süre yazılmaz).
    const endedAt =
      state.connectedAt === null ? input.at : Math.min(input.at, paidUntilMs(state.connectedAt, state.minutes.length));
    const refunds = refundPlan({ connectedAt: state.connectedAt, minutes: state.minutes, endedAt, reason: input.reason });
    await refundMinutes(service, deps, state, refunds, input.reason === "disconnected" || input.reason === "error" ? "grace_disconnect" : "minute_not_started");
    state.endedAt = endedAt;
  } else {
    // Eski oturum (yayın anında açıktı): eski ayırmalar takılı ayırma temizliğiyle öğrenci lehine kapanır.
    state.endedAt = input.at;
  }
  state.status = "ended";
  state.endReason = input.reason;
  return state;
}

async function withLock<T>(
  deps: RealtimeDeps,
  sessionId: string,
  work: () => Promise<T>,
  onBusy: () => T,
): Promise<T> {
  const release = await deps.store.lock(sessionId);
  if (!release) return onBusy();
  try {
    return await work();
  } finally {
    await release().catch(() => undefined);
  }
}

/* ---------------------------------------------------------------------------------------------------------------- */
/* Bekçi                                                                                                              */
/* ---------------------------------------------------------------------------------------------------------------- */

/**
 * Bağlantı penceresinin ya da ödenen sürenin bitiminden sonra çalışır: bağlantı bildirilmediyse ya da süre uzamadıysa
 * (yeni dakika düşmediyse) çağrıyı kapatır. Durum okunamazsa (Redis ulaşılamıyor) elindeki çağrı kimliğiyle kapatır:
 * bedava konuşma kalmasın.
 */
export async function runRealtimeWatchdog(
  service: SupabaseClient,
  deps: RealtimeDeps,
  input: { sessionId: string; callId: string | null; minutesAtSchedule: number; connectedAtSchedule?: boolean; dueAt: number },
): Promise<"extended" | "ended" | "closed" | "hung_up_blind"> {
  const wait = input.dueAt - deps.now();
  if (wait > 0) await deps.sleep(wait);
  const read = await deps.store.get(input.sessionId);
  if (!read.ok) {
    if (deps.apiKey) await deps.hangup(deps.apiKey, input.callId);
    console.warn("realtime_watchdog_blind_hangup", { sessionId: input.sessionId });
    return "hung_up_blind";
  }
  const moved = (state: RealtimeSessionState) =>
    state.minutes.length > input.minutesAtSchedule || (!input.connectedAtSchedule && state.connectedAt !== null);
  const state = read.value;
  if (!state || state.status === "ended") return "closed";
  if (moved(state)) return "extended";
  return withLock(
    deps,
    input.sessionId,
    async () => {
      const fresh = await deps.store.get(input.sessionId);
      const latest = fresh.ok ? fresh.value : null;
      if (!latest || latest.status === "ended") return "closed" as const;
      if (moved(latest)) return "extended" as const;
      // Bağlantı hiç bildirilmedi: kredi düşmedi, çağrı kapanır. Bağlandıysa süre uzamadı.
      await finalize(service, deps, latest, {
        reason: latest.connectedAt === null ? "disconnected" : "watchdog",
        at: deps.now(),
      });
      if (!latest.usageRecorded && latest.usage) {
        await deps.recordUsage(service, { userId: latest.userId, usage: latest.usage });
        latest.usageRecorded = true;
      }
      await deps.store.put(latest);
      console.info("realtime_session_ended", {
        sessionId: latest.id,
        reason: latest.endReason,
        minutes: chargedMinutes(latest.minutes ?? []),
      });
      return "ended" as const;
    },
    () => "extended" as const,
  );
}

function scheduleWatchdog(service: SupabaseClient, deps: RealtimeDeps, state: RealtimeSessionState): void {
  const dueAt = watchdogDueMs({ startedAt: state.startedAt, connectedAt: state.connectedAt, minutes: state.minutes.length });
  deps.schedule(() =>
    runRealtimeWatchdog(service, deps, {
      sessionId: state.id,
      callId: state.callId,
      minutesAtSchedule: state.minutes.length,
      connectedAtSchedule: state.connectedAt !== null,
      dueAt,
    }).then(() => undefined),
  );
}

/* ---------------------------------------------------------------------------------------------------------------- */
/* Açılış                                                                                                             */
/* ---------------------------------------------------------------------------------------------------------------- */

async function closePrevious(service: SupabaseClient, deps: RealtimeDeps, userId: string): Promise<boolean> {
  const pointer = await deps.store.userSession(userId);
  if (!pointer.ok) return false;
  if (!pointer.value) return true;
  const previousId = pointer.value;
  await withLock(
    deps,
    previousId,
    async () => {
      const read = await deps.store.get(previousId);
      const previous = read.ok ? read.value : null;
      if (!previous || previous.userId !== userId || previous.status === "ended") return;
      await finalize(service, deps, previous, { reason: "replaced", at: deps.now() });
      await deps.store.put(previous);
    },
    () => undefined,
  );
  return true;
}

export type CreateInput = {
  userId: string;
  body: z.infer<typeof createBodySchema>;
};

export async function createRealtimeSession(
  service: SupabaseClient,
  deps: RealtimeDeps,
  input: CreateInput,
): Promise<Outcome<RealtimeCreateResponse>> {
  if (!deps.apiKey) return refusal(503, "unavailable");
  const { userId, body } = input;
  if (!/^v=0/.test(body.sdp.trim())) return refusal(400, "failed");
  if (body.resumeSessionId) return resumeRealtimeSession(service, deps, { userId, body, sessionId: body.resumeSessionId });

  const decision = await deps.access(service, userId);
  const access: RealtimeAccess = decision.kind;
  // Merkezi Kredi (3 Aralık 2026): paket kilidi yok; bakiye bir dakikaya yetmeli. Burada kredi DÜŞMEZ.
  if (access !== "founder") {
    const balance = await deps.balance(service, userId);
    if (balance !== null && balance < REALTIME_MINUTE_CREDITS) return insufficient(balance);
  }

  // Talimatın okumaları önceki oturum kapanırken paralel başlar (açılış gecikmesi kısalsın).
  const contextWork: Promise<VoiceContext> = deps.loadContext(service, userId, {
    conversationId: body.conversationId ?? null,
    prepId: body.prepId ?? null,
    trial: false,
  });

  if (!(await closePrevious(service, deps, userId))) {
    void contextWork.catch(() => undefined);
    return refusal(503, "busy");
  }

  const sessionId = deps.newId();
  let context: VoiceContext;
  try {
    context = await contextWork;
  } catch {
    return refusal(503, "failed");
  }

  const call = await deps.createCall({
    apiKey: deps.apiKey,
    sdp: body.sdp,
    session: realtimeSessionConfig({
      instructions: context.instructions,
      sttTerms: context.sttTerms ?? [],
      voice: body.voice,
      speed: body.speed,
    }),
    userId,
  });
  if (!call.ok) {
    console.warn("realtime_call_create_failed", { status: call.status, quota: call.quotaExhausted, detail: call.message.slice(0, 160) });
    return refusal(call.quotaExhausted ? 503 : 502, call.quotaExhausted ? "unavailable" : "failed");
  }

  const state: RealtimeSessionState = {
    id: sessionId,
    userId,
    billing: 2,
    callId: call.callId,
    voice: realtimeVoice(body.voice),
    reconnects: 0,
    access,
    startedAt: deps.now(),
    connectedAt: null,
    status: "active",
    minutes: [],
    exempt: access === "founder",
    balance: null,
    endedAt: null,
    endReason: null,
    conversationId: context.conversationId,
    prepId: context.prepId,
    usage: null,
    usageRecorded: false,
    saved: false,
    savedConversationId: null,
  };
  const stored = (await deps.store.put(state)) && (await deps.store.setUserSession(userId, sessionId));
  if (!stored) {
    // Süre sayılamaz: çağrı açık bırakılmaz (kredi düşmedi).
    await deps.hangup(deps.apiKey, call.callId);
    return refusal(503, "busy");
  }
  scheduleWatchdog(service, deps, state);
  console.info("realtime_session_started", { sessionId, access, hasCallId: Boolean(call.callId) });
  return {
    status: 200,
    body: {
      ok: true,
      sessionId,
      sdp: call.answer,
      access,
      minuteSeconds: REALTIME_MINUTE_SECONDS,
      minuteCredits: REALTIME_MINUTE_CREDITS,
      warnSeconds: REALTIME_WARN_SECONDS,
      maxSeconds: REALTIME_MAX_SESSION_SECONDS,
      tickLeadSeconds: REALTIME_TICK_LEAD_SECONDS,
      boardCardMax: BOARD_CARD_MAX,
    },
  };
}

/* ---------------------------------------------------------------------------------------------------------------- */
/* Yazı tabanlı ses motoru (4 Aralık 2026): oturum SDP'siz açılır, sözler tur ucunda işlenir                         */
/* ---------------------------------------------------------------------------------------------------------------- */

export const voiceCreateBodySchema = z.object({
  conversationId: z.string().uuid().nullish(),
  prepId: z.string().uuid().nullish(),
  /** Öğretmenin sesi (yalnız listedeki sesler); görüşme boyunca aynı. */
  voice: z.enum(REALTIME_VOICE_IDS).optional(),
  /** Başlangıç konuşma hızı (her tur kendi hızını gönderir). */
  speed: z.number().min(0.5).max(1.5).optional(),
});

export type VoiceCreateResponse =
  | {
      ok: true;
      sessionId: string;
      access: RealtimeAccess;
      minuteSeconds: number;
      minuteCredits: number;
      warnSeconds: number;
      maxSeconds: number;
      tickLeadSeconds: number;
      boardCardMax: number;
    }
  | RealtimeFailure;

/**
 * Oturum açılışı (yazı tabanlı motor). Kural eskisiyle aynı: paket kilidi yok, kurucu muaf, öbür herkesin bakiyesi bir
 * dakikaya (15 Kredi) yetmeli; kredi açılışta DÜŞMEZ (ilk dakika /connected'da). OpenAI'ye açılışta istek gitmez:
 * yönerge (konu-tarafsız), kayıtlı son mesajlar ve açılış selamı oturum durumuna bir kez yazılır.
 */
export async function createVoiceSession(
  service: SupabaseClient,
  deps: RealtimeDeps,
  input: { userId: string; body: z.infer<typeof voiceCreateBodySchema> },
): Promise<Outcome<VoiceCreateResponse>> {
  if (!deps.apiKey) return refusal(503, "unavailable");
  const { userId, body } = input;
  const decision = await deps.access(service, userId);
  const access: RealtimeAccess = decision.kind;
  if (access !== "founder") {
    const balance = await deps.balance(service, userId);
    if (balance !== null && balance < REALTIME_MINUTE_CREDITS) return insufficient(balance);
  }
  const contextWork: Promise<VoiceContext> = deps.loadContext(service, userId, {
    conversationId: body.conversationId ?? null,
    prepId: body.prepId ?? null,
    trial: false,
  });
  if (!(await closePrevious(service, deps, userId))) {
    void contextWork.catch(() => undefined);
    return refusal(503, "busy");
  }
  let context: VoiceContext;
  try {
    context = await contextWork;
  } catch {
    return refusal(503, "failed");
  }
  const sessionId = deps.newId();
  const state: RealtimeSessionState = {
    id: sessionId,
    userId,
    billing: 2,
    engine: "text",
    callId: null,
    voice: realtimeVoice(body.voice),
    reconnects: 0,
    access,
    startedAt: deps.now(),
    connectedAt: null,
    status: "active",
    minutes: [],
    exempt: access === "founder",
    balance: null,
    endedAt: null,
    endReason: null,
    conversationId: context.conversationId,
    prepId: context.prepId,
    usage: null,
    usageRecorded: false,
    saved: false,
    savedConversationId: null,
    instructions: context.voiceInstructions ?? context.instructions,
    seedHistory: (context.seedHistory ?? []).slice(-6),
    greeting: context.greeting ?? "Merhaba! Seni dinliyorum, ne sormak istersin?",
  };
  const stored = (await deps.store.put(state)) && (await deps.store.setUserSession(userId, sessionId));
  if (!stored) return refusal(503, "busy");
  scheduleWatchdog(service, deps, state);
  console.info("voice_session_started", { sessionId, access, engine: "text" });
  return {
    status: 200,
    body: {
      ok: true,
      sessionId,
      access,
      minuteSeconds: REALTIME_MINUTE_SECONDS,
      minuteCredits: REALTIME_MINUTE_CREDITS,
      warnSeconds: REALTIME_WARN_SECONDS,
      maxSeconds: REALTIME_MAX_SESSION_SECONDS,
      tickLeadSeconds: REALTIME_TICK_LEAD_SECONDS,
      boardCardMax: BOARD_CARD_MAX,
    },
  };
}

/**
 * Tur ucunun oturum denetimi: öğrencinin, açık, yazı tabanlı motorun oturumu; bağlantı bildirilmiş ve ödenen süre
 * dolmamış olmalı (`turnWindowOpen`). Değilse ret (söz işlenmez, model çağrılmaz).
 */
export async function loadVoiceTurnState(
  deps: RealtimeDeps,
  input: { userId: string; sessionId: string },
): Promise<{ ok: true; state: RealtimeSessionState } | { ok: false; outcome: Outcome<RealtimeFailure> }> {
  const read = await deps.store.get(input.sessionId);
  if (!read.ok) return { ok: false, outcome: refusal(503, "busy") };
  const state = read.value;
  if (!state || state.userId !== input.userId || !current(state) || state.engine !== "text") {
    return { ok: false, outcome: refusal(404, "session_gone") };
  }
  if (state.status === "ended") {
    return { ok: false, outcome: refusal(409, state.endReason === "quota" ? "quota" : "session_gone") };
  }
  if (!turnWindowOpen({ connectedAt: state.connectedAt, minutes: state.minutes.length, now: deps.now() })) {
    return { ok: false, outcome: refusal(409, state.connectedAt === null ? "session_gone" : "quota") };
  }
  return { ok: true, state };
}

/* ---------------------------------------------------------------------------------------------------------------- */
/* Yeniden bağlanma (4 Aralık 2026): aynı oturum, yeni bağlantı, ek kredi yok                                        */
/* ---------------------------------------------------------------------------------------------------------------- */

/**
 * Wi-Fi / mobil veri geçişinde kopan bağlantı için yeni bir OpenAI çağrısı AYNI oturuma bağlanır. Dakikalar bağlantı
 * anından (sunucu saatiyle) saymayı sürdürür: yeniden bağlanma ne yeni dakika ne kredi düşürür, /connected yeniden
 * çağrılmaz. Konuşma geçmişini istemci yeni bağlantıya aktarır (satırlar ve görselin notu); talimat "selam verme,
 * kaldığın yerden sürdür" der. Oturumun sesi korunur. Eski çağrı kapatılır. Bağlantısı hiç kurulmamış, kapanmış ya da
 * başkasının oturumu yeniden açılmaz.
 */
async function resumeRealtimeSession(
  service: SupabaseClient,
  deps: RealtimeDeps,
  input: { userId: string; body: z.infer<typeof createBodySchema>; sessionId: string },
): Promise<Outcome<RealtimeCreateResponse>> {
  const apiKey = deps.apiKey;
  if (!apiKey) return refusal(503, "unavailable");
  const { userId, body, sessionId } = input;
  const read = await deps.store.get(sessionId);
  if (!read.ok) return refusal(503, "busy");
  const before = read.value;
  if (!before || before.userId !== userId || !current(before)) return refusal(404, "session_gone");
  if (before.status === "ended") return refusal(409, before.endReason === "quota" ? "quota" : "session_gone");
  if (before.connectedAt === null || (before.reconnects ?? 0) >= REALTIME_RESUME_MAX) return refusal(409, "session_gone");

  let context: VoiceContext;
  try {
    context = await deps.loadContext(service, userId, {
      conversationId: before.conversationId,
      prepId: before.prepId,
      trial: false,
      resumed: true,
    });
  } catch {
    return refusal(503, "failed");
  }
  const call = await deps.createCall({
    apiKey,
    sdp: body.sdp,
    session: realtimeSessionConfig({
      instructions: context.instructions,
      sttTerms: context.sttTerms ?? [],
      voice: before.voice,
      speed: body.speed,
    }),
    userId,
  });
  if (!call.ok) {
    console.warn("realtime_resume_call_failed", { status: call.status, quota: call.quotaExhausted });
    return refusal(call.quotaExhausted ? 503 : 502, call.quotaExhausted ? "unavailable" : "failed");
  }
  const dropNewCall = () => deps.schedule(() => deps.hangup(apiKey, call.callId).then(() => undefined));
  return withLock<Outcome<RealtimeCreateResponse>>(
    deps,
    sessionId,
    async () => {
      const fresh = await deps.store.get(sessionId);
      const state = fresh.ok ? fresh.value : null;
      if (!state || state.userId !== userId || state.status === "ended") {
        dropNewCall();
        return refusal(409, state?.endReason === "quota" ? "quota" : "session_gone");
      }
      const previousCall = state.callId;
      state.callId = call.callId;
      state.reconnects = (state.reconnects ?? 0) + 1;
      if (!(await deps.store.put(state))) {
        dropNewCall();
        return refusal(503, "busy");
      }
      if (previousCall && previousCall !== call.callId) {
        deps.schedule(() => deps.hangup(apiKey, previousCall).then(() => undefined));
      }
      // Bekçi yeni çağrı kimliğini bilsin (ödenen süre aynı; yeni dakika yok).
      scheduleWatchdog(service, deps, state);
      console.info("realtime_session_resumed", { sessionId, reconnects: state.reconnects });
      return {
        status: 200,
        body: {
          ok: true,
          sessionId,
          sdp: call.answer,
          access: state.access,
          minuteSeconds: REALTIME_MINUTE_SECONDS,
          minuteCredits: REALTIME_MINUTE_CREDITS,
          warnSeconds: REALTIME_WARN_SECONDS,
          maxSeconds: REALTIME_MAX_SESSION_SECONDS,
          tickLeadSeconds: REALTIME_TICK_LEAD_SECONDS,
          boardCardMax: BOARD_CARD_MAX,
          resumed: true,
        },
      };
    },
    () => {
      dropNewCall();
      return refusal(503, "busy");
    },
  );
}

/* ---------------------------------------------------------------------------------------------------------------- */
/* Bağlantı: ilk dakika                                                                                               */
/* ---------------------------------------------------------------------------------------------------------------- */

export async function connectRealtimeSession(
  service: SupabaseClient,
  deps: RealtimeDeps,
  input: { userId: string; body: z.infer<typeof connectedBodySchema> },
): Promise<Outcome<RealtimeConnectedResponse>> {
  const { userId, body } = input;
  return withLock<Outcome<RealtimeConnectedResponse>>(
    deps,
    body.sessionId,
    async () => {
      const read = await deps.store.get(body.sessionId);
      if (!read.ok) return refusal(503, "busy");
      const state = read.value;
      if (!state || state.userId !== userId || !current(state)) return refusal(404, "session_gone");
      if (state.status === "ended") return refusal(409, state.endReason === "quota" ? "quota" : "session_gone");
      // Aynı bildirim yeniden geldi: ilk dakika bir kez düşer.
      if (state.connectedAt !== null) return minuteOk(state, Math.max(1, state.minutes.length));
      const now = deps.now();
      const charged = await chargeMinute(service, deps, state, 1);
      if (charged.kind === "insufficient") {
        await finalize(service, deps, state, { reason: "quota", at: now });
        await deps.store.put(state);
        return insufficient(charged.available);
      }
      if (charged.kind === "error") {
        // Geçici: istemci yeniden bildirir; gelmezse bekçi bağlantı penceresinde kapatır (0 Kredi).
        return refusal(503, "busy");
      }
      state.connectedAt = now;
      await deps.store.put(state);
      scheduleWatchdog(service, deps, state);
      console.info("realtime_session_connected", { sessionId: state.id, access: state.access });
      return minuteOk(state, 1);
    },
    () => refusal(503, "busy"),
  );
}

/* ---------------------------------------------------------------------------------------------------------------- */
/* Dakika                                                                                                             */
/* ---------------------------------------------------------------------------------------------------------------- */

export async function tickRealtimeSession(
  service: SupabaseClient,
  deps: RealtimeDeps,
  input: { userId: string; body: z.infer<typeof tickBodySchema> },
): Promise<Outcome<RealtimeTickResponse>> {
  const { userId, body } = input;
  return withLock<Outcome<RealtimeTickResponse>>(
    deps,
    body.sessionId,
    async () => {
      const read = await deps.store.get(body.sessionId);
      if (!read.ok) return refusal(503, "busy");
      const state = read.value;
      if (!state || state.userId !== userId || !current(state)) return refusal(404, "session_gone");
      if (state.status === "ended") return refusal(409, state.endReason === "quota" ? "quota" : "session_gone");
      state.usage = laterUsage(state.usage, sanitizeUsage(body.usage));
      const now = deps.now();
      const decision = tickDecision({
        connectedAt: state.connectedAt,
        paidMinutes: state.minutes.length,
        requested: body.minute,
        now,
      });
      if (decision.kind === "already") {
        await deps.store.put(state);
        return minuteOk(state, decision.minute);
      }
      if (decision.kind === "early") return refusal(409, "busy");
      if (decision.kind === "invalid") return refusal(400, "failed");
      if (decision.kind === "max_duration") {
        await finalize(service, deps, state, { reason: "max_duration", at: now });
        await deps.store.put(state);
        return refusal(409, "max_duration");
      }
      const charged = await chargeMinute(service, deps, state, decision.minute);
      if (charged.kind === "insufficient") {
        // Bakiye eksiye düşürülmez: dakika düşmez, görüşme temizce kapanır.
        await finalize(service, deps, state, { reason: "quota", at: now });
        await deps.store.put(state);
        return insufficient(charged.available);
      }
      if (charged.kind === "error") {
        // Geçici hata: istemci yeniden ister; gelmezse bekçi kapatır.
        await deps.store.put(state);
        return refusal(503, "busy");
      }
      await deps.store.put(state);
      scheduleWatchdog(service, deps, state);
      return minuteOk(state, decision.minute);
    },
    () => refusal(503, "busy"),
  );
}

/* ---------------------------------------------------------------------------------------------------------------- */
/* Bitiş                                                                                                              */
/* ---------------------------------------------------------------------------------------------------------------- */

export async function endRealtimeSession(
  service: SupabaseClient,
  deps: RealtimeDeps,
  input: { userId: string; body: z.infer<typeof endBodySchema> },
): Promise<Outcome<RealtimeEndResponse>> {
  const { userId, body } = input;
  return withLock<Outcome<RealtimeEndResponse>>(
    deps,
    body.sessionId,
    async () => {
      const read = await deps.store.get(body.sessionId);
      if (!read.ok) return refusal(503, "busy");
      const state = read.value;
      if (!state || state.userId !== userId) return refusal(404, "session_gone");
      const now = deps.now();
      state.usage = laterUsage(state.usage, sanitizeUsage(body.usage));

      if (state.status === "active") {
        await finalize(service, deps, state, { reason: body.reason, at: now, hangupAfterResponse: true });
      }

      let messages: SavedTurn[] = [];
      if (!state.saved) {
        messages = composeSavedTurns(body.turns, body.cards);
        if (messages.length) {
          const saved = await deps.saveConversation(service, {
            userId,
            conversationId: state.conversationId,
            prepId: state.prepId,
            messages,
            now,
          });
          if (saved) {
            state.saved = true;
            state.savedConversationId = saved;
          }
        }
      }
      if (!state.usageRecorded && state.usage) {
        await deps.recordUsage(service, { userId, usage: state.usage });
        state.usageRecorded = true;
      }
      await deps.store.put(state);
      const minutes = current(state) ? chargedMinutes(state.minutes) : 0;
      console.info("realtime_session_ended", {
        sessionId: state.id,
        reason: state.endReason,
        access: state.access,
        chargedMinutes: minutes,
        saved: state.saved,
      });
      return {
        status: 200,
        body: {
          ok: true,
          conversationId: state.savedConversationId ?? state.conversationId,
          seconds: current(state) ? billedSeconds(state.connectedAt, minutes, state.endedAt ?? now) : 0,
          chargedMinutes: minutes,
          saved: state.saved,
        },
      };
    },
    () => refusal(503, "busy"),
  );
}

/** Gövdeden kullanım (testler ve fikstür için dışa açık). */
export function usageFromBody(raw: unknown): RealtimeUsageSnapshot | null {
  return sanitizeUsage(raw);
}
